import type { SlidevConfig } from '@slidev/types'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { useTimer } from './useTimer'
import { useTimesplit } from './useTimesplit'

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

function createTimer() {
  const scope = effectScope()
  onTestFinished(() => scope.stop())
  return scope.run(useTimer)!
}

function displayAfter(mode: SlidevConfig['timer'], duration: string, elapsedSeconds: number) {
  mocks.configs.timer = mode
  mocks.configs.duration = duration
  const { timer, reset, resume, pause } = createTimer()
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
    vi.restoreAllMocks()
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

  it('hides missing or invalid targets and recovers when the slide is edited', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const inputs = ref([
      { no: 4, timesplit: 'invalid' },
    ])
    const target = useTimesplit(inputs, ref(1), ref(60))
    expect(target.value).toBeUndefined()
    expect(warn).toHaveBeenCalledWith('[Slidev]', expect.objectContaining({
      message: expect.stringContaining('slide 4'),
    }))

    inputs.value[0].timesplit = '5m'
    expect(target.value?.time).toBe('4:00')
    inputs.value = []
    expect(target.value).toBeUndefined()
  })

  it.each(['stopwatch', 'countdown'] as const)('paces slides by elapsed time in %s mode', async (mode) => {
    mocks.configs.timer = mode
    mocks.configs.duration = '20m'
    const clock = createTimer()
    clock.reset()
    const slide = ref(4)
    const target = useTimesplit(ref([
      { no: 4, timesplit: '5m' },
      { no: 9, timesplit: '+3m' },
    ]), slide, clock.passed)

    clock.resume()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(target.value).toEqual({ slide: 4, time: '0:00', overtime: false })
    slide.value = 5
    expect(target.value).toEqual({ slide: 9, time: '3:00', overtime: false })
    slide.value = 7
    await vi.advanceTimersByTimeAsync(160_000)
    expect(target.value).toEqual({ slide: 9, time: '0:20', overtime: false })

    clock.pause()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(target.value?.time).toBe('0:20')
    clock.resume()
    slide.value = 9
    await vi.advanceTimersByTimeAsync(30_000)
    expect(target.value).toEqual({ slide: 9, time: '0:10', overtime: true })
    slide.value = 10
    expect(target.value).toBeUndefined()
    slide.value = 4
    expect(target.value).toEqual({ slide: 4, time: '3:10', overtime: true })
    clock.reset()
    expect(target.value).toEqual({ slide: 4, time: '5:00', overtime: false })
  })

  it('keeps ticking when another view resumes a locally paused timer', async () => {
    const clicker = createTimer()
    const presenter = createTimer()
    clicker.reset()
    clicker.resume()
    await vi.advanceTimersByTimeAsync(1000)
    clicker.pause()
    await vi.advanceTimersByTimeAsync(2000)
    expect(clicker.passed.value).toBe(1)

    presenter.resume()
    expect(clicker.passed.value).toBe(1)
    await vi.advanceTimersByTimeAsync(3000)
    expect(clicker.passed.value).toBe(4)
    presenter.pause()
    await vi.advanceTimersByTimeAsync(1000)
    expect(clicker.passed.value).toBe(4)
    expect(vi.getTimerCount()).toBe(0)
    presenter.reset()
    expect(clicker.passed.value).toBe(0)
  })

  it('keeps ticking when joining a running timer', async () => {
    const presenter = createTimer()
    presenter.reset()
    presenter.resume()
    await vi.advanceTimersByTimeAsync(2000)

    const clicker = createTimer()
    expect(clicker.passed.value).toBe(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(clicker.passed.value).toBe(3)
  })
})
