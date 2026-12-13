import { execFile } from 'node:child_process'
import { access, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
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
}

describe('slidev build', () => {
  let dir: string

  function build(...entries: string[]) {
    return run(process.execPath, [
      cli,
      'build',
      '--base',
      '/talks/',
      '--out',
      'dist/talks',
      ...entries,
    ], { cwd: dir, timeout: 110_000 })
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

  it('points each deck at the assets in its output subdirectory', async () => {
    await writeFile(join(dir, 'deck two.md'), deck)
    await build('deck-one.md', 'deck two.md')

    await expectBuiltAsset(join(dir, 'dist/talks/deck-one'), '/talks/deck-one/')
    await expectBuiltAsset(join(dir, 'dist/talks/deck two'), '/talks/deck%20two/')
  }, 120_000)

  it('uses the supplied base and output directory for a single deck', async () => {
    await build('deck-one.md')

    await expectBuiltAsset(join(dir, 'dist/talks'), '/talks/')
  }, 120_000)
})
