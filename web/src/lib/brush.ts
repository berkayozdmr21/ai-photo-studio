import type { Pt } from './geometry'
import { makeCanvas, ctx2d } from './image'

const tipCache = new Map<string, HTMLCanvasElement>()

/** Yumuşak kenarlı fırça ucu. hardness 0..1; renk CSS rengi. Alfa = 1 merkezde. */
export function makeTip(size: number, hardness: number, color: string): HTMLCanvasElement {
  const d = Math.max(1, Math.round(size))
  const key = `${d}|${hardness.toFixed(2)}|${color}`
  const hit = tipCache.get(key)
  if (hit) return hit
  const c = makeCanvas(d, d)
  const x = ctx2d(c)
  const r = d / 2
  if (hardness >= 0.99 || d <= 2) {
    x.fillStyle = color
    x.beginPath(); x.arc(r, r, r, 0, Math.PI * 2); x.fill()
  } else {
    const g = x.createRadialGradient(r, r, 0, r, r, r)
    const inner = Math.max(0, Math.min(0.98, hardness))
    // renk + saydamlığı gradyana işlemek için rgba'ya çevirme yerine globalAlpha'lı katman:
    g.addColorStop(0, color)
    g.addColorStop(inner, color)
    g.addColorStop(1, withAlpha(color, 0))
    x.fillStyle = g
    x.fillRect(0, 0, d, d)
  }
  if (tipCache.size > 60) tipCache.clear()
  tipCache.set(key, c)
  return c
}

export function withAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

export interface StampState { carry: number; last: Pt | null }
export const newStamp = (): StampState => ({ carry: 0, last: null })

/** İki nokta arasında aralıklı damga basar; kalan mesafeyi st.carry'de taşır. */
export function stampSegment(
  from: Pt, to: Pt, size: number, st: StampState, draw: (p: Pt) => void,
): void {
  const spacing = Math.max(1, size * 0.12)
  const dx = to.x - from.x, dy = to.y - from.y
  const dist = Math.hypot(dx, dy)
  if (dist === 0) return
  let pos = spacing - st.carry
  while (pos <= dist) {
    const t = pos / dist
    draw({ x: from.x + dx * t, y: from.y + dy * t })
    pos += spacing
  }
  st.carry = dist - (pos - spacing)
}
