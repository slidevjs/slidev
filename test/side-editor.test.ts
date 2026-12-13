import type { SlidePatch } from '@slidev/types'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { parseSideEditorContent } from '../packages/client/logic/sideEditor'

describe('side editor', () => {
  it('extracts frontmatter-only slide content', () => {
    expect(parseSideEditorContent(`---
layout: image
image: /example.png
---`)).toEqual({
      content: '',
      frontmatterRaw: 'layout: image\nimage: /example.png',
    })
  })

  it('extracts frontmatter from slides with body content', () => {
    expect(parseSideEditorContent(`---
layout: center
---

# Hello`)).toEqual({
      content: '\n# Hello',
      frontmatterRaw: 'layout: center',
    })
  })
})

vi.mock('../packages/client/logic/slides', () => ({}))

describe('side editor saves', () => {
  const url = '/__slidev/slides/2.json'
  const firstUrl = '/__slidev/slides/1.json'
  const slide = { content: '\n# Two', frontmatterRaw: 'layout: default' }

  beforeEach(() => {
    vi.resetModules() // useDynamicSlideInfo caches slide data by number.
    vi.useFakeTimers()
    vi.stubGlobal('__SLIDEV_HAS_SERVER__', true)
    vi.stubGlobal('__DEV__', false)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  async function setup(initialNote = 'old note') {
    const { useSideEditor } = await import('../packages/client/composables/useSideEditor')
    const post = vi.fn<(url: string, body: SlidePatch) => Promise<void>>()
    const slides: Record<string, { source: { contentRaw: string }, note: string, frontmatterRaw?: string }> = {
      [firstUrl]: {
        source: { contentRaw: '# One' },
        note: 'first note',
      },
      [url]: {
        source: { contentRaw: '# Two' },
        note: initialNote,
        frontmatterRaw: 'layout: default',
      },
    }
    vi.stubGlobal('fetch', async (path: string, options: RequestInit) => {
      if (options.method === 'POST') {
        const body = JSON.parse(String(options.body))
        await post(path, body)
        Object.assign(slides[path], body)
      }
      return Response.json(slides[path])
    })
    const current = ref(2)
    const focused = ref(false)
    const scope = effectScope()
    onTestFinished(() => scope.stop())
    const editor = scope.run(() => useSideEditor(current, focused))!
    return { ...editor, current, focused, post }
  }

  it.each(['old note', ''])('omits untouched notes on load and content-only saves (note: "%s")', async (initialNote) => {
    const { content, note, post, save } = await setup(initialNote)
    expect(content.value).toBe('')
    await save()
    await vi.advanceTimersByTimeAsync(501)
    expect(note.value).toBe(initialNote)
    expect(post).not.toHaveBeenCalled()

    content.value = content.value.replace('# Two', '# Updated')
    await vi.advanceTimersByTimeAsync(501)
    expect(post).toHaveBeenCalledExactlyOnceWith(url, { content: '\n# Updated', frontmatterRaw: 'layout: default' })
  })

  it('sends an explicit clear once after rewriting a note', async () => {
    const { note, post, save } = await setup()
    await vi.advanceTimersByTimeAsync(501)
    note.value = 'edited note'
    await vi.advanceTimersByTimeAsync(501)
    note.value = ''
    await vi.advanceTimersByTimeAsync(501)
    expect(post).toHaveBeenCalledTimes(2)
    expect(post).toHaveBeenNthCalledWith(1, url, { ...slide, note: 'edited note' })
    expect(post).toHaveBeenNthCalledWith(2, url, { ...slide, note: '' })

    await save()
    expect(post).toHaveBeenCalledTimes(3)
    expect(post).toHaveBeenNthCalledWith(3, url, slide)
  })

  it.each([true, false])('flushes a throttled clear in order to the original slide (focused: %s)', async (inputting) => {
    const { note, post, current, focused } = await setup()
    await vi.advanceTimersByTimeAsync(501)
    const firstSave = Promise.withResolvers<void>()
    post.mockReturnValueOnce(firstSave.promise)
    focused.value = inputting
    note.value = 'edited note'
    await nextTick()
    note.value = ''
    await nextTick()
    current.value = 1
    await vi.advanceTimersByTimeAsync(501)
    expect(note.value).toBe('first note')
    expect(post).toHaveBeenCalledExactlyOnceWith(url, { ...slide, note: 'edited note' })

    firstSave.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(post).toHaveBeenNthCalledWith(2, url, { ...slide, note: '' })
    expect(note.value).toBe('first note')
    note.value = 'updated first note'
    await vi.advanceTimersByTimeAsync(501)
    expect(post).toHaveBeenCalledTimes(3)
    expect(post).toHaveBeenNthCalledWith(3, firstUrl, { content: '# One', note: 'updated first note' })
  })
})
