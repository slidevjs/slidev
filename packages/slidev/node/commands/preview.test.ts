import type { PreviewServer } from './preview'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { createPreviewServer, inferBaseFromHtml, normalizeBase } from './preview'

const run = promisify(execFile)
const cli = fileURLToPath(new URL('../../bin/slidev.mjs', import.meta.url))

const tempRoots: string[] = []
const activeServers: PreviewServer[] = []

afterEach(async () => {
  await Promise.all(activeServers.splice(0).map(server => server.close()))
  await Promise.all(tempRoots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })))
})

async function createBuiltDir(options: { base?: string, html?: string } = {}) {
  const root = await fs.mkdtemp(join(tmpdir(), 'slidev-preview-'))
  tempRoots.push(root)
  const base = options.base ?? '/'
  const assetsDir = join(root, 'assets')
  await fs.mkdir(assetsDir, { recursive: true })
  const html = options.html ?? `<!doctype html><html><head><script type="module" crossorigin src="${base}assets/index-abc.js"></script></head><body><div id="app">Slidev Built</div></body></html>`
  await fs.writeFile(join(root, 'index.html'), html, 'utf-8')
  await fs.writeFile(join(assetsDir, 'index-abc.js'), 'console.log("slidev")\n', 'utf-8')
  return root
}

async function startServer(options: Parameters<typeof createPreviewServer>[0]) {
  const server = await createPreviewServer({ port: 0, ...options })
  activeServers.push(server)
  return server
}

describe('normalizeBase', () => {
  it.each([
    [undefined, '/'],
    ['', '/'],
    ['/', '/'],
    ['./', '/'],
    ['.', '/'],
    ['/deck/', '/deck/'],
    ['/deck', '/deck/'],
    ['deck/', '/deck/'],
    ['deck', '/deck/'],
    ['/talks/my-deck', '/talks/my-deck/'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeBase(input)).toBe(expected)
  })
})

describe('inferBaseFromHtml', () => {
  it('infers root base from default Vite module script', () => {
    const html = '<script type="module" crossorigin src="/assets/index-123.js"></script>'
    expect(inferBaseFromHtml(html)).toBe('/')
  })

  it('infers custom base from Vite module script regardless of attribute order', () => {
    const html = '<script crossorigin src="/talks/demo/assets/index-123.js" type="module"></script>'
    expect(inferBaseFromHtml(html)).toBe('/talks/demo/')
  })

  it('falls back to stylesheet link when no module script is present', () => {
    const html = '<link rel="stylesheet" crossorigin href="/deck/assets/index-123.css">'
    expect(inferBaseFromHtml(html)).toBe('/deck/')
  })

  it('ignores external, protocol-relative, and relative URLs', () => {
    const html = [
      '<script type="module" src="https://cdn.example.com/deck/assets/index.js"></script>',
      '<script type="module" src="//cdn.example.com/deck/assets/index.js"></script>',
      '<script type="module" src="./assets/index.js"></script>',
    ].join('\n')
    expect(inferBaseFromHtml(html)).toBe('/')
  })
})

describe('createPreviewServer', () => {
  it('serves built index.html, static assets, and SPA fallback on /2', async () => {
    const outDir = await createBuiltDir()
    const preview = await startServer({ outDir })

    expect(preview.base).toBe('/')
    expect(preview.host).toBe('localhost')

    const indexRes = await fetch(`http://localhost:${preview.port}/`)
    expect(indexRes.status).toBe(200)
    expect(indexRes.headers.get('content-type')).toContain('text/html')
    expect(await indexRes.text()).toContain('Slidev Built')

    const assetRes = await fetch(`http://localhost:${preview.port}/assets/index-abc.js`)
    expect(assetRes.status).toBe(200)
    expect(await assetRes.text()).toContain('console.log("slidev")')

    const spaRes = await fetch(`http://localhost:${preview.port}/2`)
    expect(spaRes.status).toBe(200)
    expect(await spaRes.text()).toContain('Slidev Built')

    const missingAssetRes = await fetch(`http://localhost:${preview.port}/assets/missing.js`)
    expect(missingAssetRes.status).toBe(404)
  })

  it('mounts under custom --base /deck/ (overriding inferred base) with redirect and SPA fallback', async () => {
    const outDir = await createBuiltDir({ base: '/' })
    const preview = await startServer({ outDir, base: '/deck/' })

    expect(preview.base).toBe('/deck/')
    expect(preview.url).toBe(`http://localhost:${preview.port}/deck/`)

    const redirectRes = await fetch(`http://localhost:${preview.port}/deck?slide=2`, { redirect: 'manual' })
    expect(redirectRes.status).toBe(302)
    expect(redirectRes.headers.get('location')).toBe('/deck/?slide=2')

    const indexRes = await fetch(`http://localhost:${preview.port}/deck/`)
    expect(indexRes.status).toBe(200)
    expect(await indexRes.text()).toContain('Slidev Built')

    const spaRes = await fetch(`http://localhost:${preview.port}/deck/2`)
    expect(spaRes.status).toBe(200)
    expect(await spaRes.text()).toContain('Slidev Built')

    const assetRes = await fetch(`http://localhost:${preview.port}/deck/assets/index-abc.js`)
    expect(assetRes.status).toBe(200)
    expect(await assetRes.text()).toContain('console.log("slidev")')

    const rootRes = await fetch(`http://localhost:${preview.port}/`)
    expect(rootRes.status).toBe(404)

    const siblingRes = await fetch(`http://localhost:${preview.port}/deck2/`)
    expect(siblingRes.status).toBe(404)
  })

  it('infers base from built index.html when base is omitted', async () => {
    const outDir = await createBuiltDir({ base: '/inferred/' })
    const preview = await startServer({ outDir })

    expect(preview.base).toBe('/inferred/')
    expect(preview.url).toBe(`http://localhost:${preview.port}/inferred/`)

    const spaRes = await fetch(`http://localhost:${preview.port}/inferred/2`)
    expect(spaRes.status).toBe(200)
    expect(await spaRes.text()).toContain('Slidev Built')

    const rootRes = await fetch(`http://localhost:${preview.port}/`)
    expect(rootRes.status).toBe(404)
  })

  it('serves static files first and scopes history fallbacks to the matching deck', async () => {
    const outDir = await createBuiltDir({ html: '<title>Custom</title>' })
    const decks = [
      {
        name: 'intro',
        aliases: ['v2.0+beta'],
      },
      { name: 'intro-extra', aliases: [] },
    ]
    for (const { name } of decks) {
      await fs.mkdir(join(outDir, name))
      await fs.writeFile(join(outDir, name, 'index.html'), name)
    }
    await fs.writeFile(join(outDir, 'intro/3'), 'static file')
    const { url } = await startServer({ outDir, base: '/talks/', decks })
    expect(await (await fetch(url)).text()).toBe('<title>Custom</title>')
    expect(await (await fetch(new URL('intro/3', url))).text()).toBe('static file')

    for (const path of ['intro/v2.0+beta', 'intro/presenter/v2.0%2Bbeta', 'intro/export/v2.0+beta']) {
      const res = await fetch(new URL(path, url), {
        headers: { Accept: 'text/html' },
      })
      expect(await res.text()).toBe('intro')
    }
    const image = await fetch(new URL('intro/images/missing', url), {
      headers: { Accept: 'image/png' },
    })
    expect(image.status).toBe(404)
    for (const path of [
      'missing/2',
      'intro%/2',
      'intro-extra/v2.0+beta',
      'intro/v2.0%',
      'intro/assets/missing.js',
      'intro/assets/missing',
      'intro/missing.png',
      '/intro/2',
    ])
      expect((await fetch(new URL(path, url), { redirect: 'manual' })).status).toBe(404)
  })

  it('auto-increments port when the requested port is busy', async () => {
    const outDir = await createBuiltDir()
    const first = await startServer({ outDir })
    const second = await createPreviewServer({ outDir, port: first.port })
    activeServers.push(second)

    expect(second.port).not.toBe(first.port)
    expect(second.port).toBeGreaterThan(first.port)
  })

  it('binds 0.0.0.0 when remote is enabled', async () => {
    const outDir = await createBuiltDir()
    const preview = await startServer({ outDir, remote: true })

    expect(preview.host).toBe('0.0.0.0')
    const res = await fetch(`http://127.0.0.1:${preview.port}/`)
    expect(res.status).toBe(200)
  })

  it('throws a clear error when outDir does not exist or has no index.html', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'slidev-preview-missing-'))
    tempRoots.push(root)
    const missingDir = join(root, 'dist')

    await expect(createPreviewServer({ outDir: missingDir, port: 0 }))
      .rejects
      .toThrow(/does not exist.*slidev build/i)

    await fs.mkdir(missingDir)
    await expect(createPreviewServer({ outDir: missingDir, port: 0 }))
      .rejects
      .toThrow(/index\.html.*slidev build/i)
  })
})

describe('slidev preview CLI', () => {
  it('exits with a friendly error when dist does not exist', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'slidev-preview-cli-'))
    tempRoots.push(root)

    await expect(
      run(process.execPath, [
        cli,
        'preview',
        '--out',
        'missing-dist',
      ], { cwd: root }),
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringMatching(/does not exist.*slidev build/i),
    })
  })
})
