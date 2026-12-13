import type { ResolvedSlidevOptions } from '@slidev/types'
import type { IconsOptions } from 'unocss/preset-icons'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createGenerator, presetIcons } from 'unocss'
import { afterEach, describe, expect, it } from 'vitest'
import { createServer, resolveOptions } from '../packages/slidev/node'
import setupUnocss from '../packages/slidev/node/setups/unocss'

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
  while (createdDirs.length)
    rmSync(createdDirs.pop()!, { recursive: true, force: true })
})

describe('unocss presetIcons support (#2054)', () => {
  it('preserves built-in slidev and Iconify icons without custom config', async () => {
    const uno = await createGenerator(await setupUnocss(createMockOptions([
      createTempDir(),
    ])))
    const res = await uno.generate('i-slidev-logo i-carbon-sun', { preflights: false })

    expect([...res.matched]).toEqual(expect.arrayContaining(['i-slidev-logo', 'i-carbon-sun']))
  })

  it('merges custom collections from uno.config.ts, unocss.config.ts, and setup/unocss.ts', async () => {
    const roots = [
      createTempDir(),
      createTempDir(),
      createTempDir(),
    ]
    writeUnoConfig(roots[0], {
      collections: {
        fromuno: { circle: CIRCLE_SVG },
      },
    }, 'uno.config.ts')
    writeUnoConfig(roots[1], {
      collections: {
        fromunocss: { box: RECT_SVG },
      },
    }, 'unocss.config.ts')
    writeUnoConfig(roots[2], {
      collections: {
        fromsetup: { dot: CIRCLE_SVG },
      },
    }, 'setup/unocss.ts')

    const uno = await createGenerator(await setupUnocss(createMockOptions(roots)))
    const tokens = [
      'i-fromuno-circle',
      'i-fromunocss-box',
      'i-fromsetup-dot',
      'i-slidev-logo',
      'i-carbon-sun',
    ]
    const res = await uno.generate(tokens.join(' '), { preflights: false })

    expect([...res.matched]).toEqual(expect.arrayContaining(tokens))
  })

  it('merges options and inline collections across theme, addon, and user roots', async () => {
    const [themeRoot, addonRoot, userRoot] = [
      createTempDir(),
      createTempDir(),
      createTempDir(),
    ]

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

    const overrideRes = await uno.generate('icon-shared-overrideMe', { preflights: false })
    expect(overrideRes.css).toContain('circle')
    expect(overrideRes.css).not.toContain('rect')
  })

  it('handles loaders, CustomHMRIconLoader, factories, nested presets, and extraConfig', async () => {
    const hmrLoader = {
      __iconifyCustomHmrIconLoader: true as const,
      name: 'hmr-icons',
      iconLoader: async (name: string) => name === 'badge'
        ? CIRCLE_SVG
        : undefined,
      resolveModuleIconName: () => undefined,
      resolveSVGIconPath: () => undefined,
    }

    const config = await setupUnocss(createMockOptions([
      createTempDir(),
    ]), {
      presets: [
        presetIcons({
          collectionsNodeResolvePath: '/custom',
          collections: {
            brand: () => RECT_SVG,
          },
        }),
        () => presetIcons({
          collections: {
            'brand': () => CIRCLE_SVG,
            'hmr-icons': hmrLoader as any,
          },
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

    const iconPreset = config.presets!.find((p: any) => p?.name === '@unocss/preset-icons') as any
    expect(iconPreset.options.collections['hmr-icons']).toBe(hmrLoader)
    expect(iconPreset.options.collectionsNodeResolvePath[0]).toBe('/custom')

    const uno = await createGenerator(config)
    const tokens = [
      'i-brand-x',
      'i-hmr-icons-badge',
      'i-nested-dot',
      'i-slidev-logo',
    ]
    const res = await uno.generate(tokens.join(' '), { preflights: false })
    expect([...res.matched]).toEqual(expect.arrayContaining(tokens))
    expect((await uno.generate('i-brand-x', { preflights: false })).css).toContain('circle')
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
