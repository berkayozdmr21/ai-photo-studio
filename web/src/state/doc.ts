import { cloneCanvas, ctx2d, makeCanvas } from '../lib/image'

export type Blend = 'source-over' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten'
export const BLEND_LABELS: Record<Blend, string> = {
  'source-over': 'Normal', multiply: 'Çarp', screen: 'Ekran', overlay: 'Bindir', darken: 'Koyulaştır', lighten: 'Açıklaştır',
}

export interface Layer {
  id: string
  name: string
  visible: boolean
  opacity: number // 0..1
  blend: Blend
  canvas: HTMLCanvasElement
  rev: number
}

export interface Doc {
  name: string
  w: number
  h: number
  layers: Layer[] // alttan üste
  activeId: string
}

let revCounter = 0
let idCounter = 0
export const nextRev = () => ++revCounter
export const newId = () => `k${++idCounter}`

export function createLayer(canvas: HTMLCanvasElement, name: string): Layer {
  return { id: newId(), name, visible: true, opacity: 1, blend: 'source-over', canvas, rev: nextRev() }
}

export function blankLayer(w: number, h: number, name: string, fill?: string): Layer {
  const c = makeCanvas(w, h)
  if (fill) { const x = ctx2d(c); x.fillStyle = fill; x.fillRect(0, 0, w, h) }
  return createLayer(c, name)
}

export interface Drawable { visible: boolean; opacity: number; blend: Blend; canvas: HTMLCanvasElement }

export function compositeLayers(layers: Drawable[], w: number, h: number, background?: string): HTMLCanvasElement {
  const c = makeCanvas(w, h)
  const x = ctx2d(c)
  if (background) { x.fillStyle = background; x.fillRect(0, 0, w, h) }
  for (const l of layers) {
    if (!l.visible || l.opacity <= 0) continue
    x.globalAlpha = l.opacity
    x.globalCompositeOperation = l.blend
    x.drawImage(l.canvas, 0, 0)
  }
  x.globalAlpha = 1
  x.globalCompositeOperation = 'source-over'
  return c
}

/* ---- Geçmiş anlık görüntüleri: değişmeyen katman tuvalleri paylaşılır ---- */
export interface SnapLayer { id: string; name: string; visible: boolean; opacity: number; blend: Blend; rev: number; canvas: HTMLCanvasElement }
export interface Snapshot { name: string; w: number; h: number; activeId: string; layers: SnapLayer[] }

export function takeSnapshot(doc: Doc, prev?: Snapshot): Snapshot {
  const prevById = new Map(prev?.layers.map((l) => [l.id, l]))
  return {
    name: doc.name, w: doc.w, h: doc.h, activeId: doc.activeId,
    layers: doc.layers.map((l) => {
      const p = prevById.get(l.id)
      const reuse = p && p.rev === l.rev && p.canvas.width === l.canvas.width && p.canvas.height === l.canvas.height
      return {
        id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, rev: l.rev,
        canvas: reuse ? p!.canvas : cloneCanvas(l.canvas),
      }
    }),
  }
}

export function restoreSnapshot(s: Snapshot): Doc {
  return {
    name: s.name, w: s.w, h: s.h, activeId: s.activeId,
    layers: s.layers.map((l) => ({
      id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, rev: l.rev, canvas: cloneCanvas(l.canvas),
    })),
  }
}

export function snapshotComposite(s: Snapshot): HTMLCanvasElement {
  return compositeLayers(s.layers, s.w, s.h)
}

export function layerSignature(doc: Doc): string {
  return doc.w + 'x' + doc.h + '|' + doc.layers.map((l) => `${l.id}:${l.rev}:${l.visible ? 1 : 0}:${l.opacity}:${l.blend}`).join(',')
}
