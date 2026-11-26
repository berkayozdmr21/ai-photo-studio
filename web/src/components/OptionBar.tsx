import { useState } from 'react'
import { useStore } from '../state/store'
import type { Opts } from '../state/store'
import { TOOLS } from '../lib/shortcuts'
import { controller } from '../state/ctl'
import { Icon, PALETTE } from './ui'

function Num({ label, value, min, max, step = 1, onChange, suffix = '' }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <label>
      {label}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
      <span className="val">{Number.isInteger(step) ? value : value.toFixed(1)}{suffix}</span>
    </label>
  )
}

export function OptionBar() {
  const s = useStore()
  const t = TOOLS.find((x) => x.id === s.tool)!
  const o = s.opts
  const set = (p: Partial<Opts>) => { s.opts = { ...s.opts, ...p }; s.notify() }

  const colors = (
    <span className="swatches" role="group" aria-label="Renk">
      {PALETTE.map((c) => (
        <button key={c.hex} className="sw" aria-pressed={s.fg.toUpperCase() === c.hex} aria-label={c.name} title={c.name} style={{ background: c.hex }} onClick={() => s.setFg(c.hex)} />
      ))}
      <label className="sw-custom" title="Özel renk">
        <span className="sr">Özel renk seç</span>
        <input type="color" value={s.fg.toLowerCase()} onChange={(e) => s.setFg(e.target.value.toUpperCase())} />
      </label>
    </span>
  )
  const opacity = <Num label="Opaklık" value={Math.round(o.opacity * 100)} min={1} max={100} onChange={(v) => set({ opacity: v / 100 })} suffix="%" />

  return (
    <div className="optbar" aria-live="polite" role="toolbar" aria-label={`${t.label} seçenekleri`}>
      <strong>{t.label}</strong>
      {s.maskMode && <span className="muted">YZ maskesi çiziliyor — araç seçenekleri geçici olarak devre dışı</span>}
      {!s.maskMode && (<>
        {(s.tool === 'brush') && (<>
          <Num label="Boyut" value={o.brushSize} min={1} max={300} onChange={(v) => set({ brushSize: v })} suffix="px" />
          <Num label="Sertlik" value={Math.round(o.hardness * 100)} min={0} max={100} onChange={(v) => set({ hardness: v / 100 })} suffix="%" />
          {opacity}{colors}
        </>)}
        {s.tool === 'eraser' && (<>
          <Num label="Boyut" value={o.eraserSize} min={1} max={400} onChange={(v) => set({ eraserSize: v })} suffix="px" />
          <Num label="Sertlik" value={Math.round(o.hardness * 100)} min={0} max={100} onChange={(v) => set({ hardness: v / 100 })} suffix="%" />
          {opacity}
        </>)}
        {s.tool === 'fill' && (<>
          <Num label="Tolerans" value={o.tolerance} min={0} max={128} onChange={(v) => set({ tolerance: v })} />
          {opacity}{colors}
        </>)}
        {s.tool === 'dropper' && (<>
          <span className="swatches"><span className="sw" style={{ background: s.fg }} aria-hidden="true" /></span>
          <span className="mono">{s.fg}</span><span className="muted">Tuvale dokun, renk alınır</span>
        </>)}
        {s.tool === 'select' && (<>
          <div className="seg seg-sm" role="group" aria-label="Seçim kipi">
            {([['rect', 'Dikdörtgen'], ['lasso', 'Serbest'], ['move', 'Taşı']] as const).map(([id, l]) => (
              <button key={id} aria-pressed={o.selMode === id} onClick={() => set({ selMode: id })}>{l}</button>
            ))}
          </div>
          <button className="btn btn-sm" onClick={() => s.selectAll()}>Tümünü seç</button>
          <button className="btn btn-sm" disabled={!s.selection} onClick={() => s.deselect()}>Seçimi kaldır</button>
          <button className="btn btn-sm" disabled={!s.selection} onClick={() => s.selectionToLayer(false)}><Icon name="i-copy" />Katmana kopyala</button>
          <button className="btn btn-sm" disabled={!s.selection} onClick={() => s.clearSelectionPixels()}><Icon name="i-trash" />Sil</button>
        </>)}
        {s.tool === 'crop' && (<>
          <div className="chips" role="group" aria-label="En-boy oranı">
            {(['free', '1:1', '4:3', '16:9', '3:4', '9:16'] as const).map((r) => (
              <button key={r} className="chip" aria-pressed={o.cropRatio === r} onClick={() => { set({ cropRatio: r }); queueMicrotask(() => controller.applyRatioToCrop()) }}>{r === 'free' ? 'Serbest' : r}</button>
            ))}
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => s.crop && void s.cropTo(s.crop.rect)}><Icon name="i-check" />Kırp</button>
          <button className="btn btn-sm" onClick={() => s.resetCrop()}>Sıfırla</button>
          <span className="sep" />
          <button className="icon-btn" aria-label="Sola döndür" title="Sola döndür" onClick={() => void s.transform('rotL')}><Icon name="i-rotate-l" /></button>
          <button className="icon-btn" aria-label="Sağa döndür" title="Sağa döndür" onClick={() => void s.transform('rotR')}><Icon name="i-rotate-r" /></button>
          <button className="icon-btn" aria-label="Yatay çevir" title="Yatay çevir" onClick={() => void s.transform('flipH')}><Icon name="i-flip-h" /></button>
          <button className="icon-btn" aria-label="Dikey çevir" title="Dikey çevir" onClick={() => void s.transform('flipV')}><Icon name="i-flip-v" /></button>
          <AngleControl />
        </>)}
        {s.tool === 'text' && (<>
          <Num label="Punto" value={o.fontSize} min={12} max={400} onChange={(v) => set({ fontSize: v })} />
          <label>Yazı tipi
            <select value={o.fontFamily} onChange={(e) => set({ fontFamily: e.target.value as Opts['fontFamily'] })}>
              <option value="sans">Düz</option><option value="serif">Serif</option><option value="mono">Mono</option>
            </select>
          </label>
          <button className="chip" aria-pressed={o.bold} onClick={() => set({ bold: !o.bold })}>Kalın</button>
          {colors}
          <span className="muted">Tuvale dokun, yaz, Enter ile ekle (Shift+Enter yeni satır)</span>
        </>)}
        {s.tool === 'shape' && (<>
          <div className="seg seg-sm" role="group" aria-label="Şekil türü">
            {([['rect', 'Dikdörtgen'], ['ellipse', 'Elips'], ['line', 'Çizgi']] as const).map(([id, l]) => (
              <button key={id} aria-pressed={o.shapeKind === id} onClick={() => set({ shapeKind: id })}>{l}</button>
            ))}
          </div>
          {o.shapeKind !== 'line' && <button className="chip" aria-pressed={o.shapeFill} onClick={() => set({ shapeFill: !o.shapeFill })}>{o.shapeFill ? 'Dolu' : 'Çerçeve'}</button>}
          <Num label="Kalınlık" value={o.strokeW} min={1} max={80} onChange={(v) => set({ strokeW: v })} suffix="px" />
          {opacity}{colors}
        </>)}
        {s.tool === 'clone' && (<>
          <div className="seg seg-sm" role="group" aria-label="Klonlama kipi">
            <button aria-pressed={o.cloneMode === 'clone'} onClick={() => set({ cloneMode: 'clone' })}>Klonla</button>
            <button aria-pressed={o.cloneMode === 'heal'} onClick={() => set({ cloneMode: 'heal' })}>İyileştir</button>
          </div>
          <button className="btn btn-sm" aria-pressed={s.cloneSetting} onClick={() => { s.cloneSetting = !s.cloneSetting; s.notify() }}><Icon name="i-target" />Kaynak seç</button>
          <Num label="Boyut" value={o.cloneSize} min={4} max={300} onChange={(v) => set({ cloneSize: v })} suffix="px" />
          <Num label="Sertlik" value={Math.round(o.hardness * 100)} min={0} max={100} onChange={(v) => set({ hardness: v / 100 })} suffix="%" />
          <span className="muted">{s.cloneSource ? 'Kaynak hazır. Boyayarak kopyala.' : 'Alt+tıkla ya da “Kaynak seç”'}</span>
        </>)}
        {s.tool === 'blur' && (<>
          <Num label="Boyut" value={o.blurSize} min={4} max={300} onChange={(v) => set({ blurSize: v })} suffix="px" />
          <Num label="Güç" value={o.blurStrength} min={1} max={30} onChange={(v) => set({ blurStrength: v })} />
        </>)}
        {s.tool === 'hand' && <span className="muted">Sürükleyerek kaydır. İki parmakla yakınlaştır. Boşluk tuşuna basılı tutarak da kaydırabilirsin.</span>}
      </>)}
    </div>
  )
}

function AngleControl() {
  const s = useStore()
  const [cur, setCur] = useState(0)
  return (
    <label>
      Düzelt
      <input type="range" min={-45} max={45} step={1} value={cur} aria-label="Açı" onChange={(e) => setCur(Number(e.target.value))} />
      <span className="val">{cur}°</span>
      <button className="btn btn-sm" disabled={!cur} onClick={() => { const a = cur; setCur(0); void s.rotateFree(a) }}>Uygula</button>
    </label>
  )
}
