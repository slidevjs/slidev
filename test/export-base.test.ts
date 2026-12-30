import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'

const run = promisify(execFile)
const cli = fileURLToPath(new URL('../packages/slidev/bin/slidev.mjs', import.meta.url))

describe('slidev export with vite base', () => {
  const dirs: string[] = []

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
  })

  it.each([
    '/talk/',
    '/talk',
  ])('passes server.config.base to exportSlides when vite.config sets base %j', async (configuredBase) => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'slidev-export-base-')))
    dirs.push(dir)

    await writeFile(join(dir, 'package.json'), JSON.stringify({ type: 'module' }))
    await writeFile(join(dir, 'slides.md'), '---\ntheme: none\nmonaco: false\n---\n\n# Hello\n')
    await writeFile(join(dir, 'vite.config.mjs'), `export default { base: ${JSON.stringify(configuredBase)} }\n`)

    // Stub @slidev/export in the temp project so importOptionalDependency loads it
    // instead of launching Playwright Chromium (which CI unit tests skip downloading).
    const stubDir = join(dir, 'node_modules/@slidev/export')
    await mkdir(stubDir, { recursive: true })
    await writeFile(join(stubDir, 'package.json'), JSON.stringify({
      name: '@slidev/export',
      type: 'module',
      exports: './index.mjs',
    }))
    await writeFile(join(stubDir, 'index.mjs'), [
      'import { writeFile } from "node:fs/promises"',
      'export function getExportOptions() { return {} }',
      'export async function exportSlides(options) {',
      '  const baseRes = await fetch("http://localhost:" + options.port + options.base + "print?print=true")',
      '  const rootRes = await fetch("http://localhost:" + options.port + "/print?print=true")',
      '  await writeFile("captured.json", JSON.stringify({',
      '    base: options.base,',
      '    baseStatus: baseRes.status,',
      '    rootStatus: rootRes.status,',
      '  }))',
      '  return "./slides-export.pdf"',
      '}',
      '',
    ].join('\n'))

    await run(process.execPath, [cli, 'export', 'slides.md'], {
      cwd: dir,
      timeout: 60_000,
    })

    const captured = JSON.parse(await readFile(join(dir, 'captured.json'), 'utf-8'))
    expect(captured).toEqual({
      base: '/talk/',
      baseStatus: 200,
      rootStatus: 404,
    })
  }, 60_000)
})
