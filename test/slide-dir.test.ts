import type { ResolvedSlidevOptions, SlideInfo } from '@slidev/types'
import { realpathSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServer, parser, resolveOptions } from '../packages/slidev/node'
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

// https://github.com/slidevjs/slidev/issues/2234
describe('dir in headmatter', () => {
  it('applies to every slide', async () => {
    const frontmatters = await loadFrontmatter({ dir: 'auto' }, [
      {},
      { layout: 'center' },
    ])
    expect(frontmatters.map(fm => fm.dir)).toEqual(['auto', 'auto', 'auto'])
  })

  it('is overridden by defaults and by the slide frontmatter', async () => {
    const frontmatters = await loadFrontmatter(
      {
        dir: 'rtl',
        defaults: { dir: 'auto' },
      },
      [
        {},
        { dir: 'ltr' },
      ],
    )
    expect(frontmatters.map(fm => fm.dir)).toEqual(['rtl', 'auto', 'ltr'])
  })

  it('does not add dir when the headmatter has none', async () => {
    const frontmatters = await loadFrontmatter({}, [{}])
    expect(frontmatters.map(fm => 'dir' in fm)).toEqual([false, false])
  })
})

describe('dir in headmatter HMR', () => {
  const cleanups: Array<() => Promise<void>> = []

  afterEach(async () => {
    while (cleanups.length)
      await cleanups.pop()!()
  })

  it('updates every slide when the headmatter dir changes', async () => {
    const root = realpathSync.native(await mkdtemp(join(tmpdir(), 'slidev-dir-hmr-')))
    const entry = join(root, 'slides.md')
    const source = '---\ntheme: none\ndir: ltr\n---\n\n# One\n\n---\n\n# Two\n'
    await writeFile(entry, source)

    const options = await resolveOptions({ entry, theme: 'none' }, 'dev')
    let updates = 0
    const server = await createServer(
      options,
      {
        plugins: [
          {
            name: 'slidev-dir-hmr-capture',
            hotUpdate: {
              order: 'post',
              handler() {
                if (this.environment.name === 'client')
                  updates++
              },
            },
          },
        ],
        server: { middlewareMode: true },
        clearScreen: false,
        logLevel: 'error',
      },
      {
        async loadData(loadedSource) {
          const loaded = await parser.load(options, options.entry, loadedSource, 'dev')
          return {
            ...loaded,
            themeMeta: options.data.themeMeta,
            config: parser.resolveConfig(loaded.headmatter, options.data.themeMeta, options.entry),
          }
        },
      },
    )
    cleanups.push(async () => {
      await server.close()
      await rm(root, { recursive: true, force: true })
    })

    const id = `${options.entry}__slidev_2.frontmatter`
    const dirOf = async () => (await server.environments.client.transformRequest(id))!.code.match(/"dir":"(\w+)"/)?.[1]
    expect(await dirOf()).toBe('ltr')

    await writeFile(entry, source.replace('dir: ltr', 'dir: rtl'))
    await vi.waitFor(() => expect(updates).toBeGreaterThan(0), { timeout: 5_000 })

    expect(await dirOf()).toBe('rtl')
  }, 20_000)
})
