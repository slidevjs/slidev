import type { AddressInfo } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { realpathSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'

const cli = fileURLToPath(new URL('../packages/slidev/bin/slidev.mjs', import.meta.url))

async function getFreePort() {
  const server = createServer().listen(0, 'localhost')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  server.close()
  await once(server, 'close')
  return port
}

describe('dev server theme', () => {
  const cleanups: Array<() => Promise<unknown>> = []

  afterEach(async () => {
    while (cleanups.length)
      await cleanups.pop()!()
  })

  it.each([
    [
      'the `--theme` option',
      '',
      ['--theme', 'none'],
    ],
    ['`theme: null`', '---\ntheme: null\n---\n\n', []],
  ])('updates an edited slide without restarting with %s', async (_, headmatter, args) => {
    const root = realpathSync.native(await mkdtemp(join(tmpdir(), 'slidev-dev-theme-')))
    cleanups.push(() => rm(root, { recursive: true, force: true }))
    const entry = join(root, 'slides.md')
    await writeFile(entry, `${headmatter}# Before\n`)

    const port = await getFreePort()
    const child = spawn(process.execPath, [
      cli,
      entry,
      '--port',
      String(port),
      ...args,
    ], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    cleanups.push(async () => {
      child.kill()
      if (child.exitCode == null && child.signalCode == null)
        await once(child, 'exit')
    })
    let output = ''
    child.stdout.on('data', chunk => output += chunk)
    child.stderr.on('data', chunk => output += chunk)

    async function expectContent(content: string) {
      await vi.waitFor(async () => {
        const res = await fetch(`http://localhost:${port}/__slidev/slides/1.json`)
        expect((await res.json()).content, output).toBe(content)
      }, { timeout: 30_000, interval: 200 })
    }

    await expectContent('# Before')
    await writeFile(entry, `${headmatter}# After\n`)
    await expectContent('# After')
    expect(output).not.toContain('restarting')
  }, 90_000)
})
