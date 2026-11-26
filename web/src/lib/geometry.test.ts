import { describe, expect, it } from 'vitest'
import { constrainRatio, fitSize, fitView, normRect, pinchDelta, pointInPolygon, screenToDoc, docToScreen, zoomAt, MAX_ZOOM } from './geometry'

describe('görünüm matematiği', () => {
  it('ekrana sığdırır ve ortalar, büyütmez', () => {
    const v = fitView(2000, 1000, 1000, 600, 0)
    expect(v.zoom).toBeCloseTo(0.5)
    expect(v.panX).toBeCloseTo(0); expect(v.panY).toBeCloseTo(50)
    expect(fitView(100, 100, 1000, 1000, 0).zoom).toBe(1)
  })
  it('zoomAt imleç altındaki belge noktasını sabit tutar', () => {
    const v0 = { zoom: 1, panX: 10, panY: 20 }
    const before = screenToDoc(v0, 300, 200)
    const v1 = zoomAt(v0, 2, 300, 200)
    const after = screenToDoc(v1, 300, 200)
    expect(after.x).toBeCloseTo(before.x); expect(after.y).toBeCloseTo(before.y)
    expect(zoomAt(v0, 1000, 0, 0).zoom).toBe(MAX_ZOOM)
  })
  it('ekran ↔ belge dönüşümü tersinir', () => {
    const v = { zoom: 2.5, panX: 40, panY: -10 }
    const d = screenToDoc(v, 200, 100)
    const s = docToScreen(v, d.x, d.y)
    expect(s.x).toBeCloseTo(200); expect(s.y).toBeCloseTo(100)
  })
  it('pinch: iki parmak açılınca ölçek büyür', () => {
    const r = pinchDelta([{ x: 0, y: 0 }, { x: 100, y: 0 }], [{ x: -50, y: 0 }, { x: 150, y: 0 }])
    expect(r.scale).toBeCloseTo(2)
    expect(r.cx).toBeCloseTo(50)
  })
})

describe('boyut / şekil yardımcıları', () => {
  it('fitSize uzun kenarı sınırlar, küçük görseli büyütmez', () => {
    expect(fitSize(4000, 2000, 2048)).toMatchObject({ w: 2048, h: 1024 })
    expect(fitSize(800, 600, 2048)).toMatchObject({ w: 800, h: 600, scale: 1 })
  })
  it('normRect ters sürüklemeyi düzeltir', () => {
    expect(normRect({ x: 10, y: 20 }, { x: 4, y: 5 })).toEqual({ x: 4, y: 5, w: 6, h: 15 })
  })
  it('constrainRatio oranı korur', () => {
    const p = constrainRatio({ x: 0, y: 0 }, { x: 100, y: 10 }, 1)
    expect(Math.abs(p.x)).toBeCloseTo(Math.abs(p.y))
  })
  it('çokgen içi nokta', () => {
    const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]
    expect(pointInPolygon({ x: 5, y: 5 }, sq)).toBe(true)
    expect(pointInPolygon({ x: 15, y: 5 }, sq)).toBe(false)
  })
})
