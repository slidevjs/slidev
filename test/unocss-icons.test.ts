import type { ResolvedSlidevOptions } from '@slidev/types'
import type { IconsOptions } from 'unocss/preset-icons'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createGenerator, presetIcons } from 'unocss'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServer, resolveOptions } from '../packages/slidev/node'
import setupUnocss, { mergeIconsOptions, mergePresetIconsInConfig } from '../packages/slidev/node/setups/unocss'
import { createUnocssPlugin } from '../packages/slidev/node/vite/unocss'

const CLIENT_ROOT = resolve(import.meta.dirname, '../packages/client')
// Temp dirs live under node_modules/.cache so loaded uno.config.ts files can resolve `unocss` / `@slidev/types`.
const CACHE_ROOT = resolve(import.meta.dirname, '../node_modules/.cache')

const CIRCLE_SVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/></svg>'
const RECT_SVG = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" fill="currentColor"/></svg>'

const createdDirs: string[] = []

function createTempDir(prefix = 'slidev-unocss-'): string {
  mkdirSync(CACHE_ROOT, { recursive: true })
  const dir = mkdtempSync(join(CACHE_ROOT, prefix))
  createdDirs.push(dir)
  return dir
}

function writeUnoConfig(dir: string, options: IconsOptions, filename = 'uno.config.ts') {
  const target = join(dir, filename)
  mkdirSync(dirname(target), { recursive: true })
  const body = `presets: [presetIcons(${JSON.stringify(options)})]`
  const content = filename === 'setup/unocss.ts'
    ? `import { defineUnoSetup } from '@slidev/types'\nimport { presetIcons } from 'unocss'\nexport default defineUnoSetup(() => ({ ${body} }))\n`
    : `import { defineConfig, presetIcons } from 'unocss'\nexport default defineConfig({ ${body} })\n`
  writeFileSync(target, content, 'utf-8')
}

function createMockOptions(roots: string[]): ResolvedSlidevOptions {
  return {
    clientRoot: CLIENT_ROOT,
    userRoot: roots[roots.length - 1],
    roots,
    data: {
      config: {
        fonts: {
          sans: ['Roboto'],
          mono: ['Fira Code'],
          serif: ['Roboto Slab'],
          body: 'sans',
        },
      },
    },
    utils: {
      iconsResolvePath: [CLIENT_ROOT, ...roots].reverse(),
    },
  } as unknown as ResolvedSlidevOptions
}

afterEach(() => {
  vi.restoreAllMocks()
  while (createdDirs.length)
    rmSync(createdDirs.pop()!, { recursive: true, force: true })
})

describe('unocss presetIcons support (#2054)', () => {
  it('preserves built-in slidev and Iconify icons when no custom config exists', async () => {
    const uno = await createGenerator(await setupUnocss(createMockOptions([
      createTempDir(),
    ])))
    const res = await uno.generate('i-slidev-logo i-carbon-sun', { preflights: false })

    expect(res.matched.has('i-slidev-logo')).toBe(true)
    expect(res.matched.has('i-carbon-sun')).toBe(true)
  })

  it('merges custom collections from uno.config.ts, unocss.config.ts, and setup/unocss.ts', async () => {
    const rootA = createTempDir()
    const rootB = createTempDir()
    const rootC = createTempDir()

    writeUnoConfig(rootA, {
      collections: {
        fromuno: { circle: CIRCLE_SVG },
      },
    }, 'uno.config.ts')
    writeUnoConfig(rootB, {
      collections: {
        fromunocss: { box: RECT_SVG },
      },
    }, 'unocss.config.ts')
    writeUnoConfig(rootC, {
      collections: {
        fromsetup: { dot: CIRCLE_SVG },
      },
    }, 'setup/unocss.ts')

    const uno = await createGenerator(await setupUnocss(createMockOptions([rootA, rootB, rootC])))
    const res = await uno.generate('i-fromuno-circle i-fromunocss-box i-fromsetup-dot i-slidev-logo i-carbon-sun', { preflights: false })

    expect([...res.matched]).toEqual(expect.arrayContaining([
      'i-fromuno-circle',
      'i-fromunocss-box',
      'i-fromsetup-dot',
      'i-slidev-logo',
      'i-carbon-sun',
    ]))
  })

  it('merges options and inline collections across theme, addon, and user roots', async () => {
    const themeRoot = createTempDir('slidev-theme-')
    const addonRoot = createTempDir('slidev-addon-')
    const userRoot = createTempDir('slidev-user-')

    writeUnoConfig(themeRoot, {
      scale: 1.2,
      extraProperties: { display: 'inline-block' },
      collections: {
        theme: { badge: RECT_SVG },
        shared: { fromTheme: RECT_SVG, overrideMe: RECT_SVG },
      },
    })
    writeUnoConfig(addonRoot, {
      collections: {
        addon: { spark: CIRCLE_SVG },
      },
    })
    writeUnoConfig(userRoot, {
      prefix: 'icon-',
      extraProperties: { 'vertical-align': 'middle' },
      collections: {
        slidev: { extra: CIRCLE_SVG },
        shared: { overrideMe: CIRCLE_SVG, fromUser: CIRCLE_SVG },
      },
    })

    const uno = await createGenerator(await setupUnocss(createMockOptions([themeRoot, addonRoot, userRoot])))
    const tokens = [
      'i-slidev-logo',
      'i-slidev-extra',
      'i-theme-badge',
      'i-addon-spark',
      'i-shared-fromTheme',
      'i-shared-fromUser',
      'icon-shared-overrideMe',
      'i-carbon-sun',
    ]
    const result = await uno.generate(tokens.join(' '), { preflights: false })
    expect([...result.matched]).toEqual(expect.arrayContaining(tokens))
    expect(result.css).toContain('display:inline-block')
    expect(result.css).toContain('vertical-align:middle')
    expect(result.css).toContain('width:1.2em')

    // User's shared.overrideMe (circle) overrides theme's (rect)
    const overrideRes = await uno.generate('icon-shared-overrideMe', { preflights: false })
    expect(overrideRes.css).toContain('circle')
    expect(overrideRes.css).not.toContain('rect')
  })

  it('warns on duplicate loader collections, composes hooks, and merges resolve paths', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const themeLoader = () => RECT_SVG
    const userLoader = () => CIRCLE_SVG
    const calls: string[] = []

    const merged = mergeIconsOptions(
      {
        collectionsNodeResolvePath: ['/theme', '/client'],
        collections: { brand: themeLoader },
        customizations: {
          transform: svg => `${svg}<!--a-->`,
          iconCustomizer: (_c, _i, props) => { props['data-a'] = '1' },
        },
        processor: () => { calls.push('a') },
      },
      {
        collectionsNodeResolvePath: ['/custom'],
        collections: { brand: userLoader },
        customizations: {
          transform: svg => `${svg}<!--b-->`,
          iconCustomizer: (_c, _i, props) => { props['data-b'] = '2' },
        },
        processor: () => { calls.push('b') },
      },
    )

    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(warnSpy.mock.calls[0][0]).toContain('brand')
    expect(merged.collections?.brand).toBe(userLoader)
    expect(merged.collectionsNodeResolvePath).toEqual(['/custom', '/theme', '/client'])
    expect(await merged.customizations?.transform?.('<svg/>', 'x', 'y')).toBe('<svg/><!--a--><!--b-->')

    const props: Record<string, string> = {}
    await merged.customizations?.iconCustomizer?.('x', 'y', props)
    expect(props).toEqual({ 'data-a': '1', 'data-b': '2' })

    merged.processor?.({}, {} as any)
    expect(calls).toEqual(['a', 'b'])
  })

  it('preserves CustomHMRIconLoader and flattens factory/nested presetIcons', async () => {
    const hmrLoader = {
      __iconifyCustomHmrIconLoader: true as const,
      name: 'hmr-icons',
      iconLoader: async (name: string) => name === 'badge'
        ? CIRCLE_SVG
        : undefined,
      resolveModuleIconName: () => undefined,
      resolveSVGIconPath: () => undefined,
    }

    const merged = mergeIconsOptions(
      {
        collections: {
          slidev: { logo: CIRCLE_SVG },
        },
      },
      {
        collections: { 'hmr-icons': hmrLoader as any },
      },
    )
    expect(merged.collections?.['hmr-icons']).toBe(hmrLoader)

    const config = await mergePresetIconsInConfig({
      presets: [
        presetIcons({
          collections: {
            slidev: { logo: RECT_SVG },
          },
        }),
        () => presetIcons({
          collections: { 'hmr-icons': hmrLoader as any },
        }),
        {
          name: 'composite-preset',
          presets: [
            presetIcons({
              collections: {
                nested: { dot: CIRCLE_SVG },
              },
            }),
          ],
        },
      ],
    })
    const uno = await createGenerator(config)
    const res = await uno.generate('i-hmr-icons-badge i-nested-dot i-slidev-logo', { preflights: false })
    expect([...res.matched]).toEqual(expect.arrayContaining(['i-hmr-icons-badge', 'i-nested-dot', 'i-slidev-logo']))
  })

  it('merges pluginOptions.unocss presetIcons via createUnocssPlugin', async () => {
    const options = createMockOptions([
      createTempDir(),
    ])
    const extra = {
      presets: [
        presetIcons({
          collections: {
            pluginopt: { circle: CIRCLE_SVG },
          },
        }),
      ],
    }

    expect(await createUnocssPlugin(options, { unocss: extra })).toBeDefined()

    const uno = await createGenerator(await setupUnocss(options, extra))
    const res = await uno.generate('i-pluginopt-circle i-slidev-logo', { preflights: false })
    expect(res.matched.has('i-pluginopt-circle')).toBe(true)
    expect(res.matched.has('i-slidev-logo')).toBe(true)
  })

  it('resolves custom and built-in icons end-to-end in the Slidev dev server', async () => {
    const projectDir = createTempDir('slidev-e2e-icons-')
    const entry = join(projectDir, 'slides.md')

    writeFileSync(entry, [
      '---',
      'theme: none',
      '---',
      '',
      '<div class="i-custom-circle" />',
      '<div class="i-slidev-logo" />',
      '<div class="i-carbon-sun" />',
    ].join('\n'), 'utf-8')
    writeUnoConfig(projectDir, {
      collections: {
        custom: { circle: CIRCLE_SVG },
      },
    })

    const server = await createServer(await resolveOptions({ entry, theme: 'none' }, 'dev'), {
      server: { middlewareMode: true },
      clearScreen: false,
      logLevel: 'error',
    })
    try {
      await server.transformRequest('/@slidev/slides/1/md')
      const unoCssMod = await server.transformRequest('virtual:uno.css')
        ?? await server.transformRequest('/__uno.css')
      expect(unoCssMod?.code).toContain('.i-custom-circle')
      expect(unoCssMod?.code).toContain('.i-slidev-logo')
      expect(unoCssMod?.code).toContain('.i-carbon-sun')
    }
    finally {
      await server.close()
    }
  }, 30_000)
})
