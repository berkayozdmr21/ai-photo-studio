import { describe, expect, it, vi } from 'vitest'
import { AiError, createAiClient, friendlyError, normalizeBase, parseError, stageIndex } from './aiClient'
import { routeCommand, validatePrompt } from './aiRouter'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('aiClient', () => {
  it('202 → sorgula → bitti akışı (sözleşme şekilleri)', async () => {
    const calls: string[] = []
    const seq = [
      { is_id: 'abc', tur: 'nesne-sil', durum: 'bekliyor', ilerleme: 0, asama: 'Sırada', sonuc: null, hata: null },
      { is_id: 'abc', tur: 'nesne-sil', durum: 'calisiyor', ilerleme: 0.5, asama: 'Siliniyor', sonuc: null, hata: null },
      { is_id: 'abc', tur: 'nesne-sil', durum: 'bitti', ilerleme: 1, asama: 'Bitti', hata: null,
        sonuc: { gorsel_url: '/api/is/abc/sonuc.png', genislik: 10, yukseklik: 10, kucultuldu: false, model: 'lama', yedek: false, sure_ms: 5, maske_url: null } },
    ]
    let i = 0
    const f = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${String(url)}`)
      if (String(url).endsWith('/api/ai/nesne-sil')) return json({ is_id: 'abc', durum: 'bekliyor', durum_url: '/api/is/abc' }, 202)
      return json(seq[Math.min(i++, seq.length - 1)])
    }) as unknown as typeof fetch
    const c = createAiClient('http://127.0.0.1:8787/', f)
    const seen: number[] = []
    const r = await c.run('nesne-sil', new FormData(), { sleep: async () => {}, onStatus: (s) => seen.push(s.ilerleme) })
    expect(r.sonuc.model).toBe('lama')
    expect(seen).toEqual([0, 0.5, 1])
    expect(calls[0]).toBe('POST http://127.0.0.1:8787/api/ai/nesne-sil')
    expect(calls[1]).toBe('GET http://127.0.0.1:8787/api/is/abc')
  })

  it('iş hata durumuna düşerse sunucunun Türkçe mesajıyla AiError fırlatır', async () => {
    const f = (async (url: RequestInfo | URL) =>
      String(url).includes('/api/ai/')
        ? json({ is_id: 'x', durum: 'bekliyor', durum_url: '/api/is/x' }, 202)
        : json({ is_id: 'x', tur: 'duzenle', durum: 'hata', ilerleme: 0.2, asama: '', sonuc: null, hata: { kod: 'GECERSIZ_ISTEK', mesaj: 'Bu komut yerel hızlı modda desteklenmiyor' } })) as typeof fetch
    const c = createAiClient('http://x', f)
    await expect(c.run('duzenle', new FormData(), { sleep: async () => {} })).rejects.toMatchObject({ kod: 'GECERSIZ_ISTEK', message: 'Bu komut yerel hızlı modda desteklenmiyor' })
  })

  it('sunucu kapalıysa (fetch hatası) offline AiError', async () => {
    const f = (async () => { throw new TypeError('Failed to fetch') }) as typeof fetch
    const c = createAiClient('http://x', f)
    const e = await c.health().catch((x) => x)
    expect(e).toBeInstanceOf(AiError)
    expect(e.offline).toBe(true); expect(e.kod).toBe('SUNUCU_KAPALI')
    expect(friendlyError(e).baslik).toMatch(/kapalı/i)
  })

  it('HTTP hata gövdesi {hata:{kod,mesaj}} ayrıştırılır', async () => {
    const e = await parseError(json({ hata: { kod: 'GORSEL_COK_BUYUK', mesaj: 'Görsel çok büyük', ayrinti: null } }, 413))
    expect(e.kod).toBe('GORSEL_COK_BUYUK'); expect(e.message).toBe('Görsel çok büyük')
    const e2 = await parseError(new Response('<html>', { status: 502 }))
    expect(e2.message).toContain('502')
  })

  it('zaman aşımında vazgeçer', async () => {
    const f = (async (url: RequestInfo | URL) =>
      String(url).includes('/api/ai/')
        ? json({ is_id: 'x', durum: 'bekliyor', durum_url: '/api/is/x' }, 202)
        : json({ is_id: 'x', tur: 'duzenle', durum: 'calisiyor', ilerleme: 0.1, asama: 'Model hazırlanıyor', sonuc: null, hata: null })) as typeof fetch
    const c = createAiClient('http://x', f)
    await expect(c.run('duzenle', new FormData(), { sleep: async () => {}, intervalMs: 1000, timeoutMs: 3000 })).rejects.toMatchObject({ kod: 'ZAMAN_ASIMI' })
  })

  it('yardımcılar', () => {
    expect(normalizeBase(' http://a:1/// ')).toBe('http://a:1')
    expect(stageIndex(0.05, 'bekliyor')).toBe(0)
    expect(stageIndex(0.3, 'calisiyor')).toBe(1)
    expect(stageIndex(0.6, 'calisiyor')).toBe(2)
    expect(stageIndex(0.95, 'calisiyor')).toBe(3)
    expect(stageIndex(0, 'bitti')).toBe(3)
  })
})

describe('komut yönlendirme', () => {
  it('arka plan kaldırma, yükseltme, düzenleme', () => {
    expect(routeCommand('Arka planı kaldır', false).kind).toBe('arka-plan-kaldir')
    expect(routeCommand('ARKA PLANI SİL', false).kind).toBe('arka-plan-kaldir')
    expect(routeCommand('Çözünürlüğü 2 katına çıkar', false)).toEqual({ kind: 'yukselt', scale: 2 })
    expect(routeCommand('çözünürlüğü 4 kat yükselt', false)).toMatchObject({ kind: 'yukselt', scale: 4 })
    expect(routeCommand('Gökyüzünü daha sıcak yap', false).kind).toBe('duzenle')
  })
  it('maske varsa arka plan komutu da maskeli düzenlemeye gider', () => {
    expect(routeCommand('arka planı kaldır', true).kind).toBe('duzenle')
  })
  it('komut doğrulama (3–500 karakter)', () => {
    expect(validatePrompt('')).toMatch(/yaz/)
    expect(validatePrompt('ab')).toMatch(/3/)
    expect(validatePrompt('x'.repeat(501))).toMatch(/500/)
    expect(validatePrompt('sil')).toBeNull()
  })
})
