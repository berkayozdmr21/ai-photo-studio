import { describe, expect, it } from 'vitest'
import { fileName, formatBytes, formatFallback, needsOpaqueBackground } from './exportImage'
import { validateImageFile } from './image'

describe('dışa aktarma yardımcıları', () => {
  it('dosya adı: uzantı değişir, güvenli karakterler, zaman damgası', () => {
    const n = fileName('gün batımı.JPG', 'webp', new Date(2026, 0, 5, 9, 7))
    expect(n).toBe('gün-batımı-20260105-0907.webp')
    expect(fileName('', 'png', new Date(2026, 10, 26, 13, 5))).toBe('foto-studyo-20261126-1305.png')
  })
  it('boyut biçimi', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2 KB')
    expect(formatBytes(2.4 * 1024 * 1024)).toBe('2,4 MB')
  })
  it('JPG saydam olmadığı için zemin gerekir; biçim desteklenmezse uyarı', () => {
    expect(needsOpaqueBackground('jpg')).toBe(true)
    expect(needsOpaqueBackground('png')).toBe(false)
    expect(formatFallback('webp', new Blob([], { type: 'image/png' }))).toBe(true)
    expect(formatFallback('webp', new Blob([], { type: 'image/webp' }))).toBe(false)
  })
  it('yükleme doğrulama: tür ve 25 MB sınırı', () => {
    expect(validateImageFile({ type: 'application/pdf', size: 10 })).toMatch(/görsel/)
    expect(validateImageFile({ type: 'image/png', size: 26 * 1024 * 1024 })).toMatch(/büyük/)
    expect(validateImageFile({ type: 'image/jpeg', size: 1000 })).toBeNull()
  })
})
