import type { TocItem } from '@slidev/types'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { createSSRApp, h, inject, ref, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { useTocTree } from '../composables/useTocTree'
import { getPrintSlideAnchorId } from '../logic/slidePath'
import { slides } from '../logic/slides'
import Link from './Link.vue'
import TocList from './TocList.vue'

vi.mock('../composables/useNav', () => ({
  useNav: () => inject('nav'),
}))
vi.mock('#slidev/title-renderer', () => ({
  default: ({ no }: { no: number }) => String(no),
}))
vi.mock('#slidev/slides', async () => {
  const { shallowRef } = await import('vue')
  return {
    slides: shallowRef([
      { title: 'Index', level: 1, frontmatter: {} },
      { title: 'Second', level: 1, frontmatter: {} },
      {
        title: 'Nested',
        level: 2,
        frontmatter: { routeAlias: 'intro' },
      },
      {
        title: 'Numeric alias',
        level: 3,
        frontmatter: { routeAlias: '3' },
      },
    ].map((slide, i) => ({
      no: i + 1,
      meta: { slide },
    }))),
  }
})

async function tocLinks(mode: 'play' | 'presenter' | 'print') {
  const list = useTocTree(slides, ref(1), shallowRef(slides.value[0]))
  const app = createSSRApp(TocList, { list: list.value })
  app.provide('nav', {
    isPrintMode: ref(mode === 'print'),
    isPresenter: ref(mode === 'presenter'),
  })
  app.component('Link', Link)
  app.component('RouterLink', ({ to }) => h('a', { href: to }))

  const html = await renderToString(app)
  expect(html).toContain('slidev-toc-list-level-2')
  return Array.from(html.matchAll(/href="([^"]+)"/g), match => match[1])
}

describe('tocList', () => {
  it('skips route searches for slides without aliases', () => {
    const original = slides.value
    slides.value = original.slice(0, 2)
    const find = vi.spyOn(slides.value, 'find')
    onTestFinished(() => {
      find.mockRestore()
      slides.value = original
    })

    const list = useTocTree(slides, ref(1), shallowRef(slides.value[0]))
    expect(list.value.map(item => item.path)).toEqual(['/1', '/2'])
    expect(find).not.toHaveBeenCalled()
  })

  it.each([
    {
      levels: [2, 2, 2],
      outline: ['1', '2', '3'],
    },
    {
      levels: [2, 3, 2],
      outline: ['1', '-2', '3'],
    },
    {
      levels: [1, 3, 3],
      outline: ['1', '-2', '-3'],
    },
    {
      levels: [1, 2, 3, 2, 1],
      outline: ['1', '-2', '--3', '-4', '5'],
    },
  ])('nests slides only under a higher title: $levels', ({ levels, outline }) => {
    const original = slides.value
    slides.value = levels.map((level, i) => ({
      no: i + 1,
      meta: {
        slide: { title: `Slide ${i + 1}`, level, frontmatter: {} },
      },
    })) as any
    onTestFinished(() => {
      slides.value = original
    })

    const toOutline = (items: TocItem[], prefix = ''): string[] =>
      items.flatMap(({ no, children }) => [
        prefix + no,
        ...toOutline(children, `${prefix}-`),
      ])
    const list = useTocTree(slides, ref(1), shallowRef(slides.value[0]))
    expect(toOutline(list.value)).toEqual(outline)
  })

  it('links to print anchors for numbered slides and nested aliases', async () => {
    expect(await tocLinks('print')).toEqual(slides.value.map(slide => `#${getPrintSlideAnchorId(slide.no)}`))
  })

  it('preserves route paths and aliases in play and presenter modes', async () => {
    // The alias '3' matches slide 3 before it reaches slide 4.
    expect(await tocLinks('play')).toEqual(['/1', '/2', '/intro', '/intro'])
    expect(await tocLinks('presenter')).toEqual([
      '/presenter/1',
      '/presenter/2',
      '/presenter/intro',
      '/presenter/intro',
    ])
  })
})
