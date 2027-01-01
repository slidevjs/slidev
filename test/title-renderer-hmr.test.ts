/**
 * Regression for https://github.com/slidevjs/slidev/issues/2784
 *
 * On Vite 8, invalidating `/@slidev/title-renderer.md` when it is present in the
 * client module graph but not `isSelfAccepting` dead-ends HMR and forces a full
 * page reload. Title-renderer only embeds slide titles, so body-only edits must
 * not invalidate it.
 */
import type { SlidePatch } from '@slidev/types'
import type { HotPayload } from 'vite'
import { once } from 'node:events'
import { realpathSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer as createHttpServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createServer, parser, resolveOptions } from '../packages/slidev/node'

const TITLE_RENDERER_MD = '/@slidev/title-renderer.md'

const ENTRY_MD = `---
theme: none
title: Initial
---

# Hello

Body text

---

# Second

More
`

interface HmrCapture {
  fullReloads: string[]
  errors: string[]
  completed: number
  includedDone: boolean
  holdEntry?: Promise<void>
  slideUpdates: number
  moduleSnapshots: Array<Array<{ id: string | null, isSelfAccepting: boolean | undefined }>>
}

function titleRendererInvalidated(capture: HmrCapture) {
  return capture.moduleSnapshots.some(snapshot =>
    snapshot.some(m => m.id === TITLE_RENDERER_MD),
  )
}

async function createReproServer(entry: string, afterParse?: (source: string) => Promise<void>) {
  const options = await resolveOptions({ entry, theme: 'none' }, 'dev')
  const capture: HmrCapture = {
    fullReloads: [],
    errors: [],
    completed: 0,
    includedDone: false,
    slideUpdates: 0,
    moduleSnapshots: [],
  }

  const server = await createServer(
    options,
    {
      plugins: [
        {
          name: 'slidev-title-renderer-hmr-capture',
          async watchChange(file) {
            if (file === options.entry)
              await capture.holdEntry
          },
          hotUpdate: {
            order: 'post',
            handler(ctx) {
              if (this.environment.name === 'client' && ctx.type === 'update' && ctx.file.endsWith('.md'))
                capture.completed++
              if (this.environment.name === 'client' && ctx.type === 'update' && ctx.file.endsWith('/included.md'))
                capture.includedDone = true
              if (!ctx.modules.length)
                return
              capture.moduleSnapshots.push(
                ctx.modules.map(m => ({
                  id: m.id,
                  isSelfAccepting: m.isSelfAccepting,
                })),
              )
            },
          },
          configureServer(s) {
            const hot = s.environments.client.hot
            const send = hot.send.bind(hot)
            hot.send = ((...args: [payload: HotPayload | string, data?: unknown]) => {
              const payload = args[0]
              if (payload && typeof payload === 'object' && payload.type === 'full-reload')
                capture.fullReloads.push(options.utils.indexHtml)
              if (payload && typeof payload === 'object' && payload.type === 'error')
                capture.errors.push(payload.err.message)
              if (typeof payload === 'string' && payload === 'slidev:update-slide')
                capture.slideUpdates += 1
              return (send as (...a: typeof args) => void)(...args)
            }) as typeof hot.send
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
        await afterParse?.(Object.values(loadedSource)[0])
        return {
          ...loaded,
          themeMeta: options.data.themeMeta,
          config: parser.resolveConfig(loaded.headmatter, options.data.themeMeta, options.entry),
        }
      },
    },
  )

  return { server, capture }
}

describe('title-renderer and served HTML HMR (#2784, #2957)', () => {
  const cleanups: Array<() => Promise<void>> = []

  // Slidev caches the project root for the lifetime of the process.
  let dir: string
  let entry: string
  beforeAll(async () => {
    dir = realpathSync.native(await mkdtemp(join(tmpdir(), 'slidev-title-renderer-hmr-')))
    entry = join(dir, 'slides.md')
  })

  afterEach(async () => {
    while (cleanups.length)
      await cleanups.pop()!()
  })

  afterAll(() => rm(dir, { recursive: true, force: true }))

  async function startServer(afterParse?: (source: string) => Promise<void>) {
    await writeFile(entry, ENTRY_MD)
    const { server, capture } = await createReproServer(entry, afterParse)
    cleanups.push(() => server.close())
    await waitFor(() => Object.entries(server.watcher.getWatched()).some(([root, files]) =>
      join(root, 'slides.md') === entry && files.includes('slides.md'),
    ))
    return { server, capture }
  }

  async function serveDeck(afterParse?: (source: string) => Promise<void>) {
    const { server, capture } = await startServer(afterParse)
    const http = createHttpServer(server.middlewares).listen(0, '127.0.0.1')
    await once(http, 'listening')
    cleanups.push(() => http[Symbol.asyncDispose]())
    const address = http.address()
    if (!address || typeof address === 'string')
      throw new Error('Missing HTTP server address')
    const base = `http://127.0.0.1:${address.port}`
    return {
      base,
      server,
      capture,
      save: (source: string) => writeFile(entry, source),
      slide: (no = 1) => fetch(`${base}/__slidev/slides/${no}.json`).then(r => r.json()),
      html: () => fetch(`${base}/`).then(r => r.text()),
    }
  }

  it('persists and hot-updates an explicitly cleared slide body', async () => {
    const { base, save, capture } = await serveDeck()
    const deck = ENTRY_MD.replace('\n# Second\n\nMore', 'layout: default\n---\n\nChanged')
    await save(deck)
    await waitFor(() => capture.completed > 0)

    async function patch(body: SlidePatch) {
      await new Promise(resolve => setTimeout(resolve, 100))
      const completed = capture.completed
      const response = await fetch(`${base}/__slidev/slides/2.json`, {
        method: 'POST',
        body: JSON.stringify(body),
      })
      expect(response.status).toBe(200)
      await waitFor(() => capture.completed > completed)
      return response.json()
    }

    const noted = deck.replace('Changed', 'Changed\n\n<!--\nKeep note\n-->')
    await patch({ note: 'Keep note' })
    expect(await readFile(entry, 'utf8')).toBe(noted)

    const updates = capture.slideUpdates
    const cleared = await patch({ content: '', frontmatterRaw: 'layout: default' })
    expect(await readFile(entry, 'utf8')).toBe(noted.replace('Changed\n\n', ''))
    expect(cleared.content).toBe('')
    expect(capture.slideUpdates).toBeGreaterThan(updates)
  }, 20_000)

  it.each<[string, SlidePatch, string]>([
    [
      'note',
      { note: 'New note' },
      '_scale: 2\n---\n\n# Second\n\nMore\n\n<!--\nNew note\n-->\n',
    ],
    [
      'frontmatter',
      {
        frontmatter: { layout: 'center' },
      },
      '_scale: 2\nlayout: center\n---\n\n# Second\n\nMore\n',
    ],
  ])('keeps the Markdown before transformSlide when saving the %s', async (_, patch, expected) => {
    parser.injectPreparserExtensionLoader(async () => [
      {
        transformSlide: async (content, frontmatter) => '_scale' in frontmatter
          ? `<Transform :scale="${frontmatter._scale}">\n\n${content}\n\n</Transform>`
          : undefined,
      },
    ])
    cleanups.push(async () => parser.injectPreparserExtensionLoader(async () => []))
    const { base, save, slide, capture } = await serveDeck()
    const deck = ENTRY_MD.replace('\n# Second', '_scale: 2\n---\n\n# Second')
    await save(deck)
    await waitFor(() => capture.completed > 0)
    const rendered = (await slide(2)).content
    expect(rendered).toContain('<Transform')

    // Wait past Chokidar's 50ms per-file change throttle.
    await new Promise(resolve => setTimeout(resolve, 100))
    const response = await fetch(`${base}/__slidev/slides/2.json`, {
      method: 'POST',
      body: JSON.stringify(patch),
    })
    expect(response.status).toBe(200)
    expect((await response.json()).content).toBe(rendered)
    expect(await readFile(entry, 'utf8')).toBe(deck.replace('_scale: 2\n---\n\n# Second\n\nMore\n', expected))
  }, 20_000)

  it('serves the new HTML title as soon as slide JSON reflects the edit', async () => {
    const { save, slide, html } = await serveDeck()
    expect((await slide()).title).toBe('Initial')
    expect(await html()).toContain('<title>Initial - Slidev</title>')

    await save(ENTRY_MD.replace('title: Initial', 'title: Changed'))
    await vi.waitFor(async () => expect((await slide()).title).toBe('Changed'))
    expect(await html()).toContain('<title>Changed - Slidev</title>')
  }, 20_000)

  it('matches cold-start BlueSky scripts at full reload when adding and removing the component', async () => {
    const { save, html, capture } = await serveDeck()
    const scripts = (source: string) => (source.match(/<script\b[^>]*>/g) ?? [])
      .filter(tag => tag.includes('https://embed.bsky.app/static/embed.js'))
    for (const enabled of [true, false]) {
      const count = capture.fullReloads.length
      await save(enabled
        ? ENTRY_MD.replace('Body text', '<BlueSky />')
        : ENTRY_MD)
      await waitFor(() => capture.fullReloads.length > count)
      const cold = await resolveOptions({ entry, theme: 'none' }, 'dev')
      const expected = scripts(cold.utils.indexHtml)
      expect(expected).toHaveLength(enabled ? 1 : 0)
      expect(scripts(capture.fullReloads[count])).toEqual(expected)
      expect(scripts(await html())).toEqual(expected)
    }
  }, 20_000)

  it('keeps the previous HTML on generation errors and recovers on the next save', async () => {
    const { save, slide, html, capture } = await serveDeck()
    const index = join(dir, 'index.html')
    await mkdir(index)
    cleanups.push(() => rm(index, { recursive: true, force: true }))
    await save(ENTRY_MD.replace('title: Initial', 'title: Broken').replace('Body text', '<BlueSky />'))
    await waitFor(() => capture.errors.length > 0)
    expect(capture.errors[0]).toContain('EISDIR')
    expect(capture.fullReloads).toEqual([])
    expect((await slide()).title).toBe('Initial')
    expect(await html()).toContain('<title>Initial - Slidev</title>')

    await rm(index, { recursive: true })
    await save(ENTRY_MD.replace('title: Initial', 'title: Recovered'))
    await vi.waitFor(async () => expect((await slide()).title).toBe('Recovered'))
    expect(await html()).toContain('<title>Recovered - Slidev</title>')
  }, 20_000)

  it('keeps the last save when an earlier load finishes late', async () => {
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const { save, slide, html, capture } = await serveDeck(async (source) => {
      if (source.includes('title: Slow')) {
        started.resolve()
        await release.promise
      }
    })

    await save(ENTRY_MD.replace('title: Initial', 'title: Slow'))
    await started.promise
    try {
      // Wait past Chokidar's 50ms per-file change throttle while the slow load is paused.
      await new Promise(r => setTimeout(r, 100))
      await save(ENTRY_MD.replace('title: Initial', 'title: Last'))
      await waitFor(() => capture.completed === 1)
    }
    finally {
      release.resolve()
    }
    await waitFor(() => capture.completed === 2)
    expect((await slide()).title).toBe('Last')
    expect(await html()).toContain('<title>Last - Slidev</title>')
  }, 20_000)

  it.each([
    ['drag', 'before'],
    ['drag', 'after'],
    ['side editor', 'after'],
  ])('keeps both edits when a %s save triggers HMR %s the included slide finishes loading', async (kind, order) => {
    const included = join(dir, 'included.md')
    await writeFile(included, '# Before')
    cleanups.push(() => rm(included, { force: true }))
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const { base, server, save, slide, capture } = await serveDeck(async (source) => {
      if (source === '# After') {
        started.resolve()
        await release.promise
      }
    })
    await save(ENTRY_MD.replace('\n# Second\n\nMore', 'src: ./included.md\n---'))
    await vi.waitFor(async () => expect((await slide(2)).title).toBe('Before'), { timeout: 5_000 })
    await server.environments.client.moduleGraph.ensureEntryFromUrl(`${entry.replaceAll('\\', '/')}__slidev_1.md`)

    async function expectSavedSlide() {
      const saved = await slide()
      expect(saved.content).toContain('Moved')
      expect(saved.source.contentRaw).toContain('Moved')
      if (kind === 'side editor')
        expect(saved.note).toBe('Updated note')
    }

    await writeFile(included, '# After')
    await started.promise
    const entryUpdate = Promise.withResolvers<void>()
    const patch = kind === 'drag'
      ? { skipHmr: true }
      : { note: 'Updated note' }
    if (order === 'after')
      capture.holdEntry = entryUpdate.promise
    try {
      const response = await fetch(`${base}/__slidev/slides/1.json`, {
        method: 'POST',
        body: JSON.stringify({ content: '# Hello\n\nMoved', ...patch }),
      })
      expect(response.ok).toBe(true)
      if (order === 'after') {
        release.resolve()
        await waitFor(() => capture.includedDone)
        await expectSavedSlide()
        entryUpdate.resolve()
      }
      await vi.waitFor(async () => expect((await slide(2)).title).toBe('After'), { timeout: 5_000 })
    }
    finally {
      release.resolve()
      entryUpdate.resolve()
    }
    await waitFor(() => capture.includedDone)
    expect((await slide(2)).title).toBe('After')
    await expectSavedSlide()
  }, 20_000)

  it('does not full-reload on a body-only slides.md edit when title-renderer is in the module graph', async () => {
    const { server, capture } = await startServer()

    // Mirror the Vite 8 client graph state from #2784: the virtual module exists
    // (e.g. after overview/goto loaded it) but is not yet self-accepting.
    const titleMod = await server.environments.client.moduleGraph.ensureEntryFromUrl(TITLE_RENDERER_MD)
    expect(titleMod.isSelfAccepting).toBe(false)

    await writeFile(entry, ENTRY_MD.replace('Body text', 'Body text changed'))
    await waitFor(() => capture.slideUpdates > 0 || capture.fullReloads.length > 0)

    expect(capture.slideUpdates, 'Slidev should still emit slidev:update-slide').toBeGreaterThan(0)
    expect(titleRendererInvalidated(capture), 'body-only edits must not invalidate title-renderer.md').toBe(false)
    expect(
      capture.fullReloads,
      [
        'body-only edits must not trigger Vite full-reload via title-renderer.md.',
        `HMR modules seen: ${JSON.stringify(capture.moduleSnapshots)}`,
      ].join(' '),
    ).toEqual([])
  }, 20_000)

  it('still invalidates title-renderer.md when a slide title changes', async () => {
    const { server, capture } = await startServer()

    await server.environments.client.moduleGraph.ensureEntryFromUrl(TITLE_RENDERER_MD)

    // Second slide title comes from its heading (no per-slide frontmatter title).
    await writeFile(entry, ENTRY_MD.replace('# Second', '# Second Renamed'))
    await waitFor(() => capture.slideUpdates > 0 || titleRendererInvalidated(capture))

    expect(capture.slideUpdates).toBeGreaterThan(0)
    expect(titleRendererInvalidated(capture)).toBe(true)
  }, 20_000)
})

async function waitFor(predicate: () => boolean, timeout = 5_000, interval = 50) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (predicate())
      return
    await new Promise(r => setTimeout(r, interval))
  }
  throw new Error(`Timed out after ${timeout}ms waiting for HMR activity`)
}
