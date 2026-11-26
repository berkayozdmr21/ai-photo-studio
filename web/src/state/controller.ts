import { clamp, constrainRatio, normRect, pinchDelta, screenToDoc, zoomAt, clampRect } from '../lib/geometry'
import type { Pt, Rect } from '../lib/geometry'
import { makeTip, newStamp, stampSegment } from '../lib/brush'
import type { StampState } from '../lib/brush'
import { boxBlur, meanColor } from '../lib/pixel'
import { cloneCanvas, ctx2d, makeCanvas } from '../lib/image'
import type { EditorStore } from './store'
import { segmentAt } from './aiJobs'

export type CropHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move' | 'new'

export interface Draft {
  rect?: Rect                 // seçim / şekil sınır kutusu (belge koordinatı)
  lasso?: Pt[]
  shape?: { kind: 'rect' | 'ellipse' | 'line'; a: Pt; b: Pt }
}

type Stroke =
  | { kind: 'paint'; ctx: CanvasRenderingContext2D; last: Pt; stamp: StampState; erase: boolean; viaStroke: boolean; stroke?: HTMLCanvasElement }
  | { kind: 'clone'; ctx: CanvasRenderingContext2D; last: Pt; stamp: StampState; snap: HTMLCanvasElement; off: Pt; heal: boolean }
  | { kind: 'blur'; ctx: CanvasRenderingContext2D; last: Pt; stamp: StampState }
  | { kind: 'mask'; last: Pt; stamp: StampState }

export const RATIOS: Record<string, number> = { '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9, '3:4': 3 / 4, '9:16': 9 / 16 }

export class Controller {
  pointers = new Map<number, Pt>()
  hover: Pt | null = null
  draft: Draft = {}
  private stroke: Stroke | null = null
  private strokeCanvas: HTMLCanvasElement | null = null
  private panning: { x: number; y: number } | null = null
  private dragDivider = false
  private drawing = false
  private origin: Pt = { x: 0, y: 0 }
  private cropDrag: { handle: CropHandle; start: Pt; rect: Rect } | null = null
  private moving: { start: Pt; sel0: import('./store').Selection | null } | null = null
  private pinchPrev: [Pt, Pt] | null = null

  constructor(private s: EditorStore) {}

  private toDoc(p: Pt): Pt { return screenToDoc(this.s.view, p.x, p.y) }

  /* ---------- olaylar ---------- */
  onDown(e: PointerEvent, sp: Pt) {
    const s = this.s
    this.pointers.set(e.pointerId, sp)
    if (this.pointers.size === 2) {
      this.cancelStroke()
      const [a, b] = [...this.pointers.values()]
      this.pinchPrev = [a, b]
      return
    }
    if (this.pointers.size > 2) return
    if (!s.doc) return

    // önce/sonra bölücü
    if (s.compare) {
      const dx = s.view.panX + s.view.zoom * s.doc.w * s.compare.pos
      if (Math.abs(sp.x - dx) < 28) { this.dragDivider = true; return }
    }
    if (s.hasAdjust) { void s.flushAdjust(true); s.toast('Ayarlar uygulandı'); return }
    if (s.ai.state === 'preview') return

    const pan = s.spaceDown || e.button === 1 || (s.tool === 'hand' && !s.maskMode && !s.pickMode)
    if (pan) { this.panning = sp; return }
    if (e.button !== 0 && e.pointerType === 'mouse') return

    const p = this.toDoc(sp)
    this.origin = p
    this.drawing = true

    if (s.maskMode && s.pickMode === false) { this.startMask(p); return }
    if (s.pickMode) { this.drawing = false; void segmentAt(s, { x: p.x / s.doc.w, y: p.y / s.doc.h }); return }
    if (s.textDraft && s.tool !== 'text') s.commitText()

    switch (s.tool) {
      case 'brush': case 'eraser': return this.startPaint(p, s.tool === 'eraser')
      case 'clone': return this.startClone(p, e.altKey)
      case 'blur': return this.startBlur(p)
      case 'fill': this.drawing = false; if (this.inside(p)) s.fillAt(p.x, p.y); return
      case 'dropper': {
        this.drawing = false
        const c = s.pickColor(p.x, p.y)
        if (c) { s.setFg(c); s.toast(`Renk alındı: ${c}`) }
        return
      }
      case 'text': {
        this.drawing = false
        if (s.textDraft) s.commitText()
        s.textDraft = { x: p.x, y: p.y, value: '' }
        s.notify()
        return
      }
      case 'shape': this.draft = { shape: { kind: s.opts.shapeKind, a: p, b: p } }; return
      case 'select': return this.startSelect(p)
      case 'crop': return this.startCrop(p, sp)
      case 'hand': this.panning = sp; return
    }
  }

  onMove(e: PointerEvent, sp: Pt, coalesced: Pt[] = []) {
    const s = this.s
    if (e.pointerType === 'mouse') { this.hover = sp; s.requestRender() }
    if (!this.pointers.has(e.pointerId)) return
    this.pointers.set(e.pointerId, sp)

    if (this.pointers.size === 2 && this.pinchPrev) {
      const [a, b] = [...this.pointers.values()]
      const d = pinchDelta(this.pinchPrev, [a, b])
      let v = zoomAt(s.view, d.scale, d.cx, d.cy)
      v = { ...v, panX: v.panX + d.dx, panY: v.panY + d.dy }
      s.setView(v)
      this.pinchPrev = [a, b]
      return
    }
    if (this.dragDivider && s.doc && s.compare) {
      s.setComparePos((sp.x - s.view.panX) / (s.view.zoom * s.doc.w))
      return
    }
    if (this.panning) {
      s.setView({ ...s.view, panX: s.view.panX + (sp.x - this.panning.x), panY: s.view.panY + (sp.y - this.panning.y) })
      this.panning = sp
      return
    }
    if (!this.drawing || !s.doc) return
    const pts = coalesced.length ? coalesced : [sp]
    for (const q of pts) this.moveTo(this.toDoc(q))
  }

  onUp(e: PointerEvent) {
    const s = this.s
    this.pointers.delete(e.pointerId)
    if (this.pinchPrev && this.pointers.size < 2) this.pinchPrev = null
    if (this.pointers.size === 0 && (this.panning || this.dragDivider)) { this.panning = null; this.dragDivider = false; return }
    if (!this.drawing || !s.doc) return
    this.drawing = false
    this.finish()
  }

  onLeave() { this.hover = null; this.s.requestRender() }

  private inside(p: Pt) { const d = this.s.doc!; return p.x >= 0 && p.y >= 0 && p.x < d.w && p.y < d.h }

  /* ---------- hareket dağıtımı ---------- */
  private moveTo(p: Pt) {
    const s = this.s
    const k = this.stroke
    if (k) {
      if (k.kind === 'paint') this.paintTo(k, p)
      else if (k.kind === 'clone') this.cloneTo(k, p)
      else if (k.kind === 'blur') this.blurTo(k, p)
      else this.maskTo(k, p)
      return
    }
    if (s.tool === 'shape' && this.draft.shape) { this.draft.shape.b = p; s.requestRender(); return }
    if (s.tool === 'select') {
      if (s.opts.selMode === 'rect') { this.draft = { rect: normRect(this.origin, p) } }
      else if (s.opts.selMode === 'lasso') { (this.draft.lasso ??= [this.origin]).push(p) }
      else if (this.moving && s.live) { s.live.x = Math.round(p.x - this.moving.start.x); s.live.y = Math.round(p.y - this.moving.start.y) }
      s.requestRender()
      return
    }
    if (s.tool === 'crop' && this.cropDrag) this.dragCrop(p)
  }

  private finish() {
    const s = this.s
    const k = this.stroke
    if (k) { this.endStroke(k); this.stroke = null; return }
    if (s.tool === 'shape' && this.draft.shape) { this.commitShape(); return }
    if (s.tool === 'select') {
      if (s.opts.selMode === 'rect') {
        const r = this.draft.rect
        this.draft = {}
        if (r && r.w > 2 && r.h > 2 && s.doc) { const c = clampRect(r, s.doc.w, s.doc.h); s.setSelection({ kind: 'rect', rect: c }) }
        else s.setSelection(null)
      } else if (s.opts.selMode === 'lasso') {
        const pts = this.draft.lasso
        this.draft = {}
        if (pts && pts.length > 3) s.setSelection({ kind: 'path', pts })
        else s.setSelection(null)
      } else this.endMove()
      return
    }
    if (s.tool === 'crop') this.cropDrag = null
  }

  cancelStroke() {
    const k = this.stroke
    if (k) this.endStroke(k)
    this.stroke = null; this.drawing = false; this.draft = {}; this.cropDrag = null
    if (this.moving) this.endMove()
  }

  /* ---------- fırça / silgi ---------- */
  private activeLayerOrWarn() {
    const l = this.s.active
    if (!l) return null
    if (!l.visible) { this.s.toast('Bu katman gizli; önce göster'); return null }
    return l
  }

  private startPaint(p: Pt, erase: boolean) {
    const s = this.s, l = this.activeLayerOrWarn()
    if (!l || !s.doc) { this.drawing = false; return }
    const lctx = ctx2d(l.canvas)
    const o = s.opts
    const viaStroke = !erase && o.opacity < 1
    let ctx = lctx
    let stroke: HTMLCanvasElement | undefined
    if (viaStroke) {
      stroke = this.getStrokeCanvas(s.doc.w, s.doc.h)
      ctx = ctx2d(stroke)
      s.live = { canvas: stroke, x: 0, y: 0, alpha: o.opacity, layerId: l.id }
    }
    ctx.save()
    s.applyClip(ctx)
    if (erase) { ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = o.opacity }
    const k: Stroke = { kind: 'paint', ctx, last: p, stamp: newStamp(), erase, viaStroke, stroke }
    this.stroke = k
    this.dab(k, p)
    s.markDirty(l)
  }

  private getStrokeCanvas(w: number, h: number) {
    if (!this.strokeCanvas || this.strokeCanvas.width !== w || this.strokeCanvas.height !== h) this.strokeCanvas = makeCanvas(w, h)
    else ctx2d(this.strokeCanvas).clearRect(0, 0, w, h)
    return this.strokeCanvas
  }

  private dab(k: Extract<Stroke, { kind: 'paint' }>, p: Pt) {
    const s = this.s
    const size = s.sizeFor(k.erase ? 'eraser' : 'brush')
    const tip = makeTip(size, s.opts.hardness, k.erase ? '#000000' : s.fg)
    k.ctx.drawImage(tip, p.x - tip.width / 2, p.y - tip.height / 2)
  }

  private paintTo(k: Extract<Stroke, { kind: 'paint' }>, p: Pt) {
    const size = this.s.sizeFor(k.erase ? 'eraser' : 'brush')
    stampSegment(k.last, p, size, k.stamp, (q) => this.dab(k, q))
    k.last = p
    const l = this.s.active
    if (l) this.s.markDirty(l)
  }

  private endStroke(k: Stroke) {
    const s = this.s
    const l = s.active
    if (k.kind === 'mask') {
      s.maskHas = s.maskHas || !s.maskErase
      s.notify()
      return
    }
    k.ctx.restore()
    if (k.kind === 'paint' && k.viaStroke && k.stroke && l) {
      const lc = ctx2d(l.canvas)
      lc.save(); lc.globalAlpha = s.opts.opacity; lc.drawImage(k.stroke, 0, 0); lc.restore()
      s.live = null
    }
    if (l) s.markDirty(l)
    s.commit(k.kind === 'paint' ? (k.erase ? 'Sil' : 'Fırça') : k.kind === 'clone' ? (k.heal ? 'İyileştir' : 'Klonla') : 'Bulanıklaştır')
  }

  /* ---------- klonlama / iyileştirme ---------- */
  private startClone(p: Pt, alt: boolean) {
    const s = this.s, l = this.activeLayerOrWarn()
    if (!l) { this.drawing = false; return }
    if (alt || s.cloneSetting) {
      s.cloneSource = p; s.cloneSetting = false
      this.drawing = false
      s.toast('Kaynak belirlendi; şimdi boyayarak kopyala')
      s.notify()
      return
    }
    if (!s.cloneSource) { this.drawing = false; s.toast('Önce kaynak seç: Alt+tıkla ya da "Kaynak seç" düğmesi'); return }
    const ctx = ctx2d(l.canvas)
    ctx.save(); s.applyClip(ctx)
    const k: Stroke = {
      kind: 'clone', ctx, last: p, stamp: newStamp(), snap: cloneCanvas(l.canvas),
      off: { x: s.cloneSource.x - p.x, y: s.cloneSource.y - p.y }, heal: s.opts.cloneMode === 'heal',
    }
    this.stroke = k
    this.cloneDab(k, p)
    s.markDirty(l)
  }

  private cloneDab(k: Extract<Stroke, { kind: 'clone' }>, p: Pt) {
    const s = this.s
    const d = Math.max(2, Math.round(s.opts.cloneSize))
    const tmp = makeCanvas(d, d)
    const tc = ctx2d(tmp)
    tc.drawImage(k.snap, p.x + k.off.x - d / 2, p.y + k.off.y - d / 2, d, d, 0, 0, d, d)
    if (k.heal && d <= 256) {
      try {
        const src = tc.getImageData(0, 0, d, d)
        const l = s.active!
        const sx = Math.max(0, Math.round(p.x - d / 2)), sy = Math.max(0, Math.round(p.y - d / 2))
        const w = Math.min(d, l.canvas.width - sx), h = Math.min(d, l.canvas.height - sy)
        if (w > 0 && h > 0) {
          const dst = ctx2d(l.canvas).getImageData(sx, sy, w, h)
          const ms = meanColor(src.data), md = meanColor(dst.data)
          const dr = md[0] - ms[0], dg = md[1] - ms[1], db = md[2] - ms[2]
          for (let i = 0; i < src.data.length; i += 4) {
            if (!src.data[i + 3]) continue
            src.data[i] += dr; src.data[i + 1] += dg; src.data[i + 2] += db
          }
          tc.putImageData(src, 0, 0)
        }
      } catch { /* okuma engellenirse düz klon */ }
    }
    tc.globalCompositeOperation = 'destination-in'
    tc.drawImage(makeTip(d, k.heal ? 0.25 : s.opts.hardness, '#000000'), 0, 0)
    k.ctx.save(); k.ctx.globalAlpha = s.opts.opacity
    k.ctx.drawImage(tmp, p.x - d / 2, p.y - d / 2)
    k.ctx.restore()
  }

  private cloneTo(k: Extract<Stroke, { kind: 'clone' }>, p: Pt) {
    stampSegment(k.last, p, this.s.opts.cloneSize * 0.6, k.stamp, (q) => this.cloneDab(k, q))
    k.last = p
    const l = this.s.active; if (l) this.s.markDirty(l)
  }

  /* ---------- yerel bulanıklık ---------- */
  private startBlur(p: Pt) {
    const s = this.s, l = this.activeLayerOrWarn()
    if (!l) { this.drawing = false; return }
    const ctx = ctx2d(l.canvas)
    ctx.save(); s.applyClip(ctx)
    const k: Stroke = { kind: 'blur', ctx, last: p, stamp: newStamp() }
    this.stroke = k
    this.blurDab(k, p)
    s.markDirty(l)
  }

  private blurDab(k: Extract<Stroke, { kind: 'blur' }>, p: Pt) {
    const s = this.s, l = s.active
    if (!l) return
    const d = Math.max(4, Math.round(s.opts.blurSize))
    const x0 = Math.max(0, Math.round(p.x - d / 2)), y0 = Math.max(0, Math.round(p.y - d / 2))
    const w = Math.min(d, l.canvas.width - x0), h = Math.min(d, l.canvas.height - y0)
    if (w < 2 || h < 2) return
    const lc = ctx2d(l.canvas)
    const img = lc.getImageData(x0, y0, w, h)
    boxBlur(img.data, w, h, Math.max(1, Math.round(s.opts.blurStrength / 2)))
    const tmp = makeCanvas(w, h)
    const tc = ctx2d(tmp)
    tc.putImageData(img, 0, 0)
    tc.globalCompositeOperation = 'destination-in'
    tc.drawImage(makeTip(d, 0.4, '#000000'), p.x - d / 2 - x0, p.y - d / 2 - y0)
    k.ctx.drawImage(tmp, x0, y0)
  }

  private blurTo(k: Extract<Stroke, { kind: 'blur' }>, p: Pt) {
    stampSegment(k.last, p, this.s.opts.blurSize * 0.7, k.stamp, (q) => this.blurDab(k, q))
    k.last = p
    const l = this.s.active; if (l) this.s.markDirty(l)
  }

  /* ---------- YZ maskesi çizimi ---------- */
  private startMask(p: Pt) {
    const s = this.s
    s.ensureMask()
    const k: Stroke = { kind: 'mask', last: p, stamp: newStamp() }
    this.stroke = k
    this.maskDab(p)
  }
  private maskDab(p: Pt) {
    const s = this.s
    if (!s.aiMask || !s.maskTint) return
    const size = s.opts.maskSize
    const accent = (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#D2401C').trim()
    const mk = (c: HTMLCanvasElement, color: string) => {
      const x = ctx2d(c)
      x.globalCompositeOperation = s.maskErase ? 'destination-out' : 'source-over'
      const tip = makeTip(size, 0.9, s.maskErase ? '#000000' : color)
      x.drawImage(tip, p.x - tip.width / 2, p.y - tip.height / 2)
      x.globalCompositeOperation = 'source-over'
    }
    mk(s.aiMask, '#FFFFFF'); mk(s.maskTint, accent)
    s.requestRender()
  }
  private maskTo(k: Extract<Stroke, { kind: 'mask' }>, p: Pt) {
    stampSegment(k.last, p, this.s.opts.maskSize, k.stamp, (q) => this.maskDab(q))
    k.last = p
  }

  /* ---------- şekil ---------- */
  private commitShape() {
    const s = this.s, sh = this.draft.shape, l = this.activeLayerOrWarn()
    this.draft = {}
    if (!sh || !l) return
    const o = s.opts
    const x = ctx2d(l.canvas)
    x.save(); s.applyClip(x)
    x.globalAlpha = o.opacity
    x.fillStyle = s.fg; x.strokeStyle = s.fg; x.lineWidth = o.strokeW; x.lineCap = 'round'; x.lineJoin = 'round'
    const r = normRect(sh.a, sh.b)
    x.beginPath()
    if (sh.kind === 'line') { x.moveTo(sh.a.x, sh.a.y); x.lineTo(sh.b.x, sh.b.y); x.stroke() }
    else {
      if (r.w < 2 && r.h < 2) { x.restore(); return }
      if (sh.kind === 'rect') x.rect(r.x, r.y, r.w, r.h)
      else x.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2)
      if (o.shapeFill) x.fill(); else x.stroke()
    }
    x.restore()
    s.markDirty(l); s.commit('Şekil')
  }

  /* ---------- seçim: taşıma ---------- */
  private startSelect(p: Pt) {
    const s = this.s
    this.draft = {}
    if (s.opts.selMode !== 'move') return
    const l = this.activeLayerOrWarn()
    if (!l || !s.doc) { this.drawing = false; return }
    const floating = makeCanvas(s.doc.w, s.doc.h)
    const fx = ctx2d(floating)
    fx.save(); s.applyClip(fx); fx.drawImage(l.canvas, 0, 0); fx.restore()
    const lx = ctx2d(l.canvas)
    lx.save(); s.applyClip(lx); lx.clearRect(0, 0, s.doc.w, s.doc.h); lx.restore()
    s.live = { canvas: floating, x: 0, y: 0, alpha: 1, layerId: l.id }
    this.moving = { start: p, sel0: s.selection }
    s.markDirty(l)
  }

  private endMove() {
    const s = this.s, m = this.moving, live = s.live, l = s.active
    this.moving = null
    if (!m || !live || !l) return
    const ctx = ctx2d(l.canvas)
    ctx.drawImage(live.canvas, live.x, live.y)
    const sel = m.sel0
    if (sel) {
      s.selection = sel.kind === 'rect'
        ? { kind: 'rect', rect: { ...sel.rect, x: sel.rect.x + live.x, y: sel.rect.y + live.y } }
        : { kind: 'path', pts: sel.pts.map((q) => ({ x: q.x + live.x, y: q.y + live.y })) }
    }
    s.live = null
    s.markDirty(l)
    if (live.x || live.y) s.commit('Taşı'); else s.notify()
  }

  /* ---------- kırpma ---------- */
  cropHandleAt(sp: Pt): CropHandle {
    const s = this.s
    if (!s.crop || !s.doc) return 'new'
    const v = s.view, r = s.crop.rect
    const x0 = v.panX + r.x * v.zoom, y0 = v.panY + r.y * v.zoom, x1 = x0 + r.w * v.zoom, y1 = y0 + r.h * v.zoom
    const t = 16
    const nearX0 = Math.abs(sp.x - x0) < t, nearX1 = Math.abs(sp.x - x1) < t, nearY0 = Math.abs(sp.y - y0) < t, nearY1 = Math.abs(sp.y - y1) < t
    const inX = sp.x > x0 - t && sp.x < x1 + t, inY = sp.y > y0 - t && sp.y < y1 + t
    if (nearX0 && nearY0) return 'nw'
    if (nearX1 && nearY0) return 'ne'
    if (nearX0 && nearY1) return 'sw'
    if (nearX1 && nearY1) return 'se'
    if (nearY0 && inX) return 'n'
    if (nearY1 && inX) return 's'
    if (nearX0 && inY) return 'w'
    if (nearX1 && inY) return 'e'
    if (sp.x > x0 && sp.x < x1 && sp.y > y0 && sp.y < y1) return 'move'
    return 'new'
  }

  private startCrop(p: Pt, sp: Pt) {
    const s = this.s
    if (!s.crop) s.resetCrop()
    const handle = this.cropHandleAt(sp)
    this.cropDrag = { handle, start: p, rect: { ...s.crop!.rect } }
  }

  private dragCrop(p: Pt) {
    const s = this.s, d = this.cropDrag!, doc = s.doc!
    const r0 = d.rect
    const ratio = RATIOS[s.opts.cropRatio]
    let rect: Rect
    const dx = p.x - d.start.x, dy = p.y - d.start.y
    if (d.handle === 'move') {
      rect = { ...r0, x: clamp(r0.x + dx, 0, doc.w - r0.w), y: clamp(r0.y + dy, 0, doc.h - r0.h) }
    } else if (d.handle === 'new') {
      let q = { x: clamp(p.x, 0, doc.w), y: clamp(p.y, 0, doc.h) }
      const a = { x: clamp(d.start.x, 0, doc.w), y: clamp(d.start.y, 0, doc.h) }
      if (ratio) q = this.fitRatioIn(a, q, ratio)
      rect = normRect(a, q)
    } else {
      let x0 = r0.x, y0 = r0.y, x1 = r0.x + r0.w, y1 = r0.y + r0.h
      const h = d.handle
      if (h.includes('w')) x0 = clamp(r0.x + dx, 0, x1 - 4)
      if (h.includes('e')) x1 = clamp(r0.x + r0.w + dx, x0 + 4, doc.w)
      if (h.includes('n')) y0 = clamp(r0.y + dy, 0, y1 - 4)
      if (h.includes('s')) y1 = clamp(r0.y + r0.h + dy, y0 + 4, doc.h)
      if (ratio && h.length === 2) {
        const anchor = { x: h.includes('w') ? r0.x + r0.w : r0.x, y: h.includes('n') ? r0.y + r0.h : r0.y }
        const q = this.fitRatioIn(anchor, { x: h.includes('w') ? x0 : x1, y: h.includes('n') ? y0 : y1 }, ratio)
        rect = normRect(anchor, q)
      } else rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
    }
    s.crop = { rect }
    s.requestRender()
  }

  /** Oranı koruyarak belge sınırı içinde kal. */
  private fitRatioIn(anchor: Pt, q: Pt, ratio: number): Pt {
    const doc = this.s.doc!
    let c = constrainRatio(anchor, q, ratio)
    const maxW = c.x > anchor.x ? doc.w - anchor.x : anchor.x
    const maxH = c.y > anchor.y ? doc.h - anchor.y : anchor.y
    let w = Math.abs(c.x - anchor.x), h = Math.abs(c.y - anchor.y)
    if (w > maxW) { w = maxW; h = w / ratio }
    if (h > maxH) { h = maxH; w = h * ratio }
    c = { x: anchor.x + (c.x >= anchor.x ? w : -w), y: anchor.y + (c.y >= anchor.y ? h : -h) }
    return c
  }

  /** Oran değişince kırpma kutusunu uydur. */
  applyRatioToCrop() {
    const s = this.s
    const ratio = RATIOS[s.opts.cropRatio]
    if (!s.crop || !s.doc || !ratio) return
    const r = s.crop.rect
    let w = r.w, h = w / ratio
    if (h > r.h) { h = r.h; w = h * ratio }
    s.crop = { rect: { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h } }
    s.notify()
  }
}
