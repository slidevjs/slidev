import type { SlideRoute } from '@slidev/types'
import { describe, expect, it } from 'vitest'
import { formatGridCoord, getGridColumns, getGridTarget, hasSlideGrid } from './grid'

function makeSlides(positions: [number, number][]): SlideRoute[] {
  return positions.map(([gridCol, gridRow], idx) => ({
    no: idx + 1,
    meta: {
      slide: { gridCol, gridRow },
    },
  } as SlideRoute))
}

describe('slide grid utilities', () => {
  it('detects whether a deck uses a 2D grid', () => {
    expect(hasSlideGrid(makeSlides([
      [0, 0],
      [1, 0],
      [2, 0],
    ]))).toBe(false)
    expect(hasSlideGrid(makeSlides([
      [0, 0],
      [0, 1],
      [1, 0],
    ]))).toBe(true)
  })

  it('formats 1-based column.row coordinates', () => {
    expect(formatGridCoord(0, 0)).toBe('1.1')
    expect(formatGridCoord(1, 2)).toBe('2.3')
    expect(formatGridCoord()).toBe('1.1')
  })

  it('groups slides into ordered columns', () => {
    const slides = makeSlides([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [2, 0],
    ])
    const columns = getGridColumns(slides)
    expect(columns.map(col => col.map(s => s.no))).toEqual([
      [1, 2, 3],
      [4, 5],
      [6],
    ])
  })

  it('resolves 4-way grid targets with column-top horizontal jumps and boundary stops', () => {
    const slides = makeSlides([
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 0],
    ])
    expect(getGridTarget(slides, 1, -1, 0)).toBeUndefined()
    expect(getGridTarget(slides, 1, 0, -1)).toBeUndefined()
    expect(getGridTarget(slides, 1, 0, 1)?.no).toBe(2)
    expect(getGridTarget(slides, 2, 0, 1)).toBeUndefined()
    expect(getGridTarget(slides, 2, 1, 0)?.no).toBe(3)
    expect(getGridTarget(slides, 4, -1, 0)?.no).toBe(1)
    expect(getGridTarget(slides, 4, 1, 0)?.no).toBe(5)
    expect(getGridTarget(slides, 5, 1, 0)).toBeUndefined()
  })
})
