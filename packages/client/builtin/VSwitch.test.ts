import type { ClicksContext, SlideRoute } from '@slidev/types'
import type { RendererElement, RendererNode } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compile, createRenderer, defineComponent, h, nextTick, ref, shallowRef } from 'vue'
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
  nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  patchProp: (el, key, _prev, next) => {
    el.props[key] = next
  },
})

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

function findByText(node: TestNode, text: string): TestNode | undefined {
  if (node.children.length === 1 && node.children[0].tag === '#text' && node.children[0].text === text)
    return node
  for (const child of node.children) {
    const found = findByText(child, text)
    if (found)
      return found
  }
}

function visibleTexts(node: TestNode, out: string[] = []): string[] {
  const cls = classesOf(node)
  if (cls.includes(CLASS_VCLICK_TARGET)) {
    if (!cls.includes(CLASS_VCLICK_DISPLAY_NONE) && !cls.includes(CLASS_VCLICK_HIDDEN))
      out.push(node.children.map(c => c.text).join(''))
    return out
  }
  for (const child of node.children)
    visibleTexts(child, out)
  return out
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

beforeEach(() => {
  vi.stubGlobal('__DEV__', true)
})

afterEach(() => {
  while (cleanups.length)
    cleanups.pop()!()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function mountSlide(template: string, clicksContext?: ClicksContext) {
  const clicks = clicksContext ?? createClicksContextBase(ref(0))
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
  app.use(createVClickDirectives())
  app.config.warnHandler = () => {}

  const root = createNode('root')
  app.mount(root)
  cleanups.push(() => app.unmount())
  await nextTick()

  const find = (text: string) => findByText(root, text)
  const visible = () => visibleTexts(root).join(', ')
  const go = async (n: number) => {
    clicks.current = n
    await nextTick()
    return visible()
  }

  return {
    clicks,
    find,
    visible,
    classes: (text: string) => classesOf(find(text)),
    props: (text: string) => find(text)!.props,
    go,
    async expectSteps(steps: readonly [number, string][]) {
      for (const [step, expected] of steps)
        expect(await go(step)).toBe(expected)
    },
  }
}

describe('v-switch', () => {
  it('supports a final open-ended range without extra clicks', async () => {
    const { clicks, visible, classes, props, go } = await mountSlide(
      `<v-switch><template #0>Initial</template><template #1->Persistent</template></v-switch>`,
    )
    expect(clicks.total).toBe(1)
    expect(visible()).toBe('Initial')
    expect(await go(1)).toBe('Persistent')
    expect(classes('Persistent')).toEqual(expect.arrayContaining([CLASS_VCLICK_TARGET, CLASS_VCLICK_CURRENT]))
    expect(classes('Persistent')).not.toContain(CLASS_VCLICK_PRIOR)
    expect(props('Persistent')['data-slidev-clicks-start']).toBe(1)
    expect(props('Persistent')['data-slidev-clicks-end']).toBeUndefined()
  })

  it.each([
    {
      name: 'persists across subsequent relative clicks',
      template: `<v-switch><template #0-2>First</template><template #2>Middle</template><template #3->Final</template></v-switch><div v-click>After 1</div><div v-click="'+1'">After 2</div>`,
      total: 5,
      steps: [
        [0, 'First'],
        [2, 'Middle'],
        [3, 'Final'],
        [4, 'Final, After 1'],
        [5, 'Final, After 1, After 2'],
      ] as [number, string][],
    },
    {
      name: 'standalone #0- with trailing v-click',
      template: `<v-switch><template #0->Always</template></v-switch><div v-click>Next</div>`,
      total: 1,
      steps: [
        [0, 'Always'],
        [1, 'Always, Next'],
      ] as [number, string][],
    },
    {
      name: 'standalone #3-',
      template: `<v-switch><template #3->At three</template></v-switch>`,
      total: 3,
      steps: [
        [2, ''],
        [3, 'At three'],
      ] as [number, string][],
    },
    {
      name: 'chains multiple v-switch components and backward navigation',
      template: `
        <v-switch><template #0>Problem</template><template #1>Analysis</template><template #2->Solution</template></v-switch>
        <v-switch><template #0>Example 1</template><template #1>Example 2</template><template #2->Final result</template></v-switch>
        <div v-click>Key takeaway</div>
      `,
      total: 5,
      steps: [
        [0, 'Problem'],
        [1, 'Analysis'],
        [2, 'Solution, Example 1'],
        [3, 'Solution, Example 2'],
        [4, 'Solution, Final result'],
        [5, 'Solution, Final result, Key takeaway'],
        [2, 'Solution, Example 1'],
        [0, 'Problem'],
      ] as [number, string][],
    },
    {
      name: 'orders prior and subsequent relative clicks',
      template: `<div v-click>Before</div><v-switch><template #0>Zero</template><template #1->One+</template></v-switch><div v-click>After</div>`,
      total: 3,
      steps: [
        [0, ''],
        [1, 'Before, Zero'],
        [2, 'Before, One+'],
        [3, 'Before, One+, After'],
      ] as [number, string][],
    },
    {
      name: 'orders absolute at clicks',
      template: `<v-switch at="2"><template #0>At 1</template><template #1->At 2+</template></v-switch><div v-click="4">At 4</div>`,
      total: 4,
      steps: [
        [1, 'At 1'],
        [2, 'At 2+'],
        [4, 'At 2+, At 4'],
      ] as [number, string][],
    },
  ])('open-ended range: $name', async ({ template, total, steps }) => {
    const slide = await mountSlide(template)
    expect(slide.clicks.total).toBe(total)
    await slide.expectSteps(steps)
  })

  it('ends non-final open-ended ranges at the next template (ordered and out-of-order)', async () => {
    const nonFinal = await mountSlide(
      `<v-switch><template #0>Zero</template><template #1->One until four</template><template #4>Four</template></v-switch>`,
    )
    expect(nonFinal.clicks.total).toBe(4)
    await nonFinal.expectSteps([
      [1, 'One until four'],
      [3, 'One until four'],
      [4, 'Four'],
    ])
    expect(nonFinal.props('One until four')['data-slidev-clicks-end']).toBe(4)
    expect(nonFinal.classes('One until four')).toContain(CLASS_VCLICK_PRIOR)

    for (const slots of [
      `<template #0>Intro</template><template #2->Body</template><template #4->End</template>`,
      `<template #4->End</template><template #0>Intro</template><template #2->Body</template>`,
    ]) {
      const slide = await mountSlide(`<v-switch>${slots}</v-switch><div v-click>Thanks</div>`)
      expect(slide.clicks.total).toBe(5)
      await slide.expectSteps([
        [0, 'Intro'],
        [1, 'Intro'],
        [2, 'Body'],
        [3, 'Body'],
        [4, 'End'],
        [5, 'End, Thanks'],
      ])
    }
  })

  it('preserves single-number, finite, and overlapping range behaviour', async () => {
    const docs = await mountSlide(
      `<v-switch><template #1>One</template><template #2>Two</template><template #5-7>Five to seven</template></v-switch>`,
    )
    expect(docs.clicks.total).toBe(6)
    await docs.expectSteps([
      [0, ''],
      [1, 'One'],
      [2, 'Two'],
      [4, 'Two'],
      [5, 'Five to seven'],
      [6, 'Five to seven'],
    ])
    expect(docs.props('Five to seven')['data-slidev-clicks-end']).toBe(7)

    const finalSingle = await mountSlide(
      `<v-switch><template #0>Zero</template><template #1>Only one</template></v-switch><div v-click>After</div>`,
    )
    expect(finalSingle.clicks.total).toBe(2)
    await finalSingle.expectSteps([
      [1, 'Only one'],
      [2, 'After'],
    ])
    expect(finalSingle.classes('Only one')).toContain(CLASS_VCLICK_PRIOR)

    const overlap = await mountSlide(
      `<v-switch><template #1-5>First</template><template #3->Open 3+</template></v-switch><div v-click>After</div>`,
    )
    expect(overlap.clicks.total).toBe(5)
    await overlap.expectSteps([
      [3, 'First, Open 3+'],
      [5, 'Open 3+, After'],
    ])
  })

  it('updates classes on forward, backward, and CLICKS_MAX navigation', async () => {
    const { clicks, classes, go } = await mountSlide(
      `<v-switch><template #0>Step 0</template><template #1->Step 1+</template></v-switch><div v-click>Step 2</div>`,
    )
    expect(await go(2)).toBe('Step 1+, Step 2')
    expect(classes('Step 1+')).not.toContain(CLASS_VCLICK_CURRENT)
    expect(classes('Step 1+')).not.toContain(CLASS_VCLICK_PRIOR)
    expect(await go(1)).toBe('Step 1+')
    expect(classes('Step 1+')).toContain(CLASS_VCLICK_CURRENT)
    expect(await go(0)).toBe('Step 0')
    expect(classes('Step 0')).toContain(CLASS_VCLICK_CURRENT)
    expect(await go(CLICKS_MAX)).toBe('Step 1+, Step 2')
    expect(clicks.current).toBe(2)
  })

  it('remains visible in static, print-with-clicks, and explicit clicks override modes', async () => {
    const tpl = `<v-switch><template #0>Zero</template><template #1->Persistent</template></v-switch><div v-click>Extra</div>`

    const staticSlide = await mountSlide(tpl, createFixedClicks(makeRoute(), CLICKS_MAX))
    expect(staticSlide.clicks.total).toBe(2)
    expect(staticSlide.visible()).toBe('Persistent, Extra')

    const step = ref(0)
    const printSlide = await mountSlide(tpl, createFixedClicks(makeRoute(), step))
    expect(printSlide.visible()).toBe('Zero')
    step.value = 1
    await nextTick()
    expect(printSlide.visible()).toBe('Persistent')
    step.value = 2
    await nextTick()
    expect(printSlide.visible()).toBe('Persistent, Extra')

    const overrideSlide = await mountSlide(
      `<v-switch><template #0>Zero</template><template #1->Persistent</template></v-switch>`,
      createFixedClicks(makeRoute(5), CLICKS_MAX),
    )
    expect(overrideSlide.clicks.total).toBe(5)
    expect(overrideSlide.visible()).toBe('Persistent')
  })

  it('preserves unmount and at=false behaviour for open-ended ranges', async () => {
    const unmountable = await mountSlide(
      `<v-switch unmount><template #0>A</template><template #1->B</template></v-switch><div v-click>After</div>`,
    )
    expect(Boolean(unmountable.find('A'))).toBe(true)
    expect(Boolean(unmountable.find('B'))).toBe(false)
    expect(await unmountable.go(1)).toBe('B')
    expect(Boolean(unmountable.find('A'))).toBe(false)
    expect(await unmountable.go(2)).toBe('B, After')
    expect(await unmountable.go(0)).toBe('A')
    expect(Boolean(unmountable.find('B'))).toBe(false)

    const disabledAt = await mountSlide(
      `<v-switch :at="false"><template #0>Zero</template><template #1->Visible</template></v-switch>`,
    )
    expect(disabledAt.clicks.total).toBe(0)
    expect(disabledAt.visible()).toBe('Visible')
  })

  it('handles malformed ranges and throws TypeError on invalid non-numeric ranges', async () => {
    for (const bad of ['3--4', '3--', '-']) {
      const slide = await mountSlide(`<v-switch><template #${bad}>Malformed</template></v-switch>`)
      expect(slide.clicks.total).toBe(0)
      expect(slide.props('Malformed')['data-slidev-clicks-end']).toBe(0)
      await slide.expectSteps([
        [0, ''],
        [3, ''],
      ])
    }

    const multi = await mountSlide(`<v-switch><template #1-2-3>Legacy</template></v-switch>`)
    expect(multi.clicks.total).toBe(1)
    expect(multi.props('Legacy')['data-slidev-clicks-end']).toBe(2)
    expect(await multi.go(1)).toBe('Legacy')

    for (const bad of ['default', '3-abc', 'abc-'])
      await expect(mountSlide(`<v-switch><template #${bad}>Invalid</template></v-switch>`)).rejects.toThrow(TypeError)
  })
})
