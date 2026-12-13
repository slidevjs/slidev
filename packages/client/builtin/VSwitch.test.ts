import type { RendererElement, RendererNode } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compile, createRenderer, defineComponent, h, nextTick, ref, shallowRef } from 'vue'
import { createClicksContextBase } from '../composables/useClicks'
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
  const idx = child.parent?.children.indexOf(child) ?? -1
  if (idx >= 0)
    child.parent!.children.splice(idx, 1)
  child.parent = null
}

const { createApp } = createRenderer<TestNode, TestNode & RendererElement>({
  createElement: tag => createNode(tag),
  createText: text => createNode('#text', text),
  createComment: text => createNode('#comment', text),
  setText: (node, text) => { node.text = text },
  setElementText: (node, text) => {
    node.text = text
    node.children = []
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
  patchProp: (el, key, _prev, next) => { el.props[key] = next },
})

const textOf = (node: TestNode) => node.text || node.children.filter(c => c.tag === '#text').map(c => c.text).join('')

function classesOf(node: TestNode | undefined) {
  if (!node)
    return []
  const classes = new Set<string>(
    Array.isArray(node.props.class)
      ? node.props.class.flat().filter(Boolean)
      : String(node.props.class ?? '').split(' ').filter(Boolean),
  )
  node.classList.forEach(c => classes.add(c))
  return [...classes]
}

function findByText(node: TestNode, text: string): TestNode | undefined {
  if (node.tag !== '#text' && textOf(node) === text)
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
      out.push(textOf(node))
    return out
  }
  for (const child of node.children)
    visibleTexts(child, out)
  return out
}

const cleanups: (() => void)[] = []

beforeEach(() => {
  vi.stubGlobal('__DEV__', true)
})

afterEach(() => {
  while (cleanups.length)
    cleanups.pop()!()
  vi.unstubAllGlobals()
})

async function mountSlide(template: string) {
  const clicks = createClicksContextBase(ref(0))
  const Slide = defineComponent({
    render: compile(template, { prefixIdentifiers: true }),
  })
  const app = createApp(defineComponent({
    setup() {
      clicks.setup()
      return () => h(Slide)
    },
  }))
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
    async expectSteps(steps: Record<number, string>) {
      for (const [step, expected] of Object.entries(steps))
        expect(await go(Number(step))).toBe(expected)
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

  it.each<{ name: string, template: string, total: number, steps: Record<number, string> }>([
    {
      name: 'persists across subsequent relative clicks',
      template: `<v-switch><template #0-2>First</template><template #2>Middle</template><template #3->Final</template></v-switch><div v-click>After 1</div><div v-click="'+1'">After 2</div>`,
      total: 5,
      steps: {
        0: 'First',
        2: 'Middle',
        3: 'Final',
        4: 'Final, After 1',
        5: 'Final, After 1, After 2',
      },
    },
    {
      name: 'standalone #0- with trailing v-click',
      template: `<v-switch><template #0->Always</template></v-switch><div v-click>Next</div>`,
      total: 1,
      steps: { 0: 'Always', 1: 'Always, Next' },
    },
    {
      name: 'orders prior and subsequent relative clicks',
      template: `<div v-click>Before</div><v-switch><template #0>Zero</template><template #1->One+</template></v-switch><div v-click>After</div>`,
      total: 3,
      steps: {
        0: '',
        1: 'Before, Zero',
        2: 'Before, One+',
        3: 'Before, One+, After',
      },
    },
    {
      name: 'orders absolute at clicks',
      template: `<v-switch at="2"><template #0>At 1</template><template #1->At 2+</template></v-switch><div v-click="4">At 4</div>`,
      total: 4,
      steps: { 1: 'At 1', 2: 'At 2+', 4: 'At 2+, At 4' },
    },
  ])('open-ended range: $name', async ({ template, total, steps }) => {
    const slide = await mountSlide(template)
    expect(slide.clicks.total).toBe(total)
    await slide.expectSteps(steps)
  })

  it('ends non-final open-ended ranges at the next template', async () => {
    const nonFinal = await mountSlide(
      `<v-switch><template #0>Zero</template><template #1->One until four</template><template #4>Four</template></v-switch>`,
    )
    expect(nonFinal.clicks.total).toBe(4)
    await nonFinal.expectSteps({ 1: 'One until four', 3: 'One until four', 4: 'Four' })
    expect(nonFinal.props('One until four')['data-slidev-clicks-end']).toBe(4)
    expect(nonFinal.classes('One until four')).toContain(CLASS_VCLICK_PRIOR)

    const outOfOrder = await mountSlide(
      `<v-switch><template #4->End</template><template #0>Intro</template><template #2->Body</template></v-switch><div v-click>Thanks</div>`,
    )
    expect(outOfOrder.clicks.total).toBe(5)
    await outOfOrder.expectSteps({
      0: 'Intro',
      2: 'Body',
      3: 'Body',
      4: 'End',
      5: 'End, Thanks',
    })
  })

  it('preserves single-number, finite, and overlapping ranges', async () => {
    const finite = await mountSlide(
      `<v-switch><template #1>One</template><template #2>Two</template><template #5-7>Five to seven</template></v-switch>`,
    )
    expect(finite.clicks.total).toBe(6)
    await finite.expectSteps({
      0: '',
      1: 'One',
      4: 'Two',
      5: 'Five to seven',
      6: 'Five to seven',
    })
    expect(finite.props('Five to seven')['data-slidev-clicks-end']).toBe(7)

    const finalSingle = await mountSlide(
      `<v-switch><template #0>Zero</template><template #1>Only one</template></v-switch><div v-click>After</div>`,
    )
    expect(finalSingle.clicks.total).toBe(2)
    await finalSingle.expectSteps({ 1: 'Only one', 2: 'After' })
    expect(finalSingle.classes('Only one')).toContain(CLASS_VCLICK_PRIOR)

    const overlap = await mountSlide(
      `<v-switch><template #1-5>First</template><template #3->Open 3+</template></v-switch><div v-click>After</div>`,
    )
    expect(overlap.clicks.total).toBe(5)
    await overlap.expectSteps({ 3: 'First, Open 3+', 5: 'Open 3+, After' })
  })

  it('handles backward navigation, CLICKS_MAX, unmount, and at=false', async () => {
    const nav = await mountSlide(
      `<v-switch><template #0>Step 0</template><template #1->Step 1+</template></v-switch><div v-click>Step 2</div>`,
    )
    expect(await nav.go(2)).toBe('Step 1+, Step 2')
    expect(nav.classes('Step 1+')).not.toContain(CLASS_VCLICK_CURRENT)
    expect(nav.classes('Step 1+')).not.toContain(CLASS_VCLICK_PRIOR)
    expect(await nav.go(1)).toBe('Step 1+')
    expect(nav.classes('Step 1+')).toContain(CLASS_VCLICK_CURRENT)
    expect(await nav.go(0)).toBe('Step 0')
    expect(await nav.go(CLICKS_MAX)).toBe('Step 1+, Step 2')
    expect(nav.clicks.current).toBe(2)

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

  it('rejects malformed and invalid ranges', async () => {
    for (const bad of ['-', '3--']) {
      const slide = await mountSlide(`<v-switch><template #${bad}>Malformed</template></v-switch>`)
      expect(slide.clicks.total).toBe(0)
      expect(slide.props('Malformed')['data-slidev-clicks-end']).toBe(0)
      await slide.expectSteps({ 0: '', 3: '' })
    }

    for (const bad of ['default', '3-abc', 'abc-'])
      await expect(mountSlide(`<v-switch><template #${bad}>Invalid</template></v-switch>`)).rejects.toThrow(TypeError)
  })
})
