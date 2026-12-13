import type { MermaidConfig } from 'mermaid'
import type { Component, RendererNode } from 'vue'
import lz from 'lz-string'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, defineComponent, h, nextTick, ref, ssrContextKey } from 'vue'

interface TestNode extends RendererNode {
  tag: string
  text: string
  children: TestNode[]
  props: Record<string, any>
}

function createNode(tag: string, text = ''): TestNode {
  return { tag, text, children: [], props: {} }
}

function createTestRenderer() {
  return createRenderer<TestNode, TestNode>({
    createElement: tag => createNode(tag),
    createText: text => createNode('#text', text),
    createComment: text => createNode('#comment', text),
    setText: (node, text) => { node.text = text },
    setElementText: (node, text) => { node.text = text },
    insert: (child, parent) => {
      parent.children.push(child)
    },
    remove: (child) => {
      child.children = []
    },
    patchProp: (el, key, _prev, next) => {
      el.props[key] = next
    },
    parentNode: () => null,
    nextSibling: () => null,
  })
}

const mocks = vi.hoisted(() => ({
  isDark: null as any,
  setups: [] as Array<() => Promise<Partial<MermaidConfig> | void> | Partial<MermaidConfig> | void>,
  renderers: [] as Array<() => Promise<((code: string, options: Record<string, any>) => Promise<string> | string) | void>>,
  initializedConfigs: [] as MermaidConfig[],
  renderedCalls: [] as Array<{ id: string, code: string, configAtRender: MermaidConfig | undefined, svg: string }>,
  currentConfig: undefined as MermaidConfig | undefined,
  renderDelayMs: 0,
}))

vi.mock('mermaid/dist/mermaid.esm.mjs', () => ({
  default: {
    startOnLoad: true,
    initialize: vi.fn((config: MermaidConfig) => {
      mocks.currentConfig = structuredClone(config)
      mocks.initializedConfigs.push(mocks.currentConfig)
    }),
    render: vi.fn(async (id: string, code: string) => {
      if (mocks.renderDelayMs > 0)
        await new Promise(resolve => setTimeout(resolve, mocks.renderDelayMs))
      const configAtRender = mocks.currentConfig
      const svg = `<svg data-theme="${configAtRender?.theme ?? 'none'}" data-primary="${configAtRender?.themeVariables?.primaryColor ?? ''}" data-font="${configAtRender?.fontFamily ?? ''}"></svg>`
      mocks.renderedCalls.push({ id, code, configAtRender, svg })
      return { svg }
    }),
  },
}))

vi.mock('#slidev/setups/mermaid', () => ({
  get default() {
    return mocks.setups
  },
}))

vi.mock('#slidev/setups/mermaid-renderer', () => ({
  get default() {
    return mocks.renderers
  },
}))

vi.mock('../logic/dark', () => ({
  get isDark() {
    return mocks.isDark
  },
}))

vi.mock('../internals/ShadowRoot.vue', () => ({
  default: defineComponent({
    name: 'ShadowRoot',
    props: {
      innerHtml: String,
    },
    setup(props) {
      return () => h('div', { 'data-inner-html': props.innerHtml })
    },
  }),
}))

async function flushAsyncRender() {
  await nextTick()
  await new Promise(resolve => setTimeout(resolve, 20))
  await nextTick()
}

describe('mermaid theme precedence', () => {
  beforeEach(() => {
    vi.resetModules()
    mocks.isDark = ref(false)
    mocks.setups = []
    mocks.renderers = []
    mocks.initializedConfigs = []
    mocks.renderedCalls = []
    mocks.currentConfig = undefined
    mocks.renderDelayMs = 0

    vi.stubGlobal('document', {
      getElementById: () => ({ id: 'mermaid-rendering-container' }),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  async function mountMermaid(props: Record<string, any> = {}) {
    const Mermaid = (await import('./Mermaid.vue')).default
    const MermaidHost = {
      ...Mermaid,
      // Vitest compiles .vue in SSR mode (ssrRender without client render); provide a noop render
      render: () => h('div'),
    } as Component
    const root = createNode('root')
    const { render } = createTestRenderer()
    const codeLz = lz.compressToBase64('graph TD\n  A --> B')
    const Wrapper = defineComponent({
      setup() {
        return () => h(MermaidHost, { codeLz, ...props })
      },
      provide: {
        [ssrContextKey as symbol]: {
          modules: new Set(),
        },
      },
    })
    render(h(Wrapper), root)
    await flushAsyncRender()
  }

  it('preserves explicit setup theme and themeVariables in dark mode', async () => {
    mocks.isDark.value = true
    mocks.setups = [
      () => ({
        theme: 'base',
        themeVariables: {
          primaryColor: '#BB2528',
          lineColor: '#F8B229',
        },
      }),
    ]

    await mountMermaid()

    expect(mocks.initializedConfigs).toHaveLength(2) // module init + render
    expect(mocks.initializedConfigs.at(-1)).toMatchObject({
      theme: 'base',
      themeVariables: {
        primaryColor: '#BB2528',
        lineColor: '#F8B229',
      },
    })
    expect(mocks.renderedCalls.at(-1)?.svg).toContain('data-theme="base"')
    expect(mocks.renderedCalls.at(-1)?.svg).toContain('data-primary="#BB2528"')
  })

  it('allows explicit per-diagram theme to override setup theme in dark mode', async () => {
    mocks.isDark.value = true
    mocks.setups = [
      () => ({
        theme: 'base',
        themeVariables: { primaryColor: '#BB2528' },
      }),
    ]

    await mountMermaid({ theme: 'neutral' })

    expect(mocks.initializedConfigs.at(-1)).toMatchObject({
      theme: 'neutral',
      themeVariables: { primaryColor: '#BB2528' },
    })
    expect(mocks.renderedCalls.at(-1)?.svg).toContain('data-theme="neutral"')
  })

  it('preserves explicit theme: "default" in setup even in dark mode', async () => {
    mocks.isDark.value = true
    mocks.setups = [
      () => ({
        theme: 'default',
        fontFamily: 'Inter',
      }),
    ]

    await mountMermaid()

    expect(mocks.initializedConfigs.at(-1)).toMatchObject({
      theme: 'default',
      fontFamily: 'Inter',
    })
    expect(mocks.renderedCalls.at(-1)?.svg).toContain('data-theme="default"')
  })

  it('falls back to light/dark automatically when no theme is configured and caches per mode', async () => {
    mocks.setups = [
      () => ({
        fontFamily: 'monospace',
      }),
    ]

    await mountMermaid()

    expect(mocks.initializedConfigs.at(-1)).toMatchObject({
      theme: 'default',
      fontFamily: 'monospace',
    })
    expect(mocks.renderedCalls.at(-1)?.svg).toContain('data-theme="default"')

    mocks.isDark.value = true
    await flushAsyncRender()

    expect(mocks.initializedConfigs.at(-1)).toMatchObject({
      theme: 'dark',
      fontFamily: 'monospace',
    })
    expect(mocks.renderedCalls.at(-1)?.svg).toContain('data-theme="dark"')

    const renderCountAfterDark = mocks.renderedCalls.length
    mocks.isDark.value = false
    await flushAsyncRender()

    // Switching back to light mode should hit cache without re-invoking mermaid.render
    expect(mocks.renderedCalls).toHaveLength(renderCountAfterDark)
  })

  it('preserves custom mermaid-renderer behavior for light, dark, and explicit diagram themes', async () => {
    const receivedOptions: Array<Record<string, any>> = []
    mocks.renderers = [
      async () => (code, options) => {
        receivedOptions.push({ code, ...options })
        return `<svg data-custom-theme="${options.theme ?? 'none'}"></svg>`
      },
    ]

    await mountMermaid()
    expect(receivedOptions.at(-1)).toEqual({ code: 'graph TD\n  A --> B' })

    mocks.isDark.value = true
    await flushAsyncRender()
    expect(receivedOptions.at(-1)).toEqual({ code: 'graph TD\n  A --> B', theme: 'dark' })

    await mountMermaid({ theme: 'forest' })
    expect(receivedOptions.at(-1)).toEqual({ code: 'graph TD\n  A --> B', theme: 'forest' })
  })

  it('preserves explicit theme from earlier setup when a later setup omits theme', async () => {
    mocks.isDark.value = true
    mocks.setups = [
      () => ({ theme: 'forest' }),
      () => ({ theme: undefined, fontFamily: 'Fira Code' }),
    ]

    await mountMermaid()

    expect(mocks.initializedConfigs.at(-1)).toMatchObject({
      theme: 'forest',
      fontFamily: 'Fira Code',
    })
    expect(mocks.renderedCalls.at(-1)?.svg).toContain('data-theme="forest"')
  })

  it('serializes initialize and render across concurrent diagrams with different themes', async () => {
    mocks.renderDelayMs = 15
    mocks.setups = [
      () => ({ theme: 'base' }),
    ]

    const { renderMermaid } = await import('../modules/mermaid')
    const codeA = lz.compressToBase64('graph TD\n  A --> B')
    const codeB = lz.compressToBase64('graph TD\n  C --> D')

    const [svgA, svgB] = await Promise.all([
      renderMermaid(codeA, { theme: 'neutral' }),
      renderMermaid(codeB, {}),
    ])

    expect(svgA).toContain('data-theme="neutral"')
    expect(svgB).toContain('data-theme="base"')
    expect(mocks.renderedCalls[0]?.configAtRender?.theme).toBe('neutral')
    expect(mocks.renderedCalls[1]?.configAtRender?.theme).toBe('base')
  })
})
