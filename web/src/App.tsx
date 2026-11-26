import { useCallback, useEffect, useState } from 'react'
import { store, useStore } from './state/store'
import { controller } from './state/ctl'
import { resolveShortcut } from './lib/shortcuts'
import type { Action } from './lib/shortcuts'
import { Sprite, Icon } from './components/ui'
import { Welcome } from './components/Welcome'
import { Topbar } from './components/Topbar'
import { Toolbar } from './components/Toolbar'
import { OptionBar } from './components/OptionBar'
import { Viewport } from './components/Viewport'
import { AiPanel } from './components/AiPanel'
import { SidePanel } from './components/SidePanel'
import { ExportDialog, HelpDialog } from './components/Dialogs'

const THEME_KEY = 'atolye.theme'
function initialDark(): boolean {
  try {
    const t = localStorage.getItem(THEME_KEY)
    if (t) return t === 'dark'
  } catch { /* özel mod */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export function runAction(a: Action, openExport: () => void, openHelp: () => void) {
  const s = store
  switch (a.type) {
    case 'tool': s.setTool(a.tool); break
    case 'undo': void s.undo(); break
    case 'redo': void s.redo(); break
    case 'zoomIn': s.zoomBy(1.25); break
    case 'zoomOut': s.zoomBy(0.8); break
    case 'zoomFit': s.fit(); break
    case 'zoom100': s.zoomTo100(); break
    case 'brushSize': {
      const t = ['brush', 'eraser', 'clone', 'blur'].includes(s.tool) ? s.tool : 'brush'
      const cur = s.sizeFor(t)
      s.setSizeFor(t, a.delta > 0 ? cur * 1.15 + 1 : cur / 1.15 - 1)
      break
    }
    case 'swapColors': s.swapColors(); break
    case 'defaultColors': s.defaultColors(); break
    case 'deselect': s.deselect(); break
    case 'selectAll': s.selectAll(); break
    case 'clearSelection': if (s.selection) s.clearSelectionPixels(); break
    case 'newLayer': s.addLayer(); break
    case 'duplicate': if (s.selection) s.selectionToLayer(false); else s.duplicateLayer(); break
    case 'export': openExport(); break
    case 'help': openHelp(); break
    case 'confirm':
      if (s.tool === 'crop' && s.crop) void s.cropTo(s.crop.rect)
      else if (s.ai.state === 'preview') s.applyAiResult()
      break
    case 'cancel':
      controller.cancelStroke()
      if (s.ai.state === 'running') s.cancelAiJob()
      else if (s.ai.state === 'preview') s.discardAiResult()
      else if (s.compare) s.toggleCompareOriginal()
      else if (s.maskMode || s.pickMode) { s.maskMode = false; s.pickMode = false; s.notify() }
      else if (s.selection) s.deselect()
      else if (s.tool === 'crop') s.resetCrop()
      break
  }
}

export function App() {
  const s = useStore()
  const [dark, setDark] = useState(initialDark)
  const [exportOpen, setExportOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const closeExport = useCallback(() => setExportOpen(false), [])
  const closeHelp = useCallback(() => setHelpOpen(false), [])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light') } catch { /* yoksay */ }
    store.requestRender()
  }, [dark])

  /* Klavye */
  useEffect(() => {
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null
      return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && (el as HTMLInputElement).type !== 'range' || el.isContentEditable)
    }
    const down = (e: KeyboardEvent) => {
      if (e.key === ' ' && !isTyping(e.target) && store.doc) {
        if (!(e.target as HTMLElement).closest?.('button,a,[role=tab]')) { e.preventDefault(); store.spaceDown = true; store.requestRender() }
        return
      }
      if (isTyping(e.target) || !store.doc) return
      if ((e.target as HTMLElement).closest?.('dialog')) return
      const a = resolveShortcut(e)
      if (!a) return
      // Enter/Esc yalnızca ilgili bağlamda yakalansın (düğmelerin kendi Enter'ı bozulmasın)
      if (a.type === 'confirm' && !(store.tool === 'crop' || store.ai.state === 'preview')) return
      if ((a.type === 'confirm' || a.type === 'cancel') && (e.target as HTMLElement).closest?.('button')) { if (a.type === 'confirm') return }
      if (a.type === 'clearSelection' && !store.selection) return
      e.preventDefault()
      runAction(a, () => setExportOpen(true), () => setHelpOpen(true))
    }
    const up = (e: KeyboardEvent) => { if (e.key === ' ') { store.spaceDown = false; store.requestRender() } }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [])

  /* Yapıştır + sürükle-bırak (editörde yeni katman) */
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'))
      if (!f) return
      e.preventDefault()
      if (store.doc) void store.addFileAsLayer(f, 'Yapıştırılan'); else void store.openFile(f)
    }
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }
    const drop = (e: DragEvent) => {
      const f = e.dataTransfer?.files?.[0]
      if (!f) return
      e.preventDefault()
      if (store.doc) void store.addFileAsLayer(f, f.name); else void store.openFile(f)
    }
    window.addEventListener('paste', paste); window.addEventListener('dragover', over); window.addEventListener('drop', drop)
    return () => { window.removeEventListener('paste', paste); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
  }, [])

  /* Kaydedilmemiş iş uyarısı */
  useEffect(() => {
    const fn = (e: BeforeUnloadEvent) => { if (store.doc && store.history.length > 1) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', fn)
    return () => window.removeEventListener('beforeunload', fn)
  }, [])

  const toggleTheme = () => setDark((d) => !d)

  if (!s.doc) {
    return (<><Sprite /><Welcome dark={dark} onToggleTheme={toggleTheme} /><Toast />{s.busy && <div className="busy page" role="status">{s.busy}</div>}</>)
  }

  const z = Math.round(s.view.zoom * 100)
  return (
    <>
      <Sprite />
      <div className="app">
        <Topbar dark={dark} onToggleTheme={toggleTheme} onExport={() => setExportOpen(true)} onHelp={() => setHelpOpen(true)} drawerOpen={drawer} onDrawer={() => setDrawer(!drawer)} />
        <Toolbar />
        <main className="stage">
          <OptionBar />
          <Viewport />
          <AiPanel />
          <footer className="statusbar">
            <div className="zoom">
              <button className="icon-btn" aria-label="Uzaklaştır" onClick={() => s.zoomBy(0.8)}><Icon name="i-zoom-out" /></button>
              <button className="zoom-val" aria-label={`Yakınlaştırma yüzde ${z}. Ekrana sığdırmak için tıkla`} onClick={() => s.fit()}>{z}%</button>
              <button className="icon-btn" aria-label="Yakınlaştır" onClick={() => s.zoomBy(1.25)}><Icon name="i-zoom-in" /></button>
            </div>
            <span className="grow" />
            <span className="hide-m" aria-live="polite">Geçmiş: {s.history.position + 1} / {s.history.length} adım{s.active ? ` · ${s.active.name}` : ''}</span>
          </footer>
        </main>
        <SidePanel open={drawer} />
      </div>
      <ExportDialog open={exportOpen} onClose={closeExport} />
      <HelpDialog open={helpOpen} onClose={closeHelp} />
      <Toast />
      {s.busy && <div className="busy page" role="status">{s.busy}</div>}
    </>
  )
}

function Toast() {
  const s = useStore()
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!s.toastMsg) return
    setOn(true)
    const t = setTimeout(() => setOn(false), 2600)
    return () => clearTimeout(t)
  }, [s.toastAt, s.toastMsg])
  return <div className={`toast${on ? ' on' : ''}`} role="status" aria-live="polite">{on ? s.toastMsg : ''}</div>
}
