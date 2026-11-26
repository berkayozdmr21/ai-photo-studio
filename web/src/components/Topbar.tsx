import { useRef, useState } from 'react'
import { useStore } from '../state/store'
import { ACCEPT } from '../lib/image'
import { Icon } from './ui'

interface Props { dark: boolean; onToggleTheme: () => void; onExport: () => void; onHelp: () => void; drawerOpen: boolean; onDrawer: () => void }

export function Topbar({ dark, onToggleTheme, onExport, onHelp, drawerOpen, onDrawer }: Props) {
  const s = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const addRef = useRef<HTMLInputElement>(null)
  const [histOpen, setHistOpen] = useState(false)
  const doc = s.doc
  const h = s.history

  const open = () => {
    if (h.length > 1 && !window.confirm('Açık çalışma kapanacak ve kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?')) return
    fileRef.current?.click()
  }

  return (
    <header className="topbar">
      <button className="logo logo-btn" aria-label="Atölye — ana ekrana dön" onClick={() => { if (h.length <= 1 || window.confirm('Ana ekrana dönülürse kaydedilmemiş değişiklikler kaybolur. Devam?')) { s.doc = null; s.notify() } }}>
        <i /><span className="desk-only">Atölye</span>
      </button>
      {doc && <span className="fname desk-only" title={doc.name}>{doc.name} · {doc.w}×{doc.h}</span>}
      <span className="sep desk-only" />
      <button className="btn btn-ghost desk-only" onClick={open}><Icon name="i-upload" />Aç</button>
      <button className="icon-btn" aria-label="Yeni katman olarak görsel ekle" title="Görseli katman olarak ekle" onClick={() => addRef.current?.click()}><Icon name="i-plus" /></button>
      <span className="sep desk-only" />
      <button className="icon-btn" aria-label="Geri al (Ctrl+Z)" title="Geri al (Ctrl+Z)" disabled={!h.canUndo} onClick={() => void s.undo()}><Icon name="i-undo" /></button>
      <button className="icon-btn" aria-label="İleri al (Ctrl+Shift+Z)" title="İleri al (Ctrl+Shift+Z)" disabled={!h.canRedo} onClick={() => void s.redo()}><Icon name="i-redo" /></button>
      <div className="pop-anchor">
        <button className="icon-btn" aria-label="Geçmiş" aria-expanded={histOpen} aria-haspopup="true" title="Geçmiş" onClick={() => setHistOpen(!histOpen)}><Icon name="i-history" /></button>
        {histOpen && (
          <ol className="history-pop" aria-label="Geçmiş adımları">
            {h.labels.map((l, i) => (
              <li key={i}>
                <button aria-current={i === h.position} onClick={() => { void s.jumpTo(i); setHistOpen(false) }}>
                  <span className="mono">{i + 1}</span>{l}
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
      <button className="icon-btn" aria-label="Orijinal ile karşılaştır" title="Önce / sonra" aria-pressed={s.compare?.kind === 'original'} onClick={() => s.toggleCompareOriginal()}><Icon name="i-compare" /></button>
      <span className="grow" />
      <button className="icon-btn desk-only" aria-label="Klavye kısayolları" title="Kısayollar (?)" onClick={onHelp}><Icon name="i-keyboard" /></button>
      <button className="icon-btn" aria-label={dark ? 'Açık temaya geç' : 'Koyu temaya geç'} onClick={onToggleTheme}><Icon name={dark ? 'i-sun' : 'i-moon'} /></button>
      <button className="btn btn-ghost mobile-only" aria-expanded={drawerOpen} aria-controls="side" onClick={onDrawer}><Icon name="i-sliders" />Panel</button>
      <button className="btn btn-primary" onClick={onExport}><Icon name="i-download" />İndir</button>
      <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void s.openFile(f); e.target.value = '' }} />
      <input ref={addRef} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void s.addFileAsLayer(f, f.name); e.target.value = '' }} />
    </header>
  )
}
