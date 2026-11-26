import { AiError, MAX_UPLOAD_BYTES, friendlyError, stageIndex } from '../lib/aiClient'
import type { JobKind, JobResult } from '../lib/aiClient'
import { routeCommand, validatePrompt } from '../lib/aiRouter'
import { fitSize } from '../lib/geometry'
import type { Pt } from '../lib/geometry'
import { canvasFromBlobSized, ctx2d, isMobileLike, makeCanvas, scaleCanvas } from '../lib/image'
import type { EditorStore } from './store'

export const UPSCALE_MAX_SIDE = 1024

export function uploadMaxSide(): number { return isMobileLike() ? 2048 : 3072 }

function toBlob(c: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Görsel hazırlanamadı'))), type, q))
}

/** Sözleşme: ≤15 MB, PNG/JPEG/WebP. Büyükse JPEG'e, sonra küçültmeye geçer. */
export async function prepareUpload(src: HTMLCanvasElement, maxSide: number): Promise<{ blob: Blob; w: number; h: number; name: string }> {
  let t = fitSize(src.width, src.height, maxSide)
  let c = t.scale < 1 ? scaleCanvas(src, t.w, t.h) : src
  for (let attempt = 0; attempt < 6; attempt++) {
    let blob = await toBlob(c, 'image/png')
    if (blob.size <= MAX_UPLOAD_BYTES) return { blob, w: c.width, h: c.height, name: 'gorsel.png' }
    blob = await toBlob(c, 'image/jpeg', 0.92)
    if (blob.size <= MAX_UPLOAD_BYTES) return { blob, w: c.width, h: c.height, name: 'gorsel.jpg' }
    t = fitSize(c.width, c.height, Math.round(Math.max(c.width, c.height) * 0.75))
    c = scaleCanvas(c, t.w, t.h)
  }
  throw new AiError('DOSYA_COK_BUYUK', 'Görsel gönderilemeyecek kadar büyük. Önce kırp ya da küçült.')
}

/** Maske beyaz = işlenecek; yüklenen görselle aynı boyutta. */
export async function maskBlob(mask: HTMLCanvasElement, w: number, h: number): Promise<Blob> {
  const c = makeCanvas(w, h)
  const x = ctx2d(c)
  x.fillStyle = '#000'; x.fillRect(0, 0, w, h)
  x.imageSmoothingQuality = 'high'
  x.drawImage(mask, 0, 0, w, h)
  // yumuşak kenarları eşikle: >127 beyaz
  const img = x.getImageData(0, 0, w, h)
  for (let i = 0; i < img.data.length; i += 4) { const v = img.data[i] > 127 ? 255 : 0; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255 }
  x.putImageData(img, 0, 0)
  return toBlob(c, 'image/png')
}

export function maskIsEmpty(mask: HTMLCanvasElement | null): boolean {
  if (!mask) return true
  const t = scaleCanvas(mask, Math.min(256, mask.width), Math.min(256, mask.height))
  const d = ctx2d(t).getImageData(0, 0, t.width, t.height).data
  for (let i = 3; i < d.length; i += 4) if (d[i] > 20) return false
  return true
}

interface JobSpec {
  kind: JobKind
  label: string
  build: (up: { blob: Blob; w: number; h: number; name: string }) => Promise<FormData> | FormData
  /** Yükseltme gibi uçlar kendi boyut sınırını belirler */
  maxSide?: () => number
  precheck?: () => string | null
}

function fail(s: EditorStore, e: unknown) {
  if (e instanceof AiError && e.kod === 'IPTAL') {
    s.ai = { state: 'idle', label: '', progress: 0, asama: '', stage: 0 }
    s.toast('İptal edildi, fotoğraf değişmedi')
    return
  }
  const fe = friendlyError(e)
  if (fe.offline) s.server = { ...s.server, state: 'offline' }
  s.ai = { ...s.ai, state: 'error', error: { baslik: fe.baslik, mesaj: fe.mesaj, offline: fe.offline } }
  s.compare = null
  s.notify()
}

async function execute(s: EditorStore, spec: JobSpec): Promise<JobResult | null> {
  if (!s.doc) return null
  if (s.ai.state === 'running') { s.toast('Bir yapay zekâ işi zaten çalışıyor'); return null }
  await s.flushAdjust(true)
  s.lastAiRun = () => { void execute(s, spec) }
  const ctrl = new AbortController()
  s.aiAbort = ctrl
  s.compare = null
  s.ai = { state: 'running', kind: spec.kind, label: spec.label, progress: 0.02, asama: 'Hazırlanıyor', stage: 0 }
  s.notify()
  try {
    const pre = spec.precheck?.()
    if (pre) throw new AiError('GECERSIZ_ISTEK', pre)
    const before = s.getMerged()
    const up = await prepareUpload(before, spec.maxSide ? spec.maxSide() : uploadMaxSide())
    const form = await spec.build(up)
    const client = s.client()
    const { sonuc } = await client.run(spec.kind, form, {
      signal: ctrl.signal,
      onStatus: (st) => {
        s.ai = { ...s.ai, progress: Math.max(s.ai.progress, st.ilerleme), asama: st.asama || s.ai.asama, stage: stageIndex(st.ilerleme, st.durum) }
        s.notify()
      },
    })
    const blob = await client.fetchBlob(sonuc.gorsel_url)
    s.server = { ...s.server, state: 'online' }
    if (spec.kind === 'segmentle') {
      const m = await canvasFromBlobSized(blob, sonuc.genislik, sonuc.yukseklik)
      s.setMaskFromGray(m)
      s.ai = { state: 'idle', label: '', progress: 0, asama: '', stage: 0 }
      s.toast('Nesne seçildi. Şimdi "Nesneyi sil" de ya da ne yapılacağını yaz.')
      return sonuc
    }
    const doc = s.doc
    if (!doc) return null
    const after = spec.kind === 'yukselt'
      ? await canvasFromBlobSized(blob, sonuc.genislik, sonuc.yukseklik)
      : await canvasFromBlobSized(blob, doc.w, doc.h)
    s.ai = {
      state: 'preview', kind: spec.kind, label: spec.label, progress: 1, asama: 'Hazır', stage: 3,
      info: { model: sonuc.model, yedek: sonuc.yedek, sure_ms: sonuc.sure_ms, kucultuldu: sonuc.kucultuldu },
      result: { canvas: after, kind: spec.kind, label: spec.label },
    }
    s.compare = { kind: 'ai', pos: 0.5, before, after }
    s.notify()
    return sonuc
  } catch (e) {
    fail(s, e)
    return null
  } finally {
    if (s.aiAbort === ctrl) s.aiAbort = null
  }
}

/* ---------- Dış arayüz ---------- */

export function runCommand(s: EditorStore, text: string) {
  const bad = validatePrompt(text)
  if (bad) { s.toast(bad); return }
  const mask = !maskIsEmpty(s.aiMask) ? s.aiMask : null
  const route = routeCommand(text, !!mask)
  if (route.kind === 'arka-plan-kaldir') return runRemoveBackground(s, route.quality ?? 'hizli')
  if (route.kind === 'yukselt') return runUpscale(s, route.scale ?? 2)
  const label = text.trim().slice(0, 28)
  return execute(s, {
    kind: 'duzenle', label,
    build: async (up) => {
      const f = new FormData()
      f.append('gorsel', up.blob, up.name)
      f.append('komut', text.trim())
      if (mask) f.append('maske', await maskBlob(mask, up.w, up.h), 'maske.png')
      return f
    },
  })
}

export function runRemoveObject(s: EditorStore) {
  return execute(s, {
    kind: 'nesne-sil', label: 'Nesne silindi',
    precheck: () => (maskIsEmpty(s.aiMask) ? 'Önce silinecek yeri fırçayla boya ya da "Dokunarak seç" ile işaretle.' : null),
    build: async (up) => {
      const f = new FormData()
      f.append('gorsel', up.blob, up.name)
      f.append('maske', await maskBlob(s.aiMask!, up.w, up.h), 'maske.png')
      f.append('genislet', '8')
      return f
    },
  })
}

export function runRemoveBackground(s: EditorStore, kalite: 'hizli' | 'yuksek' = 'hizli') {
  return execute(s, {
    kind: 'arka-plan-kaldir', label: 'Arka plan kaldırıldı',
    build: (up) => { const f = new FormData(); f.append('gorsel', up.blob, up.name); f.append('kalite', kalite); return f },
  })
}

export function runUpscale(s: EditorStore, olcek: 2 | 4 = 2) {
  return execute(s, {
    kind: 'yukselt', label: `${olcek}× yükseltildi`,
    maxSide: () => UPSCALE_MAX_SIDE,
    precheck: () => {
      const d = s.doc
      if (d && Math.max(d.w, d.h) > UPSCALE_MAX_SIDE) return `Yükseltme için uzun kenar en çok ${UPSCALE_MAX_SIDE} px olmalı (şu an ${Math.max(d.w, d.h)} px). Önce kırp ya da küçült.`
      return null
    },
    build: (up) => { const f = new FormData(); f.append('gorsel', up.blob, up.name); f.append('olcek', String(olcek)); return f },
  })
}

export function segmentAt(s: EditorStore, p: Pt) {
  s.pickMode = false
  const point = { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)), etiket: 1 }
  return execute(s, {
    kind: 'segmentle', label: 'Nesne seçimi',
    build: (up) => { const f = new FormData(); f.append('gorsel', up.blob, up.name); f.append('noktalar', JSON.stringify([point])); return f },
  })
}
