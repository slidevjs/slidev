import type { App, CSSProperties } from 'vue'
import type { DragElementState } from '../composables/useDragElements'
import { watch } from 'vue'
import { useDragElement } from '../composables/useDragElements'

function applyContainerStyle(el: HTMLElement | SVGElement, style: CSSProperties) {
  for (const [key, value] of Object.entries(style)) {
    if (value)
      Reflect.set(el.style, key, value)
  }
}

export function createVDragDirective() {
  return {
    install(app: App) {
      app.directive<(HTMLElement | SVGElement) & { draggingState: DragElementState }>('drag', {
        // @ts-expect-error extra prop
        name: 'v-drag',

        created(el, binding, vnode) {
          const state = useDragElement(binding, binding.value, vnode.props?.markdownSource)
          if (vnode.props) {
            vnode.props = { ...vnode.props }
            delete vnode.props.markdownSource
          }
          state.container.value = el
          el.draggingState = state
          el.dataset.dragId = state.dragId
          el.addEventListener('dblclick', state.startDragging)
        },
        beforeMount(el) {
          const state = el.draggingState
          state.watchStopHandles.push(
            watch(state.containerStyle, style => applyContainerStyle(el, style), { immediate: true }),
          )
        },
        updated(el) {
          applyContainerStyle(el, el.draggingState.containerStyle.value)
        },
        mounted(el) {
          el.draggingState.mounted()
        },
        unmounted(el) {
          const state = el.draggingState
          state.unmounted()
          el.removeEventListener('dblclick', state.startDragging)
          state.watchStopHandles.forEach(fn => fn())
        },
      })
    },
  }
}
