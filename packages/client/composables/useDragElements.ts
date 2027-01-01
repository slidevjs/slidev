import type { SlidePatch } from '@slidev/types'
import type { CSSProperties, DirectiveBinding, InjectionKey, WatchStopHandle } from 'vue'
import { debounce, ensureSuffix } from '@antfu/utils'
import { injectLocal, onClickOutside, useWindowFocus } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { injectionCurrentPage, injectionFrontmatter, injectionRenderContext, injectionSlideElement, injectionSlideScale, injectionSlideZoom } from '../constants'
import { makeId } from '../logic/utils'
import { activeDragElement } from '../state'
import { directiveInject } from '../utils'
import { useNav } from './useNav'
import { useSlideBounds } from './useSlideBounds'
import { useDynamicSlideInfo } from './useSlideInfo'

const RE_NEWLINE = /\r?\n/g
const RE_POS_ATTR = /pos=".*?"/

type DragContainer = HTMLElement | SVGElement

/**
 * The effective `zoom` of the element itself (e.g. from a UnoCSS class).
 * CSS zoom scales the element's box, which would otherwise offset the drag box.
 */
function getElementZoom(style: CSSStyleDeclaration): number {
  const raw = style.getPropertyValue('zoom')
  const zoom = Number.parseFloat(raw) / (raw.endsWith('%')
    ? 100
    : 1)
  if (!Number.isFinite(zoom) || zoom <= 0)
    return 1
  return zoom
}

function getLayoutSize(el: DragContainer, style: CSSStyleDeclaration) {
  if ('offsetWidth' in el)
    return { width: el.offsetWidth, height: el.offsetHeight }

  if (!el.getClientRects().length)
    return { width: 0, height: 0 }

  if (!(el instanceof SVGSVGElement) || el.ownerSVGElement) {
    return el instanceof SVGGraphicsElement
      ? el.getBBox()
      : { width: 0, height: 0 }
  }

  // An outer SVG's CSS viewport can be larger than the shapes inside it.
  const pixels = (value: string) => Number.parseFloat(value) || 0
  const width = pixels(style.width)
  const height = pixels(style.height)
  if (style.boxSizing === 'border-box')
    return { width, height }

  return {
    width: width + pixels(style.paddingLeft) + pixels(style.paddingRight) + pixels(style.borderLeftWidth) + pixels(style.borderRightWidth),
    height: height + pixels(style.paddingTop) + pixels(style.paddingBottom) + pixels(style.borderTopWidth) + pixels(style.borderBottomWidth),
  }
}

export type DragElementDataSource = 'frontmatter' | 'prop' | 'directive'
/**
 * Markdown source position, injected by markdown-it plugin
 */
export type DragElementMarkdownSource = [startLine: number, endLine: number, index: number]

export type DragElementsUpdater = (id: string, posStr: string, type: DragElementDataSource, markdownSource?: DragElementMarkdownSource) => void

const map: Record<number, DragElementsUpdater> = {}

export function useDragElementsUpdater(no: number) {
  if (!(__DEV__ && __SLIDEV_FEATURE_EDITOR__))
    return () => {}

  if (map[no])
    return map[no]

  const { info, update } = useDynamicSlideInfo(no)

  let newPatch: SlidePatch | null = null
  async function save() {
    if (newPatch) {
      const patch = newPatch
      newPatch = null
      await update({
        ...patch,
        skipHmr: true,
      })
    }
  }
  const debouncedSave = debounce(500, save)

  return map[no] = (id, posStr, type, markdownSource) => {
    if (!info.value)
      return

    if (type === 'frontmatter') {
      const frontmatter = info.value.frontmatter
      frontmatter.dragPos ||= {}
      if (frontmatter.dragPos[id] === posStr)
        return
      frontmatter.dragPos[id] = posStr
      newPatch = {
        frontmatter: {
          dragPos: frontmatter.dragPos,
        },
      }
    }
    else {
      if (!markdownSource)
        throw new Error(`[Slidev] VDrag Element ${id} is missing markdown source`)

      const [startLine, endLine, idx] = markdownSource
      const lines = info.value.content.split(RE_NEWLINE)

      let section = lines.slice(startLine, endLine).join('\n')
      let replaced = false

      section = type === 'prop'
      // eslint-disable-next-line regexp/no-super-linear-backtracking
        ? section.replace(/<(v-?drag-?\w*)(.*?)(\/)?>/gi, (full, tag, attrs, selfClose = '', index) => {
            if (index === idx) {
              replaced = true
              const posMatch = attrs.match(RE_POS_ATTR)
              if (!posMatch)
                return `<${tag}${ensureSuffix(' ', attrs)}pos="${posStr}"${selfClose}>`
              const start = posMatch.index
              const end = start + posMatch[0].length
              return `<${tag}${attrs.slice(0, start)}pos="${posStr}"${attrs.slice(end)}${selfClose}>`
            }
            return full
          })
        : section.replace(/(?<![</\w])v-drag(?:=".*?")?/gi, (full, index) => {
            if (index === idx) {
              replaced = true
              return `v-drag="${posStr}"`
            }
            return full
          })

      if (!replaced)
        throw new Error(`[Slidev] VDrag Element ${id} is not found in the markdown source`)

      lines.splice(
        startLine,
        endLine - startLine,
        section,
      )

      const newContent = lines.join('\n')
      if (info.value.content === newContent)
        return
      newPatch = {
        content: newContent,
      }
      info.value = {
        ...info.value,
        content: newContent,
      }
    }
    debouncedSave()
  }
}

export function useDragElement(directive: DirectiveBinding | null, posRaw?: string | number | number[], markdownSource?: DragElementMarkdownSource, isArrow = false) {
  function inject<T>(key: InjectionKey<T> | string): T | undefined {
    return directive
      ? directiveInject(directive, key)
      : injectLocal(key)
  }

  const renderContext = inject(injectionRenderContext)!
  const frontmatter = inject(injectionFrontmatter) ?? {}
  const page = inject(injectionCurrentPage)!
  const updater = computed(() => useDragElementsUpdater(page.value))
  const scale = inject(injectionSlideScale) ?? ref(1)
  const zoom = inject(injectionSlideZoom) ?? ref(1)
  const { left: slideLeft, top: slideTop, stop: stopWatchBounds } = useSlideBounds(inject(injectionSlideElement) ?? ref())
  const { isPrintMode } = useNav()
  const enabled = ['slide', 'presenter'].includes(renderContext.value) && !isPrintMode.value

  let dataSource: DragElementDataSource = directive ? 'directive' : 'prop'
  let dragId: string = makeId()
  let pos: number[] | undefined
  if (Array.isArray(posRaw)) {
    pos = posRaw
  }
  else if (typeof posRaw === 'string' && posRaw.includes(',')) {
    pos = posRaw.split(',').map(Number)
  }
  else if (posRaw != null) {
    dataSource = 'frontmatter'
    dragId = `${posRaw}`
    posRaw = frontmatter?.dragPos?.[dragId]
    pos = (posRaw as string)?.split(',').map(Number)
  }

  if (dataSource !== 'frontmatter' && !markdownSource)
    throw new Error('[Slidev] Can not identify the source position of the v-drag element, please provide an explicit `id` prop.')

  const watchStopHandles: WatchStopHandle[] = [stopWatchBounds]

  const autoHeight = !isArrow && posRaw != null && !Number.isFinite(pos?.[3])
  pos ??= [Number.NaN, Number.NaN, 0]
  const configuredWidth = ref(pos[2])
  const autoWidth = computed(() => !isArrow && Number.isNaN(configuredWidth.value))
  const actualWidth = ref(0)
  const configuredX0 = ref(autoWidth.value
    ? pos[0]
    : pos[0] + pos[2] / 2)
  const width = computed({
    get: () => autoWidth.value ? actualWidth.value : configuredWidth.value,
    set: (value) => {
      // A manual resize switches to fixed width, which stores the center.
      if (autoWidth.value)
        configuredX0.value += actualWidth.value / 2
      configuredWidth.value = value
    },
  })
  const x0 = computed({
    get: () => configuredX0.value + (autoWidth.value
      ? actualWidth.value / 2
      : 0),
    set: value => configuredX0.value = value - (autoWidth.value
      ? actualWidth.value / 2
      : 0),
  })

  const rotate = ref(isArrow
    ? 0
    : (pos[4] ?? 0))
  const container = ref<DragContainer>()
  const elementZoom = ref(1)
  const actualHeight = ref(0)
  let resizeObserver: ResizeObserver | undefined
  function updateSize() {
    const el = container.value
    if (!el)
      return
    const style = getComputedStyle(el)
    elementZoom.value = getElementZoom(style)
    if (!autoWidth.value && !autoHeight)
      return
    // The layout box excludes rotation and the slide's transforms.
    const size = getLayoutSize(el, style)
    if (autoWidth.value)
      actualWidth.value = size.width * elementZoom.value
    if (autoHeight)
      actualHeight.value = size.height * elementZoom.value
  }
  watchStopHandles.push(watch(configuredWidth, updateSize, { flush: 'post' }))

  const configuredHeight = ref(pos[3] ?? 0)
  const height = autoHeight
    ? computed({
        get: () => actualHeight.value,
        set: () => {},
      })
    : configuredHeight
  const configuredY0 = autoHeight
    ? ref(pos[1])
    : ref(pos[1] + pos[3] / 2)
  const y0 = autoHeight
    ? computed({
        get: () => configuredY0.value + height.value / 2,
        set: v => configuredY0.value = v - height.value / 2,
      })
    : configuredY0
  const left = computed(() => autoWidth.value
    ? configuredX0.value
    : x0.value - width.value / 2)
  const top = computed(() => autoHeight
    ? configuredY0.value
    : y0.value - height.value / 2)

  const containerStyle = computed(() => {
    // x0/y0/width/height are in slide coordinates, while a `zoom` on the
    // element scales its box in the slide coordinate space as well
    const zoomScale = elementZoom.value
    return Number.isFinite(configuredX0.value)
      ? {
        position: 'absolute',
        zIndex: 100,
        left: `${left.value / zoomScale}px`,
        top: `${top.value / zoomScale}px`,
        width: autoWidth.value
          ? undefined
          : `${width.value / zoomScale}px`,
        height: autoHeight
          ? undefined
          : `${height.value / zoomScale}px`,
        transformOrigin: 'center center',
        transform: `rotate(${rotate.value}deg)`,
      } satisfies CSSProperties
      : {
        position: 'absolute',
        zIndex: 100,
      } satisfies CSSProperties
  })

  watchStopHandles.push(
    watch(
      [
        left,
        top,
        configuredWidth,
        configuredHeight,
        rotate,
      ],
      ([x, y, w, h, r]) => {
        const automaticSize = dataSource === 'directive'
          ? 'NaN'
          : '_'
        const position = [
          Math.round(x),
          Math.round(y),
          autoWidth.value
            ? automaticSize
            : Math.round(w),
          autoHeight
            ? automaticSize
            : Math.round(h),
        ]
        if (Math.round(r) !== 0)
          position.push(Math.round(r))

        const posStr = position.join()
        updater.value(dragId, dataSource === 'directive'
          ? `[${posStr}]`
          : posStr, dataSource, markdownSource)
      },
    ),
  )

  const state = {
    dragId,
    dataSource,
    markdownSource,
    isArrow,
    zoom,
    autoHeight,
    x0,
    y0,
    width,
    height,
    rotate,
    container,
    containerStyle,
    watchStopHandles,
    dragging: computed((): boolean => activeDragElement.value === state),
    mounted() {
      const el = container.value
      if (!el)
        return
      if (!enabled) {
        elementZoom.value = getElementZoom(getComputedStyle(el))
        return
      }
      updateSize()
      if (autoWidth.value || autoHeight) {
        resizeObserver = new ResizeObserver(updateSize)
        resizeObserver.observe(el, { box: 'border-box' })
      }
      if (!posRaw) {
        setTimeout(() => {
          if (!el.isConnected)
            return
          updateSize()
          const rect = el.getBoundingClientRect()
          x0.value = ((rect.left + rect.width / 2) / zoom.value - slideLeft.value) / scale.value
          y0.value = (rect.top / zoom.value - slideTop.value) / scale.value
          width.value = rect.width / zoom.value / scale.value
          height.value = rect.height / zoom.value / scale.value
        }, 100)
      }
    },
    unmounted() {
      resizeObserver?.disconnect()
      state.stopDragging()
    },
    startDragging(): void {
      // Positions are only saved by the dev editor; elsewhere (static builds)
      // a stray double-click or double-tap would move an element on screen.
      if (!enabled || !(__DEV__ && __SLIDEV_FEATURE_EDITOR__))
        return
      updateSize()
      activeDragElement.value = state
    },
    stopDragging(): void {
      if (!enabled)
        return
      if (activeDragElement.value === state)
        activeDragElement.value = null
    },
  }

  watchStopHandles.push(
    onClickOutside(container, (ev) => {
      const container = document.querySelector('#drag-control-container')
      if (container && ev.target && container.contains(ev.target as HTMLElement))
        return
      state.stopDragging()
    }),
    watch(useWindowFocus(), (focused) => {
      if (!focused)
        state.stopDragging()
    }),
  )

  return state
}

export type DragElementState = ReturnType<typeof useDragElement>
