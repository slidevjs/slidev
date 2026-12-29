import { parse } from '@slidev/parser/core'
import { describe, expect, it } from 'vitest'
import { canDeleteSlide, getSlideDeletionLines, hasSameSlides } from './slideDeletion'

async function deleteSlide(markdown: string, index: number) {
  const data = await parse(markdown, '/slides.md')
  const range = getSlideDeletionLines(data.slides, index)
  if (!range)
    return undefined
  const lines = markdown.split('\n')
  const kept = [
    ...lines.slice(0, range.startLine),
    ...lines.slice(range.endLine),
  ]
  return range.endLine >= lines.length
    ? `${kept.join('\n')}\n`
    : kept.join('\n')
}

const deck = [
  '---',
  'theme: default',
  'title: Deck',
  '---',
  '',
  '# A',
  '',
  '---',
  '',
  '# B',
  '',
  '---',
  'layout: center',
  '---',
  '',
  '# C',
  '',
].join('\n')

describe('getSlideDeletionLines', () => {
  it('removes a middle slide without frontmatter', async () => {
    expect(await deleteSlide(deck, 1)).toBe([
      '---',
      'theme: default',
      'title: Deck',
      '---',
      '',
      '# A',
      '',
      '---',
      'layout: center',
      '---',
      '',
      '# C',
      '',
    ].join('\n'))
  })

  it('removes the last slide together with its frontmatter', async () => {
    expect(await deleteSlide(deck, 2)).toBe([
      '---',
      'theme: default',
      'title: Deck',
      '---',
      '',
      '# A',
      '',
      '---',
      '',
      '# B',
      '',
      '',
    ].join('\n'))
  })

  it('removes a slide whose frontmatter starts at the separator', async () => {
    const markdown = [
      '# A',
      '',
      '---',
      'layout: center',
      '---',
      '',
      '# B',
      '',
      '---',
      '',
      '# C',
      '',
    ].join('\n')
    expect(await deleteSlide(markdown, 1)).toBe([
      '# A',
      '',
      '---',
      '',
      '# C',
      '',
    ].join('\n'))
  })

  it('refuses to remove the first slide, which holds the headmatter', async () => {
    expect(await deleteSlide(deck, 0)).toBeUndefined()
  })

  it('refuses to remove the only slide', async () => {
    expect(await deleteSlide('# Only\n', 0)).toBeUndefined()
  })

  it('refuses an index outside the document', async () => {
    expect(await deleteSlide(deck, 3)).toBeUndefined()
    expect(await deleteSlide(deck, -1)).toBeUndefined()
  })

  it('keeps separators inside HTML comments and code fences', async () => {
    const markdown = [
      '# A',
      '',
      '---',
      '',
      '# B',
      '',
      '<!--',
      '---',
      '-->',
      '',
      '```md',
      '---',
      '```',
      '',
      '---',
      '',
      '# C',
      '',
    ].join('\n')
    expect(await deleteSlide(markdown, 2)).toBe([
      '# A',
      '',
      '---',
      '',
      '# B',
      '',
      '<!--',
      '---',
      '-->',
      '',
      '```md',
      '---',
      '```',
      '',
      '',
    ].join('\n'))
  })

  it('keeps the notes of other slides', async () => {
    const markdown = [
      '# A',
      '',
      '<!-- note A -->',
      '',
      '---',
      '',
      '# B',
      '',
      '<!-- note B -->',
      '',
    ].join('\n')
    expect(await deleteSlide(markdown, 1)).toBe([
      '# A',
      '',
      '<!-- note A -->',
      '',
      '',
    ].join('\n'))
  })
})

describe('canDeleteSlide', () => {
  async function deletable(markdown: string) {
    const data = await parse(markdown, '/slides.md')
    return data.slides.map(slide => canDeleteSlide(data, slide))
  }

  it('allows ordinary slides after the first one', async () => {
    expect(await deletable(deck)).toEqual([false, true, true])
  })

  it('refuses slides that import another file', async () => {
    expect(await deletable('# A\n\n---\nsrc: ./other.md\n---\n')).toEqual([false, false])
  })

  it('refuses nested slides and their parent', async () => {
    const markdown = [
      '# A',
      '',
      '---',
      '',
      '# Parent',
      '',
      '---',
      'nested: true',
      '---',
      '',
      '# Child',
      '',
      '---',
      '',
      '# D',
      '',
    ].join('\n')
    expect(await deletable(markdown)).toEqual([false, false, false, true])
  })

  it('refuses slides of other Markdown files', async () => {
    const entry = await parse(deck, '/slides.md')
    const other = await parse(deck, '/other.md')
    expect(canDeleteSlide(entry, other.slides[1])).toBe(false)
  })
})

describe('hasSameSlides', () => {
  it('detects a removed slide even when an identical slide takes its index', async () => {
    const before = await parse('# Cover\n\n---\n\n# X\n\n---\n\n# B\n\n---\n\n# X\n\n---\n\n# End\n', '/slides.md')
    const after = await parse('# Cover\n\n---\n\n# X\n\n---\n\n# End\n', '/slides.md')
    expect(after.slides[1].raw).toBe(before.slides[1].raw)
    expect(hasSameSlides(before, after)).toBe(false)
  })

  it('accepts the same deck', async () => {
    expect(hasSameSlides(await parse(deck, '/slides.md'), await parse(deck, '/slides.md'))).toBe(true)
  })
})
