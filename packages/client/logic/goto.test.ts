import { describe, expect, it } from 'vitest'
import { moveGotoIndex } from './goto'

describe('moveGotoIndex', () => {
  it('wraps directly to the last item on ArrowUp from the first item', () => {
    expect(moveGotoIndex(0, -1, 3)).toBe(2)
    expect(moveGotoIndex(2, -1, 3)).toBe(1)
    expect(moveGotoIndex(1, -1, 3)).toBe(0)
  })

  it('wraps directly to the first item on ArrowDown from the last item', () => {
    expect(moveGotoIndex(0, 1, 3)).toBe(1)
    expect(moveGotoIndex(1, 1, 3)).toBe(2)
    expect(moveGotoIndex(2, 1, 3)).toBe(0)
  })

  it('keeps single-item and empty lists in bounds', () => {
    expect(moveGotoIndex(0, -1, 1)).toBe(0)
    expect(moveGotoIndex(0, 1, 1)).toBe(0)
    expect(moveGotoIndex(0, -1, 0)).toBe(0)
    expect(moveGotoIndex(0, 1, 0)).toBe(0)
  })

  it('recovers cleanly from out-of-bounds indices', () => {
    expect(moveGotoIndex(-1, -1, 3)).toBe(2)
    expect(moveGotoIndex(-1, 1, 3)).toBe(0)
    expect(moveGotoIndex(5, -1, 3)).toBe(2)
    expect(moveGotoIndex(5, 1, 3)).toBe(0)
  })
})
