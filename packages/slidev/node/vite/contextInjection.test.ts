import Vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'
import { describe, expect, it, onTestFinished } from 'vitest'
import { computed, createSSRApp, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { injectionClicksContext, injectionCurrentPage, injectionRenderContext, injectionSlidevContext } from '../../../client/constants'
import { createContextInjectionPlugin } from './contextInjection'

async function render(script: string, template = '') {
  const id = '/Counter.vue'
  const code = `<script lang="ts">
import { defineComponent, h, ref } from 'vue'
${script}
</script>
${template && `<template><p>${template}</p></template>`}
`
  const server = await createServer({
    root: __dirname,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'counter',
        resolveId: source => source === id
          ? id
          : undefined,
        load: source => source === id
          ? code
          : undefined,
      },
      createContextInjectionPlugin(),
      Vue(),
    ],
  })
  onTestFinished(() => server.close())
  const app = createSSRApp((await server.ssrLoadModule(id)).default)
  app.provide(injectionSlidevContext, {
    nav: { currentPage: 4 },
  } as any)
  app.provide(injectionClicksContext, ref({ current: 2 }) as any)
  app.provide(injectionCurrentPage, computed(() => 5))
  app.provide(injectionRenderContext, ref('slide' as const))
  return await renderToString(app)
}

describe('context injection into <script lang="ts">', () => {
  const context = '{{ $slidev.nav.currentPage }} {{ $nav.currentPage }} {{ $clicksContext.current }} {{ $clicks }} {{ $page }} {{ $renderContext }} {{ $frontmatter }}'

  it('provides the slide context next to setup()', async () => {
    expect(await render(`
export default defineComponent({
  setup() {
    const count = ref<number>(3)
    return { count }
  },
})`, `{{ count }} ${context}`)).toBe('<p>3 4 4 2 2 5 slide {}</p>')
  })

  it('provides the slide context without setup()', async () => {
    expect(await render(`
export default defineComponent({
  data: () => ({ count: 3 }),
})`, `{{ count }} ${context}`)).toBe('<p>3 4 4 2 2 5 slide {}</p>')
  })

  it('keeps the mixins of a component exported through a variable', async () => {
    expect(await render(`
const Base = { data: () => ({ base: 'base' }) }
const Counter = defineComponent({
  mixins: [Base],
  setup: () => ({ count: 3 }),
})
export default Counter`, '{{ base }} {{ count }} {{ $page }}')).toBe('<p>base 3 5</p>')
  })

  it('supports render functions', async () => {
    expect(await render(`
export default () => h('p', 3)`)).toBe('<p>3</p>')
  })

  it('leaves syntax errors to the Vue plugin', async () => {
    await expect(render(`
export default defineComponent({ data: = 1 })`)).rejects.toThrow('/Counter.vue')
  })
})
