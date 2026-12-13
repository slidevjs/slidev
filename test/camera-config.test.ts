import type { ResolvedSlidevOptions, SlideInfo } from '@slidev/types'
import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../packages/parser/src/config'
import { createSlidesLoader } from '../packages/slidev/node/vite/loaders'

async function loadFrontmatter(headmatter: Record<string, any>, slides: Record<string, any>[]) {
  const allSlides = [headmatter, ...slides].map((frontmatter, index) => ({
    index,
    frontmatter,
    content: '',
    source: {
      filepath: '/project/slides.md',
      index,
      frontmatter,
      content: '',
      contentRaw: '',
      raw: '',
      start: 0,
      end: 0,
      revision: '',
    },
  })) as unknown as SlideInfo[]
  const options = {
    data: {
      headmatter,
      slides: allSlides,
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
  return Promise.all(allSlides.map(async (_, i) => {
    const { code } = await load.call({}, `/project/slides.md__slidev_${i + 1}.frontmatter`)
    return JSON.parse(code.match(/^export const frontmatterData = (.*)$/m)![1])
  }))
}

describe('camera config', () => {
  it('merges headmatter camera over theme defaults per field', () => {
    const config = resolveConfig({
      camera: { size: 160 },
    }, {
      defaults: {
        camera: { position: 'bottom-left', size: 200 },
      },
    })

    expect(config.camera).toEqual({
      position: 'bottom-left',
      size: 160,
    })
  })

  it('merges defaults.camera under slide overrides per field', async () => {
    const frontmatters = await loadFrontmatter(
      {
        defaults: {
          camera: { position: 'bottom-right', size: 200 },
        },
      },
      [
        {},
        {
          camera: { size: 120 },
        },
        {
          camera: { size: null },
        },
      ],
    )

    expect(frontmatters[1].camera).toEqual({ position: 'bottom-right', size: 200 })
    expect(frontmatters[2].camera).toEqual({ position: 'bottom-right', size: 120 })
    expect(frontmatters[3].camera).toEqual({ position: 'bottom-right', size: 200 })
  })

  it('replaces inherited x/y coordinates when a slide sets a named anchor', async () => {
    const frontmatters = await loadFrontmatter(
      {
        defaults: {
          camera: { x: 40, y: 50, size: 200 },
        },
      },
      [
        {
          camera: { position: 'bottom-left' },
        },
      ],
    )

    expect(frontmatters[1].camera).toEqual({ position: 'bottom-left', size: 200 })
  })
})
