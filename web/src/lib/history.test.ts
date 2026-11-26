import { describe, expect, it, vi } from 'vitest'
import { History } from './history'

describe('History', () => {
  it('geri al / ileri al ve etiketler', () => {
    const h = new History<number>()
    h.reset(0)
    h.push(1, 'bir'); h.push(2, 'iki')
    expect(h.canUndo).toBe(true); expect(h.canRedo).toBe(false)
    expect(h.undoLabel).toBe('iki')
    expect(h.undo()?.state).toBe(1)
    expect(h.redoLabel).toBe('iki')
    expect(h.redo()?.state).toBe(2)
    expect(h.undo()?.state).toBe(1)
    expect(h.undo()?.state).toBe(0)
    expect(h.undo()).toBeUndefined()
  })
  it('geri aldıktan sonra yeni adım ileri yığını siler', () => {
    const drop = vi.fn()
    const h = new History<number>(30, drop)
    h.reset(0); h.push(1, 'a'); h.push(2, 'b')
    h.undo()
    h.push(9, 'c')
    expect(h.canRedo).toBe(false)
    expect(h.labels).toEqual(['Açıldı', 'a', 'c'])
    expect(drop).toHaveBeenCalledWith(2)
  })
  it('sınırı aşınca en eskiyi atar', () => {
    const h = new History<number>(3)
    h.reset(0); h.push(1, 'a'); h.push(2, 'b'); h.push(3, 'c')
    expect(h.length).toBe(3)
    expect(h.first?.state).toBe(1)
    expect(h.position).toBe(2)
  })
  it('jump belirli adıma gider', () => {
    const h = new History<string>()
    h.reset('x'); h.push('y', 'a'); h.push('z', 'b')
    expect(h.jump(0)?.state).toBe('x')
    expect(h.canRedo).toBe(true)
    expect(h.jump(7)).toBeUndefined()
  })
})
