export interface View { zoom: number; panX: number; panY: number }
export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 32

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function screenToDoc(v: View, sx: number, sy: number): Pt {
  return { x: (sx - v.panX) / v.zoom, y: (sy - v.panY) / v.zoom }
}
export function docToScreen(v: View, x: number, y: number): Pt {
  return { x: x * v.zoom + v.panX, y: y * v.zoom + v.panY }
}

/** Belgeyi görünüm alanına sığdır (kenar boşluğu ile), ortala. En çok %100'e büyütür. */
export function fitView(docW: number, docH: number, vw: number, vh: number, margin = 24, allowUpscale = false): View {
  const aw = Math.max(1, vw - margin * 2), ah = Math.max(1, vh - margin * 2)
  let zoom = Math.min(aw / docW, ah / docH)
  if (!allowUpscale) zoom = Math.min(zoom, 1)
  zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM)
  return { zoom, panX: (vw - docW * zoom) / 2, panY: (vh - docH * zoom) / 2 }
}

/** Belirli bir ekran noktasını sabit tutarak yakınlaştır. */
export function zoomAt(v: View, factor: number, sx: number, sy: number): View {
  const zoom = clamp(v.zoom * factor, MIN_ZOOM, MAX_ZOOM)
  const k = zoom / v.zoom
  return { zoom, panX: sx - (sx - v.panX) * k, panY: sy - (sy - v.panY) * k }
}

export function pinchDelta(prev: [Pt, Pt], next: [Pt, Pt]): { scale: number; cx: number; cy: number; dx: number; dy: number } {
  const d0 = Math.hypot(prev[0].x - prev[1].x, prev[0].y - prev[1].y) || 1
  const d1 = Math.hypot(next[0].x - next[1].x, next[0].y - next[1].y) || 1
  const c0 = { x: (prev[0].x + prev[1].x) / 2, y: (prev[0].y + prev[1].y) / 2 }
  const c1 = { x: (next[0].x + next[1].x) / 2, y: (next[0].y + next[1].y) / 2 }
  return { scale: d1 / d0, cx: c1.x, cy: c1.y, dx: c1.x - c0.x, dy: c1.y - c0.y }
}

export function normRect(a: Pt, b: Pt): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return { x, y, w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

export function clampRect(r: Rect, w: number, h: number): Rect {
  const x = clamp(r.x, 0, w), y = clamp(r.y, 0, h)
  const x2 = clamp(r.x + r.w, 0, w), y2 = clamp(r.y + r.h, 0, h)
  return { x, y, w: x2 - x, h: y2 - y }
}

/** En-boy oranına zorla (anchor = sürükleme başlangıcı; yönü korur). */
export function constrainRatio(anchor: Pt, cur: Pt, ratio: number): Pt {
  const dx = cur.x - anchor.x, dy = cur.y - anchor.y
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1
  let w = Math.abs(dx), h = Math.abs(dy)
  if (w / (h || 1) > ratio) w = h * ratio; else h = w / ratio
  return { x: anchor.x + sx * w, y: anchor.y + sy * h }
}

/** Uzun kenarı max'a indirecek boyut (büyütmez). */
export function fitSize(w: number, h: number, maxSide: number): { w: number; h: number; scale: number } {
  const long = Math.max(w, h)
  if (long <= maxSide) return { w, h, scale: 1 }
  const scale = maxSide / long
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)), scale }
}

export function pointInPolygon(pt: Pt, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export function polyBounds(poly: Pt[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of poly) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
