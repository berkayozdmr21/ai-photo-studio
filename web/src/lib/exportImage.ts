export type ExportFormat = 'png' | 'jpg' | 'webp'

export const FORMAT_MIME: Record<ExportFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }

export function fileName(base: string, fmt: ExportFormat, now = new Date()): string {
  const clean = base.replace(/\.[a-z0-9]+$/i, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'foto-studyo'
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`
  return `${clean}-${stamp}.${fmt}`
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

/** JPG saydam değildir: beyaz zemin üzerine düzleştirilir. */
export function needsOpaqueBackground(fmt: ExportFormat): boolean { return fmt === 'jpg' }

export async function canvasToBlob(canvas: HTMLCanvasElement, fmt: ExportFormat, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Görsel oluşturulamadı'))), FORMAT_MIME[fmt], fmt === 'png' ? undefined : quality / 100)
  })
}

/** Tarayıcı istenen biçimi desteklemiyorsa (ör. Safari'de WebP) toBlob PNG döner. */
export function formatFallback(requested: ExportFormat, blob: Blob): boolean {
  return blob.type !== FORMAT_MIME[requested]
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function canShareFile(blob: Blob, name: string): boolean {
  try {
    const f = new File([blob], name, { type: blob.type })
    return typeof navigator !== 'undefined' && !!navigator.canShare && navigator.canShare({ files: [f] })
  } catch { return false }
}

export async function shareFile(blob: Blob, name: string): Promise<boolean> {
  try {
    await navigator.share({ files: [new File([blob], name, { type: blob.type })], title: 'Atölye' })
    return true
  } catch { return false }
}
