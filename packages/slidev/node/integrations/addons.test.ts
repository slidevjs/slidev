import type { SlidevConfig, SlidevDetectedFeatures } from '@slidev/types'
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
import { detectBuiltinAddons } from './addons'

function makeContext(overrides: {
  config?: Partial<SlidevConfig>
  headmatter?: Record<string, unknown>
  features?: Partial<SlidevDetectedFeatures>
  mode?: 'dev' | 'build' | 'export'
  setupRoots?: string[]
  userPkgJson?: Record<string, any>
} = {}): BuiltinAddonContext {
  return {
    config: {
      ...getDefaultConfig(),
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
  }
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
