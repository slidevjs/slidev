import { parse, stringify } from '@slidev/parser/core'
import { describe, expect, it } from 'vitest'
import { moveSlides } from './slideReorder'

const deck = '---\ntheme: default\n---\n\n# A\n\n---\n\n# B\n\n---\nlayout: center\n---\n\n# C\n\n---\n\n# D\n'
function order(markdown: string) {
  return [
    ...markdown.matchAll(/^# (\w)/gm),
  ].map(m => m[1]).join(',')
}

async function move(from: number[], to: number) {
  const entry = await parse(deck, '/slides.md')
  const { changed, newIndex } = moveSlides({ [entry.filepath]: entry }, from.map(i => entry.slides[i]), entry, to)
  return {
    markdown: stringify(changed[0]),
    newIndex,
  }
}

describe('moveSlides', () => {
  it('moves a slide right after the target', async () => {
    const { markdown, newIndex } = await move([2], 0)
    expect(order(markdown)).toBe('A,C,B,D')
    expect(newIndex).toBe(1)
    expect(markdown).toContain('---\nlayout: center\n---\n\n# C')
  })

  it('keeps the order when dropping onto the previous slide or itself', async () => {
    expect((await move([1], 0)).markdown).toBe(deck)
    expect((await move([1], 1)).markdown).toBe(deck)
  })

  it('moves a slide to the end', async () => {
    expect(order((await move([1], 3)).markdown)).toBe('A,C,D,B')
  })

  it('moves multiple slides in their order', async () => {
    expect(order((await move([1, 2], 3)).markdown)).toBe('A,D,B,C')
  })

  it('moves a slide out of an imported file', async () => {
    const entry = await parse(deck, '/slides.md')
    const imported = await parse('# X\n\n---\n\n# Y\n', '/imported.md')
    const { changed } = moveSlides({ [entry.filepath]: entry, [imported.filepath]: imported }, [imported.slides[1]], entry, 0)
    expect(changed.map(m => [
      m.filepath,
      order(stringify(m)),
    ])).toEqual([
      ['/slides.md', 'A,Y,B,C,D'],
      ['/imported.md', 'X'],
    ])
  })
})
