import type { BuildArgs, ResolvedSlidevOptions } from '@slidev/types'
import type { InlineConfig, ResolvedConfig } from 'vite'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { toArray } from '@antfu/utils'
import connect from 'connect'
import { join, resolve } from 'pathe'
import sirv from 'sirv'
import { build as viteBuild } from 'vite'
import { ensureOptionalDependency } from '../resolver'
import { resolveViteConfigs } from './shared'

export async function buildPresentation(
  options: ResolvedSlidevOptions,
  viteConfig: InlineConfig = {},
  outRoot = options.userRoot,
) {
  const indexHtmlId = resolve(options.userRoot, 'index.html')
  const indexHtmlRe = new RegExp(`^${indexHtmlId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)

  let config: ResolvedConfig = undefined!

  const inlineConfig = await resolveViteConfigs(
    options,
    {
      plugins: [
        {
          name: 'slidev:build',
          configResolved(_config) {
            config = _config
            // Vite normally cleans only outputs inside its root. For a shared
            // site, keep that boundary at the first deck, respecting user overrides.
            if (outRoot !== options.userRoot) {
              const { build } = config.environments.client
              const customOutDir = toArray(build.rolldownOptions.output).some(output => output.dir)
              if (!customOutDir && build.outDir === viteConfig.build?.outDir)
                build.emptyOutDir ??= build.outDir.startsWith(`${outRoot}/`)
            }
          },
          resolveId: {
            order: 'pre',
            filter: { id: indexHtmlRe },
            handler(id) {
              if (id === indexHtmlId)
                return id
              return null
            },
          },
          load: {
            order: 'pre',
            filter: { id: indexHtmlRe },
            handler(id) {
              if (id === indexHtmlId) {
                return options.utils.indexHtml
              }
            },
          },
        },
      ],
      build: {
        chunkSizeWarningLimit: 2000,
        rolldownOptions: {
          input: {
            index: indexHtmlId,
          },
        },
      },
    } satisfies InlineConfig,
    viteConfig,
    'build',
  )

  await viteBuild(inlineConfig)

  return config
}

export async function build(
  options: ResolvedSlidevOptions,
  viteConfig: InlineConfig = {},
  args: BuildArgs,
  outRoot = options.userRoot,
) {
  const config = await buildPresentation(options, viteConfig, outRoot)
  const outDir = resolve(options.userRoot, config.build.outDir)

  // copy or generate ogImage if it's a relative path, skip if not
  if (options.data.config.seoMeta?.ogImage === 'auto' || options.data.config.seoMeta?.ogImage?.startsWith('.')) {
    const filename = options.data.config.seoMeta?.ogImage === 'auto'
      ? 'og-image.png'
      : options.data.config.seoMeta.ogImage
    const projectOgImagePath = resolve(options.userRoot, filename)
    const outputOgImagePath = resolve(outDir, filename)

    const projectOgImageExists = await fs.access(projectOgImagePath).then(() => true).catch(() => false)
    if (projectOgImageExists) {
      await fs.copyFile(projectOgImagePath, outputOgImagePath)
    }
    else if (options.data.config.seoMeta?.ogImage === 'auto') {
      const { exportSlides, resolveExportDarkMode } = await ensureOptionalDependency<typeof import('@slidev/export')>(
        '@slidev/export',
        'Auto-generating "ogImage"',
        { cwd: options.userProjectRoot ?? options.userRoot },
      )
      const port = 12445
      const app = connect()
      const server = http.createServer(app)
      app.use(
        config.base,
        sirv(outDir, {
          etag: true,
          single: true,
          dev: true,
        }),
      )
      server.listen(port)

      const tempDir = await fs.mkdtemp(join(tmpdir(), 'slidev-og-image-'))

      await exportSlides({
        port,
        base: config.base,
        slides: options.data.slides,
        total: options.data.slides.length,
        format: 'png',
        output: tempDir,
        range: '1',
        width: options.data.config.canvasWidth,
        height: Math.round(options.data.config.canvasWidth / options.data.config.aspectRatio),
        // This renders slides by URL, so memory routing falls back to history.
        routerMode: options.data.config.routerMode === 'memory'
          ? 'history'
          : options.data.config.routerMode,
        waitUntil: 'networkidle',
        timeout: args.timeout || 30000,
        perSlide: true,
        omitBackground: false,
        dark: resolveExportDarkMode(args.dark, options.data.config.colorSchema),
        userRoot: options.userRoot,
        userWorkspaceRoot: options.userWorkspaceRoot,
      })

      const tempFiles = await fs.readdir(tempDir)
      const pngFile = tempFiles.find(file => file.endsWith('.png'))
      if (pngFile) {
        const generatedPath = resolve(tempDir, pngFile)
        await fs.copyFile(generatedPath, projectOgImagePath)
        await fs.copyFile(generatedPath, outputOgImagePath)
      }

      await fs.rm(tempDir, { recursive: true, force: true })
      server.close()
    }
    else {
      throw new Error(`[Slidev] ogImage: ${filename} not found`)
    }
  }

  // copy index.html to 404.html for GitHub Pages
  await fs.copyFile(resolve(outDir, 'index.html'), resolve(outDir, '404.html'))
  // _redirects for SPA
  const redirectsPath = resolve(outDir, '_redirects')
  if (!existsSync(redirectsPath))
    await fs.writeFile(redirectsPath, `${config.base}*    ${config.base}index.html   200\n`, 'utf-8')

  if ([true, 'true', 'auto'].includes(options.data.config.download)) {
    const { exportSlides, getExportOptions } = await ensureOptionalDependency<typeof import('@slidev/export')>(
      '@slidev/export',
      'The "download" build option',
      { cwd: options.userProjectRoot ?? options.userRoot },
    )

    const port = 12445
    const app = connect()
    const server = http.createServer(app)
    app.use(
      config.base,
      sirv(outDir, {
        etag: true,
        single: true,
        dev: true,
      }),
    )
    server.listen(port)
    const filename = options.data.config.exportFilename || 'slidev-exported'
    await exportSlides({
      port,
      base: config.base,
      ...getExportOptions(options.data.config.export.format === 'html' && !args.format
        ? { ...args, format: 'pdf' }
        : args, options, join(outDir, `${filename}.pdf`)),
    })
    server.close()
  }
}
