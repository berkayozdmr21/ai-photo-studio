import { useEffect, useRef } from 'react'
import { useStore } from '../state/store'
import { controller } from '../state/ctl'
import { drawScene } from '../state/render'
import type { Pt } from '../lib/geometry'
import { zoomAt } from '../lib/geometry'

const FONTS = { sans: '"Segoe UI", system-ui, sans-serif', serif: 'Georgia, serif', mono: 'Consolas, monospace' }

export function Viewport() {
  const s = useStore()
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)

  /* Boyutlandırma + çizim */
  useEffect(() => {
    const el = wrap.current!, cv = canvas.current!
    const draw = () => drawScene(cv, s, controller, Math.min(2, window.devicePixelRatio || 1))
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight)
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
      cv.style.width = w + 'px'; cv.style.height = h + 'px'
      s.setViewport(w, h)
      draw()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    resize()
    const off = s.onRender(draw)
    s.requestRender()
    return () => { ro.disconnect(); off() }
  }, [s])

  /* Tekerlek: yakınlaştır / kaydır (pasif olmayan dinleyici gerekir) */
  useEffect(() => {
    const el = canvas.current!
    const onWheel = (e: WheelEvent) => {
      if (!s.doc) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const x = e.clientX - r.left, y = e.clientY - r.top
      const zoomGesture = e.ctrlKey || e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50)
      if (zoomGesture) {
        s.setView(zoomAt(s.view, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), x, y))
      } else {
        s.setView({ ...s.view, panX: s.view.panX - e.deltaX, panY: s.view.panY - e.deltaY })
      }
      s.notify()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [s])

  const pt = (e: { clientX: number; clientY: number }): Pt => {
    const r = canvas.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 120 : 40
    const v = s.view
    if (e.key === 'ArrowLeft') s.setView({ ...v, panX: v.panX + step })
    else if (e.key === 'ArrowRight') s.setView({ ...v, panX: v.panX - step })
    else if (e.key === 'ArrowUp') s.setView({ ...v, panY: v.panY + step })
    else if (e.key === 'ArrowDown') s.setView({ ...v, panY: v.panY - step })
    else return
    e.preventDefault()
  }

  useEffect(() => { if (s.textDraft) textRef.current?.focus() }, [s.textDraft?.x, s.textDraft?.y])

  const td = s.textDraft
  const cls = `viewport tool-${s.tool}${s.maskMode ? ' masking' : ''}${s.pickMode ? ' picking' : ''}${s.spaceDown ? ' pan-ready' : ''}`

  return (
    <div className={cls} ref={wrap} tabIndex={0} role="application" aria-label="Çalışma alanı. Ok tuşlarıyla kaydır, artı ve eksi ile yakınlaştır." onKeyDown={onKey}>
      <canvas
        ref={canvas}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          wrap.current?.focus({ preventScroll: true })
          controller.onDown(e.nativeEvent, pt(e))
        }}
        onPointerMove={(e) => {
          const co = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? []
          controller.onMove(e.nativeEvent, pt(e), co.map(pt))
        }}
        onPointerUp={(e) => controller.onUp(e.nativeEvent)}
        onPointerCancel={(e) => controller.onUp(e.nativeEvent)}
        onPointerLeave={() => controller.onLeave()}
        onContextMenu={(e) => e.preventDefault()}
      />
      {td && s.doc && (
        <textarea
          ref={textRef}
          className="text-draft"
          aria-label="Eklenecek metin"
          rows={1}
          value={td.value}
          placeholder="Yaz…"
          style={{
            left: s.view.panX + td.x * s.view.zoom, top: s.view.panY + td.y * s.view.zoom,
            fontSize: Math.max(12, s.opts.fontSize * s.view.zoom), color: s.fg,
            fontFamily: FONTS[s.opts.fontFamily], fontWeight: s.opts.bold ? 700 : 400,
          }}
          onChange={(e) => { s.textDraft = { ...td, value: e.target.value }; s.notify() }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); s.commitText() }
            else if (e.key === 'Escape') { e.preventDefault(); s.textDraft = null; s.notify() }
            e.stopPropagation()
          }}
          onBlur={() => { if (s.textDraft) s.commitText() }}
        />
      )}
      {s.compare && (
        <div className="compare-ctl">
          <label htmlFor="cmp-range" className="sr">Önce / sonra konumu</label>
          <input id="cmp-range" type="range" min={0} max={100} value={Math.round(s.compare.pos * 100)} onChange={(e) => s.setComparePos(Number(e.target.value) / 100)} />
        </div>
      )}
      {s.busy && <div className="busy" role="status">{s.busy}</div>}
      {s.ai.state === 'running' && <div className="scan on" aria-hidden="true" />}
    </div>
  )
}
