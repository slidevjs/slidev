import type { ResolvedSlidevOptions } from '@slidev/types'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import Vue from '@vitejs/plugin-vue'
import { join } from 'pathe'
import { build, createServer } from 'vite'
import { afterEach, describe, expect, it } from 'vitest'
import { createVueJsxPlugin, setupVitePlugins } from './index'

function extractBuildCode(output: Awaited<ReturnType<typeof build>>) {
  const first = Array.isArray(output)
    ? output[0]
    : output
  return (first as { output: Array<{ code?: string }> }).output.map(o => o.code ?? '').join('\n')
}

describe('@slidev/addon-vue-jsx', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0))
      await rm(dir, { recursive: true, force: true })
  })

  it('returns lazy vite:vue-jsx plugin that preserves config defaults and transforms TSX on demand', async () => {
    const jsxPlugin = await createVueJsxPlugin({})
    expect(jsxPlugin.name).toBe('vite:vue-jsx')

    const configHook = typeof jsxPlugin.config === 'function'
      ? jsxPlugin.config
      : jsxPlugin.config?.handler
    const cfg = configHook?.call({
      meta: { rolldownVersion: '1.0.0' },
    } as any, {}, { command: 'build', mode: 'production' }) as any
    expect(cfg.oxc).toEqual({ include: /\.ts$/ })
    expect(cfg.optimizeDeps).toEqual({
      rolldownOptions: {
        transform: { jsx: 'preserve' },
      },
    })

    const transform = jsxPlugin.transform as { filter?: { id?: RegExp }, handler: (code: string, id: string) => Promise<any> }
    expect(transform.filter?.id?.test('/app/Comp.tsx')).toBe(true)
    expect(transform.filter?.id?.test('/app/Comp.vue?vue&type=script&lang.tsx')).toBe(true)
    expect(transform.filter?.id?.test('/app/Comp.ts')).toBe(false)
    expect(transform.filter?.id?.test('/app/Comp.vue')).toBe(false)

    const configResolved = typeof jsxPlugin.configResolved === 'function'
      ? jsxPlugin.configResolved
      : jsxPlugin.configResolved?.handler
    configResolved?.call({} as any, {
      command: 'build',
      isProduction: true,
      build: { sourcemap: false },
      root: '/app',
    } as any)

    const result = await transform.handler.call(
      {} as any,
      'export const Comp = () => <div class="hi">Hello</div>',
      '/app/Comp.tsx',
    )
    expect(result?.code).toContain('_createVNode("div"')
  })

  it('forwards pluginOptions.vuejsx from setupVitePlugins including eager include option', async () => {
    const plugins = await setupVitePlugins({} as ResolvedSlidevOptions, {
      vuejsx: {
        include: /\.[jt]sx$/,
      },
    })
    expect(Array.isArray(plugins)).toBe(true)
    const [jsxPlugin] = plugins as any[]
    expect(jsxPlugin?.name).toBe('vite:vue-jsx')
  })

  it('builds both standalone .tsx/.jsx components and .vue SFCs with <script setup lang="tsx"> / <script lang="jsx"> when appended after @vitejs/plugin-vue', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-vue-jsx-build-'))
    tempDirs.push(dir)

    await mkdir(join(dir, 'src'), { recursive: true })
    await writeFile(join(dir, 'src/Badge.tsx'), `
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'Badge',
  props: { label: { type: String, required: true } },
  setup(props) {
    return () => <span class="badge">{props.label}</span>
  },
})
`)
    await writeFile(join(dir, 'src/Plain.jsx'), `
export const Plain = () => <em class="plain">plain-jsx</em>
`)
    await writeFile(join(dir, 'src/SetupTsx.vue'), `
<script setup lang="tsx">
const msg: string = 'sfc-setup-tsx'
const Render = () => <strong class="setup-tsx">{msg}</strong>
</script>

<template>
  <Render />
</template>
`)
    await writeFile(join(dir, 'src/ScriptJsx.vue'), `
<script lang="jsx">
import { defineComponent } from 'vue'

export default defineComponent({
  render() {
    return <p class="script-jsx">sfc-script-jsx</p>
  },
})
</script>
`)
    await writeFile(join(dir, 'src/entry.ts'), `
export { default as Badge } from './Badge.tsx'
export { Plain } from './Plain.jsx'
export { default as SetupTsx } from './SetupTsx.vue'
export { default as ScriptJsx } from './ScriptJsx.vue'
`)

    // Intentionally place addon plugin AFTER @vitejs/plugin-vue (matching ViteSlidevPlugin)
    const addonPlugins = await setupVitePlugins({} as ResolvedSlidevOptions, {})
    const output = await build({
      root: dir,
      logLevel: 'silent',
      plugins: [
        Vue(),
        addonPlugins,
      ],
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(dir, 'src/entry.ts'),
          formats: ['es'],
        },
        rollupOptions: {
          external: ['vue'],
        },
      },
    })

    const code = extractBuildCode(output)
    expect(code).toContain('"class": "badge"')
    expect(code).toContain('plain-jsx')
    expect(code).toContain('sfc-setup-tsx')
    expect(code).toContain('sfc-script-jsx')
    expect(code).not.toContain('<span')
    expect(code).not.toContain('<strong')
  })

  it('transforms standalone .tsx and .vue <script setup lang="tsx"> in dev mode when appended after @vitejs/plugin-vue', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-vue-jsx-dev-'))
    tempDirs.push(dir)

    await mkdir(join(dir, 'src'), { recursive: true })
    await writeFile(join(dir, 'src/Badge.tsx'), `
import { defineComponent } from 'vue'
export default defineComponent({
  setup() {
    return () => <span class="dev-badge">dev-tsx</span>
  },
})
`)
    await writeFile(join(dir, 'src/SetupTsx.vue'), `
<script setup lang="tsx">
const Label = () => <em class="dev-sfc">dev-setup-tsx</em>
</script>

<template>
  <Label />
</template>
`)

    const addonPlugins = await setupVitePlugins({} as ResolvedSlidevOptions, {})
    const server = await createServer({
      root: dir,
      logLevel: 'silent',
      server: { middlewareMode: true },
      optimizeDeps: { noDiscovery: true },
      resolve: {
        alias: {
          vue: fileURLToPath(import.meta.resolve('vue')),
        },
      },
      plugins: [
        Vue(),
        addonPlugins,
      ],
    })
    try {
      const tsxResult = await server.transformRequest('/src/Badge.tsx')
      expect(tsxResult?.code).toContain('dev-badge')
      expect(tsxResult?.code).toContain('_createVNode')
      expect(tsxResult?.code).not.toContain('<span')

      const sfcResult = await server.transformRequest('/src/SetupTsx.vue')
      expect(sfcResult?.code).toContain('SetupTsx.vue?vue&type=script&setup=true&lang.tsx')

      const sfcScriptResult = await server.transformRequest('/src/SetupTsx.vue?vue&type=script&setup=true&lang.tsx')
      expect(sfcScriptResult?.code).toContain('dev-sfc')
      expect(sfcScriptResult?.code).toContain('_createVNode')
      expect(sfcScriptResult?.code).not.toContain('<em')
    }
    finally {
      await server.close()
    }
  })

  it('supports tsTransform: "built-in" when appended after @vitejs/plugin-vue', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-vue-jsx-builtin-ts-'))
    tempDirs.push(dir)

    await mkdir(join(dir, 'src'), { recursive: true })
    await writeFile(join(dir, 'src/Typed.tsx'), `
interface Props { text: string }
export const Typed = (props: Props) => <div class="typed">{props.text}</div>
`)

    const addonPlugins = await setupVitePlugins({} as ResolvedSlidevOptions, {
      vuejsx: { tsTransform: 'built-in' },
    })
    const output = await build({
      root: dir,
      logLevel: 'silent',
      plugins: [
        Vue(),
        addonPlugins,
      ],
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(dir, 'src/Typed.tsx'),
          formats: ['es'],
        },
        rollupOptions: {
          external: ['vue'],
        },
      },
    })

    const code = extractBuildCode(output)
    expect(code).toContain('"class": "typed"')
    expect(code).not.toContain('<div')
  })
})
