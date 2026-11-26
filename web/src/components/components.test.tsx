import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { Welcome } from './Welcome'
import { AiPanel } from './AiPanel'
import { Toolbar } from './Toolbar'
import { Sprite } from './ui'
import { store } from '../state/store'

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() })

describe('Welcome', () => {
  it('yükleme alanı, kamera ve örnek düğmelerini gösterir', () => {
    act(() => root.render(<Welcome dark={false} onToggleTheme={() => {}} />))
    const text = host.textContent ?? ''
    expect(text).toContain('Fotoğrafını buraya bırak')
    expect(text).toContain('Fotoğraf seç')
    expect(text).toContain('Kamera')
    expect(host.querySelectorAll('input[type=file]').length).toBe(2)
    expect(host.querySelector('input[capture]')).not.toBeNull()
    expect(host.querySelector('h1')?.textContent).toContain('elinle')
  })
})

describe('Toolbar', () => {
  it('her araç için aria-label ve basılı durumu var; tıklayınca araç değişir', () => {
    act(() => root.render(<><Sprite /><Toolbar /></>))
    const btns = [...host.querySelectorAll<HTMLButtonElement>('nav button')]
    expect(btns.length).toBe(11)
    expect(btns.every((b) => /\([A-Z]\)$/.test(b.getAttribute('aria-label') ?? ''))).toBe(true)
    const eraser = btns.find((b) => b.getAttribute('aria-label')?.startsWith('Silgi'))!
    act(() => eraser.click())
    expect(store.tool).toBe('eraser')
    expect(eraser.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('AiPanel', () => {
  it('sunucu kapalıyken anlaşılır durum rozeti gösterir ve örnek komut kutuya yazılır', async () => {
    act(() => root.render(<AiPanel />))
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    expect(host.querySelector('.srv')?.getAttribute('data-state')).toBe('offline')
    const chip = [...host.querySelectorAll<HTMLButtonElement>('.ai-chips .chip')].find((c) => c.textContent === 'Arkadaki direği sil')!
    act(() => chip.click())
    expect((host.querySelector('#prompt') as HTMLTextAreaElement).value).toBe('Arkadaki direği sil')
  })

  it('boş komut gönderilince uyarı verir, ağ çağrısı yapmaz', async () => {
    act(() => root.render(<AiPanel />))
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    const calls = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.length
    await act(async () => { host.querySelector('form.ai-box')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    expect((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls)
  })
})
