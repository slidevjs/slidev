import type { SlideInfo, SlidevConfig, SlidevDetectedFeatures } from '@slidev/types'
import type { BuiltinAddonContext } from './addons'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, describe, expect, it } from 'vitest'
import { detectFeatures, getDefaultConfig } from '../../../parser/src/core'
import { isInstalledGlobally } from '../resolver'
import { loadSetups } from '../setups/load'
import { resolveSetupTemplate } from '../virtual/setups'
import { createAddonDepsConfig } from '../vite/extendConfig'
import { BUILTIN_ADDONS, detectBuiltinAddons, resolveBuiltinAddons } from './addons'

function makeContext(overrides: {
  config?: Partial<SlidevConfig>
  headmatter?: Record<string, unknown>
  features?: Partial<SlidevDetectedFeatures>
  mode?: 'dev' | 'build' | 'export'
  setupRoots?: string[]
  userPkgJson?: Record<string, any>
  slides?: SlideInfo[]
} = {}): BuiltinAddonContext {
  return {
    config: {
      ...getDefaultConfig(),
      record: false,
      ...overrides.config,
    },
    headmatter: overrides.headmatter ?? {},
    features: {
      katex: false,
      monaco: false,
      tweet: false,
      bluesky: false,
      mermaid: false,
      ...overrides.features,
    },
    mode: overrides.mode ?? 'dev',
    setupRoots: overrides.setupRoots ?? [],
    userPkgJson: overrides.userPkgJson,
    slides: overrides.slides,
  }
}

function makeSlides(raw: string): SlideInfo[] {
  return [
    {
      content: raw,
      source: { raw },
    } as unknown as SlideInfo,
  ]
}

describe('detectBuiltinAddons (monaco)', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0))
      await rm(dir, { recursive: true, force: true })
  })

  it('does not activate monaco when deck has no monaco syntax, setup, or explicit config', () => {
    const active = detectBuiltinAddons(makeContext())
    expect(active).toEqual([])
  })

  it.each([
    ['{monaco} fence', '```ts {monaco}\nconsole.log(1)\n```'],
    ['{monaco-diff} fence', '```ts {monaco-diff}\na\n~~~\nb\n```'],
    ['{monaco-run} fence', '```ts {monaco-run}\nconsole.log(1)\n```'],
    ['{monaco-write} snippet', '<<< @/snippets/a.ts {monaco-write}'],
    ['<Monaco> tag', '<Monaco code-lz="abc" lang="ts" />'],
  ])('activates monaco when slides contain %s', (_, md) => {
    const features = detectFeatures(md)
    expect(features.monaco).toBeTruthy()
    const active = detectBuiltinAddons(makeContext({ features }))
    expect(active.map(a => a.id)).toEqual(['monaco'])
  })

  it('activates monaco when headmatter explicitly sets monaco: true', () => {
    const active = detectBuiltinAddons(makeContext({
      headmatter: { monaco: true },
    }))
    expect(active.map(a => a.id)).toEqual(['monaco'])
  })

  it('activates monaco when headmatter.config explicitly sets monaco', () => {
    const active = detectBuiltinAddons(makeContext({
      headmatter: {
        config: { monaco: 'dev' },
      },
      config: { monaco: 'dev' },
      mode: 'dev',
    }))
    expect(active.map(a => a.id)).toEqual(['monaco'])
  })

  it.each([
    [
      'short name in config.addons',
      {
        config: {
          addons: ['monaco'],
        },
      },
    ],
    [
      'scoped package name in config.addons',
      {
        config: {
          addons: ['@slidev/addon-monaco'],
        },
      },
    ],
    [
      'package.json slidev.addons',
      {
        userPkgJson: {
          slidev: {
            addons: ['monaco'],
          },
        },
      },
    ],
  ])('activates monaco when explicitly listed in addons (%s)', (_, overrides) => {
    const active = detectBuiltinAddons(makeContext(overrides))
    expect(active.map(a => a.id)).toEqual(['monaco'])
  })

  it.each([
    'setup/monaco.ts',
    'setup/monaco.mjs',
    'setup/code-runners.ts',
    'setup/code-runners.js',
  ])('activates monaco when user provides %s', async (relPath) => {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-addon-setup-'))
    tempDirs.push(dir)
    await mkdir(join(dir, 'setup'), { recursive: true })
    await writeFile(join(dir, relPath), 'export default () => ({})\n')

    const active = detectBuiltinAddons(makeContext({
      setupRoots: [dir],
    }))
    expect(active.map(a => a.id)).toEqual(['monaco'])
  })

  it('suppresses activation when monaco: false even if slides use {monaco} or setup/monaco.ts', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-addon-disabled-'))
    tempDirs.push(dir)
    await mkdir(join(dir, 'setup'), { recursive: true })
    await writeFile(join(dir, 'setup/monaco.ts'), 'export default () => ({})\n')

    const active = detectBuiltinAddons(makeContext({
      config: { monaco: false },
      headmatter: { monaco: false },
      features: {
        monaco: { types: [], deps: [] },
      },
      setupRoots: [dir],
    }))
    expect(active).toEqual([])
  })

  it('respects mode-scoped monaco: "dev" and "build"', () => {
    expect(detectBuiltinAddons(makeContext({
      config: { monaco: 'dev' },
      features: {
        monaco: { types: [], deps: [] },
      },
      mode: 'build',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { monaco: 'dev' },
      features: {
        monaco: { types: [], deps: [] },
      },
      mode: 'dev',
    })).map(a => a.id)).toEqual(['monaco'])

    expect(detectBuiltinAddons(makeContext({
      config: { monaco: 'build' },
      features: {
        monaco: { types: [], deps: [] },
      },
      mode: 'dev',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { monaco: 'build' },
      features: {
        monaco: { types: [], deps: [] },
      },
      mode: 'build',
    })).map(a => a.id)).toEqual(['monaco'])
  })

  it('auto-activates pwa based on config.pwa mode and suppresses when pwa: false', () => {
    expect(detectBuiltinAddons(makeContext({
      config: { pwa: false },
      mode: 'dev',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { pwa: true },
      mode: 'dev',
    })).map(a => a.id)).toEqual(['pwa'])

    expect(detectBuiltinAddons(makeContext({
      config: { pwa: 'build' },
      mode: 'dev',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { pwa: 'build' },
      mode: 'build',
    })).map(a => a.id)).toEqual(['pwa'])

    expect(detectBuiltinAddons(makeContext({
      config: { pwa: 'dev' },
      mode: 'build',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: {
        pwa: false,
        addons: ['pwa'],
      },
      mode: 'dev',
    }))).toEqual([])
  })

  it('auto-activates drawing based on config.drawings mode/persist and suppresses when drawings.enabled is false', () => {
    const drawings = (overrides: Partial<SlidevConfig['drawings']>): SlidevConfig['drawings'] => ({
      enabled: true,
      persist: false,
      presenterOnly: false,
      syncAll: true,
      ...overrides,
    })

    expect(detectBuiltinAddons(makeContext({
      config: {
        drawings: drawings({ enabled: true }),
      },
      mode: 'dev',
    })).map(a => a.id)).toEqual(['drawing'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        drawings: drawings({ enabled: false }),
      },
      mode: 'dev',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: {
        drawings: drawings({ enabled: false }),
        addons: ['drawing'],
      },
      mode: 'dev',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: {
        drawings: drawings({ enabled: 'dev' }),
      },
      mode: 'dev',
    })).map(a => a.id)).toEqual(['drawing'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        drawings: drawings({ enabled: 'dev' }),
      },
      mode: 'build',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: {
        drawings: drawings({ enabled: 'dev', persist: '.slidev/drawings/slides' }),
      },
      mode: 'build',
    })).map(a => a.id)).toEqual(['drawing'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        drawings: drawings({ enabled: 'build' }),
      },
      mode: 'dev',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: {
        drawings: drawings({ enabled: 'build' }),
      },
      mode: 'build',
    })).map(a => a.id)).toEqual(['drawing'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['drawing'],
      },
      mode: 'dev',
    })).map(a => a.id)).toEqual(['drawing'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['@slidev/addon-drawing'],
      },
      mode: 'dev',
    })).map(a => a.id)).toEqual(['drawing'])
  })

  it('auto-activates recording based on config.record mode and suppresses when record is false', () => {
    // Default config (`record: 'dev'`) is active in dev and inactive in build/export
    expect(detectBuiltinAddons(makeContext({
      config: { record: getDefaultConfig().record },
      mode: 'dev',
    })).map(a => a.id)).toEqual(['recording'])

    expect(detectBuiltinAddons(makeContext({
      config: { record: getDefaultConfig().record },
      mode: 'build',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { record: getDefaultConfig().record },
      mode: 'export',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { record: false },
      mode: 'dev',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: {
        record: false,
        addons: ['recording'],
      },
      mode: 'dev',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { record: true },
      mode: 'dev',
    })).map(a => a.id)).toEqual(['recording'])

    expect(detectBuiltinAddons(makeContext({
      config: { record: true },
      mode: 'build',
    })).map(a => a.id)).toEqual(['recording'])

    expect(detectBuiltinAddons(makeContext({
      config: { record: 'build' },
      mode: 'dev',
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { record: 'build' },
      mode: 'build',
    })).map(a => a.id)).toEqual(['recording'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        record: 'dev',
        addons: ['recording'],
      },
      mode: 'build',
    })).map(a => a.id)).toEqual(['recording'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        record: 'dev',
        addons: ['@slidev/addon-recording'],
      },
      mode: 'build',
    })).map(a => a.id)).toEqual(['recording'])
  })
})

describe('detectBuiltinAddons (mermaid, plantuml, katex)', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0))
      await rm(dir, { recursive: true, force: true })
  })

  it.each([
    ['mermaid fence', '```mermaid\ngraph TD\n  A --> B\n```'],
    ['indented mermaid fence', '  ```mermaid {scale: 0.5}\ngraph TD\n```'],
    ['tilde mermaid fence', '~~~mermaid\ngraph TD\n~~~'],
    ['<Mermaid> tag', '<Mermaid code-lz="abc" />'],
  ])('activates mermaid when slides contain %s', (_, md) => {
    const features = detectFeatures(md)
    expect(features.mermaid).toBe(true)
    const active = detectBuiltinAddons(makeContext({ features }))
    expect(active.map(a => a.id)).toEqual(['mermaid'])
  })

  it.each([
    'setup/mermaid.ts',
    'setup/mermaid-renderer.ts',
  ])('activates mermaid when user provides %s', async (relPath) => {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-addon-mermaid-'))
    tempDirs.push(dir)
    await mkdir(join(dir, 'setup'), { recursive: true })
    await writeFile(join(dir, relPath), 'export default () => ({})\n')

    expect(detectBuiltinAddons(makeContext({
      setupRoots: [dir],
    })).map(a => a.id)).toEqual(['mermaid'])
  })

  it('activates mermaid when explicitly listed in addons', () => {
    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['mermaid'],
      },
    })).map(a => a.id)).toEqual(['mermaid'])
    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['@slidev/addon-mermaid'],
      },
    })).map(a => a.id)).toEqual(['mermaid'])
  })

  it.each([
    ['plantuml fence', '```plantuml\n@startuml\nA -> B\n@enduml\n```'],
    ['indented plantuml fence', '  ```plantuml {scale: 0.5}\n@startuml\n```'],
    ['<PlantUml> tag', '<PlantUml code="abc" server="https://example.com" />'],
  ])('activates plantuml when slides contain %s', (_, md) => {
    const active = detectBuiltinAddons(makeContext({
      slides: makeSlides(md),
    }))
    expect(active.map(a => a.id)).toEqual(['plantuml'])
  })

  it('activates plantuml when explicitly listed in addons', () => {
    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['plantuml'],
      },
    })).map(a => a.id)).toEqual(['plantuml'])
    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['@slidev/addon-plantuml'],
      },
    })).map(a => a.id)).toEqual(['plantuml'])
  })

  it.each([
    ['inline math', 'Inline $x^2$ math'],
    ['block math', '$$\nx^2\n$$'],
    ['block math in a list', '- $$\n  x^2\n  $$'],
    ['math over two lines', 'Inline $x^2\n= y$ math'],
    ['math with "<"', 'For $i<n$ -> next'],
    ['math after code in a list', '- ```sh\n  npm i\n  ```\n\nInline $x^2$ math\n\n```js\nrun()\n```'],
    ['math after a mentioned tag', 'Use `<style>`\n\nInline $x^2$ math\n\n<style>\nh1 { color: red }\n</style>'],
    ['speaker note math', '# Slide\n\n<!--\n$x^2$\n-->'],
  ])('activates katex when slides contain %s', (_, md) => {
    const features = detectFeatures(md)
    expect(features.katex).toBe(true)
    const active = detectBuiltinAddons(makeContext({ features }))
    expect(active.map(a => a.id)).toEqual(['katex'])
  })

  it.each([
    ['a code block', '```php\n$user = User::find($id);\n\nreturn $user;\n```'],
    ['a nested code block', '````md\n```sh\nPATH=$HOME/bin:$PATH\n```\n````'],
    ['inline code', 'Copy `$a` to `$b`'],
    ['prices', 'From $5 to $10 per seat'],
    ['escaped dollars', '\\$5 to 10$'],
    ['Vue interpolations', '{{$nav.currentPage}}/{{$nav.total}}'],
    ['an event handler', '<button :disabled="$nav.isLast" @click="$slidev.nav.next()">Next</button>'],
    ['a script', '<script setup>\nconst both = $(first).add($(second))\n</script>'],
  ])('does not activate katex for a "$" in %s', (_, md) => {
    expect(detectFeatures(md).katex).toBe(false)
    expect(detectFeatures(`${md}\n\nInline $x^2$ math`).katex).toBe(true)
  })

  it('activates katex for <KaTexBlockWrapper>, explicit headmatter, addons, and setup/katex.ts', async () => {
    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('<KaTexBlockWrapper />'),
    })).map(a => a.id)).toEqual(['katex'])
    expect(detectBuiltinAddons(makeContext({
      headmatter: { katex: true },
    })).map(a => a.id)).toEqual(['katex'])
    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['katex'],
      },
    })).map(a => a.id)).toEqual(['katex'])

    const dir = await mkdtemp(join(tmpdir(), 'slidev-addon-katex-'))
    tempDirs.push(dir)
    await mkdir(join(dir, 'setup'), { recursive: true })
    await writeFile(join(dir, 'setup/katex.ts'), 'export default () => ({})\n')
    expect(detectBuiltinAddons(makeContext({
      setupRoots: [dir],
    })).map(a => a.id)).toEqual(['katex'])
  })

  it('suppresses katex when headmatter sets katex: false', () => {
    expect(detectBuiltinAddons(makeContext({
      headmatter: { katex: false },
      features: { katex: true },
    }))).toEqual([])
  })

  it('toggles between katex, typst, and false via math headmatter', () => {
    expect(detectBuiltinAddons(makeContext({
      config: { math: 'typst' },
      features: { katex: true },
    })).map(a => a.id)).toEqual(['typst'])

    expect(detectBuiltinAddons(makeContext({
      config: { math: false },
      features: { katex: true },
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { math: 'katex' },
      features: { katex: true },
    })).map(a => a.id)).toEqual(['katex'])
  })

  it('allows fenced ```katex and ```typst blocks to coexist under math: katex, typst, and false', () => {
    const bothBlocks = makeSlides('```katex\n\\frac{a}{b}\n```\n\n```typst\n#rect()\n```')

    for (const math of ['katex', 'typst', false] as const) {
      expect(detectBuiltinAddons(makeContext({
        config: { math },
        slides: bothBlocks,
      })).map(a => a.id)).toEqual(['katex', 'typst'])
    }

    // Under math: typst, ```katex still activates katex unless katex: false
    expect(detectBuiltinAddons(makeContext({
      config: { math: 'typst' },
      slides: makeSlides('```katex\nx^2\n```'),
    })).map(a => a.id)).toEqual(['katex', 'typst'])

    expect(detectBuiltinAddons(makeContext({
      config: { math: 'typst' },
      headmatter: { katex: false },
      slides: makeSlides('```katex\nx^2\n```'),
    })).map(a => a.id)).toEqual(['typst'])
  })
  it('activates typst for typst fences, <TypstBlockWrapper>, headmatter, addons, and setup/typst.ts, and coexists with katex', async () => {
    expect(detectBuiltinAddons(makeContext({
      features: { katex: true },
      slides: makeSlides('$x^2$\n\n```typst\n#rect()\n```'),
    })).map(a => a.id)).toEqual(['katex', 'typst'])

    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('~~~typst\n#rect()\n~~~'),
    })).map(a => a.id)).toEqual(['typst'])

    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('<TypstBlockWrapper />'),
    })).map(a => a.id)).toEqual(['typst'])

    expect(detectBuiltinAddons(makeContext({
      headmatter: {
        typst: { prelude: '#let x = 1' },
      },
    })).map(a => a.id)).toEqual(['typst'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['typst'],
      },
    })).map(a => a.id)).toEqual(['typst'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['@slidev/addon-typst'],
      },
    })).map(a => a.id)).toEqual(['typst'])

    // typst: false suppresses automatic ```typst codeblock rendering
    expect(detectBuiltinAddons(makeContext({
      config: { typst: false },
      headmatter: { typst: false },
      slides: makeSlides('```typst\n#rect()\n```'),
    }))).toEqual([])

    const dir = await mkdtemp(join(tmpdir(), 'slidev-addon-typst-'))
    tempDirs.push(dir)
    await mkdir(join(dir, 'setup'), { recursive: true })
    await writeFile(join(dir, 'setup/typst.ts'), 'export default () => ({})\n')
    expect(detectBuiltinAddons(makeContext({
      setupRoots: [dir],
    })).map(a => a.id)).toEqual(['typst'])
  })

  it('queues missing optional built-in addon in dev mode without throwing, and prompts install in build mode', async () => {
    const devResult = await resolveBuiltinAddons(
      makeContext({
        config: { math: 'typst' },
        mode: 'dev',
      }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => undefined,
      },
    )
    expect(devResult.ids).toEqual(['typst'])
    expect(devResult.roots).toEqual([])
    expect(devResult.missingOptionalAddons).toEqual([
      {
        id: 'typst',
        packageName: '@slidev/addon-typst',
        purpose: 'Typst math ("math: typst")',
      },
    ])

    let installed = false
    const installedCalls: Array<{ pkg: string, purpose: string }> = []
    const buildResult = await resolveBuiltinAddons(
      makeContext({
        config: { math: 'typst' },
        mode: 'build',
      }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => installed ? '/fake/node_modules/@slidev/addon-typst' : undefined,
        installOptional: async (pkg, purpose) => {
          installedCalls.push({ pkg, purpose })
          installed = true
        },
      },
    )
    expect(installedCalls).toEqual([
      {
        pkg: '@slidev/addon-typst',
        purpose: 'Typst math ("math: typst")',
      },
    ])
    expect(buildResult.roots).toEqual(['/fake/node_modules/@slidev/addon-typst'])
    expect(buildResult.missingOptionalAddons).toEqual([])
  })

  it.each([
    {
      id: 'monaco',
      packageName: '@slidev/addon-monaco',
      purpose: 'Monaco editor',
      ctx: {
        features: {
          monaco: { types: [], deps: [] },
        },
      },
    },
    {
      id: 'mermaid',
      packageName: '@slidev/addon-mermaid',
      purpose: 'Mermaid diagrams',
      ctx: {
        features: { mermaid: true },
      },
    },
    {
      id: 'katex',
      packageName: '@slidev/addon-katex',
      purpose: 'KaTeX math rendering',
      ctx: {
        features: { katex: true },
      },
    },
    {
      id: 'twoslash',
      packageName: '@slidev/addon-twoslash',
      purpose: 'TwoSlash type hover',
      ctx: {
        slides: makeSlides('```ts twoslash\nconst x = 1\n```'),
      },
    },
    {
      id: 'vueuse-motion',
      packageName: '@slidev/addon-vueuse-motion',
      purpose: 'VueUse Motion animations (`v-motion`)',
      ctx: {
        slides: makeSlides('<div v-motion />'),
      },
    },
  ])('handles missing optional $id addon gracefully in dev and prompts in build', async ({ id, packageName, purpose, ctx }) => {
    const devResult = await resolveBuiltinAddons(
      makeContext({ ...ctx, mode: 'dev' }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => undefined,
      },
    )
    expect(devResult.ids).toEqual([id])
    expect(devResult.roots).toEqual([])
    expect(devResult.missingOptionalAddons).toEqual([
      { id, packageName, purpose },
    ])

    let installed = false
    const installedCalls: Array<{ pkg: string, purpose: string }> = []
    const buildResult = await resolveBuiltinAddons(
      makeContext({ ...ctx, mode: 'build' }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => installed
          ? `/fake/node_modules/${packageName}`
          : undefined,
        installOptional: async (pkg, p) => {
          installedCalls.push({ pkg, purpose: p })
          installed = true
        },
      },
    )
    expect(installedCalls).toEqual([
      { pkg: packageName, purpose },
    ])
    expect(buildResult.roots).toEqual([`/fake/node_modules/${packageName}`])
    expect(buildResult.missingOptionalAddons).toEqual([])
  })

  it('keeps plantuml, pwa, drawing, and recording as bundled non-optional addons', () => {
    const optionalIds = BUILTIN_ADDONS.filter(a => a.optional).map(a => a.id)
    expect(optionalIds).toEqual([
      'monaco',
      'mermaid',
      'katex',
      'typst',
      'twoslash',
      'vueuse-motion',
      'anime',
      'comark',
      'vue-jsx',
    ])
  })
  it.each([
    ['backtick twoslash fence', '```ts twoslash\nconst a = 1\n```'],
    ['tilde twoslash fence', '~~~ts twoslash\nconst a = 1\n~~~'],
    ['snippet twoslash import', '<<< @/snippets/a.ts ts twoslash'],
  ])('activates twoslash when slides contain %s', (_, md) => {
    const active = detectBuiltinAddons(makeContext({
      slides: makeSlides(md),
    }))
    expect(active.map(a => a.id)).toEqual(['twoslash'])
  })

  it('activates twoslash for explicit headmatter and addons', () => {
    expect(detectBuiltinAddons(makeContext({
      headmatter: { twoslash: true },
    })).map(a => a.id)).toEqual(['twoslash'])
    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['twoslash'],
      },
    })).map(a => a.id)).toEqual(['twoslash'])
    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['@slidev/addon-twoslash'],
      },
    })).map(a => a.id)).toEqual(['twoslash'])
  })

  it('respects twoslash: false and mode-scoped twoslash: "dev" / "build"', () => {
    const slides = makeSlides('```ts twoslash\nconst a = 1\n```')
    expect(detectBuiltinAddons(makeContext({
      config: { twoslash: false },
      slides,
    }))).toEqual([])
    expect(detectBuiltinAddons(makeContext({
      config: { twoslash: 'dev' },
      mode: 'build',
      slides,
    }))).toEqual([])
    expect(detectBuiltinAddons(makeContext({
      config: { twoslash: 'dev' },
      mode: 'dev',
      slides,
    })).map(a => a.id)).toEqual(['twoslash'])
    expect(detectBuiltinAddons(makeContext({
      config: { twoslash: 'build' },
      mode: 'dev',
      slides,
    }))).toEqual([])
    expect(detectBuiltinAddons(makeContext({
      config: { twoslash: 'build' },
      mode: 'build',
      slides,
    })).map(a => a.id)).toEqual(['twoslash'])
  })

  it('activates vueuse-motion only when slides use v-motion or addons lists it explicitly', () => {
    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('# Plain Slide\n\nNo motion here'),
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('<div v-motion :initial="{ x: -80 }" :enter="{ x: 0 }">Hi</div>'),
    })).map(a => a.id)).toEqual(['vueuse-motion'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['vueuse-motion'],
      },
    })).map(a => a.id)).toEqual(['vueuse-motion'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['@slidev/addon-vueuse-motion'],
      },
    })).map(a => a.id)).toEqual(['vueuse-motion'])
  })

  it('activates anime only when slides use v-anime, import @slidev/addon-anime, or addons lists it explicitly', () => {
    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('# Plain Slide\n\nNo anime here'),
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('<div v-anime="{ x: [-80, 0] }">Hi</div>'),
    })).map(a => a.id)).toEqual(['anime'])

    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('<script setup>\nimport { useAnime } from \'@slidev/addon-anime\'\n</script>'),
    })).map(a => a.id)).toEqual(['anime'])

    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('<script setup>\nimport { stagger } from "@slidev/addon-anime"\n</script>'),
    })).map(a => a.id)).toEqual(['anime'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['anime'],
      },
    })).map(a => a.id)).toEqual(['anime'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['@slidev/addon-anime'],
      },
    })).map(a => a.id)).toEqual(['anime'])
  })

  it('queues missing optional @slidev/addon-anime in dev mode and prompts install in build mode', async () => {
    const devResult = await resolveBuiltinAddons(
      makeContext({
        slides: makeSlides('<div v-anime="{ x: [-80, 0] }">Hi</div>'),
        mode: 'dev',
      }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => undefined,
      },
    )
    expect(devResult.ids).toEqual(['anime'])
    expect(devResult.roots).toEqual([])
    expect(devResult.missingOptionalAddons).toEqual([
      {
        id: 'anime',
        packageName: '@slidev/addon-anime',
        purpose: 'Anime.js animations (`v-anime` / `@slidev/addon-anime`)',
      },
    ])

    let installed = false
    const installedCalls: Array<{ pkg: string, purpose: string }> = []
    const buildResult = await resolveBuiltinAddons(
      makeContext({
        slides: makeSlides('<div v-anime="{ x: [-80, 0] }">Hi</div>'),
        mode: 'build',
      }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => installed
          ? '/fake/node_modules/@slidev/addon-anime'
          : undefined,
        installOptional: async (pkg, purpose) => {
          installedCalls.push({ pkg, purpose })
          installed = true
        },
      },
    )
    expect(installedCalls).toEqual([
      {
        pkg: '@slidev/addon-anime',
        purpose: 'Anime.js animations (`v-anime` / `@slidev/addon-anime`)',
      },
    ])
    expect(buildResult.roots).toEqual(['/fake/node_modules/@slidev/addon-anime'])
    expect(buildResult.missingOptionalAddons).toEqual([])
  })

  it('activates comark only when comark/mdc is enabled or explicitly listed in addons', () => {
    expect(detectBuiltinAddons(makeContext())).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: { comark: true },
    })).map(a => a.id)).toEqual(['comark'])

    expect(detectBuiltinAddons(makeContext({
      config: { mdc: true },
    })).map(a => a.id)).toEqual(['comark'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['comark'],
      },
    })).map(a => a.id)).toEqual(['comark'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['@slidev/addon-comark'],
      },
    })).map(a => a.id)).toEqual(['comark'])
  })

  it('queues missing optional @slidev/addon-comark in dev mode and prompts install in build mode', async () => {
    const devResult = await resolveBuiltinAddons(
      makeContext({
        config: { comark: true },
        mode: 'dev',
      }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => undefined,
      },
    )
    expect(devResult.ids).toEqual(['comark'])
    expect(devResult.roots).toEqual([])
    expect(devResult.missingOptionalAddons).toEqual([
      {
        id: 'comark',
        packageName: '@slidev/addon-comark',
        purpose: 'Comark syntax (`comark: true`)',
      },
    ])

    let installed = false
    const installedCalls: Array<{ pkg: string, purpose: string }> = []
    const buildResult = await resolveBuiltinAddons(
      makeContext({
        config: { mdc: true },
        mode: 'build',
      }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => installed
          ? '/fake/node_modules/@slidev/addon-comark'
          : undefined,
        installOptional: async (pkg, purpose) => {
          installedCalls.push({ pkg, purpose })
          installed = true
        },
      },
    )
    expect(installedCalls).toEqual([
      {
        pkg: '@slidev/addon-comark',
        purpose: 'MDC syntax (`mdc: true`)',
      },
    ])
    expect(buildResult.roots).toEqual(['/fake/node_modules/@slidev/addon-comark'])
    expect(buildResult.missingOptionalAddons).toEqual([])
  })

  it('activates vue-jsx on explicit config, <script lang="jsx|tsx"> in slides, or .jsx/.tsx files in components/layouts/setup', async () => {
    expect(detectBuiltinAddons(makeContext({
      slides: makeSlides('# Plain Slide\n\n<script setup lang="ts">\nconst n = 1\n</script>'),
    }))).toEqual([])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['vue-jsx'],
      },
    })).map(a => a.id)).toEqual(['vue-jsx'])

    expect(detectBuiltinAddons(makeContext({
      config: {
        addons: ['@slidev/addon-vue-jsx'],
      },
    })).map(a => a.id)).toEqual(['vue-jsx'])

    for (const tag of [
      '<script setup lang="tsx">\nconst El = () => <div />\n</script>',
      '<script lang=\'jsx\'>\nexport default {}\n</script>',
      '<script lang="JSX">\nexport default {}\n</script>',
    ]) {
      expect(detectBuiltinAddons(makeContext({
        slides: makeSlides(tag),
      })).map(a => a.id)).toEqual(['vue-jsx'])
    }

    for (const relPath of [
      'components/Badge.tsx',
      'components/nested/Pill.jsx',
      'layouts/Custom.tsx',
      'setup/main.tsx',
    ]) {
      const dir = await mkdtemp(join(tmpdir(), 'slidev-addon-jsx-'))
      tempDirs.push(dir)
      const fullPath = join(dir, relPath)
      await mkdir(join(fullPath, '..'), { recursive: true })
      await writeFile(fullPath, 'export default () => null\n')

      expect(detectBuiltinAddons(makeContext({
        setupRoots: [dir],
      })).map(a => a.id)).toEqual(['vue-jsx'])
    }

    // Skips node_modules, dist, and unrelated directories
    const ignoredDir = await mkdtemp(join(tmpdir(), 'slidev-addon-jsx-ignored-'))
    tempDirs.push(ignoredDir)
    await mkdir(join(ignoredDir, 'components/node_modules/pkg'), { recursive: true })
    await mkdir(join(ignoredDir, 'components/dist'), { recursive: true })
    await mkdir(join(ignoredDir, 'src'), { recursive: true })
    await writeFile(join(ignoredDir, 'components/node_modules/pkg/A.tsx'), 'export {}\n')
    await writeFile(join(ignoredDir, 'components/dist/B.jsx'), 'export {}\n')
    await writeFile(join(ignoredDir, 'src/C.tsx'), 'export {}\n')

    expect(detectBuiltinAddons(makeContext({
      setupRoots: [ignoredDir],
    }))).toEqual([])
  })

  it('queues missing optional @slidev/addon-vue-jsx in dev mode and prompts install in build mode', async () => {
    const devResult = await resolveBuiltinAddons(
      makeContext({
        slides: makeSlides('<script setup lang="tsx">\nconst X = () => <div />\n</script>'),
        mode: 'dev',
      }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => undefined,
      },
    )
    expect(devResult.ids).toEqual(['vue-jsx'])
    expect(devResult.roots).toEqual([])
    expect(devResult.missingOptionalAddons).toEqual([
      {
        id: 'vue-jsx',
        packageName: '@slidev/addon-vue-jsx',
        purpose: 'Vue JSX/TSX support (`@slidev/addon-vue-jsx`)',
      },
    ])

    let installed = false
    const installedCalls: Array<{ pkg: string, purpose: string }> = []
    const buildResult = await resolveBuiltinAddons(
      makeContext({
        slides: makeSlides('<script setup lang="tsx">\nconst X = () => <div />\n</script>'),
        mode: 'build',
      }),
      {
        userRoot: '/fake',
        resolveOptionalPkgRoot: async () => installed
          ? '/fake/node_modules/@slidev/addon-vue-jsx'
          : undefined,
        installOptional: async (pkg, purpose) => {
          installedCalls.push({ pkg, purpose })
          installed = true
        },
      },
    )
    expect(installedCalls).toEqual([
      {
        pkg: '@slidev/addon-vue-jsx',
        purpose: 'Vue JSX/TSX support (`@slidev/addon-vue-jsx`)',
      },
    ])
    expect(buildResult.roots).toEqual(['/fake/node_modules/@slidev/addon-vue-jsx'])
    expect(buildResult.missingOptionalAddons).toEqual([])
  })
})

describe('dynamic virtual setups & multi-extension loadSetups', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0))
      await rm(dir, { recursive: true, force: true })
  })

  it('resolves arbitrary /@slidev/setups/:name virtual modules dynamically', () => {
    const custom = resolveSetupTemplate('/@slidev/setups/custom-addon')
    expect(custom?.id).toBe('/@slidev/setups/custom-addon')
    expect(resolveSetupTemplate('/@slidev/setups/monaco')?.id).toBe('/@slidev/setups/monaco')
    expect(resolveSetupTemplate('/@slidev/setups/nested/invalid')).toBeUndefined()
    expect(resolveSetupTemplate('/@slidev/routes')).toBeUndefined()
  })

  it('loads both .mjs and .ts setup files across roots', async () => {
    const dirA = await mkdtemp(join(tmpdir(), 'slidev-setup-mjs-'))
    const dirB = await mkdtemp(join(tmpdir(), 'slidev-setup-ts-'))
    tempDirs.push(dirA, dirB)
    await mkdir(join(dirA, 'setup'), { recursive: true })
    await mkdir(join(dirB, 'setup'), { recursive: true })
    await writeFile(join(dirA, 'setup/demo.mjs'), 'export default (n) => "mjs:" + n\n')
    await writeFile(join(dirB, 'setup/demo.ts'), 'export default (n: number) => "ts:" + n\n')

    const results = await loadSetups<(n: number) => string>([dirA, dirB], 'demo.ts', [42])
    expect(results).toEqual(['mjs:42', 'ts:42'])
  })
})

describe('createAddonDepsConfig', () => {
  const prevGlobal = isInstalledGlobally.value

  afterEach(() => {
    isInstalledGlobally.value = prevGlobal
  })

  it('uses nested @slidev/cli prefix when addon is not directly resolvable from userRoot', async () => {
    isInstalledGlobally.value = false
    const config = await createAddonDepsConfig(
      {
        mode: 'dev',
        userRoot: tmpdir(),
      },
      {
        root: tmpdir(),
        packageName: '@slidev/addon-nonexistent-test',
        include: ['typescript', '@typescript/ata'],
        exclude: ['monaco-editor'],
      },
    )

    expect(config.optimizeDeps).toEqual({
      include: [
        '@slidev/cli > @slidev/addon-nonexistent-test > typescript',
        '@slidev/cli > @slidev/addon-nonexistent-test > @typescript/ata',
      ],
      exclude: ['monaco-editor'],
    })
  })

  it('uses direct package prefix when addon is resolvable from userRoot', async () => {
    isInstalledGlobally.value = false
    const config = await createAddonDepsConfig(
      {
        mode: 'dev',
        userRoot: process.cwd(),
      },
      {
        root: join(process.cwd(), 'packages/addon-monaco'),
        packageName: '@slidev/addon-monaco',
        include: ['typescript'],
        exclude: ['monaco-editor'],
      },
    )

    expect(config.optimizeDeps).toEqual({
      include: ['@slidev/addon-monaco > typescript'],
      exclude: ['monaco-editor'],
    })
  })
})
