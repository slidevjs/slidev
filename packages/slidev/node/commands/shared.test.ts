import { describe, expect, it } from 'vitest'
import { resolveDeckNames } from './shared'

describe('resolveDeckNames', () => {
  it.each([
    [
      'uses the file name',
      ['intro.md', 'talks/workshop.md', 'v1.0'],
      ['intro', 'workshop', 'v1.0'],
    ],
    [
      'adds the folder to a shared file name',
      ['a/slides.md', 'b/slides.md', 'c/slides.md'],
      ['a-slides', 'b-slides', 'c-slides'],
    ],
    [
      'leaves other entries alone',
      ['a/slides.md', 'intro.md', 'b/slides.md'],
      ['a-slides', 'intro', 'b-slides'],
    ],
    [
      'starts at the first folder that differs',
      ['talks/2025/vue/slides.md', 'talks/2026/vue/slides.md'],
      ['2025-vue-slides', '2026-vue-slides'],
    ],
    [
      'starts at the same folder for every entry',
      ['talks/a/slides.md', 'talks/b/slides.md', 'other/slides.md'],
      ['talks-a-slides', 'talks-b-slides', 'other-slides'],
    ],
    [
      'drops the colon of a Windows drive',
      ['C:/slides.md', 'D:/slides.md'],
      ['C-slides', 'D-slides'],
    ],
    [
      'keeps the name of the outermost entry',
      ['slides.md', 'a/slides.md'],
      ['slides', 'a-slides'],
    ],
    [
      'handles a folder named like the file',
      ['slides/slides.md', 'slides.md'],
      ['slides-slides', 'slides'],
    ],
    [
      'handles absolute and relative paths',
      ['/talks/a/slides.md', '/talks/b/../b/slides.md'],
      ['a-slides', 'b-slides'],
    ],
    [
      'never reuses the name of another entry',
      ['a/slides.md', 'b/slides.md', 'a-slides.md'],
      ['a-slides-2', 'b-slides', 'a-slides'],
    ],
    [
      'tells apart folders that join to the same name',
      ['a-b/slides.md', 'a/b/slides.md', 'a/b-slides.md'],
      ['a-b-slides', 'a-b-slides-2', 'b-slides'],
    ],
    [
      'gives the same file the same name',
      ['slides.md', './slides.md', 'slides'],
      ['slides', 'slides', 'slides'],
    ],
  ])('%s', (_, entries, names) => {
    expect(resolveDeckNames(entries)).toEqual(names)
  })
})
