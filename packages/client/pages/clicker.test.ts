import { expect, it, vi } from 'vitest'
import { createSSRApp, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import Clicker from './clicker.vue'

vi.mock('@unhead/vue', () => ({
  useHead: vi.fn(),
}))
vi.mock('../env', () => ({ configs: {}, slidesTitle: 'Test' }))
vi.mock('../internals/NoteDisplay.vue', () => ({ default: {} }))
vi.mock('../state/shared', () => ({
  patch: vi.fn(),
  sharedState: { page: 2, clicks: 0 },
}))
vi.mock('../composables/useWakeLock', () => ({
  useWakeLock: vi.fn(),
}))
vi.mock('../composables/useTimer', () => ({
  useTimer: () => ({
    status: ref('stopped'),
    timer: ref({}),
    toggle: vi.fn(),
  }),
}))
vi.mock('../composables/useNav', () => ({
  useNav: () => ({
    slides: ref([1, 2, 3].map(no => ({
      no,
      meta: {
        slide: { title: `Slide ${no}`, frontmatter: {} },
      },
    }))),
    total: ref(1),
  }),
}))

it('reaches slides excluded from the total', async () => {
  vi.stubGlobal('location', { origin: '' })
  vi.stubGlobal('__SLIDEV_FEATURE_WAKE_LOCK__', false)

  const html = await renderToString(createSSRApp(Clicker))
  expect(html).toContain('2/1')
  expect(html).not.toMatch(/<button[^>]* disabled/)
})
