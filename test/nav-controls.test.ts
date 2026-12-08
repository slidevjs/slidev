import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isInteractiveTarget, NAV_CORNER_TRIGGER_SIZE, shouldRevealNavControls } from '../packages/client/logic/navControls'

class FakeElement {
  constructor(
    private readonly selectors: Set<string> = new Set(),
    public readonly parent: FakeElement | null = null,
  ) {}

  closest(selectorList: string): FakeElement | null {
    const parts = selectorList.split(',').map(s => s.trim())
    if (parts.some(p => this.selectors.has(p)))
      return this
    return this.parent?.closest(selectorList) ?? null
  }
}

describe('navControls corner trigger', () => {
  const originalElement = globalThis.Element

  beforeAll(() => {
    globalThis.Element = FakeElement as unknown as typeof Element
  })

  afterAll(() => {
    globalThis.Element = originalElement
  })

  const containerRect = { left: 0, bottom: 720 }

  it('identifies interactive targets and their descendants', () => {
    const anchor = new FakeElement(new Set(['a']))
    const anchorChild = new FakeElement(new Set(), anchor)
    const button = new FakeElement(new Set(['button']))
    const plainDiv = new FakeElement(new Set())

    expect(isInteractiveTarget(anchor as unknown as EventTarget)).toBe(true)
    expect(isInteractiveTarget(anchorChild as unknown as EventTarget)).toBe(true)
    expect(isInteractiveTarget(button as unknown as EventTarget)).toBe(true)
    expect(isInteractiveTarget(plainDiv as unknown as EventTarget)).toBe(false)
    expect(isInteractiveTarget(null)).toBe(false)
  })

  it('reveals controls only inside the bottom-left corner when not over an interactive element', () => {
    const plainTarget = new FakeElement() as unknown as EventTarget

    expect(shouldRevealNavControls({
      clientX: 20,
      clientY: 700,
      containerRect,
      target: plainTarget,
    })).toBe(true)

    expect(shouldRevealNavControls({
      clientX: NAV_CORNER_TRIGGER_SIZE,
      clientY: 720 - NAV_CORNER_TRIGGER_SIZE,
      containerRect,
      target: plainTarget,
    })).toBe(true)

    // Outside corner horizontally (e.g. "Learn more" link area at x ~ 74+)
    expect(shouldRevealNavControls({
      clientX: 120,
      clientY: 680,
      containerRect,
      target: plainTarget,
    })).toBe(false)

    // Outside corner vertically
    expect(shouldRevealNavControls({
      clientX: 20,
      clientY: 650,
      containerRect,
      target: plainTarget,
    })).toBe(false)

    // Outside container bounds
    expect(shouldRevealNavControls({
      clientX: -5,
      clientY: 700,
      containerRect,
      target: plainTarget,
    })).toBe(false)
  })

  it('does not reveal controls when hovering an interactive element inside the corner', () => {
    const anchor = new FakeElement(new Set(['a']))
    const anchorSpan = new FakeElement(new Set(), anchor)

    expect(shouldRevealNavControls({
      clientX: 20,
      clientY: 700,
      containerRect,
      target: anchor as unknown as EventTarget,
    })).toBe(false)

    expect(shouldRevealNavControls({
      clientX: 20,
      clientY: 700,
      containerRect,
      target: anchorSpan as unknown as EventTarget,
    })).toBe(false)
  })
})
