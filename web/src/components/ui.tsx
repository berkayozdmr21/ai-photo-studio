import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import spriteSvg from '../assets/icons.svg?raw'

export function Sprite() {
  return <div aria-hidden="true" style={{ display: 'none' }} dangerouslySetInnerHTML={{ __html: spriteSvg }} />
}

export function Icon({ name, size }: { name: string; size?: number }) {
  return (
    <svg className="ic" aria-hidden="true" focusable="false" style={size ? { width: size, height: size } : undefined}>
      <use href={`#${name}`} />
    </svg>
  )
}

interface SliderProps {
  label: string
  id?: string
  min: number
  max: number
  step?: number
  value: number
  onInput: (v: number) => void
  /** Bırakıldığında (geçmişe yazmak için) */
  onCommit?: (v: number) => void
  format?: (v: number) => string
  className?: string
}

export function Slider({ label, id, min, max, step = 1, value, onInput, onCommit, format, className }: SliderProps) {
  const auto = useId()
  const rid = id ?? auto
  const ref = useRef<HTMLInputElement>(null)
  const commit = useRef(onCommit)
  commit.current = onCommit
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fn = () => commit.current?.(Number(el.value))
    el.addEventListener('change', fn) // aralık girdisinde "change" yalnızca bırakıldığında tetiklenir
    return () => el.removeEventListener('change', fn)
  }, [])
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={rid}>{label}</label>
      <input ref={ref} id={rid} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onInput(Number(e.target.value))} />
      <output htmlFor={rid}>{format ? format(value) : value}</output>
    </div>
  )
}

export function Segment<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Chip({ children, pressed, onClick }: { children: ReactNode; pressed?: boolean; onClick: () => void }) {
  return <button type="button" className="chip" aria-pressed={pressed} onClick={onClick}>{children}</button>
}

export const PALETTE = [
  { name: 'Mürekkep', hex: '#1B1A17' },
  { name: 'Kızıl', hex: '#D2401C' },
  { name: 'Hardal', hex: '#D9A21B' },
  { name: 'Yeşil', hex: '#2F6B3F' },
  { name: 'Lacivert', hex: '#23406B' },
  { name: 'Kâğıt', hex: '#F4EFE6' },
  { name: 'Beyaz', hex: '#FFFFFF' },
]
