import type { ClicksContext, RenderContext } from '@slidev/types'
import type { Ref, RendererElement, RendererNode } from 'vue'
import { injectionClicksContext, injectionCurrentPage, injectionRenderContext } from '@slidev/client/constants.ts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, defineComponent, h, nextTick, provide, ref, withDirectives } from 'vue'

const mocks = vi.hoisted(() => ({
  currentPage: null as any,
  currentSlideNo: null as any,
  clicks: null as any,
  isPrintMode: null as any,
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
    currentSlideNo: mocks.currentSlideNo,
    clicks: mocks.clicks,
    isPrintMode: mocks.isPrintMode,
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

function createMockClicksContext(currentRef: Ref<number>) {
  const registered = new Map<unknown, any>()
  const ctx = {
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
        }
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
      }
    },
    register: vi.fn((el: unknown, info: any) => {
      registered.set(el, info)
    }),
    unregister: vi.fn((el: unknown) => {
      registered.delete(el)
    }),
    registered,
  }
  return ctx as unknown as ClicksContext & { registered: Map<unknown, any> }
}

describe('@slidev/addon-anime', () => {
  const cleanups: Array<() => void> = []

  beforeEach(() => {
    mocks.currentPage = ref(1)
    mocks.currentSlideNo = mocks.currentPage
    mocks.clicks = ref(0)
    mocks.isPrintMode = ref(false)
    mocks.resolvedClickMap.clear()
  })

  afterEach(() => {
    while (cleanups.length)
      cleanups.pop()!()
    mocks.resolvedClickMap.clear()
  })

  async function mountVAnime(
    bindingValue: Record<string, any> | undefined,
    props: Record<string, any> = {},
    options: {
      page?: number
      renderContext?: RenderContext
      clicksContext?: ClicksContext | null
    } = {},
  ) {
    const { createVAnimeDirective } = await import('../client/directive')
    let registeredDir: any
    createVAnimeDirective().install({
      directive(_name: string, dir: any) {
        registeredDir = dir
      },
    } as any)

    const thisPage = ref(options.page ?? 1)
    const renderContext = ref<RenderContext>(options.renderContext ?? 'slide')
    const mockCtx = options.clicksContext === null
      ? undefined
      : (options.clicksContext ?? createMockClicksContext(mocks.clicks))
    const clicksCtxRef = mockCtx
      ? ref(mockCtx)
      : undefined

    const root = {} as RendererElement
    let targetEl: any
    const Comp = defineComponent({
      setup() {
        provide(injectionCurrentPage, thisPage)
        provide(injectionRenderContext, renderContext)
        if (clicksCtxRef)
          provide(injectionClicksContext, clicksCtxRef)

        return () => withDirectives(
          h('div', {
            ...props,
            ref: (el: any) => { targetEl = el },
          }),
          [
            [registeredDir, bindingValue],
          ],
        )
      },
    })

    testRenderer.render(h(Comp), root)
    cleanups.push(() => testRenderer.render(null, root))
    await nextTick()

    return {
      el: targetEl,
      clicksCtx: mockCtx as (ClicksContext & { registered: Map<unknown, any> }) | undefined,
      unmount: () => testRenderer.render(null, root),
    }
  }

  it('re-exports core animejs v4 utilities from package entrypoint', async () => {
    const mod = await import('../client/index')
    expect(typeof mod.animate).toBe('function')
    expect(typeof mod.createTimeline).toBe('function')
    expect(typeof mod.spring).toBe('function')
    expect(typeof mod.createSpring).toBe('function')
    expect(typeof mod.stagger).toBe('function')
    expect(typeof mod.splitText).toBe('function')
    expect(typeof mod.svg.createDrawable).toBe('function')
    expect(typeof mod.useAnime).toBe('function')
    expect(typeof mod.useAnimeTimeline).toBe('function')
    expect(typeof mod.createVAnimeDirective).toBe('function')
  })

  it('strips variant props before DOM patching and registers/unregisters click steps', async () => {
    const { el, clicksCtx, unmount } = await mountVAnime(undefined, {
      'id': 'box',
      'initial': { x: -80, opacity: 0 },
      'enter': { x: 0, opacity: 1, duration: 0 },
      'click-1': { y: 30, duration: 0 },
      'click-2-4': { x: 40, duration: 0 },
      'leave': { x: 80, opacity: 0, duration: 0 },
    }, { page: 1 })

    // Variant props should not leak onto element attributes
    expect(el.attrs.id).toBe('box')
    expect(el.attrs.initial).toBeUndefined()
    expect(el.attrs.enter).toBeUndefined()
    expect(el.attrs.leave).toBeUndefined()
    expect(el.attrs['click-1']).toBeUndefined()
    expect(el.attrs['click-2-4']).toBeUndefined()

    // Click steps are registered on clicksContext
    expect(clicksCtx?.register).toHaveBeenCalledTimes(2)
    expect(clicksCtx?.registered.size).toBe(2)

    // Unmount cleans up registered clicks
    unmount()
    await nextTick()
    expect(clicksCtx?.unregister).toHaveBeenCalledTimes(2)
    expect(clicksCtx?.registered.size).toBe(0)
  })

  it('jumps immediately to final frame for shorthand v-anime in print mode and overview', async () => {
    mocks.isPrintMode.value = true
    const { el } = await mountVAnime(
      {
        x: [-80, 0],
        opacity: [0, 1],
        duration: 600,
        delay: 400,
      },
      {},
      { page: 1 },
    )
    expect(el.x).toBe(0)
    expect(el.opacity).toBe(1)

    // Overview render context
    mocks.isPrintMode.value = false
    const overview = await mountVAnime(
      undefined,
      {
        'initial': { x: -80, opacity: 0 },
        'enter': { x: 0, opacity: 1, duration: 600 },
        'click-1': { y: 40, duration: 600 },
      },
      { page: 1, renderContext: 'overview' },
    )
    expect(overview.el.x).toBe(0)
    expect(overview.el.opacity).toBe(1)
    expect(overview.el.y).toBe(40)
  })

  it('transitions across initial, enter, clicks, backward clicks, and leave states', async () => {
    mocks.isPrintMode.value = true
    const { el } = await mountVAnime(undefined, {
      'initial': { x: -80, opacity: 0 },
      'enter': { x: 0, opacity: 1, duration: 500 },
      'click-1': { y: 30, duration: 500 },
      'click-2-3': { x: 40, duration: 500 },
      'leave': { x: 80, opacity: 0, duration: 500 },
    }, { page: 1 })

    expect(el.x).toBe(0)
    expect(el.opacity).toBe(1)
    expect(el.y).toBe(0)

    // Click 1 activates y: 30
    mocks.clicks.value = 1
    await nextTick()
    expect(el.x).toBe(0)
    expect(el.y).toBe(30)

    // Click 2 activates click-2-3 (x: 40) while keeping click-1 (y: 30)
    mocks.clicks.value = 2
    await nextTick()
    expect(el.x).toBe(40)
    expect(el.y).toBe(30)

    // Click 3 ends click-2-3 range -> x returns to enter value (0)
    mocks.clicks.value = 3
    await nextTick()
    expect(el.x).toBe(0)
    expect(el.y).toBe(30)

    // Back to click 0 -> y returns to baseline (0)
    mocks.clicks.value = 0
    await nextTick()
    expect(el.x).toBe(0)
    expect(el.y).toBe(0)
  })

  it('respects v-click visibilityState on the same element', async () => {
    mocks.isPrintMode.value = true
    const visibilityState = ref<'before' | 'shown' | 'after'>('before')

    const { el } = await mountVAnime(undefined, {
      initial: { x: -50, opacity: 0 },
      enter: { x: 0, opacity: 1, duration: 300 },
      leave: { x: 50, opacity: 0, duration: 300 },
    }, { page: 1 })

    mocks.resolvedClickMap.set(el, { visibilityState } as any)
    // Trigger re-evaluation
    mocks.clicks.value = 1
    await nextTick()
    expect(el.x).toBe(-50)
    expect(el.opacity).toBe(0)

    visibilityState.value = 'shown'
    mocks.clicks.value = 2
    await nextTick()
    expect(el.x).toBe(0)
    expect(el.opacity).toBe(1)

    visibilityState.value = 'after'
    mocks.clicks.value = 4
    await nextTick()
    expect(el.x).toBe(50)
    expect(el.opacity).toBe(0)
  })

  function mountWithSlideContext(
    setupChild: () => void,
    clicksCtx: ClicksContext = createMockClicksContext(mocks.clicks),
  ) {
    const root = {} as RendererElement
    const Child = defineComponent({
      setup() {
        setupChild()
        return () => h('div')
      },
    })
    const Provider = defineComponent({
      setup() {
        provide(injectionCurrentPage, ref(1))
        provide(injectionRenderContext, ref<RenderContext>('slide'))
        provide(injectionClicksContext, ref(clicksCtx))
        return () => h(Child)
      },
    })
    testRenderer.render(h(Provider), root)
    cleanups.push(() => testRenderer.render(null, root))
    return {
      unmount: () => testRenderer.render(null, root),
    }
  }

  it('useAnime jumps to final state in print mode and reverts on unmount', async () => {
    const { useAnime } = await import('../client/composables')
    mocks.isPrintMode.value = true

    const target = { x: -100, opacity: 0 }
    let api: ReturnType<typeof useAnime> | undefined

    const { unmount } = mountWithSlideContext(() => {
      api = useAnime(target, {
        x: [-100, 0],
        opacity: [0, 1],
        duration: 500,
      })
    })
    await nextTick()

    expect(target.x).toBe(0)
    expect(target.opacity).toBe(1)
    expect(api?.animation.value).not.toBeNull()

    // Unmount reverts animation
    unmount()
    await nextTick()
    expect(api?.animation.value).toBeNull()
  })

  it('useAnime resets when leaving slide and restarts on re-enter', async () => {
    const { useAnime } = await import('../client/composables')
    const target = { x: 0 }
    let api: ReturnType<typeof useAnime> | undefined

    mountWithSlideContext(() => {
      api = useAnime(target, {
        x: [0, 100],
        duration: 500,
      })
    })
    await nextTick()

    expect(api?.animation.value).not.toBeNull()
    api!.seek(250)
    expect(target.x).toBeGreaterThan(0)

    // Leave slide 1 -> resets to 0
    mocks.currentPage.value = 2
    await nextTick()
    expect(api!.animation.value!.paused).toBe(true)
    expect(api!.animation.value!.currentTime).toBe(0)
  })

  it('useAnimeTimeline syncs click labels, registers clicks, seeks in print mode, and cleans up on unmount', async () => {
    const { useAnimeTimeline } = await import('../client/composables')
    mocks.isPrintMode.value = true
    mocks.clicks.value = 1

    const target = { x: 0, scale: 1 }
    const mockCtx = createMockClicksContext(mocks.clicks)
    let api: ReturnType<typeof useAnimeTimeline> | undefined

    const { unmount } = mountWithSlideContext(() => {
      api = useAnimeTimeline((tl) => {
        tl.add(target, { x: 100, duration: 200 })
          .label('step1')
          .add(target, { scale: 2, duration: 200 })
          .label('step2')
      }, {
        clicks: { 1: 'step1', 2: 'step2' },
      })
    }, mockCtx)
    await nextTick()

    // Registers max click step (2) with clicksContext
    expect(mockCtx.register).toHaveBeenCalledTimes(1)
    // Print mode with clicks = 1 seeks directly to step1
    expect(target.x).toBe(100)
    expect(target.scale).toBe(1)

    // Updating clicksContext.current (as PrintSlideClick does post-mount) re-seeks to step2
    mocks.clicks.value = 2
    await nextTick()
    expect(target.x).toBe(100)
    expect(target.scale).toBe(2)

    // Unmount unregisters clicks and reverts timeline
    unmount()
    await nextTick()
    expect(mockCtx.unregister).toHaveBeenCalledTimes(1)
    expect(api?.timeline.value).toBeNull()
  })
})
