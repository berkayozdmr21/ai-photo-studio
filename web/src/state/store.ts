import { useSyncExternalStore } from 'react'
import { History } from '../lib/history'
import { cloneCanvas, ctx2d, makeCanvas, scaleCanvas, makeSampleCanvas, loadImageBlob, validateImageFile, maxWorkSide, isMobileLike } from '../lib/image'
import { fitView, zoomAt, clamp, MIN_ZOOM, MAX_ZOOM } from '../lib/geometry'
import type { View, Pt, Rect } from '../lib/geometry'
import { NEUTRAL_ADJUST, isNeutral, floodMask, dilateMask, hexToRgb } from '../lib/pixel'
import type { AdjustParams, FilterName } from '../lib/pixel'
import { runPixelOp, LatestOnly } from '../lib/pixelRunner'
import { createAiClient, DEFAULT_AI_URL } from '../lib/aiClient'
import type { AiClient, JobKind } from '../lib/aiClient'
import type { ToolId } from '../lib/shortcuts'
import {
  blankLayer, compositeLayers, createLayer, layerSignature, nextRev, restoreSnapshot, snapshotComposite, takeSnapshot,
} from './doc'
import type { Blend, Doc, Layer, Snapshot } from './doc'

export type Selection = { kind: 'rect'; rect: Rect } | { kind: 'path'; pts: Pt[] }

export interface Opts {
  brushSize: number; hardness: number; opacity: number
  eraserSize: number; cloneSize: number; blurSize: number; blurStrength: number
  tolerance: number
  selMode: 'rect' | 'lasso' | 'move'
  shapeKind: 'rect' | 'ellipse' | 'line'; shapeFill: boolean; strokeW: number
  fontSize: number; fontFamily: 'sans' | 'serif' | 'mono'; bold: boolean
  cropRatio: 'free' | '1:1' | '4:3' | '16:9' | '3:4' | '9:16'
  cloneMode: 'clone' | 'heal'
  maskSize: number
}

export const DEFAULT_OPTS: Opts = {
  brushSize: 24, hardness: 0.8, opacity: 1,
  eraserSize: 40, cloneSize: 48, blurSize: 48, blurStrength: 6,
  tolerance: 32,
  selMode: 'rect',
  shapeKind: 'rect', shapeFill: true, strokeW: 6,
  fontSize: 64, fontFamily: 'sans', bold: true,
  cropRatio: 'free',
  cloneMode: 'clone',
  maskSize: 48,
}

export interface LiveOverlay { canvas: HTMLCanvasElement; x: number; y: number; alpha: number; layerId: string }
export interface CompareState { kind: 'ai' | 'original'; pos: number; before: HTMLCanvasElement; after: HTMLCanvasElement }

export interface AiState {
  state: 'idle' | 'running' | 'preview' | 'error'
  kind?: JobKind
  label: string
  progress: number
  asama: string
  stage: number
  error?: { baslik: string; mesaj: string; offline: boolean }
  info?: { model: string; yedek: boolean; sure_ms: number; kucultuldu: boolean }
  result?: { canvas: HTMLCanvasElement; kind: JobKind; label: string }
}

export interface ServerState { state: 'unknown' | 'online' | 'offline'; device?: string; url: string }

const URL_KEY = 'atolye.aiUrl'
export function loadAiUrl(): string {
  try { return localStorage.getItem(URL_KEY) || (import.meta.env?.VITE_AI_URL as string | undefined) || DEFAULT_AI_URL } catch { return DEFAULT_AI_URL }
}

const IDLE_AI: AiState = { state: 'idle', label: '', progress: 0, asama: '', stage: 0 }

export class EditorStore {
  doc: Doc | null = null
  history = new History<Snapshot>(30)
  tool: ToolId = 'select'
  fg = '#1B1A17'
  bg = '#FFFFFF'
  opts: Opts = { ...DEFAULT_OPTS }
  view: View = { zoom: 1, panX: 0, panY: 0 }
  viewport = { w: 800, h: 600 }
  selection: Selection | null = null
  crop: { rect: Rect } | null = null
  textDraft: { x: number; y: number; value: string } | null = null
  live: LiveOverlay | null = null
  compare: CompareState | null = null
  adjustParams: AdjustParams = { ...NEUTRAL_ADJUST }
  busy = ''
  toastMsg = ''
  toastAt = 0
  spaceDown = false

  /* Yapay zekâ */
  ai: AiState = { ...IDLE_AI }
  server: ServerState = { state: 'unknown', url: loadAiUrl() }
  aiAbort: AbortController | null = null
  maskMode = false
  maskErase = false
  pickMode = false
  aiMask: HTMLCanvasElement | null = null   // beyaz = işlenecek bölge (alfa)
  maskTint: HTMLCanvasElement | null = null // ekranda gösterilen vurgu rengi
  maskHas = false
  lastAiRun: (() => void) | null = null
  cloneSource: Pt | null = null
  cloneSetting = false

  private version = 0
  private listeners = new Set<() => void>()
  private renderers = new Set<() => void>()
  private rafId = 0
  private adjustSession: { layerId: string; base: ImageData; runner: LatestOnly<AdjustParams> } | null = null
  private pendingAdjustDone: Promise<void> = Promise.resolve()

  /* ---------- abonelik ---------- */
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  getVersion = () => this.version
  notify() { this.version++; this.listeners.forEach((l) => l()); this.requestRender() }
  onRender(fn: () => void) { this.renderers.add(fn); return () => { this.renderers.delete(fn) } }
  requestRender() {
    if (this.rafId || typeof requestAnimationFrame === 'undefined') return
    this.rafId = requestAnimationFrame(() => { this.rafId = 0; this.renderers.forEach((r) => r()) })
  }
  toast(msg: string) { this.toastMsg = msg; this.toastAt = Date.now(); this.notify() }

  /* ---------- erişimciler ---------- */
  get active(): Layer | null { return this.doc?.layers.find((l) => l.id === this.doc!.activeId) ?? null }
  get hasAdjust() { return this.adjustSession !== null }
  get signature() { return this.doc ? layerSignature(this.doc) : '' }
  getMerged(background?: string): HTMLCanvasElement {
    if (!this.doc) throw new Error('Belge yok')
    return compositeLayers(this.doc.layers, this.doc.w, this.doc.h, background)
  }
  sizeFor(tool: ToolId): number {
    const o = this.opts
    return tool === 'eraser' ? o.eraserSize : tool === 'clone' ? o.cloneSize : tool === 'blur' ? o.blurSize : o.brushSize
  }
  setSizeFor(tool: ToolId, v: number) {
    const k = tool === 'eraser' ? 'eraserSize' : tool === 'clone' ? 'cloneSize' : tool === 'blur' ? 'blurSize' : 'brushSize'
    this.opts = { ...this.opts, [k]: clamp(Math.round(v), 1, 400) }
    this.notify()
  }

  /* ---------- belge açma ---------- */
  openCanvas(canvas: HTMLCanvasElement, name: string) {
    this.cancelAiJob()
    this.adjustSession = null
    const layer = createLayer(canvas, 'Fotoğraf')
    this.doc = { name, w: canvas.width, h: canvas.height, layers: [layer], activeId: layer.id }
    this.selection = null; this.crop = null; this.textDraft = null; this.live = null; this.compare = null
    this.clearMask(false)
    this.adjustParams = { ...NEUTRAL_ADJUST }
    this.history.reset(takeSnapshot(this.doc), 'Açıldı')
    this.ai = { ...IDLE_AI }
    this.fit()
    this.notify()
  }

  openBlank(w = 1600, h = 1200) {
    const l = blankLayer(w, h, 'Arka plan', '#FFFFFF')
    this.openCanvas(l.canvas, 'bos-tuval')
  }
  openSample() { this.openCanvas(makeSampleCanvas(), 'ornek-foto') }

  async openFile(file: File): Promise<boolean> {
    const err = validateImageFile(file)
    if (err) { this.toast(err); return false }
    try {
      this.busy = 'Fotoğraf yükleniyor…'; this.notify()
      const r = await loadImageBlob(file, maxWorkSide())
      this.busy = ''
      this.openCanvas(r.canvas, file.name || 'foto')
      if (r.scaled) this.toast(`Büyük görsel ${r.canvas.width}×${r.canvas.height} px'e küçültüldü (hızlı düzenleme için).`)
      return true
    } catch (e) {
      this.busy = ''
      this.toast(e instanceof Error ? e.message : 'Görsel açılamadı')
      return false
    }
  }

  async addFileAsLayer(blob: Blob, name: string) {
    if (!this.doc) return
    const err = validateImageFile({ type: blob.type || 'image/png', size: blob.size })
    if (err) { this.toast(err); return }
    try {
      const r = await loadImageBlob(blob, maxWorkSide())
      this.addCanvasAsLayer(r.canvas, name.replace(/\.[a-z0-9]+$/i, '') || 'Eklenen görsel')
    } catch (e) { this.toast(e instanceof Error ? e.message : 'Görsel eklenemedi') }
  }

  /** Verilen tuvali belgeye sığdırıp yeni katman olarak ekler. */
  addCanvasAsLayer(src: HTMLCanvasElement, name: string) {
    const doc = this.doc
    if (!doc) return
    const l = blankLayer(doc.w, doc.h, name)
    const s = Math.min(doc.w / src.width, doc.h / src.height, 1)
    const w = Math.round(src.width * s), h = Math.round(src.height * s)
    const x = ctx2d(l.canvas)
    x.imageSmoothingQuality = 'high'
    x.drawImage(src, Math.round((doc.w - w) / 2), Math.round((doc.h - h) / 2), w, h)
    this.insertLayer(l, `Katman ekle: ${name}`)
  }

  private insertLayer(l: Layer, label: string) {
    const doc = this.doc!
    const idx = doc.layers.findIndex((x) => x.id === doc.activeId)
    doc.layers.splice(idx + 1, 0, l)
    doc.activeId = l.id
    this.commit(label)
  }

  /* ---------- geçmiş ---------- */
  commit(label: string) {
    if (!this.doc) return
    this.history.push(takeSnapshot(this.doc, this.history.current?.state), label)
    this.notify()
  }

  markDirty(l: Layer) { l.rev = nextRev(); this.requestRender() }

  private restore(entry: { state: Snapshot } | undefined, msg: string) {
    if (!entry || !this.doc) return
    const old = this.doc
    this.doc = restoreSnapshot(entry.state)
    this.selection = null; this.crop = null; this.textDraft = null; this.live = null
    if (old.w !== this.doc.w || old.h !== this.doc.h) this.fit()
    this.toast(msg)
  }
  async undo() {
    await this.flushAdjust(true)
    if (this.compare?.kind === 'ai') return
    const label = this.history.undoLabel
    this.restore(this.history.undo(), `Geri alındı${label ? ': ' + label : ''}`)
  }
  async redo() {
    await this.flushAdjust(true)
    const label = this.history.redoLabel
    this.restore(this.history.redo(), `İleri alındı${label ? ': ' + label : ''}`)
  }
  async jumpTo(i: number) {
    await this.flushAdjust(true)
    this.restore(this.history.jump(i), 'Geçmişe dönüldü')
  }

  /* ---------- katmanlar ---------- */
  setActive(id: string) {
    if (!this.doc || this.doc.activeId === id) return
    void this.flushAdjust(false).then(() => { this.doc!.activeId = id; this.notify() })
  }
  addLayer() {
    if (!this.doc) return
    this.insertLayer(blankLayer(this.doc.w, this.doc.h, `Katman ${this.doc.layers.length + 1}`), 'Yeni katman')
  }
  deleteLayer(id: string) {
    const doc = this.doc
    if (!doc) return
    if (doc.layers.length <= 1) { this.toast('Son katman silinemez'); return }
    const i = doc.layers.findIndex((l) => l.id === id)
    if (i < 0) return
    doc.layers.splice(i, 1)
    if (doc.activeId === id) doc.activeId = doc.layers[Math.min(i, doc.layers.length - 1)].id
    this.commit('Katmanı sil')
  }
  duplicateLayer() {
    const l = this.active
    if (!l || !this.doc) return
    const copy = createLayer(cloneCanvas(l.canvas), l.name + ' kopyası')
    copy.opacity = l.opacity; copy.blend = l.blend
    this.insertLayer(copy, 'Katmanı çoğalt')
  }
  moveLayer(id: string, dir: 1 | -1) {
    const doc = this.doc
    if (!doc) return
    const i = doc.layers.findIndex((l) => l.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= doc.layers.length) return
    ;[doc.layers[i], doc.layers[j]] = [doc.layers[j], doc.layers[i]]
    this.commit('Katman sırası')
  }
  toggleVisible(id: string) {
    const l = this.doc?.layers.find((x) => x.id === id)
    if (!l) return
    l.visible = !l.visible
    this.commit(l.visible ? 'Katmanı göster' : 'Katmanı gizle')
  }
  renameLayer(id: string, name: string) {
    const l = this.doc?.layers.find((x) => x.id === id)
    if (!l || !name.trim() || l.name === name.trim()) return
    l.name = name.trim().slice(0, 40)
    this.commit('Katmanı yeniden adlandır')
  }
  /** Canlı değişim (kaydırıcı sürüklenirken) — geçmişe yazmaz. */
  setLayerLive(id: string, patch: Partial<Pick<Layer, 'opacity' | 'blend'>>) {
    const l = this.doc?.layers.find((x) => x.id === id)
    if (!l) return
    Object.assign(l, patch)
    this.notify()
  }
  commitLayerProps(label: string) { this.commit(label) }
  mergeDown() {
    const doc = this.doc
    if (!doc) return
    const i = doc.layers.findIndex((l) => l.id === doc.activeId)
    if (i <= 0) { this.toast('Birleştirilecek alt katman yok'); return }
    const top = doc.layers[i], below = doc.layers[i - 1]
    const x = ctx2d(below.canvas)
    x.save(); x.globalAlpha = top.visible ? top.opacity : 0; x.globalCompositeOperation = top.blend
    x.drawImage(top.canvas, 0, 0); x.restore()
    this.markDirty(below)
    doc.layers.splice(i, 1)
    doc.activeId = below.id
    this.commit('Aşağıyla birleştir')
  }

  /* ---------- seçim ---------- */
  setSelection(s: Selection | null) { this.selection = s; this.notify() }
  selectAll() { if (this.doc) this.setSelection({ kind: 'rect', rect: { x: 0, y: 0, w: this.doc.w, h: this.doc.h } }) }
  deselect() { if (this.selection) this.setSelection(null) }
  applyClip(x: CanvasRenderingContext2D) {
    const s = this.selection
    if (!s) return
    x.beginPath()
    if (s.kind === 'rect') x.rect(s.rect.x, s.rect.y, s.rect.w, s.rect.h)
    else { s.pts.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.closePath() }
    x.clip()
  }
  selectionMask(): Uint8Array | null {
    if (!this.doc || !this.selection) return null
    const { w, h } = this.doc
    const c = makeCanvas(w, h); const x = ctx2d(c)
    x.fillStyle = '#fff'; this.applyClip(x); x.fillRect(0, 0, w, h)
    const d = x.getImageData(0, 0, w, h).data
    const m = new Uint8Array(w * h)
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0
    return m
  }
  clearSelectionPixels() {
    const l = this.active
    if (!l || !this.selection) return
    const x = ctx2d(l.canvas)
    x.save(); this.applyClip(x); x.clearRect(0, 0, l.canvas.width, l.canvas.height); x.restore()
    this.markDirty(l); this.commit('Seçimi sil')
  }
  selectionToLayer(cut: boolean) {
    const l = this.active, doc = this.doc
    if (!l || !doc || !this.selection) return
    const n = blankLayer(doc.w, doc.h, 'Seçim')
    const nx = ctx2d(n.canvas)
    nx.save(); this.applyClip(nx); nx.drawImage(l.canvas, 0, 0); nx.restore()
    if (cut) {
      const x = ctx2d(l.canvas); x.save(); this.applyClip(x); x.clearRect(0, 0, doc.w, doc.h); x.restore(); this.markDirty(l)
    }
    this.insertLayer(n, cut ? 'Seçimi kes' : 'Seçimi katmana kopyala')
  }

  /* ---------- dolgu / damlalık ---------- */
  fillAt(px: number, py: number) {
    const l = this.active, doc = this.doc
    if (!l || !doc) return
    const x = ctx2d(l.canvas)
    const img = x.getImageData(0, 0, doc.w, doc.h)
    let mask = floodMask(img.data, doc.w, doc.h, px, py, this.opts.tolerance)
    mask = dilateMask(mask, doc.w, doc.h, 1)
    const sel = this.selectionMask()
    const [r, g, b] = hexToRgb(this.fg)
    const o = this.opts.opacity
    const d = img.data
    let n = 0
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || (sel && !sel[i])) continue
      const j = i * 4
      d[j] = d[j] + (r - d[j]) * o; d[j + 1] = d[j + 1] + (g - d[j + 1]) * o; d[j + 2] = d[j + 2] + (b - d[j + 2]) * o
      d[j + 3] = d[j + 3] + (255 - d[j + 3]) * o
      n++
    }
    if (!n) return
    x.putImageData(img, 0, 0)
    this.markDirty(l); this.commit('Doldur')
  }
  pickColor(px: number, py: number): string | null {
    if (!this.doc) return null
    const m = this.getMerged()
    const x = Math.floor(px), y = Math.floor(py)
    if (x < 0 || y < 0 || x >= m.width || y >= m.height) return null
    const d = ctx2d(m).getImageData(x, y, 1, 1).data
    return '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()
  }
  setFg(c: string) { this.fg = c; this.notify() }
  swapColors() { [this.fg, this.bg] = [this.bg, this.fg]; this.notify() }
  defaultColors() { this.fg = '#1B1A17'; this.bg = '#FFFFFF'; this.notify() }

  /* ---------- ayarlar / filtreler ---------- */
  setAdjust(p: AdjustParams) {
    this.adjustParams = p
    const l = this.active, doc = this.doc
    if (!l || !doc) return
    if (!this.adjustSession || this.adjustSession.layerId !== l.id) {
      if (isNeutral(p)) { this.notify(); return }
      const base = ctx2d(l.canvas).getImageData(0, 0, doc.w, doc.h)
      const runner = new LatestOnly<AdjustParams>(async (params) => {
        const s = this.adjustSession
        if (!s) return
        const out = await runPixelOp({ type: 'adjust', params }, s.base)
        if (this.adjustSession !== s) return
        this.blit(l, s.base, out)
      })
      this.adjustSession = { layerId: l.id, base, runner }
    }
    const s = this.adjustSession
    this.pendingAdjustDone = new Promise<void>((resolve) => {
      s.runner.push(p)
      const wait = () => (s.runner.isBusy ? setTimeout(wait, 16) : resolve())
      setTimeout(wait, 0)
    })
    this.notify()
  }

  /** Sonucu katmana yazar; seçim varsa yalnızca seçimin içine. */
  private blit(l: Layer, base: ImageData, out: ImageData) {
    const x = ctx2d(l.canvas)
    if (!this.selection) {
      x.putImageData(out, 0, 0)
    } else {
      x.putImageData(base, 0, 0)
      const tmp = makeCanvas(out.width, out.height)
      ctx2d(tmp).putImageData(out, 0, 0)
      x.save(); this.applyClip(x); x.drawImage(tmp, 0, 0); x.restore()
    }
    this.markDirty(l)
  }

  /** Bekleyen ayar oturumunu bitirir. keep=true → geçmişe yaz; false → yine yaz (katman değişmeden önce). */
  async flushAdjust(keep = true) {
    const s = this.adjustSession
    if (!s) return
    await this.pendingAdjustDone
    this.adjustSession = null
    const was = this.adjustParams
    this.adjustParams = { ...NEUTRAL_ADJUST }
    if (keep && !isNeutral(was)) this.commit('Ayarlar')
    else this.notify()
  }

  /* ---------- araç seçimi + metin ---------- */
  setTool(t: ToolId) {
    if (t === this.tool) return
    void this.flushAdjust(true)
    if (this.textDraft) this.commitText()
    this.tool = t
    this.pickMode = false
    this.cloneSetting = false
    if (t === 'crop') this.resetCrop(); else this.crop = null
    this.notify()
  }

  commitText() {
    const d = this.textDraft, doc = this.doc
    this.textDraft = null
    if (!d || !doc || !d.value.trim()) { this.notify(); return }
    const o = this.opts
    const family = o.fontFamily === 'serif' ? 'Georgia, "Iowan Old Style", serif' : o.fontFamily === 'mono' ? 'Consolas, "Cascadia Mono", monospace' : '"Segoe UI", system-ui, sans-serif'
    const l = blankLayer(doc.w, doc.h, `Metin: ${d.value.trim().slice(0, 18)}`)
    const x = ctx2d(l.canvas)
    x.font = `${o.bold ? '700 ' : ''}${o.fontSize}px ${family}`
    x.fillStyle = this.fg
    x.globalAlpha = o.opacity
    x.textBaseline = 'top'
    d.value.split('\n').forEach((line, i) => x.fillText(line, d.x, d.y + i * o.fontSize * 1.2))
    this.insertLayer(l, 'Metin ekle')
  }
  async resetAdjust() {
    const s = this.adjustSession
    if (s) {
      await this.pendingAdjustDone
      const l = this.doc?.layers.find((x) => x.id === s.layerId)
      if (l) { ctx2d(l.canvas).putImageData(s.base, 0, 0); this.markDirty(l) }
      this.adjustSession = null
    }
    this.adjustParams = { ...NEUTRAL_ADJUST }
    this.notify()
  }

  async applyFilter(name: FilterName, label: string) {
    await this.flushAdjust(true)
    const l = this.active, doc = this.doc
    if (!l || !doc || name === 'orijinal') return
    this.busy = `${label} uygulanıyor…`; this.notify()
    try {
      const base = ctx2d(l.canvas).getImageData(0, 0, doc.w, doc.h)
      const out = await runPixelOp({ type: 'filter', name }, base)
      this.blit(l, base, out)
      this.busy = ''
      this.commit(`Filtre: ${label}`)
    } catch (e) {
      this.busy = ''
      this.toast('Filtre uygulanamadı')
    }
  }

  /* ---------- kırpma / döndürme / çevirme ---------- */
  private rebuildAll(w: number, h: number, draw: (x: CanvasRenderingContext2D, src: HTMLCanvasElement) => void, label: string) {
    const doc = this.doc!
    for (const l of doc.layers) {
      const c = makeCanvas(w, h)
      const x = ctx2d(c)
      x.imageSmoothingQuality = 'high'
      draw(x, l.canvas)
      l.canvas = c; l.rev = nextRev()
    }
    doc.w = w; doc.h = h
    this.selection = null; this.crop = null; this.clearMask(false)
    this.fit()
    this.commit(label)
  }
  async transform(kind: 'rotL' | 'rotR' | 'flipH' | 'flipV') {
    await this.flushAdjust(true)
    const doc = this.doc
    if (!doc) return
    const { w, h } = doc
    if (kind === 'flipH') this.rebuildAll(w, h, (x, s) => { x.translate(w, 0); x.scale(-1, 1); x.drawImage(s, 0, 0) }, 'Yatay çevir')
    else if (kind === 'flipV') this.rebuildAll(w, h, (x, s) => { x.translate(0, h); x.scale(1, -1); x.drawImage(s, 0, 0) }, 'Dikey çevir')
    else if (kind === 'rotR') this.rebuildAll(h, w, (x, s) => { x.translate(h, 0); x.rotate(Math.PI / 2); x.drawImage(s, 0, 0) }, 'Sağa döndür')
    else this.rebuildAll(h, w, (x, s) => { x.translate(0, w); x.rotate(-Math.PI / 2); x.drawImage(s, 0, 0) }, 'Sola döndür')
  }
  async rotateFree(deg: number) {
    await this.flushAdjust(true)
    const doc = this.doc
    if (!doc || !deg) return
    const { w, h } = doc
    this.rebuildAll(w, h, (x, s) => { x.translate(w / 2, h / 2); x.rotate((deg * Math.PI) / 180); x.drawImage(s, -w / 2, -h / 2) }, `Döndür ${deg}°`)
  }
  async cropTo(r: Rect) {
    await this.flushAdjust(true)
    const doc = this.doc
    if (!doc) return
    const x0 = Math.max(0, Math.round(r.x)), y0 = Math.max(0, Math.round(r.y))
    const w = Math.min(doc.w - x0, Math.round(r.w)), h = Math.min(doc.h - y0, Math.round(r.h))
    if (w < 2 || h < 2) { this.toast('Kırpma alanı çok küçük'); return }
    this.rebuildAll(w, h, (x, s) => x.drawImage(s, -x0, -y0), `Kırp ${w}×${h}`)
  }
  async resizeDoc(w: number, h: number, label = 'Yeniden boyutlandır') {
    await this.flushAdjust(true)
    this.rebuildAll(w, h, (x, s) => x.drawImage(s, 0, 0, w, h), label)
  }
  resetCrop() { if (this.doc) { this.crop = { rect: { x: 0, y: 0, w: this.doc.w, h: this.doc.h } }; this.notify() } }

  /* ---------- görünüm ---------- */
  setViewport(w: number, h: number) {
    const first = this.viewport.w === w && this.viewport.h === h
    this.viewport = { w, h }
    if (!first && this.doc && this.view.zoom === 1 && this.view.panX === 0) this.fit()
    this.requestRender()
  }
  fit() {
    if (!this.doc) return
    this.view = fitView(this.doc.w, this.doc.h, this.viewport.w, this.viewport.h, isMobileLike() ? 8 : 28)
    this.notify()
  }
  zoomBy(factor: number, cx = this.viewport.w / 2, cy = this.viewport.h / 2) { this.view = zoomAt(this.view, factor, cx, cy); this.notify() }
  zoomTo100() {
    this.view = zoomAt(this.view, 1 / this.view.zoom, this.viewport.w / 2, this.viewport.h / 2); this.notify()
  }
  setView(v: View) { this.view = { zoom: clamp(v.zoom, MIN_ZOOM, MAX_ZOOM), panX: v.panX, panY: v.panY }; this.requestRender() }

  /* ---------- karşılaştır ---------- */
  toggleCompareOriginal() {
    if (this.compare) { this.compare = null; this.notify(); return }
    const first = this.history.first?.state
    if (!first || !this.doc) return
    if (this.history.length < 2) { this.toast('Henüz karşılaştırılacak bir değişiklik yok'); return }
    const before = snapshotComposite(first)
    const after = this.getMerged()
    this.compare = { kind: 'original', pos: 0.5, before, after }
    this.notify()
  }
  setComparePos(p: number) { if (this.compare) { this.compare.pos = clamp(p, 0, 1); this.requestRender() } }

  /* ---------- YZ maskesi ---------- */
  ensureMask() {
    const doc = this.doc
    if (!doc) return
    if (!this.aiMask || this.aiMask.width !== doc.w || this.aiMask.height !== doc.h) {
      this.aiMask = makeCanvas(doc.w, doc.h); this.maskTint = makeCanvas(doc.w, doc.h); this.maskHas = false
    }
  }
  clearMask(notify = true) {
    this.aiMask = null; this.maskTint = null; this.maskHas = false
    if (notify) this.notify()
  }
  setMaskFromGray(gray: HTMLCanvasElement) {
    const doc = this.doc
    if (!doc) return
    this.aiMask = makeCanvas(doc.w, doc.h); this.maskTint = makeCanvas(doc.w, doc.h)
    const tmp = scaleCanvas(gray, doc.w, doc.h)
    const x = ctx2d(tmp)
    const img = x.getImageData(0, 0, doc.w, doc.h)
    const d = img.data
    let any = false
    for (let i = 0; i < d.length; i += 4) {
      const v = d[i] > 127 ? 255 : 0
      if (v) any = true
      d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = v
    }
    x.putImageData(img, 0, 0)
    ctx2d(this.aiMask).drawImage(tmp, 0, 0)
    const t = ctx2d(this.maskTint)
    t.drawImage(tmp, 0, 0); t.globalCompositeOperation = 'source-in'
    t.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#D2401C'
    t.fillRect(0, 0, doc.w, doc.h)
    this.maskHas = any
    this.notify()
  }

  /* ---------- sunucu ---------- */
  client(): AiClient { return createAiClient(this.server.url) }
  setServerUrl(u: string) {
    this.server = { state: 'unknown', url: u.trim() || DEFAULT_AI_URL }
    try { localStorage.setItem(URL_KEY, this.server.url) } catch { /* özel mod */ }
    this.notify()
  }
  async checkServer() {
    try {
      const ctrl = new AbortController()
      const t = setTimeout(() => ctrl.abort(), 3500)
      const h = await this.client().health(ctrl.signal)
      clearTimeout(t)
      this.server = { ...this.server, state: 'online', device: h.cihaz }
    } catch {
      this.server = { ...this.server, state: 'offline', device: undefined }
    }
    this.notify()
  }
  cancelAiJob() {
    this.aiAbort?.abort(); this.aiAbort = null
    if (this.ai.state === 'running') this.ai = { ...IDLE_AI }
  }
  resetAi() { this.ai = { ...IDLE_AI }; this.compare = null; this.notify() }

  /** YZ sonucunu yeni katman olarak uygular (yükseltmede belge büyütülür). */
  applyAiResult() {
    const r = this.ai.result, doc = this.doc
    if (!r || !doc) return
    if (r.kind === 'yukselt' && (r.canvas.width !== doc.w || r.canvas.height !== doc.h)) {
      const { width: w, height: h } = r.canvas
      for (const l of doc.layers) { l.canvas = scaleCanvas(l.canvas, w, h); l.rev = nextRev() }
      doc.w = w; doc.h = h
      this.selection = null; this.clearMask(false)
      const n = createLayer(r.canvas, r.label)
      doc.layers.push(n); doc.activeId = n.id
      this.compare = null; this.ai = { ...IDLE_AI }
      this.fit(); this.commit(`YZ: ${r.label}`)
      return
    }
    const n = createLayer(r.canvas, r.label)
    doc.layers.push(n); doc.activeId = n.id
    this.compare = null; this.ai = { ...IDLE_AI }; this.clearMask(false)
    this.commit(`YZ: ${r.label}`)
  }
  discardAiResult() { this.compare = null; this.ai = { ...IDLE_AI }; this.notify() }

  setBlend(id: string, b: Blend) { this.setLayerLive(id, { blend: b }); this.commit('Karışım kipi') }
}

export const store = new EditorStore()

export function useStore(): EditorStore {
  useSyncExternalStore(store.subscribe, store.getVersion)
  return store
}
