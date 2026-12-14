import type { ResolvedSlidevOptions, SlideInfo } from '@slidev/types'
import { describe, expect, it } from 'vitest'
import { createSlidesLoader } from '../packages/slidev/node/vite/loaders'

function slide(index: number, frontmatter: Record<string, any>): SlideInfo {
  return {
    index,
    frontmatter,
    content: '',
    source: {
      filepath: '/project/slides.md',
      index,
      start: 0,
      end: 0,
      raw: '',
      contentRaw: '',
      content: '',
      frontmatter,
      revision: '',
    },
  } as unknown as SlideInfo
}

async function loadFrontmatter(headmatter: Record<string, any>, slides: Record<string, any>[]) {
  const options = {
    data: {
      headmatter,
      slides: [headmatter, ...slides].map((fm, i) => slide(i, fm)),
      features: { katex: false },
      markdownFiles: {},
      watchFiles: {},
    },
    userRoot: '/project',
    mode: 'build',
    utils: {},
    withoutNotes: true,
  } as unknown as ResolvedSlidevOptions
  const plugin = createSlidesLoader(options, {})
  const { handler: load } = plugin.load as { handler: (id: string) => Promise<{ code: string }> }
  return Promise.all(options.data.slides.map(async (_, i) => {
    const { code } = await load.call({}, `/project/slides.md__slidev_${i + 1}.frontmatter`)
    return JSON.parse(code.match(/^export const frontmatterData = (.*)$/m)![1])
  }))
}

describe('export frontmatter inheritance in slide loader', () => {
  it('propagates headmatter export: false and lets per-slide true or object opt back in', async () => {
    const frontmatters = await loadFrontmatter(
      { export: false },
      [
        {},
        { export: true },
        {
          export: {
            clicks: [0, 2],
          },
        },
      ],
    )
    expect(frontmatters.map(fm => fm.export)).toEqual([
      false,
      false,
      true,
      {
        clicks: [0, 2],
      },
    ])
  })

  it('merges per-slide export object over headmatter export object and lets false or true win', async () => {
    const frontmatters = await loadFrontmatter(
      {
        export: { clicks: true, withClicks: false },
      },
      [
        {},
        { export: false },
        { export: true },
        {
          export: { clicks: '1-3' },
        },
      ],
    )
    expect(frontmatters.map(fm => fm.export)).toEqual([
      { clicks: true, withClicks: false },
      { clicks: true, withClicks: false },
      false,
      true,
      { clicks: '1-3', withClicks: false },
    ])
  })

  it('applies defaults.export between headmatter and per-slide frontmatter', async () => {
    const frontmatters = await loadFrontmatter(
      {
        defaults: { export: false },
      },
      [
        {},
        { export: true },
        {
          export: { clicks: false },
        },
      ],
    )
    expect(frontmatters.map(fm => fm.export)).toEqual([
      false,
      false,
      true,
      { clicks: false },
    ])
  })

  it('does not add export key when neither headmatter nor slide sets it', async () => {
    const frontmatters = await loadFrontmatter({}, [{}])
    expect(frontmatters.map(fm => 'export' in fm)).toEqual([false, false])
  })
})
