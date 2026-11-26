export type ToolId =
  | 'select' | 'brush' | 'eraser' | 'crop' | 'text' | 'shape' | 'dropper' | 'clone' | 'blur' | 'hand' | 'fill'

export interface ToolDef { id: ToolId; label: string; key: string; icon: string; hint: string }

export const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Seç', key: 'V', icon: 'i-select', hint: 'Dikdörtgen veya serbest seçim, katmanı taşı' },
  { id: 'brush', label: 'Fırça', key: 'B', icon: 'i-brush', hint: 'Boya' },
  { id: 'eraser', label: 'Silgi', key: 'E', icon: 'i-eraser', hint: 'Sil' },
  { id: 'fill', label: 'Doldur', key: 'G', icon: 'i-fill', hint: 'Bölgeyi renkle doldur' },
  { id: 'crop', label: 'Kırp', key: 'C', icon: 'i-crop', hint: 'Kırp, döndür, çevir' },
  { id: 'text', label: 'Metin', key: 'T', icon: 'i-text', hint: 'Metin ekle' },
  { id: 'shape', label: 'Şekil', key: 'U', icon: 'i-shape', hint: 'Dikdörtgen, elips, çizgi' },
  { id: 'dropper', label: 'Damlalık', key: 'I', icon: 'i-dropper', hint: 'Renk al' },
  { id: 'clone', label: 'Klonlama', key: 'S', icon: 'i-clone', hint: 'Klonla / iyileştir' },
  { id: 'blur', label: 'Bulanıklık', key: 'R', icon: 'i-blur', hint: 'Fırçayla bulanıklaştır' },
  { id: 'hand', label: 'Kaydır', key: 'H', icon: 'i-hand', hint: 'Görünümü kaydır' },
]

export type Action =
  | { type: 'tool'; tool: ToolId }
  | { type: 'undo' } | { type: 'redo' }
  | { type: 'zoomIn' } | { type: 'zoomOut' } | { type: 'zoomFit' } | { type: 'zoom100' }
  | { type: 'brushSize'; delta: number }
  | { type: 'swapColors' } | { type: 'defaultColors' }
  | { type: 'deselect' } | { type: 'selectAll' } | { type: 'clearSelection' }
  | { type: 'newLayer' } | { type: 'duplicate' }
  | { type: 'export' } | { type: 'help' } | { type: 'confirm' } | { type: 'cancel' }

export interface KeyLike { key: string; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean }

/** Tuş olayını eyleme çevirir. Metin alanındayken çağıran taraf filtreler. */
export function resolveShortcut(e: KeyLike): Action | null {
  const mod = !!(e.ctrlKey || e.metaKey)
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
  if (mod) {
    if (k === 'z') return e.shiftKey ? { type: 'redo' } : { type: 'undo' }
    if (k === 'y') return { type: 'redo' }
    if (k === '0') return { type: 'zoomFit' }
    if (k === '1') return { type: 'zoom100' }
    if (k === '=' || k === '+') return { type: 'zoomIn' }
    if (k === '-') return { type: 'zoomOut' }
    if (k === 'd') return { type: 'deselect' }
    if (k === 'a') return { type: 'selectAll' }
    if (k === 'j') return { type: 'duplicate' }
    if (k === 'e' || k === 's') return { type: 'export' }
    if (k === 'n' && e.shiftKey) return { type: 'newLayer' }
    return null
  }
  if (e.altKey) return null
  switch (k) {
    case '[': return { type: 'brushSize', delta: -1 }
    case ']': return { type: 'brushSize', delta: 1 }
    case '+': case '=': return { type: 'zoomIn' }
    case '-': return { type: 'zoomOut' }
    case 'x': return { type: 'swapColors' }
    case 'd': return { type: 'defaultColors' }
    case 'Delete': case 'Backspace': return { type: 'clearSelection' }
    case 'Enter': return { type: 'confirm' }
    case 'Escape': return { type: 'cancel' }
    case '?': return { type: 'help' }
  }
  const t = TOOLS.find((x) => x.key.toLowerCase() === k)
  return t ? { type: 'tool', tool: t.id } : null
}
