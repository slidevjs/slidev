import { execFile } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const run = promisify(execFile)
const cli = fileURLToPath(new URL('../packages/slidev/bin/slidev.mjs', import.meta.url))
const deck = '---\ntheme: none\nmonaco: false\n---\n\n# Test deck\n'
const RE_MODULE_SRC = /<script type="module"[^>]* src="([^"]+)"/
// Use a minimal client entry so the test exercises Vite's asset URLs without
// building the entire presentation client.
const viteConfig = `
export default {
  plugins: [{
    name: 'test-entry',
    transformIndexHtml: {
      order: 'pre',
      handler() {
        return '<!doctype html><html><head><script type="module" src="./entry.js"></script></head><body></body></html>'
      },
    },
  }],
}
`

async function expectBuiltAsset(outDir: string, base: string) {
  const html = await readFile(join(outDir, 'index.html'), 'utf-8')
  const src = html.match(RE_MODULE_SRC)?.[1]
  if (!src)
    throw new Error(`No module script in ${outDir}/index.html`)

  const asset = new URL(src, `https://example.test${base}`)
  expect(new URL('.', asset).pathname).toBe(`${base}assets/`)
  await access(join(outDir, decodeURIComponent(asset.pathname.slice(base.length))))
  return html
}

describe('slidev build', () => {
  let dir: string

  function buildWithArgs(extraArgs: string[], ...entries: string[]) {
    return run(process.execPath, [
      cli,
      'build',
      ...extraArgs,
      ...entries,
    ], { cwd: dir, timeout: 110_000 })
  }

  function build(...entries: string[]) {
    return buildWithArgs([
      '--base',
      '/talks/',
      '--out',
      'dist/talks',
    ], ...entries)
  }

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), 'slidev-build-')))
    await writeFile(join(dir, 'deck-one.md'), deck)
    await writeFile(join(dir, 'vite.config.mjs'), viteConfig)
    await writeFile(join(dir, 'entry.js'), 'document.body.textContent = "fixture deck"\n')
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('points each deck at the assets in its output subdirectory and generates a root index.html', async () => {
    await writeFile(
      join(dir, 'deck two.md'),
      '---\ntheme: none\nmonaco: false\ntitle: "Deck Two & `<script>`"\n---\n\nHello\n',
    )
    await build('deck-one.md', 'deck two.md')

    await expectBuiltAsset(join(dir, 'dist/talks/deck-one'), '/talks/deck-one/')
    await expectBuiltAsset(join(dir, 'dist/talks/deck two'), '/talks/deck%20two/')

    const indexHtml = await readFile(join(dir, 'dist/talks/index.html'), 'utf-8')
    expect(indexHtml).toContain('href="/talks/deck-one/"')
    expect(indexHtml).toContain('Test deck - Slidev')
    expect(indexHtml).toContain('href="/talks/deck%20two/"')
    expect(indexHtml).toContain('Deck Two &amp; &lt;script&gt; - Slidev')
    expect(indexHtml).not.toContain('<script>')
  }, 120_000)

  it.each(['relative', 'absolute'])('builds decks from different directories into one site with %s --out', async (mode) => {
    await writeFile(join(dir, 'package.json'), '{}')
    const entries = { a: 'alpha', b: 'beta' }
    for (const [folder, name] of Object.entries(entries)) {
      const root = join(dir, folder)
      await mkdir(join(root, 'public'), { recursive: true })
      await writeFile(join(root, 'public/root.txt'), name)
      await writeFile(join(root, `${name}.md`), deck)
      await writeFile(join(root, 'vite.config.mjs'), viteConfig.replace('<body>', `<body>${name}`))
      await writeFile(join(root, 'entry.js'), 'console.log("deck")')
    }

    // Only outputs inside the first deck's root are emptied by default.
    const site = mode === 'relative'
      ? join(dir, 'a/dist/talks')
      : join(dir, 'b/dist/talks')
    const existing = join(site, 'beta/existing.txt')
    await mkdir(join(site, 'beta'), { recursive: true })
    await writeFile(existing, 'existing file')

    const out = mode === 'relative'
      ? 'dist/talks'
      : site
    await buildWithArgs(['--base', '/talks/', '--out', out], 'a/alpha.md', 'b/beta.md')

    if (mode === 'relative')
      await expect(access(existing)).rejects.toMatchObject({ code: 'ENOENT' })
    else
      await expect(readFile(existing, 'utf-8')).resolves.toBe('existing file')

    const index = readFile(join(site, 'index.html'), 'utf-8')
    for (const name of Object.values(entries)) {
      const output = join(site, name)
      await expect(index).resolves.toContain(`href="/talks/${name}/"`)
      await expect(readFile(join(output, 'root.txt'), 'utf-8')).resolves.toBe(name)
      const html = await expectBuiltAsset(output, `/talks/${name}/`)
      expect(html).toContain(`<body>${name}`)
    }
  }, 120_000)

  it('generates relative hrefs without --base and falls back to deck name when untitled', async () => {
    await writeFile(join(dir, 'untitled deck.md'), '---\ntheme: none\nmonaco: false\n---\n\nJust body text\n')
    await buildWithArgs(['--out', 'dist/relative'], 'deck-one.md', 'untitled deck.md')

    const indexHtml = await readFile(join(dir, 'dist/relative/index.html'), 'utf-8')
    expect(indexHtml).toContain('href="./deck-one/"')
    expect(indexHtml).toContain('href="./untitled%20deck/"')
    expect(indexHtml).toContain('<span class="title">untitled deck</span>')
  }, 120_000)

  describe('decks with the same file name in different directories', () => {
    const talks = ['intro', 'workshop']
    const entries = talks.map(talk => `${talk}/slides.md`)

    beforeEach(async () => {
      for (const talk of talks) {
        await mkdir(join(dir, talk))
        await writeFile(join(dir, talk, 'slides.md'), deck)
        await writeFile(join(dir, talk, 'vite.config.mjs'), viteConfig.replace('<body>', `<body>${talk}`))
        await writeFile(join(dir, talk, 'entry.js'), 'console.log("deck")')
      }
    })

    it.each(['/talks/', './'])('builds each one with the base %s', async (base) => {
      const site = join(dir, 'site')
      await buildWithArgs(['--base', base, '--out', site], ...entries)

      const index = await readFile(join(site, 'index.html'), 'utf-8')
      for (const talk of talks) {
        expect(index).toContain(`href="${base}${talk}-slides/"`)
        expect(index).toContain(`<span class="name">${talk}-slides</span>`)
        const html = await expectBuiltAsset(join(site, `${talk}-slides`), `/talks/${talk}-slides/`)
        expect(html).toContain(`<body>${talk}`)
      }
    }, 120_000)

    it('exports each one to its own HTML file', async () => {
      await run(process.execPath, [
        cli,
        'export',
        ...entries,
        '--format',
        'html',
      ], { cwd: dir, timeout: 110_000 })

      for (const talk of talks)
        expect(await readFile(join(dir, `${talk}-slides-export.html`), 'utf-8')).toContain(`<body>${talk}`)
    }, 120_000)

    it.each([
      [
        'export',
        ['intro-slides-export', 'custom'],
      ],
      [
        'export-notes',
        ['intro-slides-export-notes', 'custom-notes'],
      ],
    ])('gives each one its own output name in `%s`', async (command, names) => {
      await writeFile(join(dir, 'workshop/slides.md'), deck.replace('theme: none', 'theme: none\nexportFilename: custom'))
      // The exporter installed in the project comes first, so this one needs no browser
      const exporter = join(dir, 'node_modules/@slidev/export')
      await mkdir(exporter, { recursive: true })
      await writeFile(join(exporter, 'package.json'), '{ "name": "@slidev/export", "type": "module", "exports": "./index.js" }')
      await writeFile(join(exporter, 'index.js'), `
        export const getExportOptions = (args, options, outFilename) => ({ output: outFilename })
        export const exportSlides = ({ output }) => '<' + output + '>'
        export const exportNotes = exportSlides
      `)

      const { stdout } = await run(process.execPath, [cli, command, ...entries], { cwd: dir, timeout: 110_000 })
      for (const name of names)
        expect(stdout).toContain(`<${name}>`)
    }, 120_000)
  })

  it('skips generating index.html when --no-index is passed', async () => {
    await writeFile(join(dir, 'deck-two.md'), deck)
    await buildWithArgs(['--out', 'dist/no-index', '--no-index'], 'deck-one.md', 'deck-two.md')

    await expect(access(join(dir, 'dist/no-index/index.html'))).rejects.toThrow()
  }, 120_000)

  it('does not overwrite an existing index.html in the output directory', async () => {
    await writeFile(join(dir, 'deck-two.md'), deck)
    await mkdir(join(dir, 'dist/existing'), { recursive: true })
    const customIndex = '<!doctype html><title>Custom</title>\n'
    await writeFile(join(dir, 'dist/existing/index.html'), customIndex)

    await buildWithArgs(['--out', 'dist/existing'], 'deck-one.md', 'deck-two.md')

    expect(await readFile(join(dir, 'dist/existing/index.html'), 'utf-8')).toBe(customIndex)
  }, 120_000)

  it('uses the supplied base and output directory for a single deck', async () => {
    await build('deck-one.md')

    await expectBuiltAsset(join(dir, 'dist/talks'), '/talks/')
  }, 120_000)
})
