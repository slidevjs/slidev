import type { SlidevConfig } from '@slidev/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTimer } from './useTimer'

const mocks = vi.hoisted(() => ({
  configs: { timer: 'countdown', duration: '30min' } as Pick<SlidevConfig, 'timer' | 'duration'>,
}))

vi.mock('../env', () => ({ configs: mocks.configs }))

vi.mock('../state/shared', async () => {
  const { reactive } = await import('vue')
  return {
    sharedState: reactive({
      timer: {
        status: 'stopped',
        slides: {},
        startedAt: 0,
        pausedAt: 0,
      },
    }),
  }
})

function displayAfter(mode: SlidevConfig['timer'], duration: string, elapsedSeconds: number) {
  mocks.configs.timer = mode
  mocks.configs.duration = duration
  const { timer, reset, resume, pause } = useTimer()
  reset()
  resume()
  vi.advanceTimersByTime(elapsedSeconds * 1000)
  pause()
  const { h, m, s } = timer.value
  return [h, m, s].filter(Boolean).join(':')
}

describe('useTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    [0, '30:00'],
    [60, '29:00'],
    [1800, '0:00'],
    [1800.5, '0:00'],
    [1801, '-0:01'],
    [1890, '-1:30'],
    [5465, '-1:01:05'],
  ])('counts down from 30min, %d seconds in', (elapsed, expected) => {
    expect(displayAfter('countdown', '30min', elapsed)).toBe(expected)
  })

  it('keeps counting up in stopwatch mode', () => {
    expect(displayAfter('stopwatch', '30min', 1890)).toBe('31:30')
  })
})
