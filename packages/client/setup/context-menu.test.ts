import { expect, it, vi } from 'vitest'
import { ref } from 'vue'
import setupContextMenu from './context-menu'

vi.mock('#slidev/setups/context-menu', () => ({ default: [] }))
vi.mock('../state', () => ({
  fullscreen: {
    isFullscreen: ref(false),
    toggle: vi.fn(),
  },
  showEditor: ref(false),
  toggleOverview: vi.fn(),
}))

const currentPage = ref(2)

vi.mock('../composables/useNav', () => ({
  useNav: () => ({
    slides: ref([
      { no: 1 },
      { no: 2 },
      { no: 3 },
    ]),
    total: ref(2),
    currentPage,
    hasNext: ref(true),
    hasPrev: ref(true),
    isPresenter: ref(false),
    isEmbedded: ref(false),
    isPresenterAvailable: ref(false),
  }),
}))

it('keeps "Next Slide" enabled until the last slide, counted in the total or not', () => {
  vi.stubGlobal('__DEV__', false)
  vi.stubGlobal('__SLIDEV_FEATURE_PRESENTER__', false)

  const items = setupContextMenu()
  const nextSlide = () => items.value.find(i => typeof i === 'object' && i.label === 'Next Slide')
  expect(nextSlide()).toMatchObject({ disabled: false })

  currentPage.value = 3
  expect(nextSlide()).toMatchObject({ disabled: true })
})
