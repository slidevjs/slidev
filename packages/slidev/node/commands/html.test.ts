import type { ResolvedSlidevOptions } from '@slidev/types'
import { resolve } from 'pathe'
import { describe, expect, it } from 'vitest'
import { getHtmlOutput } from './html'

function createOptions(exportFilename = '', entry = '/project/slides.md') {
  return {
    entry,
    data: {
      config: { exportFilename },
    },
  } as unknown as ResolvedSlidevOptions
}

describe('getHtmlOutput', () => {
  it('defaults to <entry>-export.html', () => {
    expect(getHtmlOutput({ entry: 'slides.md' }, createOptions())).toBe(resolve('slides-export.html'))
  })

  it('uses exportFilename when --output is not specified', () => {
    expect(getHtmlOutput({ entry: 'slides.md' }, createOptions('my-talk'))).toBe(resolve('my-talk.html'))
  })

  it('prefers --output and avoids duplicating .html extension', () => {
    expect(getHtmlOutput({ entry: 'slides.md', output: 'out/deck' }, createOptions('my-talk'))).toBe(resolve('out/deck.html'))
    expect(getHtmlOutput({ entry: 'slides.md', output: 'out/deck.html' }, createOptions('my-talk'))).toBe(resolve('out/deck.html'))
  })
})
