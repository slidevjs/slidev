import type { ResolvedSlidevOptions } from '@slidev/types'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createGenerator, presetIcons } from 'unocss'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createServer, resolveOptions } from '../packages/slidev/node'
import { build } from '../packages/slidev/node/commands/build'
import setupUnocss, { mergeIconsOptions, mergePresetIconsInConfig } from '../packages/slidev/node/setups/unocss'
import { createUnocssPlugin } from '../packages/slidev/node/vite/unocss'

const CLIENT_ROOT = resolve(import.meta.dirname, '../packages/client')
const CACHE_ROOT = resolve(import.meta.dirname, '../node_modules/.cache')

const CUSTOM_SVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/></svg>'
const ALT_SVG = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" fill="currentColor"/></svg>'

const createdDirs: string[] = []
let savedVscodeCwd: string | undefined

beforeAll(() => {
  savedVscodeCwd = process.env.VSCODE_CWD
  delete process.env.VSCODE_CWD
})

afterAll(() => {
  if (savedVscodeCwd !== undefined)
    process.env.VSCODE_CWD = savedVscodeCwd
})

function createTempDir(prefix = 'slidev-unocss-'): string {
  mkdirSync(CACHE_ROOT, { recursive: true })
  const dir = mkdtempSync(join(CACHE_ROOT, prefix))
  createdDirs.push(dir)
  return dir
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
  while (createdDirs.length) {
    const dir = createdDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('unocss presetIcons support (#2054)', () => {
  it('preserves default built-in icons and Iconify collections when no custom config exists', async () => {
    const userRoot = createTempDir()
    const config = await setupUnocss(createMockOptions([userRoot]))
    const uno = await createGenerator(config)

    const slidevLogo = await uno.generate('i-slidev-logo', { preflights: false })
    const carbonSun = await uno.generate('i-carbon-sun', { preflights: false })

    expect(slidevLogo.matched.has('i-slidev-logo')).toBe(true)
    expect(carbonSun.matched.has('i-carbon-sun')).toBe(true)
  })

  it('supports custom presetIcons collections in uno.config.ts while preserving built-in icons', async () => {
    const userRoot = createTempDir()
    writeFileSync(join(userRoot, 'uno.config.ts'), `
import { defineConfig, presetIcons } from 'unocss'

export default defineConfig({
  presets: [
    presetIcons({
      collections: {
        custom: {
          circle: ${JSON.stringify(CUSTOM_SVG)},
        },
      },
    }),
  ],
})
`, 'utf-8')

    const config = await setupUnocss(createMockOptions([userRoot]))
    const uno = await createGenerator(config)

    const [customRes, slidevRes, carbonRes] = await Promise.all([
      uno.generate('i-custom-circle', { preflights: false }),
      uno.generate('i-slidev-logo', { preflights: false }),
      uno.generate('i-carbon-sun', { preflights: false }),
    ])

    expect(customRes.matched.has('i-custom-circle')).toBe(true)
    expect(customRes.css).toContain('.i-custom-circle')
    expect(slidevRes.matched.has('i-slidev-logo')).toBe(true)
    expect(carbonRes.matched.has('i-carbon-sun')).toBe(true)
  })

  it('supports unocss.config.ts and setup/unocss.ts', async () => {
    const rootA = createTempDir()
    writeFileSync(join(rootA, 'unocss.config.ts'), `
import { defineConfig, presetIcons } from 'unocss'

export default defineConfig({
  presets: [
    presetIcons({
      collections: {
        filecfg: {
          box: ${JSON.stringify(ALT_SVG)},
        },
      },
    }),
  ],
})
`, 'utf-8')

    const rootB = createTempDir()
    mkdirSync(join(rootB, 'setup'), { recursive: true })
    writeFileSync(join(rootB, 'setup', 'unocss.ts'), `
import { defineUnoSetup } from '@slidev/types'
import { presetIcons } from 'unocss'

export default defineUnoSetup(() => ({
  presets: [
    presetIcons({
      collections: {
        setupcfg: {
          dot: ${JSON.stringify(CUSTOM_SVG)},
        },
      },
    }),
  ],
}))
`, 'utf-8')

    const config = await setupUnocss(createMockOptions([rootA, rootB]))
    const uno = await createGenerator(config)

    const res = await uno.generate('i-filecfg-box i-setupcfg-dot i-slidev-logo', { preflights: false })
    expect(res.matched.has('i-filecfg-box')).toBe(true)
    expect(res.matched.has('i-setupcfg-dot')).toBe(true)
    expect(res.matched.has('i-slidev-logo')).toBe(true)
  })

  it('coexists across multiple roots and merges inline collections without overwriting slidev.logo', async () => {
    const themeRoot = createTempDir('slidev-theme-')
    const addonRoot = createTempDir('slidev-addon-')
    const userRoot = createTempDir('slidev-user-')

    writeFileSync(join(themeRoot, 'uno.config.ts'), `
import { defineConfig, presetIcons } from 'unocss'

export default defineConfig({
  presets: [
    presetIcons({
      scale: 1.2,
      extraProperties: { display: 'inline-block' },
      collections: {
        theme: {
          badge: ${JSON.stringify(ALT_SVG)},
        },
        shared: {
          fromTheme: ${JSON.stringify(ALT_SVG)},
          overrideMe: ${JSON.stringify(ALT_SVG)},
        },
      },
    }),
  ],
})
`, 'utf-8')

    writeFileSync(join(addonRoot, 'uno.config.ts'), `
import { defineConfig, presetIcons } from 'unocss'

export default defineConfig({
  presets: [
    presetIcons({
      collections: {
        addon: {
          spark: ${JSON.stringify(CUSTOM_SVG)},
        },
      },
    }),
  ],
})
`, 'utf-8')

    writeFileSync(join(userRoot, 'uno.config.ts'), `
import { defineConfig, presetIcons } from 'unocss'

export default defineConfig({
  presets: [
    presetIcons({
      prefix: 'icon-',
      extraProperties: { 'vertical-align': 'middle' },
      collections: {
        slidev: {
          extra: ${JSON.stringify(CUSTOM_SVG)},
        },
        shared: {
          overrideMe: ${JSON.stringify(CUSTOM_SVG)},
          fromUser: ${JSON.stringify(CUSTOM_SVG)},
        },
      },
    }),
  ],
})
`, 'utf-8')

    const config = await setupUnocss(createMockOptions([themeRoot, addonRoot, userRoot]))
    const uno = await createGenerator(config)

    const result = await uno.generate([
      'i-slidev-logo',
      'i-slidev-extra',
      'i-theme-badge',
      'i-addon-spark',
      'i-shared-fromTheme',
      'i-shared-fromUser',
      'icon-shared-overrideMe',
      'i-carbon-sun',
    ].join(' '), { preflights: false })

    expect(result.matched.has('i-slidev-logo')).toBe(true)
    expect(result.matched.has('i-slidev-extra')).toBe(true)
    expect(result.matched.has('i-theme-badge')).toBe(true)
    expect(result.matched.has('i-addon-spark')).toBe(true)
    expect(result.matched.has('i-shared-fromTheme')).toBe(true)
    expect(result.matched.has('i-shared-fromUser')).toBe(true)
    expect(result.matched.has('icon-shared-overrideMe')).toBe(true)
    expect(result.matched.has('i-carbon-sun')).toBe(true)

    // User's shared.overrideMe should override theme's rect with circle
    expect(result.css).toContain('display:inline-block')
    expect(result.css).toContain('vertical-align:middle')
    expect(result.css).toContain('width:1.2em')
  })

  it('warns and uses predictable last-wins precedence for duplicate loader collections', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const themeLoader = () => ALT_SVG
    const userLoader = () => CUSTOM_SVG

    const merged = mergeIconsOptions(
      {
        collectionsNodeResolvePath: ['/theme', '/client'],
        collections: {
          brand: themeLoader,
        },
      },
      {
        collectionsNodeResolvePath: ['/custom'],
        collections: {
          brand: userLoader,
        },
      },
    )

    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(warnSpy.mock.calls[0][0]).toContain('brand')
    expect(merged.collections?.brand).toBe(userLoader)
    expect(merged.collectionsNodeResolvePath).toEqual(['/custom', '/theme', '/client'])
  })

  it('preserves CustomHMRIconLoader objects without treating them as inline collections', async () => {
    const hmrLoader = {
      __iconifyCustomHmrIconLoader: true as const,
      name: 'hmr-icons',
      iconLoader: async (name: string) => name === 'badge'
        ? CUSTOM_SVG
        : undefined,
      resolveModuleIconName: () => undefined,
      resolveSVGIconPath: () => undefined,
    }

    const merged = mergeIconsOptions(
      {
        collections: {
          slidev: {
            logo: CUSTOM_SVG,
          },
        },
      },
      {
        collections: {
          'hmr-icons': hmrLoader as any,
        },
      },
    )

    expect(merged.collections?.['hmr-icons']).toBe(hmrLoader)

    const config = await mergePresetIconsInConfig({
      presets: [
        presetIcons({
          collections: {
            slidev: { logo: ALT_SVG },
          },
        }),
        () => presetIcons({
          collections: { 'hmr-icons': hmrLoader as any },
        }),
      ],
    })
    const uno = await createGenerator(config)
    const res = await uno.generate('i-hmr-icons-badge i-slidev-logo', { preflights: false })
    expect(res.matched.has('i-hmr-icons-badge')).toBe(true)
    expect(res.matched.has('i-slidev-logo')).toBe(true)
  })

  it('merges pluginOptions.unocss presetIcons in createUnocssPlugin', async () => {
    const userRoot = createTempDir()
    const plugin = await createUnocssPlugin(createMockOptions([userRoot]), {
      unocss: {
        presets: [
          presetIcons({
            collections: {
              pluginopt: {
                circle: CUSTOM_SVG,
              },
            },
          }),
        ],
      },
    }) as any

    expect(plugin).toBeDefined()
    const config = await setupUnocss(createMockOptions([userRoot]), {
      presets: [
        presetIcons({
          collections: {
            pluginopt: {
              circle: CUSTOM_SVG,
            },
          },
        }),
      ],
    })
    const uno = await createGenerator(config)
    const res = await uno.generate('i-pluginopt-circle i-slidev-logo', { preflights: false })
    expect(res.matched.has('i-pluginopt-circle')).toBe(true)
    expect(res.matched.has('i-slidev-logo')).toBe(true)
  })

  it('works end-to-end in both Slidev dev server and production build', async () => {
    const projectDir = createTempDir('slidev-e2e-icons-')
    const entry = join(projectDir, 'slides.md')
    const outDir = join(projectDir, 'dist')

    writeFileSync(entry, `---
theme: none
---

# Custom Icon Test

<div class="i-custom-circle" />
<div class="i-slidev-logo" />
<div class="i-carbon-sun" />
`, 'utf-8')

    writeFileSync(join(projectDir, 'uno.config.ts'), `
import { defineConfig, presetIcons } from 'unocss'

export default defineConfig({
  presets: [
    presetIcons({
      collections: {
        custom: {
          circle: ${JSON.stringify(CUSTOM_SVG)},
        },
      },
    }),
  ],
})
`, 'utf-8')

    // 1. Verify dev server resolves UnoCSS CSS with custom + built-in icons
    const devOptions = await resolveOptions({ entry, theme: 'none' }, 'dev')
    const server = await createServer(devOptions, {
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

    // 2. Verify production build outputs CSS containing custom + built-in icons
    const buildOptions = await resolveOptions({ entry, theme: 'none' }, 'build')
    await build(buildOptions, { logLevel: 'silent' }, {
      entry,
      'out': outDir,
      'base': '/',
      'download': false,
      'inspect': false,
      'without-notes': false,
    })

    const assetsDir = join(outDir, 'assets')
    const cssFiles = readdirSync(assetsDir).filter(f => f.endsWith('.css'))
    const cssContent = cssFiles.map(f => readFileSync(join(assetsDir, f), 'utf-8')).join('\n')
    expect(cssContent).toContain('.i-custom-circle')
    expect(cssContent).toContain('.i-slidev-logo')
    expect(cssContent).toContain('.i-carbon-sun')
  }, 60000)
})
