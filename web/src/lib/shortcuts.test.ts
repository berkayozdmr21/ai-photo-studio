import { describe, expect, it } from 'vitest'
import { TOOLS, resolveShortcut } from './shortcuts'

describe('klavye kısayolları', () => {
  it('araç harfleri', () => {
    expect(resolveShortcut({ key: 'b' })).toEqual({ type: 'tool', tool: 'brush' })
    expect(resolveShortcut({ key: 'E' })).toEqual({ type: 'tool', tool: 'eraser' })
    expect(resolveShortcut({ key: 'g' })).toEqual({ type: 'tool', tool: 'fill' })
  })
  it('her aracın tekil kısayolu var', () => {
    const keys = TOOLS.map((t) => t.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('geri / ileri al', () => {
    expect(resolveShortcut({ key: 'z', ctrlKey: true })).toEqual({ type: 'undo' })
    expect(resolveShortcut({ key: 'z', ctrlKey: true, shiftKey: true })).toEqual({ type: 'redo' })
    expect(resolveShortcut({ key: 'Z', metaKey: true, shiftKey: true })).toEqual({ type: 'redo' })
    expect(resolveShortcut({ key: 'y', ctrlKey: true })).toEqual({ type: 'redo' })
  })
  it('görünüm ve fırça boyutu', () => {
    expect(resolveShortcut({ key: '0', ctrlKey: true })).toEqual({ type: 'zoomFit' })
    expect(resolveShortcut({ key: ']' })).toEqual({ type: 'brushSize', delta: 1 })
    expect(resolveShortcut({ key: '[' })).toEqual({ type: 'brushSize', delta: -1 })
  })
  it('tanınmayan ve Alt kombinasyonları yok sayılır', () => {
    expect(resolveShortcut({ key: 'q' })).toBeNull()
    expect(resolveShortcut({ key: 'b', altKey: true })).toBeNull()
    expect(resolveShortcut({ key: 'k', ctrlKey: true })).toBeNull()
  })
})
