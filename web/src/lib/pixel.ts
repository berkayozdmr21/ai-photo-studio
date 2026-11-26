/** Saf piksel işlemleri (Uint8ClampedArray RGBA üzerinde). DOM'a bağımlı değil; worker ve testlerde kullanılır. */

export interface AdjustParams {
  brightness: number // -100..100
  contrast: number // -100..100
  saturation: number // -100..100
  hue: number // -180..180
  temperature: number // -100..100
  sharpen: number // 0..100
  blur: number // 0..20 (px yarıçap)
}

export const NEUTRAL_ADJUST: AdjustParams = {
  brightness: 0, contrast: 0, saturation: 0, hue: 0, temperature: 0, sharpen: 0, blur: 0,
}

export function isNeutral(p: AdjustParams): boolean {
  return (Object.keys(NEUTRAL_ADJUST) as (keyof AdjustParams)[]).every((k) => p[k] === NEUTRAL_ADJUST[k])
}

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

/** Parlaklık, karşıtlık, doygunluk, ton, sıcaklık — yerinde değiştirir. */
export function adjustColors(data: Uint8ClampedArray, p: AdjustParams): void {
  const b = p.brightness * 2.55
  const c = p.contrast * 2.55
  const cf = (259 * (c + 255)) / (255 * (259 - c))
  const s = 1 + p.saturation / 100
  const t = p.temperature * 0.6
  const h = (p.hue * Math.PI) / 180
  const cos = Math.cos(h), sin = Math.sin(h)
  // Ton döndürme matrisi (YIQ'ya yakın, yaygın kullanılan lineer yaklaşım)
  const m00 = 0.213 + cos * 0.787 - sin * 0.213, m01 = 0.715 - cos * 0.715 - sin * 0.715, m02 = 0.072 - cos * 0.072 + sin * 0.928
  const m10 = 0.213 - cos * 0.213 + sin * 0.143, m11 = 0.715 + cos * 0.285 + sin * 0.140, m12 = 0.072 - cos * 0.072 - sin * 0.283
  const m20 = 0.213 - cos * 0.213 - sin * 0.787, m21 = 0.715 - cos * 0.715 + sin * 0.715, m22 = 0.072 + cos * 0.928 + sin * 0.072
  const doHue = p.hue !== 0
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i], g = data[i + 1], bl = data[i + 2]
    if (doHue) {
      const nr = m00 * r + m01 * g + m02 * bl
      const ng = m10 * r + m11 * g + m12 * bl
      const nb = m20 * r + m21 * g + m22 * bl
      r = nr; g = ng; bl = nb
    }
    r += b; g += b; bl += b
    r = cf * (r - 128) + 128; g = cf * (g - 128) + 128; bl = cf * (bl - 128) + 128
    const l = 0.299 * r + 0.587 * g + 0.114 * bl
    r = l + (r - l) * s; g = l + (g - l) * s; bl = l + (bl - l) * s
    r += t; bl -= t
    data[i] = clamp255(r); data[i + 1] = clamp255(g); data[i + 2] = clamp255(bl)
  }
}

/** Alfa-duyarlı kutu bulanıklığı (2 geçiş ≈ üçgen çekirdek). Yerinde değiştirir. */
export function boxBlur(data: Uint8ClampedArray, w: number, h: number, radius: number): void {
  const r = Math.round(radius)
  if (r < 1 || w < 1 || h < 1) return
  const n = w * h
  const pre = new Float32Array(n * 4)
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const a = data[j + 3] / 255
    pre[j] = data[j] * a; pre[j + 1] = data[j + 1] * a; pre[j + 2] = data[j + 2] * a; pre[j + 3] = data[j + 3]
  }
  const tmp = new Float32Array(n * 4)
  for (let pass = 0; pass < 2; pass++) {
    blurPass(pre, tmp, w, h, r, true)
    blurPass(tmp, pre, w, h, r, false)
  }
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const a = pre[j + 3]
    if (a <= 0.5) { data[j] = data[j + 1] = data[j + 2] = 0; data[j + 3] = 0; continue }
    const k = 255 / a
    data[j] = pre[j] * k; data[j + 1] = pre[j + 1] * k; data[j + 2] = pre[j + 2] * k; data[j + 3] = a
  }
}

function blurPass(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, horizontal: boolean): void {
  const len = horizontal ? w : h
  const lines = horizontal ? h : w
  const stride = horizontal ? 4 : w * 4
  const lineStride = horizontal ? w * 4 : 4
  const win = r * 2 + 1
  for (let l = 0; l < lines; l++) {
    const base = l * lineStride
    for (let ch = 0; ch < 4; ch++) {
      let sum = 0
      // pencere başlangıcı: kenarları sabit (clamp) varsay
      for (let k = -r; k <= r; k++) sum += src[base + Math.min(len - 1, Math.max(0, k)) * stride + ch]
      for (let i = 0; i < len; i++) {
        dst[base + i * stride + ch] = sum / win
        const add = Math.min(len - 1, i + r + 1)
        const rem = Math.max(0, i - r)
        sum += src[base + add * stride + ch] - src[base + rem * stride + ch]
      }
    }
  }
}

/** Keskinleştirme (unsharp mask). amount 0..100 */
export function sharpen(data: Uint8ClampedArray, w: number, h: number, amount: number): void {
  if (amount <= 0) return
  const blurred = new Uint8ClampedArray(data)
  boxBlur(blurred, w, h, 1)
  const k = amount / 50
  for (let i = 0; i < data.length; i += 4) {
    data[i] = clamp255(data[i] + (data[i] - blurred[i]) * k)
    data[i + 1] = clamp255(data[i + 1] + (data[i + 1] - blurred[i + 1]) * k)
    data[i + 2] = clamp255(data[i + 2] + (data[i + 2] - blurred[i + 2]) * k)
  }
}

export function applyAdjust(data: Uint8ClampedArray, w: number, h: number, p: AdjustParams): void {
  if (p.brightness || p.contrast || p.saturation || p.hue || p.temperature) adjustColors(data, p)
  if (p.blur > 0) boxBlur(data, w, h, p.blur)
  if (p.sharpen > 0) sharpen(data, w, h, p.sharpen)
}

export const FILTER_NAMES = ['orijinal', 'siyah-beyaz', 'sepya', 'sicak', 'soguk', 'soluk', 'canli', 'negatif', 'eski', 'vinyet'] as const
export type FilterName = (typeof FILTER_NAMES)[number]
export const FILTER_LABELS: Record<FilterName, string> = {
  orijinal: 'Orijinal', 'siyah-beyaz': 'Mürekkep', sepya: 'Kâğıt', sicak: 'Sıcak', soguk: 'Soğuk',
  soluk: 'Soluk', canli: 'Canlı', negatif: 'Negatif', eski: 'Eski', vinyet: 'Vinyet',
}

export function applyFilter(data: Uint8ClampedArray, w: number, h: number, name: FilterName): void {
  switch (name) {
    case 'orijinal': return
    case 'siyah-beyaz':
      for (let i = 0; i < data.length; i += 4) {
        const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
        data[i] = data[i + 1] = data[i + 2] = clamp255((l - 128) * 1.2 + 128)
      }
      return
    case 'sepya':
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2]
        data[i] = clamp255(r * 0.393 + g * 0.769 + b * 0.189)
        data[i + 1] = clamp255(r * 0.349 + g * 0.686 + b * 0.168)
        data[i + 2] = clamp255(r * 0.272 + g * 0.534 + b * 0.131)
      }
      return
    case 'sicak': adjustColors(data, { ...NEUTRAL_ADJUST, temperature: 35, saturation: 15 }); return
    case 'soguk': adjustColors(data, { ...NEUTRAL_ADJUST, temperature: -35, saturation: 5 }); return
    case 'soluk': adjustColors(data, { ...NEUTRAL_ADJUST, saturation: -40, brightness: 8, contrast: -10 }); return
    case 'canli': adjustColors(data, { ...NEUTRAL_ADJUST, saturation: 40, contrast: 15 }); return
    case 'negatif':
      for (let i = 0; i < data.length; i += 4) { data[i] = 255 - data[i]; data[i + 1] = 255 - data[i + 1]; data[i + 2] = 255 - data[i + 2] }
      return
    case 'eski':
      applyFilter(data, w, h, 'sepya')
      adjustColors(data, { ...NEUTRAL_ADJUST, contrast: -15, brightness: 6, saturation: -10 })
      applyFilter(data, w, h, 'vinyet')
      return
    case 'vinyet': {
      const cx = w / 2, cy = h / 2, maxD = Math.hypot(cx, cy)
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const d = Math.hypot(x - cx, y - cy) / maxD
          const f = 1 - Math.max(0, d - 0.35) * 1.1
          const i = (y * w + x) * 4
          data[i] *= f; data[i + 1] *= f; data[i + 2] *= f
        }
      }
      return
    }
  }
}

export type PixelOp =
  | { type: 'adjust'; params: AdjustParams }
  | { type: 'filter'; name: FilterName }

export function runOp(op: PixelOp, data: Uint8ClampedArray, w: number, h: number): void {
  if (op.type === 'adjust') applyAdjust(data, w, h, op.params)
  else applyFilter(data, w, h, op.name)
}

/** Sürekli (komşu) dolgu için maske üretir: 1 = doldurulacak. Tolerans 0..255 (RGBA uzaklığı). */
export function floodMask(data: Uint8ClampedArray, w: number, h: number, sx: number, sy: number, tolerance: number): Uint8Array {
  const mask = new Uint8Array(w * h)
  sx = Math.floor(sx); sy = Math.floor(sy)
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return mask
  const o = (sy * w + sx) * 4
  const tr = data[o], tg = data[o + 1], tb = data[o + 2], ta = data[o + 3]
  const tol = tolerance * tolerance * 4 // 4 kanal
  const match = (i: number) => {
    const dr = data[i] - tr, dg = data[i + 1] - tg, db = data[i + 2] - tb, da = data[i + 3] - ta
    return dr * dr + dg * dg + db * db + da * da <= tol
  }
  const stack: number[] = [sx, sy]
  while (stack.length) {
    const y = stack.pop()!, x0 = stack.pop()!
    let x = x0
    while (x >= 0 && !mask[y * w + x] && match((y * w + x) * 4)) x--
    x++
    let up = false, down = false
    while (x < w && !mask[y * w + x] && match((y * w + x) * 4)) {
      mask[y * w + x] = 1
      if (y > 0) {
        const m = !mask[(y - 1) * w + x] && match(((y - 1) * w + x) * 4)
        if (m && !up) { stack.push(x, y - 1); up = true } else if (!m) up = false
      }
      if (y < h - 1) {
        const m = !mask[(y + 1) * w + x] && match(((y + 1) * w + x) * 4)
        if (m && !down) { stack.push(x, y + 1); down = true } else if (!m) down = false
      }
      x++
    }
  }
  return mask
}

/** Maskeyi 1 piksel genişletir (kenar boşluğu kalmasın diye), n kez. */
export function dilateMask(mask: Uint8Array, w: number, h: number, n: number): Uint8Array {
  let cur = mask
  for (let k = 0; k < n; k++) {
    const next = new Uint8Array(cur)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (cur[y * w + x]) continue
        if ((x > 0 && cur[y * w + x - 1]) || (x < w - 1 && cur[y * w + x + 1]) || (y > 0 && cur[(y - 1) * w + x]) || (y < h - 1 && cur[(y + 1) * w + x])) next[y * w + x] = 1
      }
    }
    cur = next
  }
  return cur
}

export function meanColor(data: Uint8ClampedArray): [number, number, number] {
  let r = 0, g = 0, b = 0, n = 0
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]
    if (!a) continue
    r += data[i]; g += data[i + 1]; b += data[i + 2]; n++
  }
  return n ? [r / n, g / n, b / n] : [0, 0, 0]
}

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  if (Number.isNaN(n)) return [0, 0, 0]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHex(r: number, g: number, b: number): string {
  const x = (v: number) => Math.round(clamp255(v)).toString(16).padStart(2, '0')
  return `#${x(r)}${x(g)}${x(b)}`.toUpperCase()
}

/** WCAG göreli parlaklık oranı — erişilebilirlik testi için. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = hexToRgb(hex).map((v) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const l1 = lum(a), l2 = lum(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}
