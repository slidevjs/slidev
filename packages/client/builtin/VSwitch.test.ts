import type { ClicksContext, SlideRoute } from '@slidev/types'
import type { RendererElement, RendererNode } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compile, createRenderer, defineComponent, h, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { createClicksContextBase, createFixedClicks } from '../composables/useClicks'
import {
  CLASS_VCLICK_CURRENT,
  CLASS_VCLICK_DISPLAY_NONE,
  CLASS_VCLICK_HIDDEN,
  CLASS_VCLICK_PRIOR,
  CLASS_VCLICK_TARGET,
  CLICKS_MAX,
  injectionClicksContext,
  injectionCurrentPage,
  injectionFrontmatter,
  injectionRenderContext,
  injectionSlidevContext,
} from '../constants'
import { createVClickDirectives } from '../modules/v-click'
import VSwitch from './VSwitch'

vi.mock('../env', () => ({ configs: {} }))
vi.mock('../state', async () => ({
  hmrSkipTransition: (await import('vue')).ref(false),
}))

interface TestNode extends RendererNode {
  tag: string
  text: string
  parent: TestNode | null
  children: TestNode[]
  props: Record<string, any>
  dataset: Record<string, string>
  classList: {
    add: (c: string) => void
    remove: (c: string) => void
    toggle: (c: string, force?: boolean) => void
    contains: (c: string) => boolean
    forEach: (fn: (c: string) => void) => void
  }
}

function createNode(tag: string, text = ''): TestNode {
  const classes = new Set<string>()
  return {
    tag,
    text,
    parent: null,
    children: [],
    props: {},
    dataset: {},
    classList: {
      add: c => classes.add(c),
      remove: c => classes.delete(c),
      toggle: (c, force = !classes.has(c)) => force
        ? classes.add(c)
        : classes.delete(c),
      contains: c => classes.has(c),
      forEach: fn => classes.forEach(c => fn(c)),
    },
  }
}

function remove(child: TestNode) {
  const parent = child.parent
  if (parent) {
    parent.children.splice(parent.children.indexOf(child), 1)
    child.parent = null
  }
}

const { createApp } = createRenderer<TestNode, TestNode & RendererElement>({
  createElement: tag => createNode(tag),
  createText: text => createNode('#text', text),
  createComment: text => createNode('#comment', text),
  setText: (node, text) => {
    node.text = text
  },
  setElementText: (node, text) => {
    node.children.forEach(c => c.parent = null)
    node.children = text
      ? [
          Object.assign(createNode('#text', text), { parent: node }),
        ]
      : []
  },
  insert: (child, parent, anchor) => {
    remove(child)
    const idx = anchor
      ? parent.children.indexOf(anchor)
      : -1
    if (idx === -1)
      parent.children.push(child)
    else
      parent.children.splice(idx, 0, child)
    child.parent = parent
  },
  remove,
  parentNode: node => node.parent,
  nextSibling: (node) => {
    const siblings = node.parent?.children ?? []
    return siblings[siblings.indexOf(node) + 1] ?? null
  },
  patchProp: (el, key, _prev, next) => {
    el.props[key] = next
  },
})

function findByText(node: TestNode, text: string): TestNode | undefined {
  if (node.children.length === 1 && node.children[0].tag === '#text' && node.children[0].text === text)
    return node
  for (const child of node.children) {
    const found = findByText(child, text)
    if (found)
      return found
  }
}

function classesOf(node: TestNode | undefined) {
  if (!node)
    return []
  const propClass = Array.isArray(node.props.class)
    ? node.props.class.flat().filter(Boolean)
    : String(node.props.class ?? '').split(' ').filter(Boolean)
  const classes = new Set<string>(propClass)
  node.classList.forEach(c => classes.add(c))
  return [...classes]
}

function makeRoute(clicks?: number) {
  return {
    meta: {
      ...(clicks !== undefined && { clicks }),
      slide: { frontmatter: {} },
    },
  } as unknown as SlideRoute
}

const cleanups: (() => void)[] = []
let warnings: string[] = []

beforeEach(() => {
  warnings = []
  vi.stubGlobal('__DEV__', true)
  vi.spyOn(console, 'warn').mockImplementation(msg => warnings.push(String(msg)))
})

afterEach(() => {
  while (cleanups.length)
    cleanups.pop()!()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function mountSlide(template: string, labels: string[] = [], clicksContext?: ClicksContext) {
  const clicks = clicksContext ?? createClicksContextBase(ref(0))
  const mounted = new Set<string>()
  const Probe = defineComponent({
    props: {
      name: { type: String, required: true },
    },
    setup(props) {
      onMounted(() => mounted.add(props.name))
      onUnmounted(() => mounted.delete(props.name))
      return () => h('span', props.name)
    },
  })
  const Slide = defineComponent({
    render: compile(template, { prefixIdentifiers: true }),
  })
  const Root = defineComponent({
    setup() {
      clicks.setup()
      return () => h(Slide)
    },
  })

  const app = createApp(Root)
  app.provide(injectionClicksContext, shallowRef(clicks))
  app.provide(injectionSlidevContext, {
    nav: { navDirection: 0 },
  } as never)
  app.provide(injectionCurrentPage, ref(1))
  app.provide(injectionRenderContext, ref('slide'))
  app.provide(injectionFrontmatter, {})
  app.component('VSwitch', VSwitch)
  app.component('Probe', Probe)
  app.use(createVClickDirectives())
  app.config.warnHandler = msg => warnings.push(msg)

  const root = createNode('root')
  let isAppMounted = false
  cleanups.push(() => {
    if (isAppMounted)
      app.unmount()
  })
  app.mount(root)
  isAppMounted = true
  await nextTick()

  const find = (text: string) => findByText(root, text)
  const isVisible = (text: string) => {
    const cls = classesOf(find(text))
    return cls.length > 0 && !cls.includes(CLASS_VCLICK_DISPLAY_NONE) && !cls.includes(CLASS_VCLICK_HIDDEN)
  }
  const visible = (list = labels) => list.filter(isVisible)

  return {
    clicks,
    mounted,
    isVisible,
    visible,
    classes: (text: string) => classesOf(find(text)),
    props: (text: string) => find(text)!.props,
    async go(n: number) {
      clicks.current = n
      await nextTick()
      expect(warnings).toEqual([])
      return visible()
    },
  }
}

describe('v-switch', () => {
  it('supports a final open-ended range without extra clicks', async () => {
    const { clicks, visible, classes, props, go } = await mountSlide(
      `<v-switch><template #0>Initial</template><template #1->Persistent</template></v-switch>`,
      ['Initial', 'Persistent'],
    )
    expect(clicks.total).toBe(1)
    expect(visible()).toEqual(['Initial'])
    expect(await go(1)).toEqual(['Persistent'])
    expect(classes('Persistent')).toEqual(expect.arrayContaining([CLASS_VCLICK_TARGET, CLASS_VCLICK_CURRENT]))
    expect(classes('Persistent')).not.toContain(CLASS_VCLICK_PRIOR)
    expect(props('Persistent')['data-slidev-clicks-start']).toBe(1)
    expect(props('Persistent')['data-slidev-clicks-end']).toBeUndefined()
  })

  it('registers at least start clicks and persists across subsequent relative clicks', async () => {
    const { clicks, visible, classes, go } = await mountSlide(`
      <v-switch><template #0-2>First</template><template #2>Middle</template><template #3->Final</template></v-switch>
      <div v-click>After 1</div>
      <div v-click at="+1">After 2</div>
    `, [
      'First',
      'Middle',
      'Final',
      'After 1',
      'After 2',
    ])

    expect(clicks.total).toBe(5)
    expect(visible()).toEqual(['First'])
    expect(await go(2)).toEqual(['Middle'])
    expect(await go(3)).toEqual(['Final'])
    expect(classes('Final')).toContain(CLASS_VCLICK_CURRENT)
    expect(await go(4)).toEqual(['Final', 'After 1'])
    expect(classes('Final')).not.toContain(CLASS_VCLICK_CURRENT)
    expect(classes('Final')).not.toContain(CLASS_VCLICK_PRIOR)
    expect(await go(5)).toEqual(['Final', 'After 1', 'After 2'])
  })

  it.each([
    {
      name: '#0- with trailing v-click',
      template: `<v-switch><template #0->Always</template></v-switch><div v-click>Next</div>`,
      labels: ['Always', 'Next'],
      total: 1,
      checks: [
        [
          0,
          ['Always'],
        ],
        [
          1,
          ['Always', 'Next'],
        ],
      ] as const,
    },
    {
      name: 'standalone #3-',
      template: `<v-switch><template #3->At three</template></v-switch>`,
      labels: ['At three'],
      total: 3,
      checks: [
        [2, []],
        [
          3,
          ['At three'],
        ],
      ] as const,
    },
  ])('supports standalone open-ended slot: $name', async ({ template, labels, total, checks }) => {
    const { clicks, go } = await mountSlide(template, labels)
    expect(clicks.total).toBe(total)
    for (const [step, expected] of checks)
      expect(await go(step)).toEqual(expected)
  })

  it.each([
    {
      order: 'ordered',
      slots: `<template #0>Introduction</template><template #2->Explanation</template><template #4->Conclusion</template>`,
    },
    {
      order: 'out-of-order',
      slots: `<template #4->Conclusion</template><template #0>Introduction</template><template #2->Explanation</template>`,
    },
  ])('supports multiple open-ended templates ($order)', async ({ slots }) => {
    const { clicks, visible, go } = await mountSlide(
      `<v-switch>${slots}</v-switch><div v-click>Thank you!</div>`,
      [
        'Introduction',
        'Explanation',
        'Conclusion',
        'Thank you!',
      ],
    )
    expect(clicks.total).toBe(5)
    expect(visible()).toEqual(['Introduction'])
    expect(await go(1)).toEqual(['Introduction'])
    expect(await go(2)).toEqual(['Explanation'])
    expect(await go(3)).toEqual(['Explanation'])
    expect(await go(4)).toEqual(['Conclusion'])
    expect(await go(5)).toEqual(['Conclusion', 'Thank you!'])
  })

  it('chains multiple v-switch components while preserving earlier open-ended slots', async () => {
    const { clicks, visible, go } = await mountSlide(`
      <v-switch><template #0>Problem</template><template #1>Analysis</template><template #2->Solution</template></v-switch>
      <v-switch><template #0>Example 1</template><template #1>Example 2</template><template #2->Final result</template></v-switch>
      <div v-click>Key takeaway</div>
    `, [
      'Problem',
      'Analysis',
      'Solution',
      'Example 1',
      'Example 2',
      'Final result',
      'Key takeaway',
    ])

    expect(clicks.total).toBe(5)
    expect(visible()).toEqual(['Problem'])
    expect(await go(1)).toEqual(['Analysis'])
    expect(await go(2)).toEqual(['Solution', 'Example 1'])
    expect(await go(3)).toEqual(['Solution', 'Example 2'])
    expect(await go(4)).toEqual(['Solution', 'Final result'])
    expect(await go(5)).toEqual(['Solution', 'Final result', 'Key takeaway'])
    expect(await go(2)).toEqual(['Solution', 'Example 1'])
    expect(await go(0)).toEqual(['Problem'])
  })

  it('ends non-final open-ended ranges at the next template', async () => {
    const { clicks, classes, props, go } = await mountSlide(
      `<v-switch><template #0>Zero</template><template #1->One until four</template><template #4>Four</template></v-switch>`,
      ['Zero', 'One until four', 'Four'],
    )
    expect(clicks.total).toBe(4)
    expect(await go(1)).toEqual(['One until four'])
    expect(props('One until four')['data-slidev-clicks-end']).toBe(4)
    expect(await go(3)).toEqual(['One until four'])
    expect(await go(4)).toEqual(['Four'])
    expect(classes('One until four')).toContain(CLASS_VCLICK_PRIOR)
  })

  it('preserves single-number, finite, and overlapping range behaviour', async () => {
    const docs = await mountSlide(
      `<v-switch><template #1>One</template><template #2>Two</template><template #5-7>Five to seven</template></v-switch>`,
      ['One', 'Two', 'Five to seven'],
    )
    expect(docs.clicks.total).toBe(6)
    expect(docs.visible()).toEqual([])
    expect(await docs.go(1)).toEqual(['One'])
    expect(await docs.go(2)).toEqual(['Two'])
    expect(await docs.go(4)).toEqual(['Two'])
    expect(await docs.go(5)).toEqual(['Five to seven'])
    expect(docs.props('Five to seven')['data-slidev-clicks-end']).toBe(7)
    expect(await docs.go(6)).toEqual(['Five to seven'])

    // Final single-number slot without trailing dash still hides on the next click
    const finalSingle = await mountSlide(
      `<v-switch><template #0>Zero</template><template #1>Only one</template></v-switch><div v-click>After</div>`,
      ['Zero', 'Only one', 'After'],
    )
    expect(finalSingle.clicks.total).toBe(2)
    expect(await finalSingle.go(1)).toEqual(['Only one'])
    expect(await finalSingle.go(2)).toEqual(['After'])
    expect(finalSingle.classes('Only one')).toContain(CLASS_VCLICK_PRIOR)

    // Overlapping finite and open-ended ranges stay compatible
    const overlap = await mountSlide(
      `<v-switch><template #1-5>First</template><template #3->Open 3+</template></v-switch><div v-click>After</div>`,
      ['First', 'Open 3+', 'After'],
    )
    expect(overlap.clicks.total).toBe(5)
    expect(await overlap.go(3)).toEqual(['First', 'Open 3+'])
    expect(await overlap.go(5)).toEqual(['Open 3+', 'After'])
  })

  it('orders prior and subsequent relative and absolute click animations', async () => {
    const relative = await mountSlide(
      `<div v-click>Before</div><v-switch><template #0>Zero</template><template #1->One+</template></v-switch><div v-click>After</div>`,
      ['Before', 'Zero', 'One+', 'After'],
    )
    expect(relative.clicks.total).toBe(3)
    expect(relative.visible()).toEqual([])
    expect(await relative.go(1)).toEqual(['Before', 'Zero'])
    expect(await relative.go(2)).toEqual(['Before', 'One+'])
    expect(await relative.go(3)).toEqual(['Before', 'One+', 'After'])

    const absolute = await mountSlide(
      `<v-switch at="2"><template #0>At 1</template><template #1->At 2+</template></v-switch><div v-click="4">At 4</div>`,
      ['At 1', 'At 2+', 'At 4'],
    )
    expect(absolute.clicks.total).toBe(4)
    expect(await absolute.go(1)).toEqual(['At 1'])
    expect(await absolute.go(2)).toEqual(['At 2+'])
    expect(await absolute.go(4)).toEqual(['At 2+', 'At 4'])
  })

  it('restores visible content on backward navigation', async () => {
    const { clicks, classes, go } = await mountSlide(
      `<v-switch><template #0>Step 0</template><template #1->Step 1+</template></v-switch><div v-click>Step 2</div>`,
      ['Step 0', 'Step 1+', 'Step 2'],
    )
    expect(await go(2)).toEqual(['Step 1+', 'Step 2'])
    expect(await go(1)).toEqual(['Step 1+'])
    expect(classes('Step 1+')).toContain(CLASS_VCLICK_CURRENT)
    expect(await go(0)).toEqual(['Step 0'])
    expect(classes('Step 0')).toContain(CLASS_VCLICK_CURRENT)
    expect(await go(CLICKS_MAX)).toEqual(['Step 1+', 'Step 2'])
    expect(clicks.current).toBe(2)
  })

  it('remains visible in static, print-with-clicks, and explicit clicks override modes', async () => {
    const labels = ['Zero', 'Persistent', 'Extra']
    const tpl = `<v-switch><template #0>Zero</template><template #1->Persistent</template></v-switch><div v-click>Extra</div>`

    const staticSlide = await mountSlide(tpl, labels, createFixedClicks(makeRoute(), CLICKS_MAX))
    expect(staticSlide.clicks.total).toBe(2)
    expect(staticSlide.clicks.current).toBe(2)
    expect(staticSlide.visible()).toEqual(['Persistent', 'Extra'])

    const step = ref(0)
    const printSlide = await mountSlide(tpl, labels, createFixedClicks(makeRoute(), step))
    expect(printSlide.clicks.total).toBe(2)
    expect(printSlide.visible()).toEqual(['Zero'])
    step.value = 1
    await nextTick()
    expect(printSlide.visible()).toEqual(['Persistent'])
    step.value = 2
    await nextTick()
    expect(printSlide.visible()).toEqual(['Persistent', 'Extra'])

    const overrideSlide = await mountSlide(
      `<v-switch><template #0>Zero</template><template #1->Persistent</template></v-switch>`,
      ['Zero', 'Persistent'],
      createFixedClicks(makeRoute(5), CLICKS_MAX),
    )
    expect(overrideSlide.clicks.total).toBe(5)
    expect(overrideSlide.clicks.current).toBe(5)
    expect(overrideSlide.visible()).toEqual(['Persistent'])
  })

  it('preserves unmount and at=false behaviour for open-ended ranges', async () => {
    const unmountable = await mountSlide(
      `<v-switch unmount><template #0><Probe name="A" /></template><template #1-><Probe name="B" /></template></v-switch><div v-click>After</div>`,
    )
    expect([...unmountable.mounted]).toEqual(['A'])
    await unmountable.go(1)
    expect([...unmountable.mounted]).toEqual(['B'])
    await unmountable.go(2)
    expect([...unmountable.mounted]).toEqual(['B'])
    expect(unmountable.isVisible('After')).toBe(true)
    await unmountable.go(0)
    expect([...unmountable.mounted]).toEqual(['A'])

    const disabledAt = await mountSlide(
      `<v-switch :at="false"><template #0>Zero</template><template #1->Visible</template></v-switch>`,
      ['Zero', 'Visible'],
    )
    expect(disabledAt.clicks.total).toBe(0)
    expect(disabledAt.visible()).toEqual(['Visible'])
  })

  it('does not interpret malformed multi-hyphen or bare-dash slots as open-ended ranges', async () => {
    for (const bad of ['3--4', '3--', '-']) {
      const { clicks, props, go } = await mountSlide(`<v-switch><template #${bad}>Malformed</template></v-switch>`, ['Malformed'])
      expect(clicks.total).toBe(0)
      expect(props('Malformed')['data-slidev-clicks-end']).toBe(0)
      expect(await go(0)).toEqual([])
      expect(await go(3)).toEqual([])
    }

    const multi = await mountSlide(`<v-switch><template #1-2-3>Legacy finite</template></v-switch>`, ['Legacy finite'])
    expect(multi.clicks.total).toBe(1)
    expect(multi.props('Legacy finite')['data-slidev-clicks-end']).toBe(2)
    expect(await multi.go(1)).toEqual(['Legacy finite'])
  })

  it('throws TypeError for invalid non-numeric slot ranges without leaking cleanup', async () => {
    for (const bad of ['default', '3-abc', 'abc-'])
      await expect(mountSlide(`<v-switch><template #${bad}>Invalid</template></v-switch>`)).rejects.toThrow(TypeError)
    expect(warnings).toHaveLength(3)

    warnings = []
    const valid = await mountSlide(`<v-switch><template #0->Ok</template></v-switch>`, ['Ok'])
    expect(valid.visible()).toEqual(['Ok'])
    expect(warnings).toEqual([])
  })
})
