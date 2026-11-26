import { fitSize } from './geometry'

export const MAX_LOCAL_BYTES = 25 * 1024 * 1024
export const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/*'

export function isMobileLike(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(max-width: 860px)').matches || window.matchMedia('(pointer: coarse)').matches
}

/** Çalışma çözünürlüğü sınırı: mobilde 2048, masaüstünde 4096 (uzun kenar). */
export function maxWorkSide(): number { return isMobileLike() ? 2048 : 4096 }

export function validateImageFile(file: { type: string; size: number; name?: string }): string | null {
  if (!file.type.startsWith('image/')) return 'Bu bir görsel dosyası değil. JPG, PNG veya WebP seç.'
  if (file.size > MAX_LOCAL_BYTES) return 'Dosya çok büyük (en çok 25 MB).'
  if (file.size === 0) return 'Dosya boş.'
  return null
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h))
  return c
}

export function ctx2d(c: HTMLCanvasElement, opts?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
  const x = c.getContext('2d', opts)
  if (!x) throw new Error('Tuval başlatılamadı')
  return x
}

async function decode(src: Blob): Promise<{ source: CanvasImageSource; w: number; h: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(src, { imageOrientation: 'from-image' } as ImageBitmapOptions)
      return { source: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() }
    } catch { /* aşağıdaki yedek yola düş */ }
  }
  const url = URL.createObjectURL(src)
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('Görsel çözülemedi')); img.src = url })
    return { source: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}

/** Dosyayı (veya Blob'u) tuvale yükler; büyükse ölçekler (çok adımlı küçültme ile kalite korunur). */
export async function loadImageBlob(blob: Blob, maxSide = maxWorkSide()): Promise<{ canvas: HTMLCanvasElement; scaled: boolean; origW: number; origH: number }> {
  const d = await decode(blob)
  try {
    const t = fitSize(d.w, d.h, maxSide)
    const canvas = makeCanvas(t.w, t.h)
    const c = ctx2d(canvas)
    c.imageSmoothingQuality = 'high'
    c.drawImage(d.source, 0, 0, t.w, t.h)
    return { canvas, scaled: t.scale < 1, origW: d.w, origH: d.h }
  } finally {
    d.close()
  }
}

export function canvasFromBlobSized(blob: Blob, w: number, h: number): Promise<HTMLCanvasElement> {
  return decode(blob).then((d) => {
    const canvas = makeCanvas(w, h)
    const c = ctx2d(canvas)
    c.imageSmoothingQuality = 'high'
    c.drawImage(d.source, 0, 0, canvas.width, canvas.height)
    d.close()
    return canvas
  })
}

export function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(src.width, src.height)
  ctx2d(c).drawImage(src, 0, 0)
  return c
}

export function scaleCanvas(src: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const c = makeCanvas(w, h)
  const x = ctx2d(c)
  x.imageSmoothingQuality = 'high'
  x.drawImage(src, 0, 0, c.width, c.height)
  return c
}

/** Üst üste bindirilmiş basit demo manzarası ("direği sil" denemesi için direk içerir). */
export function makeSampleCanvas(w = 1600, h = 1200): HTMLCanvasElement {
  const c = makeCanvas(w, h)
  const x = ctx2d(c)
  const sky = x.createLinearGradient(0, 0, 0, h * 0.7)
  sky.addColorStop(0, '#6E8FB5'); sky.addColorStop(0.55, '#F2B47A'); sky.addColorStop(1, '#E6552F')
  x.fillStyle = sky; x.fillRect(0, 0, w, h)
  x.fillStyle = '#FFE2A8'; x.beginPath(); x.arc(w * 0.68, h * 0.5, h * 0.09, 0, Math.PI * 2); x.fill()
  const hill = (y: number, col: string, amp: number, ph: number) => {
    x.fillStyle = col; x.beginPath(); x.moveTo(0, h)
    for (let i = 0; i <= w; i += 20) x.lineTo(i, y + Math.sin(i / w * Math.PI * 2 + ph) * amp)
    x.lineTo(w, h); x.closePath(); x.fill()
  }
  hill(h * 0.62, '#7A4A3A', h * 0.05, 0.5)
  hill(h * 0.72, '#4A3326', h * 0.06, 2)
  hill(h * 0.84, '#2A1E16', h * 0.04, 4)
  // direk
  x.fillStyle = '#1B1A17'
  x.fillRect(w * 0.3, h * 0.2, w * 0.012, h * 0.65)
  x.fillRect(w * 0.26, h * 0.26, w * 0.09, h * 0.01)
  x.fillRect(w * 0.27, h * 0.31, w * 0.07, h * 0.008)
  x.strokeStyle = '#1B1A17'; x.lineWidth = 3
  x.beginPath(); x.moveTo(w * 0.26, h * 0.265); x.quadraticCurveTo(w * 0.1, h * 0.36, 0, h * 0.3); x.stroke()
  x.beginPath(); x.moveTo(w * 0.35, h * 0.265); x.quadraticCurveTo(w * 0.6, h * 0.34, w, h * 0.28); x.stroke()
  return c
}
