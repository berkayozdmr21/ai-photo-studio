import { describe, expect, it } from 'vitest'
import { NEUTRAL_ADJUST, adjustColors, applyFilter, boxBlur, contrastRatio, dilateMask, floodMask, hexToRgb, isNeutral, meanColor, rgbToHex, sharpen } from './pixel'

const solid = (w: number, h: number, r: number, g: number, b: number, a = 255) => {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a }
  return d
}

describe('adjustColors', () => {
  it('nötr ayar pikselleri değiştirmez', () => {
    const d = solid(2, 2, 120, 80, 40)
    adjustColors(d, { ...NEUTRAL_ADJUST })
    expect([d[0], d[1], d[2]]).toEqual([120, 80, 40])
    expect(isNeutral(NEUTRAL_ADJUST)).toBe(true)
  })
  it('parlaklık artırır ve 255 ile sınırlar', () => {
    const d = solid(1, 1, 250, 100, 0)
    adjustColors(d, { ...NEUTRAL_ADJUST, brightness: 50 })
    expect(d[0]).toBe(255)
    expect(d[1]).toBeGreaterThan(100)
  })
  it('doygunluk -100 gri yapar', () => {
    const d = solid(1, 1, 200, 50, 50)
    adjustColors(d, { ...NEUTRAL_ADJUST, saturation: -100 })
    expect(Math.abs(d[0] - d[1])).toBeLessThanOrEqual(1)
    expect(Math.abs(d[1] - d[2])).toBeLessThanOrEqual(1)
  })
  it('sıcaklık kırmızıyı artırır, maviyi azaltır; alfa korunur', () => {
    const d = solid(1, 1, 100, 100, 100, 77)
    adjustColors(d, { ...NEUTRAL_ADJUST, temperature: 50 })
    expect(d[0]).toBeGreaterThan(100); expect(d[2]).toBeLessThan(100); expect(d[3]).toBe(77)
  })
})

describe('boxBlur / sharpen', () => {
  it('düz renkli görüntüyü değiştirmez', () => {
    const d = solid(8, 8, 90, 120, 200)
    boxBlur(d, 8, 8, 2)
    expect([d[0], d[1], d[2], d[3]].map(Math.round)).toEqual([90, 120, 200, 255])
  })
  it('keskin kenarı yumuşatır', () => {
    const w = 8, h = 1
    const d = new Uint8ClampedArray(w * h * 4)
    for (let x = 0; x < w; x++) { const v = x < 4 ? 0 : 255; d.set([v, v, v, 255], x * 4) }
    boxBlur(d, w, h, 1)
    expect(d[3 * 4]).toBeGreaterThan(0)
    expect(d[4 * 4]).toBeLessThan(255)
  })
  it('keskinleştirme kenar karşıtlığını artırır', () => {
    const w = 6, h = 1
    const d = new Uint8ClampedArray(w * 4)
    for (let x = 0; x < w; x++) { const v = x < 3 ? 100 : 160; d.set([v, v, v, 255], x * 4) }
    sharpen(d, w, h, 100)
    expect(d[2 * 4]).toBeLessThan(100)
    expect(d[3 * 4]).toBeGreaterThan(160)
  })
})

describe('filtreler', () => {
  it('siyah-beyaz kanalları eşitler', () => {
    const d = solid(1, 1, 200, 30, 90)
    applyFilter(d, 1, 1, 'siyah-beyaz')
    expect(d[0]).toBe(d[1]); expect(d[1]).toBe(d[2])
  })
  it('negatif iki kez uygulanınca özgün', () => {
    const d = solid(1, 1, 10, 20, 30)
    applyFilter(d, 1, 1, 'negatif'); applyFilter(d, 1, 1, 'negatif')
    expect([d[0], d[1], d[2]]).toEqual([10, 20, 30])
  })
  it('vinyet köşeyi merkezden daha koyu yapar', () => {
    const w = 21, h = 21
    const d = solid(w, h, 200, 200, 200)
    applyFilter(d, w, h, 'vinyet')
    expect(d[0]).toBeLessThan(d[((10 * w) + 10) * 4])
  })
})

describe('floodMask', () => {
  it('yalnızca komşu benzer pikselleri işaretler', () => {
    const w = 5, h = 1
    const d = new Uint8ClampedArray(w * 4)
    const px = [[255, 0, 0], [255, 0, 0], [0, 0, 255], [255, 0, 0], [255, 0, 0]]
    px.forEach((p, i) => d.set([...p, 255], i * 4))
    const m = floodMask(d, w, h, 0, 0, 10)
    expect(Array.from(m)).toEqual([1, 1, 0, 0, 0])
  })
  it('tolerans yakın renkleri kapsar', () => {
    const d = new Uint8ClampedArray([100, 100, 100, 255, 110, 100, 100, 255, 200, 100, 100, 255])
    expect(Array.from(floodMask(d, 3, 1, 0, 0, 20))).toEqual([1, 1, 0])
  })
  it('sınır dışı nokta boş döner; genişletme 1 piksel büyütür', () => {
    const d = solid(3, 3, 1, 1, 1)
    expect(floodMask(d, 3, 3, -1, 5, 0).every((v) => v === 0)).toBe(true)
    const m = new Uint8Array(9); m[4] = 1
    expect(dilateMask(m, 3, 3, 1).reduce((a, b) => a + b, 0)).toBe(5)
  })
})

describe('renk yardımcıları', () => {
  it('hex ↔ rgb', () => {
    expect(hexToRgb('#D2401C')).toEqual([210, 64, 28])
    expect(hexToRgb('#fff')).toEqual([255, 255, 255])
    expect(rgbToHex(210, 64, 28)).toBe('#D2401C')
    expect(meanColor(solid(2, 2, 10, 20, 30))).toEqual([10, 20, 30])
  })
  it('tasarım token kontrastları WCAG AA (4.5:1) sağlar', () => {
    expect(contrastRatio('#1B1A17', '#F4EFE6')).toBeGreaterThan(12)
    expect(contrastRatio('#4A463E', '#FBF8F2')).toBeGreaterThan(4.5)
    expect(contrastRatio('#FFFFFF', '#D2401C')).toBeGreaterThanOrEqual(4.5)   // birincil düğme
    expect(contrastRatio('#1A1815', '#FF6A3D')).toBeGreaterThanOrEqual(4.5)   // koyu tema düğme
    expect(contrastRatio('#EDE6D9', '#1A1815')).toBeGreaterThan(12)
    expect(contrastRatio('#6B655A', '#F4EFE6')).toBeGreaterThanOrEqual(4.5)
  })
})
