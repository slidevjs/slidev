import type { BuildArgs, ResolvedSlidevOptions } from '@slidev/types'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'

const state = {
  base: '/',
  outDir: 'dist',
  exportSlidesImpl: vi.fn(),
}

vi.mock('vite', () => ({
  build: vi.fn(async (inlineConfig: any) => {
    const plugin = inlineConfig.plugins?.[0]
    plugin?.configResolved?.({
      base: state.base,
      build: { outDir: state.outDir },
      environments: {
        client: {
          build: {
            outDir: state.outDir,
            rolldownOptions: { output: {} },
          },
        },
      },
    })
    await fs.mkdir(state.outDir, { recursive: true })
    await fs.writeFile(join(state.outDir, 'index.html'), '<!doctype html><html><body>Slidev</body></html>')
  }),
}))

vi.mock('./shared', () => ({
  resolveViteConfigs: vi.fn(async (_options: unknown, baseConfig: unknown) => baseConfig),
}))

vi.mock('../resolver', () => ({
  ensureOptionalDependency: vi.fn(async () => ({
    exportSlides: (...args: any[]) => state.exportSlidesImpl(...args),
    getExportOptions: (_args: unknown, _options: unknown, outFilename?: string) => ({
      output: outFilename,
      format: 'pdf',
    }),
    resolveExportDarkMode: () => false,
  })),
}))

const { build } = await import('./build')

describe('build temporary export server', () => {
  const tempRoots: string[] = []
  const servers: http.Server[] = []

  afterEach(async () => {
    state.base = '/'
    state.exportSlidesImpl.mockReset()
    await Promise.all(servers.splice(0).map(s => new Promise<void>(resolve => s.close(() => resolve()))))
    await Promise.all(tempRoots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })))
  })

  async function setupBuild(overrides: {
    base?: string
    download?: boolean
    ogImage?: string
  } = {}) {
    const root = await fs.mkdtemp(join(tmpdir(), 'slidev-build-export-'))
    tempRoots.push(root)
    const outDir = join(root, 'dist')
    state.base = overrides.base ?? '/'
    state.outDir = outDir

    const options = {
      userRoot: root,
      userProjectRoot: root,
      userWorkspaceRoot: root,
      data: {
        slides: [
          { index: 0, title: 'Slide 1', frontmatter: {} },
        ],
        config: {
          download: overrides.download ?? false,
          exportFilename: '',
          export: {},
          canvasWidth: 980,
          aspectRatio: 16 / 9,
          routerMode: 'history',
          colorSchema: 'auto',
          seoMeta: overrides.ogImage
            ? { ogImage: overrides.ogImage }
            : {},
        },
      },
      utils: {
        indexHtml: '<!doctype html><html><body>Slidev</body></html>',
      },
    } as unknown as ResolvedSlidevOptions

    const args = {
      entry: join(root, 'slides.md'),
      out: outDir,
    } as BuildArgs

    return { root, outDir, options, args }
  }

  it('normalizes relative base "./" to "/" and serves the built SPA for download export', async () => {
    const { options, args } = await setupBuild({ base: './', download: true })
    let received: { port: number, base: string, status: number } | undefined

    state.exportSlidesImpl.mockImplementation(async (opts: any) => {
      const res = await fetch(`http://localhost:${opts.port}${opts.base}print?print=true`)
      received = { port: opts.port, base: opts.base, status: res.status }
    })

    await build(options, {}, args)

    expect(received).toBeDefined()
    expect(received!.base).toBe('/')
    expect(received!.port).toBeGreaterThan(0)
    expect(received!.status).toBe(200)
  })

  it('uses an ephemeral free port even when port 12445 is already occupied', async () => {
    const blocker = http.createServer((_req, res) => res.end('busy'))
    const bound = await new Promise<boolean>((resolve, reject) => {
      blocker.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE')
          resolve(false)
        else
          reject(err)
      })
      blocker.listen(12445, () => resolve(true))
    })
    if (bound)
      servers.push(blocker)

    const { options, args } = await setupBuild({ download: true })
    let receivedPort = 0
    state.exportSlidesImpl.mockImplementation(async (opts: any) => {
      receivedPort = opts.port
      const res = await fetch(`http://localhost:${opts.port}${opts.base}print?print=true`)
      expect(res.status).toBe(200)
    })

    await build(options, {}, args)

    expect(receivedPort).toBeGreaterThan(0)
    expect(receivedPort).not.toBe(12445)
  })

  it('runs ogImage: "auto" and download: true back-to-back without port collisions', async () => {
    const { root, outDir, options, args } = await setupBuild({ ogImage: 'auto', download: true })
    const calls: { format: string, port: number, base: string }[] = []

    state.exportSlidesImpl.mockImplementation(async (opts: any) => {
      calls.push({ format: opts.format, port: opts.port, base: opts.base })
      const res = await fetch(`http://localhost:${opts.port}${opts.base}`)
      expect(res.status).toBe(200)
      if (opts.format === 'png')
        await fs.writeFile(join(opts.output, '01.png'), 'png-bytes')
    })

    await build(options, {}, args)

    expect(calls).toHaveLength(2)
    expect(calls.map(c => c.format)).toEqual(['png', 'pdf'])
    expect(existsSync(join(root, 'og-image.png'))).toBe(true)
    expect(existsSync(join(outDir, 'og-image.png'))).toBe(true)
    expect(existsSync(join(outDir, 'temp'))).toBe(false)
  })

  it('closes the temporary server and removes tempDir when exportSlides throws', async () => {
    const { outDir, options, args } = await setupBuild({ ogImage: 'auto' })
    let capturedPort = 0

    state.exportSlidesImpl.mockImplementation(async (opts: any) => {
      capturedPort = opts.port
      throw new Error('export boom')
    })

    await expect(build(options, {}, args)).rejects.toThrow('export boom')

    expect(existsSync(join(outDir, 'temp'))).toBe(false)
    await expect(fetch(`http://localhost:${capturedPort}/`)).rejects.toThrow()
  })
})
