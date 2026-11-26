import type { EditorStore } from './store'
import type { Controller } from './controller'
import { RATIOS } from './controller'
import { makeCanvas, ctx2d } from '../lib/image'

interface Palette { ink: string; bg: string; accent: string; checkA: string; checkB: string; key: string }
let palette: Palette | null = null
let checker: CanvasPattern | null = null

function readPalette(): Palette {
  const root = document.documentElement
  const key = (root.dataset.theme ?? '') + (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'd' : 'l')
  if (palette && palette.key === key) return palette
  const cs = getComputedStyle(root)
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d
  palette = { ink: v('--ink', '#1B1A17'), bg: v('--bg', '#F4EFE6'), accent: v('--accent', '#D2401C'), checkA: v('--surface', '#FBF8F2'), checkB: v('--surface-2', '#EDE6D8'), key }
  checker = null
  return palette
}

function getChecker(ctx: CanvasRenderingContext2D, p: Palette): CanvasPattern | null {
  if (checker) return checker
  const c = makeCanvas(16, 16)
  const x = ctx2d(c)
  x.fillStyle = p.checkA; x.fillRect(0, 0, 16, 16)
  x.fillStyle = p.checkB; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8)
  checker = ctx.createPattern(c, 'repeat')
  return checker
}

export function drawScene(canvas: HTMLCanvasElement, s: EditorStore, ctl: Controller, dpr: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const W = canvas.width / dpr, H = canvas.height / dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)
  const doc = s.doc
  if (!doc) return
  const pal = readPalette()
  const v = s.view
  const px = v.panX, py = v.panY, pw = doc.w * v.zoom, ph = doc.h * v.zoom

  // sert gölge + zemin deseni + çerçeve
  ctx.fillStyle = pal.ink
  ctx.fillRect(px + 5, py + 5, pw, ph)
  const pat = getChecker(ctx, pal)
  ctx.fillStyle = pat ?? pal.checkA
  ctx.fillRect(px, py, pw, ph)

  ctx.save()
  ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip()
  ctx.translate(px, py); ctx.scale(v.zoom, v.zoom)
  ctx.imageSmoothingEnabled = v.zoom < 3
  ctx.imageSmoothingQuality = 'high'

  const cmp = s.compare
  if (cmp) {
    ctx.drawImage(cmp.before, 0, 0, doc.w, doc.h)
    ctx.save()
    ctx.beginPath(); ctx.rect(doc.w * cmp.pos, 0, doc.w, doc.h); ctx.clip()
    ctx.drawImage(cmp.after, 0, 0, doc.w, doc.h)
    ctx.restore()
  } else {
    for (const l of doc.layers) {
      if (!l.visible) continue
      ctx.globalAlpha = l.opacity
      ctx.globalCompositeOperation = l.blend
      ctx.drawImage(l.canvas, 0, 0)
      if (s.live && s.live.layerId === l.id) {
        ctx.globalAlpha = l.opacity * s.live.alpha
        ctx.drawImage(s.live.canvas, s.live.x, s.live.y)
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
    if (s.maskTint && (s.maskMode || s.maskHas)) { ctx.globalAlpha = 0.55; ctx.drawImage(s.maskTint, 0, 0); ctx.globalAlpha = 1 }
  }
  ctx.restore()
  ctx.strokeStyle = pal.ink; ctx.lineWidth = 1.5
  ctx.strokeRect(px - 0.75, py - 0.75, pw + 1.5, ph + 1.5)

  const toS = (x: number, y: number) => ({ x: px + x * v.zoom, y: py + y * v.zoom })

  if (cmp) drawDivider(ctx, s, pal, px, py, pw, ph, cmp.pos)

  // seçim
  const strokeSel = () => {
    ctx.save(); ctx.lineWidth = 1.5; ctx.setLineDash([]); ctx.strokeStyle = '#fff'; ctx.stroke()
    ctx.lineDashOffset = 0; ctx.setLineDash([6, 6]); ctx.strokeStyle = '#000'; ctx.stroke(); ctx.restore()
  }
  const drawRect = (r: { x: number; y: number; w: number; h: number }) => {
    const a = toS(r.x, r.y)
    ctx.beginPath(); ctx.rect(a.x, a.y, r.w * v.zoom, r.h * v.zoom); strokeSel()
  }
  const drawPath = (pts: { x: number; y: number }[], close: boolean) => {
    ctx.beginPath()
    pts.forEach((p, i) => { const q = toS(p.x, p.y); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y) })
    if (close) ctx.closePath()
    strokeSel()
  }
  if (s.selection && !cmp) {
    const sel = s.selection
    const dx = s.live ? s.live.x : 0, dy = s.live ? s.live.y : 0
    if (sel.kind === 'rect') drawRect({ ...sel.rect, x: sel.rect.x + dx, y: sel.rect.y + dy })
    else drawPath(sel.pts.map((p) => ({ x: p.x + dx, y: p.y + dy })), true)
  }
  if (ctl.draft.rect) drawRect(ctl.draft.rect)
  if (ctl.draft.lasso && ctl.draft.lasso.length > 1) drawPath(ctl.draft.lasso, false)

  // şekil önizlemesi
  const sh = ctl.draft.shape
  if (sh) {
    ctx.save()
    ctx.strokeStyle = s.fg; ctx.fillStyle = s.fg; ctx.lineWidth = Math.max(1, s.opts.strokeW * v.zoom); ctx.globalAlpha = s.opts.opacity
    ctx.lineCap = 'round'
    const a = toS(sh.a.x, sh.a.y), b = toS(sh.b.x, sh.b.y)
    ctx.beginPath()
    if (sh.kind === 'line') { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke() }
    else {
      const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y)
      if (sh.kind === 'rect') ctx.rect(x, y, w, h); else ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
      if (s.opts.shapeFill) ctx.fill(); else ctx.stroke()
    }
    ctx.restore()
  }

  // kırpma
  if (s.crop && s.tool === 'crop') drawCrop(ctx, s, pal, px, py, pw, ph, toS)

  // klonlama kaynağı
  if (s.tool === 'clone' && s.cloneSource) {
    const c = toS(s.cloneSource.x, s.cloneSource.y)
    ctx.save(); ctx.strokeStyle = pal.accent; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(c.x - 10, c.y); ctx.lineTo(c.x + 10, c.y); ctx.moveTo(c.x, c.y - 10); ctx.lineTo(c.x, c.y + 10); ctx.stroke(); ctx.restore()
  }

  // fırça imleci (yalnızca fare)
  if (ctl.hover && !cmp) {
    const sz = s.maskMode ? s.opts.maskSize : ['brush', 'eraser', 'clone', 'blur'].includes(s.tool) ? s.sizeFor(s.tool) : 0
    if (sz > 0) {
      ctx.save()
      const r = Math.max(2, (sz / 2) * v.zoom)
      ctx.beginPath(); ctx.arc(ctl.hover.x, ctl.hover.y, r, 0, Math.PI * 2)
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke()
      ctx.lineWidth = 1; ctx.strokeStyle = '#000'; ctx.stroke()
      ctx.restore()
    }
  }
}

function drawDivider(ctx: CanvasRenderingContext2D, s: EditorStore, pal: Palette, px: number, py: number, pw: number, ph: number, pos: number) {
  const x = px + pw * pos
  ctx.save()
  ctx.fillStyle = pal.accent
  ctx.fillRect(x - 1.5, py, 3, ph)
  const cy = py + ph / 2
  ctx.beginPath(); ctx.arc(x, cy, 14, 0, Math.PI * 2); ctx.fill()
  ctx.lineWidth = 2; ctx.strokeStyle = pal.bg; ctx.stroke()
  ctx.fillStyle = '#fff'; ctx.font = '700 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText('↔', x, cy)
  const tag = (t: string, tx: number, align: CanvasTextAlign) => {
    ctx.font = '700 11px ui-monospace, Consolas, monospace'
    const w = ctx.measureText(t).width + 16
    const bx = align === 'left' ? tx : tx - w
    ctx.fillStyle = pal.ink; ctx.fillRect(bx, py + 8, w, 20)
    ctx.fillStyle = pal.bg; ctx.textAlign = 'left'; ctx.fillText(t, bx + 8, py + 18)
  }
  tag('ÖNCE', px + 8, 'left'); tag('SONRA', px + pw - 8, 'right')
  ctx.restore()
}

function drawCrop(ctx: CanvasRenderingContext2D, s: EditorStore, pal: Palette, px: number, py: number, pw: number, ph: number, toS: (x: number, y: number) => { x: number; y: number }) {
  const r = s.crop!.rect, z = s.view.zoom
  const a = toS(r.x, r.y), w = r.w * z, h = r.h * z
  ctx.save()
  ctx.fillStyle = 'rgba(20,18,15,.55)'
  ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.rect(a.x, a.y, w, h)
  ctx.fill('evenodd')
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(a.x, a.y, w, h)
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.45)'
  ctx.beginPath()
  for (let i = 1; i < 3; i++) { ctx.moveTo(a.x + (w * i) / 3, a.y); ctx.lineTo(a.x + (w * i) / 3, a.y + h); ctx.moveTo(a.x, a.y + (h * i) / 3); ctx.lineTo(a.x + w, a.y + (h * i) / 3) }
  ctx.stroke()
  ctx.fillStyle = pal.accent; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2
  const hs = 8
  for (const [hx, hy] of [[a.x, a.y], [a.x + w, a.y], [a.x, a.y + h], [a.x + w, a.y + h], [a.x + w / 2, a.y], [a.x + w / 2, a.y + h], [a.x, a.y + h / 2], [a.x + w, a.y + h / 2]]) {
    ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs); ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs)
  }
  ctx.font = '700 11px ui-monospace, Consolas, monospace'
  const label = `${Math.round(r.w)}×${Math.round(r.h)}`
  const tw = ctx.measureText(label).width + 12
  ctx.fillStyle = pal.ink; ctx.fillRect(a.x, Math.max(py, a.y - 22), tw, 18)
  ctx.fillStyle = pal.bg; ctx.textBaseline = 'middle'; ctx.fillText(label, a.x + 6, Math.max(py, a.y - 22) + 9)
  void RATIOS
  ctx.restore()
}
