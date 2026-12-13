import type { RendererElement, RendererNode } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compile, createRenderer, defineComponent, nextTick, ref, shallowRef } from 'vue'
import VAfter from '../builtin/VAfter'
import VClick from '../builtin/VClick'
import VClicks from '../builtin/VClicks'
import { createClicksContextBase } from '../composables/useClicks'
import {
  CLASS_VCLICK_DISPLAY_NONE,
  CLASS_VCLICK_HIDDEN,
  CLASS_VCLICK_HIDDEN_EXP,
  CLASS_VCLICK_TARGET,
  CLICKS_MAX,
  injectionClicksContext,
  injectionFrontmatter,
} from '../constants'
import { createVClickDirectives } from './v-click'

vi.mock('../env', () => ({ configs: {} }))

vi.mock('../builtin/VClickGap.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent({
      render: () => null,
    }),
  }
})

interface TestNode extends RendererNode {
  tag: string
  text: string
  parent: TestNode | null
  children: TestNode[]
  props: Record<string, any>
  dataset: Record<string, string>
  reflowSnapshots: string[][]
  getBoundingClientRect: () => DOMRect
  classList: {
    add: (...c: string[]) => void
    remove: (...c: string[]) => void
    contains: (c: string) => boolean
    toggle: (c: string, force?: boolean) => void
    forEach: (fn: (c: string) => void) => void
  }
}

function createNode(tag: string, text = ''): TestNode {
  const classes = new Set<string>()
  const reflowSnapshots: string[][] = []
  return {
    tag,
    text,
    parent: null,
    children: [],
    props: {},
    dataset: {},
    reflowSnapshots,
    getBoundingClientRect() {
      reflowSnapshots.push([...classes])
      return {} as DOMRect
    },
    classList: {
      add: (...cs) => cs.forEach(c => classes.add(c)),
      remove: (...cs) => cs.forEach(c => classes.delete(c)),
      contains: c => classes.has(c),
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
  patchProp: (el, key, _prev, next) => {
    el.props[key] = next
  },
  parentNode: node => node.parent,
  nextSibling: (node) => {
    const siblings = node.parent?.children
    if (!siblings)
      return null
    return siblings[siblings.indexOf(node) + 1] ?? null
  },
})

function findById(root: TestNode, id: string): TestNode | undefined {
  if (root.props.id === id)
    return root
  for (const child of root.children) {
    const found = findById(child, id)
    if (found)
      return found
  }
}

function classNames(node: TestNode): string[] {
  const list: string[] = []
  node.classList.forEach(c => list.push(c))
  return list
}

async function mountSlide(
  template: string,
  options: { current?: number, frontmatter?: Record<string, any> } = {},
) {
  const current = ref(options.current ?? 0)
  const clicks = createClicksContextBase(current)

  const Root = defineComponent({
    setup() {
      clicks.setup()
      return {}
    },
    render: compile(template),
  })

  const app = createApp(Root)
  app.use(createVClickDirectives())
  app.component('v-click', VClick)
  app.component('v-after', VAfter)
  app.component('v-clicks', VClicks)
  app.provide(injectionClicksContext, shallowRef(clicks))
  app.provide(injectionFrontmatter, options.frontmatter ?? {})

  const container = createNode('root')
  app.mount(container as TestNode & RendererElement)
  await nextTick()

  return {
    current,
    clicks,
    container,
    find: (id: string) => findById(container, id)!,
    unmount: () => app.unmount(),
  }
}

beforeEach(() => {
  vi.stubGlobal('__DEV__', true)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('v-click display-none', () => {
  it('toggles slidev-vclick-display-none while staying mounted and flushes layout before revealing', async () => {
    const { current, find, unmount } = await mountSlide(`
      <p id="plain" v-click>Plain</p>
      <p id="collapse" v-click.display-none>Collapse</p>
    `)

    const plain = find('plain')
    const collapse = find('collapse')

    expect(classNames(plain)).toContain(CLASS_VCLICK_HIDDEN)
    expect(classNames(plain)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)

    expect(classNames(collapse)).toContain(CLASS_VCLICK_TARGET)
    expect(classNames(collapse)).toContain(CLASS_VCLICK_HIDDEN)
    expect(classNames(collapse)).toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(collapse)).not.toContain('slidev-vclick-anim-display-none')
    expect(collapse.reflowSnapshots).toEqual([])

    // Click 1 reveals plain only; collapse stays hidden and mounted
    current.value = 1
    await nextTick()
    expect(classNames(plain)).not.toContain(CLASS_VCLICK_HIDDEN)
    expect(plain.reflowSnapshots).toEqual([])
    expect(classNames(collapse)).toContain(CLASS_VCLICK_DISPLAY_NONE)

    // Click 2 reveals collapse: removes display-none, flushes while hidden is still set, then removes hidden
    current.value = 2
    await nextTick()
    expect(classNames(collapse)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(collapse)).not.toContain(CLASS_VCLICK_HIDDEN)
    expect(collapse.reflowSnapshots).toHaveLength(1)
    expect(collapse.reflowSnapshots[0]).toContain(CLASS_VCLICK_HIDDEN)
    expect(collapse.reflowSnapshots[0]).not.toContain(CLASS_VCLICK_DISPLAY_NONE)

    // Backward click re-hides and re-collapses
    current.value = 1
    await nextTick()
    expect(classNames(collapse)).toContain(CLASS_VCLICK_HIDDEN)
    expect(classNames(collapse)).toContain(CLASS_VCLICK_DISPLAY_NONE)

    unmount()
  })

  it('does not trigger enter reflow when initially visible (e.g. print mode)', async () => {
    const { current, find, unmount } = await mountSlide(
      `<p id="a" v-click.display-none>A</p>`,
      { current: CLICKS_MAX },
    )

    const a = find('a')
    expect(classNames(a)).not.toContain(CLASS_VCLICK_HIDDEN)
    expect(classNames(a)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(a.reflowSnapshots).toEqual([])

    // After navigating back to hide it, revealing again does flush layout for the enter transition
    current.value = 0
    await nextTick()
    expect(classNames(a)).toContain(CLASS_VCLICK_DISPLAY_NONE)

    current.value = 1
    await nextTick()
    expect(classNames(a)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(a.reflowSnapshots).toHaveLength(1)

    unmount()
  })

  it('supports v-after, v-click.hide, and v-click-hide with .display-none', async () => {
    const { current, find, unmount } = await mountSlide(`
      <p id="a" v-click.display-none>A</p>
      <p id="b" v-after.display-none>B</p>
      <p id="c" v-click.hide.display-none="2">C</p>
      <p id="d" v-click-hide.display-none="2">D</p>
    `)

    const a = find('a')
    const b = find('b')
    const c = find('c')
    const d = find('d')

    expect(classNames(a)).toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(b)).toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(c)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(d)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(c.reflowSnapshots).toEqual([])
    expect(d.reflowSnapshots).toEqual([])

    current.value = 1
    await nextTick()
    expect(classNames(a)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(b)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)

    current.value = 2
    await nextTick()
    expect(classNames(c)).toContain(CLASS_VCLICK_HIDDEN)
    expect(classNames(c)).toContain(CLASS_VCLICK_HIDDEN_EXP)
    expect(classNames(c)).toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(d)).toContain(CLASS_VCLICK_HIDDEN)
    expect(classNames(d)).toContain(CLASS_VCLICK_HIDDEN_EXP)
    expect(classNames(d)).toContain(CLASS_VCLICK_DISPLAY_NONE)

    // Going back reveals hide targets with a layout flush
    current.value = 1
    await nextTick()
    expect(classNames(c)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(c)).not.toContain(CLASS_VCLICK_HIDDEN_EXP)
    expect(c.reflowSnapshots).toHaveLength(1)
    expect(classNames(d)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(d.reflowSnapshots).toHaveLength(1)

    unmount()
  })

  it('excludes display-none from animation presets and preserves frontmatter/modifier presets', async () => {
    const { current, find, unmount } = await mountSlide(
      `
      <p id="inherited" v-click.display-none>Inherited</p>
      <p id="explicit" v-click.display-none.up.scale>Explicit</p>
    `,
      {
        frontmatter: { clickAnimation: 'fade-in' },
      },
    )

    const inherited = find('inherited')
    const explicit = find('explicit')

    expect(classNames(inherited)).toContain('slidev-vclick-anim-fade-in')
    expect(classNames(inherited)).not.toContain('slidev-vclick-anim-display-none')

    expect(classNames(explicit)).toContain('slidev-vclick-anim-up')
    expect(classNames(explicit)).toContain('slidev-vclick-anim-scale')
    expect(classNames(explicit)).not.toContain('slidev-vclick-anim-fade-in')
    expect(classNames(explicit)).not.toContain('slidev-vclick-anim-display-none')

    // Animation preset classes are already present when layout flushes on reveal
    current.value = 2
    await nextTick()
    expect(explicit.reflowSnapshots).toHaveLength(1)
    expect(explicit.reflowSnapshots[0]).toContain('slidev-vclick-anim-up')
    expect(explicit.reflowSnapshots[0]).toContain('slidev-vclick-anim-scale')

    unmount()
  })

  it('supports display-none prop on VClick, VAfter, and VClicks components', async () => {
    const { current, find, unmount } = await mountSlide(`
      <v-click display-none><p id="vc">VC</p></v-click>
      <v-after display-none><p id="va">VA</p></v-after>
      <v-clicks display-none>
        <p id="vcs1">VCS1</p>
        <p id="vcs2">VCS2</p>
      </v-clicks>
    `)

    const vc = find('vc')
    const va = find('va')
    const vcs1 = find('vcs1')
    const vcs2 = find('vcs2')

    for (const el of [vc, va, vcs1, vcs2]) {
      expect(classNames(el)).toContain(CLASS_VCLICK_HIDDEN)
      expect(classNames(el)).toContain(CLASS_VCLICK_DISPLAY_NONE)
      expect(classNames(el)).not.toContain('slidev-vclick-anim-display-none')
    }

    current.value = 1
    await nextTick()
    expect(classNames(vc)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(va)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(vcs1)).toContain(CLASS_VCLICK_DISPLAY_NONE)

    current.value = 2
    await nextTick()
    expect(classNames(vcs1)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)
    expect(classNames(vcs2)).toContain(CLASS_VCLICK_DISPLAY_NONE)

    current.value = 3
    await nextTick()
    expect(classNames(vcs2)).not.toContain(CLASS_VCLICK_DISPLAY_NONE)

    unmount()
  })
})
