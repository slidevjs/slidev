/* eslint-disable no-template-curly-in-string */
import type { AddressInfo } from 'node:net'
import { realpathSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createServer, resolveOptions } from '../packages/slidev/node'

// https://github.com/slidevjs/slidev/issues/2964
describe('dev index.html with --base', () => {
  const cleanups: Array<() => Promise<void>> = []

  afterEach(async () => {
    while (cleanups.length)
      await cleanups.pop()!()
  })

  async function fetchIndexHtml(base?: string) {
    const root = realpathSync.native(await mkdtemp(join(tmpdir(), 'slidev-dev-base-')))
    const entry = join(root, 'slides.md')
    await writeFile(entry, '---\ntheme: none\nfavicon: ${BASE_URL}/favicon.png\n---\n\n# One\n\n![image](/image.png)\n')

    const options = await resolveOptions({ entry, theme: 'none', base }, 'dev')
    const server = await createServer(options, {
      base,
      server: { port: 0, host: '127.0.0.1' },
      clearScreen: false,
      logLevel: 'error',
    })
    cleanups.push(async () => {
      await server.close()
      await rm(root, { recursive: true, force: true })
    })
    await server.listen()

    const { port } = server.httpServer!.address() as AddressInfo
    const html = await (await fetch(`http://127.0.0.1:${port}${base ?? '/'}`)).text()
    return {
      entry: html.match(/<script type="module" src="([^"]*\/main\.ts)"/)?.[1],
      preload: html.match(/<link rel="preload" as="image" href="([^"]*)"/)?.[1],
      favicon: html.match(/<link rel="icon" href="([^"]*)"/)?.[1],
    }
  }

  it('prefixes urls with the base once', async () => {
    const { entry, preload, favicon } = await fetchIndexHtml('/demo/')
    expect(entry).toMatch(/^\/demo\/@fs\//)
    expect(preload).toBe('/demo/image.png')
    expect(favicon).toBe('/demo/favicon.png')
  }, 30_000)

  it('keeps root urls without a base', async () => {
    const { entry, preload, favicon } = await fetchIndexHtml()
    expect(entry).toMatch(/^\/@fs\//)
    expect(preload).toBe('/image.png')
    expect(favicon).toBe('/favicon.png')
  }, 30_000)
})
