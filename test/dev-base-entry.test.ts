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
    cleanups.push(() => rm(root, { recursive: true, force: true }))

    const entry = join(root, 'slides.md')
    await writeFile(entry, [
      '---',
      'theme: none',
      'favicon: ${BASE_URL}/favicon.png',
      'seoMeta:',
      '  ogImage: ${BASE_URL}/og.png',
      '  twitterImage: ${BASE_URL}/twitter.png',
      '---',
      '',
      '# One',
      '',
      '![image](/image.png)',
      '',
    ].join('\n'))

    const options = await resolveOptions({ entry, theme: 'none', base }, 'dev')
    const server = await createServer(options, {
      base,
      server: { port: 0, host: '127.0.0.1' },
      clearScreen: false,
      logLevel: 'error',
    })
    cleanups.push(() => server.close())
    await server.listen()

    const { port } = server.httpServer!.address() as AddressInfo
    const html = await (await fetch(`http://127.0.0.1:${port}${base ?? '/'}`)).text()
    return {
      entry: html.match(/<script type="module" src="([^"]*\/main\.ts)"/)?.[1],
      preload: html.match(/<link rel="preload" as="image" href="([^"]*)"/)?.[1],
      favicon: html.match(/<link rel="icon" href="([^"]*)"/)?.[1],
      ogImage: html.match(/<meta property="og:image" content="([^"]*)"/)?.[1],
      twitterImage: html.match(/<meta property="twitter:image" content="([^"]*)"/)?.[1],
    }
  }

  it('prefixes urls with the base once', async () => {
    const { entry, preload, favicon, ogImage, twitterImage } = await fetchIndexHtml('/demo/')
    expect(entry).toMatch(/^\/demo\/@fs\//)
    expect(preload).toBe('/demo/image.png')
    expect(favicon).toBe('/demo/favicon.png')
    expect(ogImage).toBe('/demo/og.png')
    expect(twitterImage).toBe('/demo/twitter.png')
  }, 30_000)

  it('keeps root urls without a base', async () => {
    const { entry, preload, favicon, ogImage, twitterImage } = await fetchIndexHtml()
    expect(entry).toMatch(/^\/@fs\//)
    expect(preload).toBe('/image.png')
    expect(favicon).toBe('/favicon.png')
    expect(ogImage).toBe('/og.png')
    expect(twitterImage).toBe('/twitter.png')
  }, 30_000)
})
