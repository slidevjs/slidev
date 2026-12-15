import type { ClicksContext, RenderContext } from '@slidev/types'
import type { Ref, RendererElement, RendererNode } from 'vue'
import { injectionClicksContext, injectionCurrentPage, injectionRenderContext } from '@slidev/client/constants.ts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, defineComponent, h, nextTick, provide, ref, withDirectives } from 'vue'

const mocks = vi.hoisted(() => ({
  currentPage: null as any,
  clicks: null as any,
  isPrintMode: null as any,
  motionSet: vi.fn(),
  motionApply: vi.fn(),
  resolvedClickMap: new Map<any, any>(),
}))

vi.mock('@slidev/client/modules/v-click.ts', () => ({
  resolvedClickMap: mocks.resolvedClickMap,
}))

vi.mock('@slidev/client/utils.ts', () => ({
  directiveInject: (dir: any, key: any, defaultValue?: any) =>
    dir.instance?.$?.provides?.[key] ?? defaultValue,
}))

vi.mock('@slidev/client', () => ({
  useNav: () => ({
    currentPage: mocks.currentPage,
    clicks: mocks.clicks,
    isPrintMode: mocks.isPrintMode,
  }),
}))

vi.mock('@vueuse/motion', () => ({
  MotionDirective: () => ({
    created: vi.fn(),
    mounted: vi.fn((el: any) => {
      el.motionInstance = {
        set: mocks.motionSet,
        apply: mocks.motionApply,
      }
    }),
  }),
}))

function noop() {}
const testRenderer = createRenderer<RendererNode, RendererElement>({
  createElement: tag => ({ tag, attrs: {} } as unknown as RendererElement),
  createText: () => ({}),
  createComment: () => ({}),
  setText: noop,
  setElementText: noop,
  insert: noop,
  remove: noop,
  patchProp: (el: any, key, _prev, next) => {
    el.attrs[key] = next
  },
  parentNode: () => null,
  nextSibling: () => null,
})

function createMockClicksContext(currentRef: Ref<number>): ClicksContext {
  return {
    get current() {
      return currentRef.value
    },
    set current(v: number) {
      currentRef.value = v
    },
    calculate(at: any) {
      if (Array.isArray(at)) {
        const [start, end] = at
        return {
          start,
          end,
          max: end,
          delta: 0,
          currentOffset: {
            get value() { return currentRef.value - start },
          },
          isCurrent: {
            get value() { return currentRef.value === start },
          },
          isActive: {
            get value() { return start <= currentRef.value && currentRef.value < end },
          },
        } as any
      }
      const start = +at
      return {
        start,
        end: Number.POSITIVE_INFINITY,
        max: start,
        delta: 0,
        currentOffset: {
          get value() { return currentRef.value - start },
        },
        isCurrent: {
          get value() { return currentRef.value === start },
        },
        isActive: {
          get value() { return currentRef.value >= start },
        },
      } as any
    },
    register: vi.fn(),
    unregister: vi.fn(),
  } as unknown as ClicksContext
}

describe('@slidev/addon-vueuse-motion (v-motion)', () => {
  const cleanups: Array<() => void> = []

  beforeEach(() => {
    mocks.currentPage = ref(1)
    mocks.clicks = ref(0)
    mocks.isPrintMode = ref(false)
    mocks.motionSet.mockClear()
    mocks.motionApply.mockClear()
    mocks.resolvedClickMap.clear()
  })

  afterEach(() => {
    while (cleanups.length)
      cleanups.pop()!()
    mocks.resolvedClickMap.clear()
  })

  async function mountMotion(
    props: Record<string, any>,
    options: {
      page?: number
      renderContext?: RenderContext
      clicksContext?: ClicksContext | null
    } = {},
  ) {
    const { createVMotionDirectives } = await import('../client/v-motion')
    let registeredDir: any
    createVMotionDirectives().install({
      directive(_name: string, dir: any) {
        registeredDir = dir
      },
    } as any)

    const thisPage = ref(options.page ?? 1)
    const renderContext = ref<RenderContext>(options.renderContext ?? 'slide')
    const clicksCtx = options.clicksContext === null
      ? undefined
      : ref(options.clicksContext ?? createMockClicksContext(mocks.clicks))

    const root = {} as RendererElement
    let targetEl: any
    const Comp = defineComponent({
      setup() {
        provide(injectionCurrentPage, thisPage)
        provide(injectionRenderContext, renderContext)
        if (clicksCtx)
          provide(injectionClicksContext, clicksCtx)

        return () => withDirectives(
          h('div', {
            ...props,
            ref: (el: any) => { targetEl = el },
          }),
          [
            [registeredDir],
          ],
        )
      },
    })

    testRenderer.render(h(Comp), root)
    cleanups.push(() => testRenderer.render(null, root))
    await nextTick()

    return {
      el: targetEl,
      unmount: () => testRenderer.render(null, root),
    }
  }

  it('applies initial, enter, click-N, click-N-M, and leave variants across navigation', async () => {
    await mountMotion({
      'initial': { x: -80, opacity: 0 },
      'enter': { x: 0, opacity: 1 },
      'click-1': { y: 30 },
      'click-2-4': { x: 40 },
      'leave': { x: 80, opacity: 0 },
    }, { page: 2 })

    // On page 1 (< page 2): sets initial and applies initial
    expect(mocks.motionSet).toHaveBeenCalledWith({ x: -80, opacity: 0 })
    expect(mocks.motionApply).toHaveBeenLastCalledWith({ x: -80, opacity: 0 })

    // Enter page 2 (click 0)
    mocks.currentPage.value = 2
    await nextTick()
    expect(mocks.motionApply).toHaveBeenLastCalledWith({ x: 0, opacity: 1 })

    // Click 1
    mocks.clicks.value = 1
    await nextTick()
    expect(mocks.motionApply).toHaveBeenLastCalledWith({ x: 0, opacity: 1, y: 30 })

    // Click 2 (range click-2-4 active)
    mocks.clicks.value = 2
    await nextTick()
    expect(mocks.motionApply).toHaveBeenLastCalledWith({ x: 40, opacity: 1, y: 30 })

    // Click 4 (range click-2-4 inactive, click-1 still active)
    mocks.clicks.value = 4
    await nextTick()
    expect(mocks.motionApply).toHaveBeenLastCalledWith({ x: 0, opacity: 1, y: 30 })

    // Leave forward to page 3
    mocks.currentPage.value = 3
    await nextTick()
    expect(mocks.motionApply).toHaveBeenLastCalledWith({ x: 80, opacity: 0 })
  })

  it('uses motion.set() immediately in print mode and overview render context', async () => {
    mocks.isPrintMode.value = true
    mocks.clicks.value = 1

    const first = await mountMotion({
      'initial': { x: -80 },
      'enter': { x: 0 },
      'click-1': { y: 50 },
    }, { page: 1 })

    expect(mocks.motionSet).toHaveBeenLastCalledWith({ x: 0, y: 50 })
    expect(mocks.motionApply).not.toHaveBeenCalled()

    first.unmount()
    await nextTick()

    // Overview context applies all variants via set()
    mocks.isPrintMode.value = false
    mocks.clicks.value = 0
    mocks.motionSet.mockClear()
    mocks.motionApply.mockClear()

    await mountMotion({
      'initial': { x: -80 },
      'enter': { x: 0 },
      'click-1': { y: 50 },
    }, { page: 1, renderContext: 'overview' })

    expect(mocks.motionSet).toHaveBeenLastCalledWith({ x: 0, y: 50 })
    expect(mocks.motionApply).not.toHaveBeenCalled()
  })

  it('stops watching reactive state after unmount', async () => {
    const { unmount } = await mountMotion({
      initial: { x: -80 },
      enter: { x: 0 },
      leave: { x: 80 },
    }, { page: 1 })

    mocks.motionApply.mockClear()
    unmount()
    await nextTick()

    mocks.currentPage.value = 2
    await nextTick()
    expect(mocks.motionApply).not.toHaveBeenCalled()
  })
})
