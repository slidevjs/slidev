import type { Ref } from 'vue'
import { reactive, ref } from 'vue'

export type DrawingsState = Record<number, string | undefined>

export interface DrawingsProvider {
  state: DrawingsState
  onUpdate: (patch: Partial<DrawingsState>) => void
  useDrawings: () => any
}

export const isDrawing: Ref<boolean> = ref(false)

const fallbackState = reactive<DrawingsState>({})
let provider: DrawingsProvider | undefined

export function registerDrawingsProvider(next: DrawingsProvider) {
  provider = next
}

export function getDrawingsProvider(): DrawingsProvider | undefined {
  return provider
}

export const drawingState: DrawingsState = new Proxy(fallbackState, {
  get(_, prop) {
    return Reflect.get(provider?.state ?? fallbackState, prop)
  },
  set(_, prop, value) {
    return Reflect.set(provider?.state ?? fallbackState, prop, value)
  },
  deleteProperty(_, prop) {
    return Reflect.deleteProperty(provider?.state ?? fallbackState, prop)
  },
  ownKeys() {
    return Reflect.ownKeys(provider?.state ?? fallbackState)
  },
  has(_, prop) {
    return Reflect.has(provider?.state ?? fallbackState, prop)
  },
  getOwnPropertyDescriptor(_, prop) {
    return Reflect.getOwnPropertyDescriptor(provider?.state ?? fallbackState, prop)
  },
})

export function onDrawingUpdate(patch: Partial<DrawingsState>) {
  provider?.onUpdate(patch)
}
