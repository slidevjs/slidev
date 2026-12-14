import type { PluginOption } from 'vite'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'

function collectPluginNames(plugins: PluginOption[]): string[] {
  const names: string[] = []
  const visit = (item: PluginOption) => {
    if (!item)
      return
    if (Array.isArray(item)) {
      item.forEach(visit)
    }
    else if (typeof item === 'object' && 'name' in item && item.name) {
      names.push(item.name)
    }
  }
  plugins.forEach(visit)
  return names
}

describe('auto-detected @slidev/addon-monaco integration', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0))
      await rm(dir, { recursive: true, force: true })
  })

  async function resolveDeck(markdown: string, mode: 'dev' | 'build' = 'dev') {
    // `getRoots()` memoizes per module instance, so reload the node entrypoint per temp deck
    vi.resetModules()
    const { resolveOptions, ViteSlidevPlugin } = await import('../packages/slidev/node/index')
    const dir = await mkdtemp(join(tmpdir(), 'slidev-monaco-addon-'))
    tempDirs.push(dir)
    const entry = join(dir, 'slides.md')
    await writeFile(entry, markdown)
    const options = await resolveOptions({ entry }, mode)
    const plugins = await ViteSlidevPlugin(options)
    return {
      options,
      pluginNames: collectPluginNames(plugins),
    }
  }

  it('does not load @slidev/addon-monaco when slides have no Monaco usage', async () => {
    const { options, pluginNames } = await resolveDeck('---\ntheme: none\n---\n\n# Plain Slide\n\n```ts\nconst a = 1\n```\n')

    expect(options.builtinAddons).toEqual([])
    expect(options.addonRoots).toEqual([])
    expect(pluginNames.filter(n => n.includes('monaco'))).toEqual([])
    expect(options.utils.hmrVirtualModules?.size).toBe(0)
    expect(options.utils.shikiBundledLangs).toEqual([])
  })

  it('auto-activates @slidev/addon-monaco and mounts its Vite plugins when slides use {monaco}', async () => {
    const { options, pluginNames } = await resolveDeck('---\ntheme: none\n---\n\n```ts {monaco}\nconsole.log(1)\n```\n')

    expect(options.builtinAddons).toEqual(['monaco'])
    expect(options.addonRoots.some(r => r.endsWith('addon-monaco'))).toBe(true)
    expect(pluginNames).toEqual(expect.arrayContaining([
      'slidev:addon-monaco-config',
      'slidev:monaco-virtual',
      'slidev:monaco-types-loader',
      'slidev:monaco-write',
      'slidev:patch-monaco-sourcemap',
    ]))
    expect(options.utils.hmrVirtualModules?.has('/@slidev/monaco-types')).toBe(true)
    expect(options.utils.hmrVirtualModules?.has('/@slidev/monaco-run-deps')).toBe(true)
    expect(options.utils.shikiBundledLangs?.length).toBeGreaterThan(0)
  })

  it('suppresses @slidev/addon-monaco when monaco: false even if slides contain {monaco}', async () => {
    const { options, pluginNames } = await resolveDeck('---\ntheme: none\nmonaco: false\n---\n\n```ts {monaco}\nconsole.log(1)\n```\n')

    expect(options.builtinAddons).toEqual([])
    expect(options.addonRoots).toEqual([])
    expect(pluginNames.filter(n => n.includes('monaco'))).toEqual([])
  })
})
