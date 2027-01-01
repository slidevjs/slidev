import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDragElementsUpdater } from './useDragElements'

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
}))

vi.mock('./useSlideInfo', async () => {
  const { ref } = await import('vue')
  return {
    useDynamicSlideInfo: () => ({
      info: ref({ content: '', frontmatter: {} }),
      update: mocks.update,
    }),
  }
})

vi.mock('../utils', () => ({}))
vi.mock('../constants', () => ({}))
vi.mock('../state', () => ({}))
vi.mock('./useNav', () => ({}))
vi.mock('./useSlideBounds', () => ({}))

describe('useDragElementsUpdater', () => {
  // The patch shares `dragPos` with later moves, so copy it when it is sent.
  const sent: unknown[] = []

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('__DEV__', true)
    vi.stubGlobal('__SLIDEV_FEATURE_EDITOR__', true)
    sent.length = 0
    mocks.update.mockReset()
    mocks.update.mockImplementation(async (data) => {
      sent.push(JSON.parse(JSON.stringify(data)))
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function patch(pos: string) {
    return {
      frontmatter: {
        dragPos: { box: pos },
      },
      skipHmr: true,
    }
  }

  it('sends a move made while the previous position is being saved', async () => {
    let finishSave!: () => void
    mocks.update.mockImplementationOnce((data) => {
      sent.push(JSON.parse(JSON.stringify(data)))
      return new Promise<void>(resolve => finishSave = resolve)
    })
    const updater = useDragElementsUpdater(1)

    updater('box', '10,20,100,50', 'frontmatter')
    await vi.advanceTimersByTimeAsync(500)
    expect(sent).toEqual([
      patch('10,20,100,50'),
    ])

    updater('box', '30,40,100,50', 'frontmatter')
    finishSave()
    await vi.advanceTimersByTimeAsync(500)
    expect(sent).toEqual([
      patch('10,20,100,50'),
      patch('30,40,100,50'),
    ])
  })

  it('saves only the last of several moves within the delay', async () => {
    const updater = useDragElementsUpdater(2)

    updater('box', '10,20,100,50', 'frontmatter')
    await vi.advanceTimersByTimeAsync(100)
    updater('box', '30,40,100,50', 'frontmatter')
    await vi.advanceTimersByTimeAsync(100)
    updater('box', '50,60,100,50', 'frontmatter')
    await vi.advanceTimersByTimeAsync(500)
    expect(sent).toEqual([
      patch('50,60,100,50'),
    ])
  })

  it('does not save again without a further move', async () => {
    const updater = useDragElementsUpdater(3)

    updater('box', '10,20,100,50', 'frontmatter')
    await vi.advanceTimersByTimeAsync(500)
    await vi.advanceTimersByTimeAsync(5000)
    expect(sent).toEqual([
      patch('10,20,100,50'),
    ])
  })
})
