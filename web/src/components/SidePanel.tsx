import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { BLEND_LABELS } from '../state/doc'
import type { Blend, Layer } from '../state/doc'
import { FILTER_LABELS, FILTER_NAMES, NEUTRAL_ADJUST, applyFilter } from '../lib/pixel'
import type { AdjustParams, FilterName } from '../lib/pixel'
import { ctx2d, makeCanvas } from '../lib/image'
import { compositeLayers } from '../state/doc'
import { Icon, Slider } from './ui'

type Tab = 'layers' | 'adj' | 'fx'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'layers', label: 'Katmanlar', icon: 'i-layers' },
  { id: 'adj', label: 'Ayarlar', icon: 'i-sliders' },
  { id: 'fx', label: 'Filtreler', icon: 'i-filter' },
]

export function SidePanel({ open }: { open: boolean }) {
  const [tab, setTab] = useState<Tab>('layers')
  const onKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab)
    if (e.key === 'ArrowRight') setTab(TABS[(i + 1) % TABS.length].id)
    else if (e.key === 'ArrowLeft') setTab(TABS[(i + TABS.length - 1) % TABS.length].id)
    else return
    e.preventDefault()
  }
  return (
    <aside className={`side${open ? ' open' : ''}`} id="side" aria-label="Paneller">
      <div className="tabs" role="tablist" aria-label="Panel sekmeleri" onKeyDown={onKey}>
        {TABS.map((t) => (
          <button key={t.id} role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`p-${t.id}`} tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} />{t.label}
          </button>
        ))}
      </div>
      <div className={`pane${tab === 'layers' ? ' on' : ''}`} id="p-layers" role="tabpanel" aria-labelledby="tab-layers" hidden={tab !== 'layers'}><LayersPane /></div>
      <div className={`pane${tab === 'adj' ? ' on' : ''}`} id="p-adj" role="tabpanel" aria-labelledby="tab-adj" hidden={tab !== 'adj'}><AdjustPane /></div>
      <div className={`pane${tab === 'fx' ? ' on' : ''}`} id="p-fx" role="tabpanel" aria-labelledby="tab-fx" hidden={tab !== 'fx'}>{tab === 'fx' && <FiltersPane />}</div>
    </aside>
  )
}

/* ---------- Katmanlar ---------- */
function Thumb({ layer }: { layer: Layer }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const x = ctx2d(c)
    x.clearRect(0, 0, c.width, c.height)
    const s = Math.min(c.width / layer.canvas.width, c.height / layer.canvas.height)
    const w = layer.canvas.width * s, h = layer.canvas.height * s
    x.drawImage(layer.canvas, (c.width - w) / 2, (c.height - h) / 2, w, h)
  }, [layer.rev, layer.canvas])
  return <canvas ref={ref} width={72} height={72} className="thumb" aria-hidden="true" />
}

function LayersPane() {
  const s = useStore()
  const doc = s.doc
  const [editing, setEditing] = useState<string | null>(null)
  if (!doc) return null
  const active = s.active
  const rows = [...doc.layers].reverse() // üstteki katman en üstte
  return (
    <>
      <h3>Katmanlar</h3>
      <ul className="layer-list" aria-label="Katman listesi">
        {rows.map((l, ri) => {
          const i = doc.layers.length - 1 - ri
          return (
            <li key={l.id} className="layer" aria-current={l.id === doc.activeId}>
              <button className="layer-main" onClick={() => s.setActive(l.id)} onDoubleClick={() => setEditing(l.id)} aria-label={`${l.name}, ${l.visible ? 'görünür' : 'gizli'}${l.id === doc.activeId ? ', seçili' : ''}`}>
                <Thumb layer={l} />
                {editing === l.id ? (
                  <input
                    className="rename" autoFocus defaultValue={l.name} aria-label="Katman adı"
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => { s.renameLayer(l.id, e.target.value); setEditing(null) }}
                    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null) }}
                  />
                ) : (
                  <span className="n">{l.name}<small>{Math.round(l.opacity * 100)}% · {BLEND_LABELS[l.blend]}</small></span>
                )}
              </button>
              <button className="icon-btn" aria-label={l.visible ? 'Katmanı gizle' : 'Katmanı göster'} aria-pressed={!l.visible} onClick={() => s.toggleVisible(l.id)}><Icon name={l.visible ? 'i-eye' : 'i-eye-off'} /></button>
              <button className="icon-btn" aria-label="Katmanı yukarı taşı" disabled={i === doc.layers.length - 1} onClick={() => s.moveLayer(l.id, 1)}><Icon name="i-up" /></button>
              <button className="icon-btn" aria-label="Katmanı aşağı taşı" disabled={i === 0} onClick={() => s.moveLayer(l.id, -1)}><Icon name="i-down" /></button>
            </li>
          )
        })}
      </ul>

      {active && (
        <div className="layer-props">
          <Slider label="Opaklık" min={0} max={100} value={Math.round(active.opacity * 100)}
            onInput={(v) => s.setLayerLive(active.id, { opacity: v / 100 })} onCommit={() => s.commitLayerProps('Katman opaklığı')} format={(v) => `${v}%`} />
          <div className="field">
            <label htmlFor="blend">Karışım</label>
            <select id="blend" value={active.blend} onChange={(e) => s.setBlend(active.id, e.target.value as Blend)}>
              {(Object.keys(BLEND_LABELS) as Blend[]).map((b) => <option key={b} value={b}>{BLEND_LABELS[b]}</option>)}
            </select>
            <span />
          </div>
        </div>
      )}

      <div className="layer-actions">
        <button className="btn" onClick={() => s.addLayer()}><Icon name="i-plus" />Yeni</button>
        <button className="btn" onClick={() => s.duplicateLayer()}><Icon name="i-copy" />Çoğalt</button>
        <button className="btn" disabled={doc.layers.length < 2 || doc.layers[0].id === doc.activeId} onClick={() => s.mergeDown()}><Icon name="i-merge" />Birleştir</button>
        <button className="btn" disabled={doc.layers.length < 2} onClick={() => active && s.deleteLayer(active.id)}><Icon name="i-trash" />Sil</button>
      </div>
      <p className="hint">Adı değiştirmek için katmana çift tıkla.</p>
    </>
  )
}

/* ---------- Ayarlar ---------- */
const ADJ: { key: keyof AdjustParams; label: string; min: number; max: number; group: string }[] = [
  { key: 'brightness', label: 'Parlaklık', min: -100, max: 100, group: 'Işık' },
  { key: 'contrast', label: 'Karşıtlık', min: -100, max: 100, group: 'Işık' },
  { key: 'saturation', label: 'Doygunluk', min: -100, max: 100, group: 'Renk' },
  { key: 'hue', label: 'Ton', min: -180, max: 180, group: 'Renk' },
  { key: 'temperature', label: 'Sıcaklık', min: -100, max: 100, group: 'Renk' },
  { key: 'sharpen', label: 'Keskinlik', min: 0, max: 100, group: 'Detay' },
  { key: 'blur', label: 'Bulanıklık', min: 0, max: 20, group: 'Detay' },
]

function AdjustPane() {
  const s = useStore()
  const p = s.adjustParams
  const groups = [...new Set(ADJ.map((a) => a.group))]
  return (
    <>
      {groups.map((g) => (
        <section key={g}>
          <h3>{g}</h3>
          {ADJ.filter((a) => a.group === g).map((a) => (
            <Slider key={a.key} label={a.label} min={a.min} max={a.max} value={p[a.key]} onInput={(v) => s.setAdjust({ ...s.adjustParams, [a.key]: v })} />
          ))}
        </section>
      ))}
      <p className="hint">{s.selection ? 'Seçim var: ayarlar yalnızca seçili bölgeye uygulanır.' : 'Ayarlar seçili katmanın tamamına uygulanır.'}</p>
      <div className="layer-actions">
        <button className="btn btn-primary" disabled={!s.hasAdjust} onClick={() => void s.flushAdjust(true)}><Icon name="i-check" />Uygula</button>
        <button className="btn" disabled={!s.hasAdjust} onClick={() => void s.resetAdjust()}>Sıfırla</button>
      </div>
    </>
  )
}

/* ---------- Filtreler ---------- */
function FiltersPane() {
  const s = useStore()
  const [thumbs, setThumbs] = useState<Record<string, HTMLCanvasElement>>({})
  const sig = s.signature
  useEffect(() => {
    if (!s.doc) return
    const base = s.getMerged()
    const k = 96 / Math.max(base.width, base.height)
    const w = Math.max(1, Math.round(base.width * k)), h = Math.max(1, Math.round(base.height * k))
    const small = makeCanvas(w, h)
    ctx2d(small).drawImage(base, 0, 0, w, h)
    const src = ctx2d(small).getImageData(0, 0, w, h)
    const out: Record<string, HTMLCanvasElement> = {}
    for (const n of FILTER_NAMES) {
      const d = new ImageData(new Uint8ClampedArray(src.data), w, h)
      applyFilter(d.data, w, h, n)
      const c = makeCanvas(w, h)
      ctx2d(c).putImageData(d, 0, 0)
      out[n] = c
    }
    setThumbs(out)
  }, [sig, s])
  return (
    <>
      <h3>Hazır görünümler</h3>
      <div className="filters">
        {FILTER_NAMES.filter((n) => n !== 'orijinal').map((n) => (
          <button key={n} className="filt" onClick={() => void s.applyFilter(n as FilterName, FILTER_LABELS[n])}>
            <FiltThumb c={thumbs[n]} />
            {FILTER_LABELS[n]}
          </button>
        ))}
      </div>
      <p className="hint">Filtre seçili katmana uygulanır (seçim varsa yalnızca seçime). Beğenmezsen geri al.</p>
    </>
  )
}

function FiltThumb({ c }: { c?: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !c) return
    el.width = c.width; el.height = c.height
    ctx2d(el).drawImage(c, 0, 0)
  }, [c])
  return <canvas ref={ref} className="filt-th" aria-hidden="true" />
}

void NEUTRAL_ADJUST
void compositeLayers
