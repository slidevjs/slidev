import { describe, expect, it } from 'vitest'
import { collectMathmlEquationLines } from '../client/mathml-lines'

function fakeElement(options: {
  parent?: Element | null
  closest?: Element | null
  children?: Element[]
} = {}) {
  const el = {
    parentElement: options.parent ?? null,
    closest: () => options.closest ?? null,
    querySelectorAll: () => options.children ?? [],
  }
  return el as unknown as Element
}

describe('collectMathmlEquationLines', () => {
  it('ignores nested multiline-equation tables when mapping equation lines', () => {
    const row1 = fakeElement()
    const row2 = fakeElement()
    const nestedRow = fakeElement()

    const outerTable = fakeElement({
      children: [row1, row2],
    })
    const nestedTable = fakeElement({
      parent: fakeElement({ closest: outerTable }),
      children: [nestedRow],
    })

    const root = fakeElement({
      children: [outerTable, nestedTable],
    })

    expect(collectMathmlEquationLines(root)).toEqual([
      [row1],
      [row2],
    ])
  })
})
