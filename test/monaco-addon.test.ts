import type { PluginOption } from 'vite'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { plantUmlTransformer } from '@slidev/addon-plantuml'
import { join } from 'pathe'
import { createServer } from 'vite'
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

describe('auto-detected built-in addons integration', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0))
      await rm(dir, { recursive: true, force: true })
  })

  async function resolveDeck(markdown: string, mode: 'dev' | 'build' = 'dev') {
    // `getRoots()` memoizes per module instance, so reload the node entrypoint per temp deck
    vi.resetModules()
    const { resolveOptions, ViteSlidevPlugin } = await import('../packages/slidev/node/index')
    const dir = await mkdtemp(join(tmpdir(), 'slidev-builtin-addons-'))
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

  it('loads only @slidev/addon-drawing and @slidev/addon-recording by default in dev, and zero built-in addons when disabled or in dev-only build', async () => {
    const plain = await resolveDeck('---\ntheme: none\n---\n\n# Plain Slide\n\n```ts\nconst a = 1\n```\n')

    expect(plain.options.builtinAddons).toEqual(['drawing', 'recording'])
    expect(plain.options.addonRoots.some(r => r.endsWith('addon-drawing'))).toBe(true)
    expect(plain.options.addonRoots.some(r => r.endsWith('addon-recording'))).toBe(true)
    expect(plain.pluginNames).toContain('slidev:addon-drawing-config')
    expect(plain.pluginNames).toContain('slidev:addon-recording-config')
    expect(plain.options.utils.serverRefs?.has('drawings')).toBe(true)
    expect(plain.pluginNames.filter(n => n.includes('monaco') || n.includes('mermaid') || n.includes('twoslash'))).toEqual([])
    expect(plain.options.utils.indexHtml).not.toContain('mermaid-rendering-container')
    expect(plain.options.utils.indexHtml).not.toContain('twoslash-container')
    expect(plain.options.utils.vueCustomElements?.size).toBe(0)
    expect(plain.options.utils.hmrVirtualModules?.size).toBe(0)
    expect(plain.options.utils.shikiBundledLangs).toEqual([])

    const disabled = await resolveDeck('---\ntheme: none\nrecord: false\ndrawings:\n  enabled: false\n---\n\n# Plain Slide\n')
    expect(disabled.options.builtinAddons).toEqual([])
    expect(disabled.options.addonRoots).toEqual([])
    expect(disabled.pluginNames.filter(n => n.includes('drawing') || n.includes('recording'))).toEqual([])
    expect(disabled.options.utils.serverRefs?.size).toBe(0)

    const devOnlyInBuild = await resolveDeck('---\ntheme: none\ndrawings:\n  enabled: dev\n---\n\n# Plain Slide\n', 'build')
    expect(devOnlyInBuild.options.builtinAddons).toEqual([])
    expect(devOnlyInBuild.options.addonRoots).toEqual([])
    expect(devOnlyInBuild.pluginNames.filter(n => n.includes('recording'))).toEqual([])
    expect(devOnlyInBuild.options.utils.serverRefs?.size).toBe(0)
  })

  it('auto-activates @slidev/addon-monaco and mounts its Vite plugins when slides use {monaco}', async () => {
    const { options, pluginNames } = await resolveDeck('---\ntheme: none\n---\n\n```ts {monaco}\nconsole.log(1)\n```\n')

    expect(options.builtinAddons).toEqual(['monaco', 'drawing', 'recording'])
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
    const { options, pluginNames } = await resolveDeck('---\ntheme: none\nmonaco: false\nrecord: false\ndrawings:\n  enabled: false\n---\n\n```ts {monaco}\nconsole.log(1)\n```\n')

    expect(options.builtinAddons).toEqual([])
    expect(options.addonRoots).toEqual([])
    expect(pluginNames.filter(n => n.includes('monaco'))).toEqual([])
  })

  it('auto-activates @slidev/addon-mermaid and injects #mermaid-rendering-container via addon index.html', async () => {
    const { options, pluginNames } = await resolveDeck('---\ntheme: none\n---\n\n```mermaid\ngraph TD\n  A --> B\n```\n')

    expect(options.builtinAddons).toEqual(['mermaid', 'drawing', 'recording'])
    expect(options.addonRoots.some(r => r.endsWith('addon-mermaid'))).toBe(true)
    expect(pluginNames).toContain('slidev:addon-mermaid-config')
    expect(options.utils.indexHtml).toContain('id="mermaid-rendering-container"')
  })

  it('auto-activates @slidev/addon-plantuml when slides contain a plantuml block', async () => {
    const { options } = await resolveDeck('---\ntheme: none\nplantUmlServer: https://puml.example.com\n---\n\n```plantuml\n@startuml\nAlice -> Bob\n@enduml\n```\n')

    expect(options.builtinAddons).toEqual(['plantuml', 'drawing', 'recording'])
    expect(options.addonRoots.some(r => r.endsWith('addon-plantuml'))).toBe(true)

    const rendered = await plantUmlTransformer({
      info: 'plantuml {scale: 0.8}',
      code: '@startuml\nAlice -> Bob\n@enduml\n',
      fence: 3,
      slide: null,
      options,
      renderHighlighted: () => '',
    })
    expect(rendered).toContain('<PlantUml v-bind="{scale: 0.8}" code="')
    expect(rendered).toContain('server="https://puml.example.com"')
  })

  it('auto-activates @slidev/addon-katex for math syntax (including speaker notes), registers MathML vueCustomElements, and suppresses it when katex: false', async () => {
    const active = await resolveDeck('---\ntheme: none\n---\n\nInline $x^2$ math\n\n<!--\nNote math $y^2$\n-->\n')
    expect(active.options.builtinAddons).toEqual(['katex', 'drawing', 'recording'])
    expect(active.options.addonRoots.some(r => r.endsWith('addon-katex'))).toBe(true)
    expect(active.options.utils.vueCustomElements?.has('math')).toBe(true)
    expect(active.options.utils.vueCustomElements?.has('mrow')).toBe(true)

    const disabled = await resolveDeck('---\ntheme: none\nkatex: false\nrecord: false\ndrawings:\n  enabled: false\n---\n\nInline $x^2$ math\n')
    expect(disabled.options.builtinAddons).toEqual([])
    expect(disabled.options.addonRoots).toEqual([])
    expect(disabled.options.utils.vueCustomElements?.size).toBe(0)
  })

  it('auto-activates @slidev/addon-twoslash, injects #twoslash-container, and suppresses it when twoslash: false', async () => {
    const active = await resolveDeck('---\ntheme: none\n---\n\n```ts twoslash\nconst a = 1\n```\n')
    expect(active.options.builtinAddons).toEqual(['twoslash', 'drawing', 'recording'])
    expect(active.options.addonRoots.some(r => r.endsWith('addon-twoslash'))).toBe(true)
    expect(active.pluginNames).toContain('slidev:addon-twoslash-config')
    expect(active.options.utils.indexHtml).toContain('id="twoslash-container"')

    const disabled = await resolveDeck('---\ntheme: none\ntwoslash: false\nrecord: false\ndrawings:\n  enabled: false\n---\n\n```ts twoslash\nconst a = 1\n```\n')
    expect(disabled.options.builtinAddons).toEqual([])
    expect(disabled.options.addonRoots).toEqual([])
    expect(disabled.pluginNames.filter(n => n.includes('twoslash'))).toEqual([])
    expect(disabled.options.utils.indexHtml).not.toContain('id="twoslash-container"')
  })

  it('activates @slidev/addon-pwa only when pwa is enabled and handles missing vite-plugin-pwa in dev', async () => {
    const off = await resolveDeck('---\ntheme: none\n---\n\n# Plain\n')
    expect(off.options.builtinAddons).toEqual(['drawing', 'recording'])
    expect(off.pluginNames.filter(n => n.includes('pwa'))).toEqual([])
    expect(off.pluginNames).toContain('slidev:optional-deps')
    expect(off.options.utils.optionalDeps?.list()).toEqual([])

    // When vite-plugin-pwa is installed, VitePWA plugins are mounted
    const active = await resolveDeck('---\ntheme: none\npwa: true\n---\n\n# Offline Deck\n')
    expect(active.options.builtinAddons).toEqual(['pwa', 'drawing', 'recording'])
    expect(active.options.addonRoots.some(r => r.endsWith('addon-pwa'))).toBe(true)
    expect(active.pluginNames.some(n => n.includes('pwa'))).toBe(true)

    // When vite-plugin-pwa is missing in dev, requestOptionalDependency registers it and falls back to dev stub
    const { createPWAPlugin } = await import('@slidev/addon-pwa')
    const missingPlugin = await createPWAPlugin({
      ...active.options,
      utils: {
        ...active.options.utils,
        importOptionalDependency: async () => undefined,
      },
    }) as { name?: string }
    expect(missingPlugin.name).toBe('slidev:pwa-dev-missing-stub')
    expect(active.options.utils.optionalDeps?.list()).toEqual([
      expect.objectContaining({
        packageName: 'vite-plugin-pwa',
        purpose: 'The "pwa" option',
        status: 'pending',
      }),
    ])
  })

  it('auto-activates @slidev/addon-vueuse-motion and @slidev/addon-anime only when used', async () => {
    const motion = await resolveDeck('---\ntheme: none\n---\n\n<div v-motion :initial="{ x: -80 }" :enter="{ x: 0 }">Motion</div>\n')
    expect(motion.options.builtinAddons).toEqual(['vueuse-motion', 'drawing', 'recording'])
    expect(motion.options.addonRoots.some(r => r.endsWith('addon-vueuse-motion'))).toBe(true)
    expect(motion.pluginNames).toContain('slidev:addon-vueuse-motion-config')
    expect(motion.pluginNames).not.toContain('slidev:addon-anime-config')

    const anime = await resolveDeck('---\ntheme: none\n---\n\n<div v-anime="{ x: [-80, 0] }">Anime</div>\n')
    expect(anime.options.builtinAddons).toEqual(['anime', 'drawing', 'recording'])
    expect(anime.options.addonRoots.some(r => r.endsWith('addon-anime'))).toBe(true)
    expect(anime.pluginNames).toContain('slidev:addon-anime-config')
    expect(anime.pluginNames).not.toContain('slidev:addon-vueuse-motion-config')

    const animeImport = await resolveDeck('---\ntheme: none\n---\n\n<script setup>\nimport { useAnime } from \'@slidev/addon-anime\'\n</script>\n')
    expect(animeImport.options.builtinAddons).toEqual(['anime', 'drawing', 'recording'])
    expect(animeImport.options.addonRoots.some(r => r.endsWith('addon-anime'))).toBe(true)
    expect(animeImport.pluginNames).toContain('slidev:addon-anime-config')
  })

  it('auto-activates @slidev/addon-comark only when comark or mdc is enabled', async () => {
    const plain = await resolveDeck('---\ntheme: none\n---\n\n# Plain Slide\n')
    expect(plain.options.builtinAddons).toEqual(['drawing', 'recording'])
    expect(plain.options.addonRoots.some(r => r.endsWith('addon-comark'))).toBe(false)

    const comark = await resolveDeck('---\ntheme: none\ncomark: true\n---\n\n[red]{style="color:red"}\n')
    expect(comark.options.builtinAddons).toEqual(['drawing', 'recording', 'comark'])
    expect(comark.options.addonRoots.some(r => r.endsWith('addon-comark'))).toBe(true)
  })

  it('auto-activates @slidev/addon-vue-jsx and compiles .tsx components and .vue <script setup lang="tsx"> through ViteSlidevPlugin', async () => {
    const plain = await resolveDeck('---\ntheme: none\n---\n\n# Plain Slide\n')
    expect(plain.options.builtinAddons).toEqual(['drawing', 'recording'])
    expect(plain.options.addonRoots.some(r => r.endsWith('addon-vue-jsx'))).toBe(false)
    expect(plain.pluginNames).not.toContain('vite:vue-jsx')

    vi.resetModules()
    const { resolveOptions, ViteSlidevPlugin } = await import('../packages/slidev/node/index')
    const dir = await mkdtemp(join(tmpdir(), 'slidev-vue-jsx-integration-'))
    tempDirs.push(dir)
    await mkdir(join(dir, 'components'), { recursive: true })
    await writeFile(join(dir, 'components/Badge.tsx'), `
import { defineComponent } from 'vue'
export default defineComponent({
  setup() {
    return () => <span class="slidev-tsx-badge">Hello TSX</span>
  },
})
`)
    await writeFile(join(dir, 'components/Card.vue'), `
<script setup lang="tsx">
const Inner = () => <strong class="slidev-sfc-tsx">Hello SFC TSX</strong>
</script>

<template>
  <Inner />
</template>
`)
    const entry = join(dir, 'slides.md')
    await writeFile(entry, `---
theme: none
---

<script setup lang="tsx">
const InlineTag = () => <i class="slidev-md-tsx">Hello MD TSX</i>
</script>

# JSX Slide

<Badge />
<Card />
<InlineTag />
`)

    const options = await resolveOptions({ entry }, 'dev')
    expect(options.builtinAddons).toContain('vue-jsx')
    expect(options.addonRoots.some(r => r.endsWith('addon-vue-jsx'))).toBe(true)

    const plugins = await ViteSlidevPlugin(options)
    expect(collectPluginNames(plugins)).toContain('vite:vue-jsx')

    const server = await createServer({
      root: dir,
      logLevel: 'silent',
      server: { middlewareMode: true },
      optimizeDeps: { noDiscovery: true },
      plugins,
    })
    try {
      const tsxResult = await server.transformRequest('/components/Badge.tsx')
      expect(tsxResult?.code).toContain('slidev-tsx-badge')
      expect(tsxResult?.code).toContain('_createVNode')
      expect(tsxResult?.code).not.toContain('<span')

      const sfcMain = await server.transformRequest('/components/Card.vue')
      expect(sfcMain?.code).toContain('Card.vue?vue&type=script&setup=true&lang.tsx')

      const sfcResult = await server.transformRequest('/components/Card.vue?vue&type=script&setup=true&lang.tsx')
      expect(sfcResult?.code).toContain('slidev-sfc-tsx')
      expect(sfcResult?.code).toContain('_createVNode')
      expect(sfcResult?.code).not.toContain('<strong')

      const slideId = join(dir, 'slides.md__slidev_1.md')
      const slideResult = await server.transformRequest(slideId)
      expect(slideResult?.code).toContain('/components/Badge.tsx')
      expect(slideResult?.code).toContain('/components/Card.vue')
      expect(slideResult?.code).toContain('type=script&setup=true&lang.tsx')

      const slideScriptResult = await server.transformRequest(`${slideId}?vue&type=script&setup=true&lang.tsx`)
      expect(slideScriptResult?.code).toContain('slidev-md-tsx')
      expect(slideScriptResult?.code).toContain('_createVNode')
      expect(slideScriptResult?.code).not.toContain('<i')
    }
    finally {
      await server.close()
    }
  })
})
