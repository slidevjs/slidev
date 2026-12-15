import type { ResolvedSlidevOptions } from '@slidev/types'
import { Buffer } from 'node:buffer'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { describe, expect, it, vi } from 'vitest'
import { createSingleFilePlugin } from './singlefile'

function createOptions(userRoot: string): ResolvedSlidevOptions {
  return {
    userRoot,
    themeRoots: [],
    addonRoots: [],
  } as unknown as ResolvedSlidevOptions
}

describe('createSingleFilePlugin', () => {
  it('inlines JS, CSS, bundle assets, and public files into index.html', async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), 'slidev-singlefile-test-'))
    try {
      await fs.mkdir(join(dir, 'public'), { recursive: true })
      const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'
      await fs.writeFile(join(dir, 'public/logo.svg'), svg)

      const plugin = createSingleFilePlugin(createOptions(dir))
      const bundle: Record<string, any> = {
        'index.html': {
          type: 'asset',
          fileName: 'index.html',
          source: '<html><head><link rel="icon" href="/logo.svg"><link rel="stylesheet" crossorigin href="./assets/app.css"></head><body><script type="module" crossorigin src="./assets/app.js"></script></body></html>',
        },
        'assets/app.js': {
          type: 'chunk',
          fileName: 'assets/app.js',
          code: 'const img = `../logo.svg`; const tag = "</script>"; const dollar = "$&"; const pic = "./assets/pic.png";',
        },
        'assets/app.css': {
          type: 'asset',
          fileName: 'assets/app.css',
          source: '.hero{background:url(../logo.svg)}.s{content:"</style>"}',
        },
        'assets/pic.png': {
          type: 'asset',
          fileName: 'assets/pic.png',
          source: Uint8Array.from([137, 80, 78, 71]),
        },
      }

      const hook = plugin.generateBundle as { handler: (output: any, bundle: any) => Promise<void> }
      await hook.handler({}, bundle)

      expect(Object.keys(bundle)).toEqual(['index.html'])
      const html = String(bundle['index.html'].source)
      const expectedSvgData = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
      const expectedPngData = `data:image/png;base64,${Buffer.from([137, 80, 78, 71]).toString('base64')}`

      expect(html).not.toContain('./assets/app.js')
      expect(html).not.toContain('./assets/app.css')
      expect(html).toContain(`<link rel="icon" href="${expectedSvgData}">`)
      expect(html).toContain(`const img = \`${expectedSvgData}\``)
      expect(html).toContain('const tag = "<\\/script>"')
      expect(html).toContain('const dollar = "$&"')
      expect(html).toContain(`const pic = "${expectedPngData}"`)
      expect(html).toContain(`.hero{background:url("${expectedSvgData}")}`)
      expect(html).toContain('.s{content:"<\\/style>"}')
    }
    finally {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })

  it('throws when a JS chunk is not referenced in index.html', async () => {
    const plugin = createSingleFilePlugin(createOptions('/nonexistent'))
    const bundle: Record<string, any> = {
      'index.html': {
        type: 'asset',
        fileName: 'index.html',
        source: '<html><body></body></html>',
      },
      'assets/extra.js': {
        type: 'chunk',
        fileName: 'assets/extra.js',
        code: 'console.log(1)',
      },
    }

    const hook = plugin.generateBundle as { handler: (output: any, bundle: any) => Promise<void> }
    await expect(hook.handler({}, bundle)).rejects.toThrow('uninlined JS chunk: assets/extra.js')
  })

  it('redirects ?worker imports to ?worker&inline via filtered resolveId', async () => {
    const plugin = createSingleFilePlugin(createOptions('/project'))
    const hook = plugin.resolveId as {
      filter: { id: { include: RegExp, exclude: RegExp } }
      handler: (this: any, id: string, importer: string | undefined, opts: any) => Promise<any>
    }
    expect(hook.filter.id.include.test('monaco/editor.worker?worker')).toBe(true)
    expect(hook.filter.id.exclude.test('monaco/editor.worker?worker&inline')).toBe(true)

    const resolve = vi.fn(async (id: string) => ({ id }))
    expect(await hook.handler.call({ resolve }, 'monaco/editor.worker?worker', '/importer.ts', {})).toEqual({
      id: 'monaco/editor.worker?worker&inline',
    })
    expect(await hook.handler.call({ resolve }, 'monaco/editor.worker?worker&inline', '/importer.ts', {})).toBeNull()
  })
})
