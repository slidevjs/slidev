import type { SlideRoute } from '@slidev/types'
import { describe, expect, it, vi } from 'vitest'
import { getCurrentTransition } from './transition'

vi.mock('../env', () => ({
  configs: { transition: 'slide-left' },
}))

function makeRoute(transition?: string) {
  return {
    meta: { transition },
  } as unknown as SlideRoute
}

describe('getCurrentTransition', () => {
  it('uses the transition of the slide being left when going forward', () => {
    const transition = getCurrentTransition(1, makeRoute('fade'), makeRoute('slide-up'))
    expect(transition?.name).toBe('slide-up')
  })

  it('uses the transition of the target slide when going backward', () => {
    const transition = getCurrentTransition(-1, makeRoute('slide-up'), makeRoute('fade'))
    expect(transition?.name).toBe('slide-down')
  })

  it('follows the vertical axis in a 2D grid', () => {
    expect(getCurrentTransition(1, makeRoute(), makeRoute(), 'vertical')?.name).toBe('slide-up')
    expect(getCurrentTransition(-1, makeRoute(), makeRoute(), 'vertical')?.name).toBe('slide-down')
  })

  it('follows the horizontal axis in a 2D grid', () => {
    const transition = getCurrentTransition(1, makeRoute(), makeRoute('slide-up'), 'horizontal')
    expect(transition?.name).toBe('slide-left')
    expect(getCurrentTransition(-1, makeRoute('slide-up'), makeRoute(), 'horizontal')?.name).toBe('slide-right')
  })

  it('leaves non-slide transitions untouched', () => {
    const transition = getCurrentTransition(1, makeRoute(), makeRoute('fade'), 'vertical')
    expect(transition?.name).toBe('fade')
  })
})
