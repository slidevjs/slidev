import type { SlideRoute } from '@slidev/types'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CLICKS_MAX } from '../constants'
import { currentOverviewPage, downOverviewPage, getOverviewExportClicks, nextOverviewPage, overviewRowCount, prevOverviewPage, upOverviewPage } from './overview'
import { slides } from './slides'

vi.mock('./slides', async () => {
  const { ref } = await import('vue')
  return {
    slides: ref([]),
  }
})

function setSlides(positions: [number, number][]) {
  slides.value = positions.map(([gridCol, gridRow], idx) => ({
    no: idx + 1,
    meta: {
      slide: { gridCol, gridRow },
    },
  } as SlideRoute))
}

beforeEach(() => {
  currentOverviewPage.value = 1
  overviewRowCount.value = 2
})

it('keeps original slide numbers and selects the last exported click for each thumbnail', () => {
  const options = [
    undefined,
    false,
    { clicks: [] },
    { clicks: false },
    {
      clicks: [0],
    },
    { clicks: '1-4,2' },
    { clicks: '2-' },
  ]
  const routes = options.map((option, index) => ({
    no: index + 1,
    meta: {
      slide: {
        frontmatter: { export: option },
      },
    },
  } as unknown as SlideRoute))

  expect(Array.from(getOverviewExportClicks(routes), ([route, click]) => [route.no, click])).toEqual([
    [1, CLICKS_MAX],
    [4, CLICKS_MAX],
    [5, 0],
    [6, 4],
    [7, CLICKS_MAX],
  ])
})

describe('overview navigation', () => {
  it('follows columns and rows in a nested deck, stopping at grid boundaries', () => {
    setSlides([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [2, 0],
    ])
    downOverviewPage()
    expect(currentOverviewPage.value).toBe(2)
    downOverviewPage()
    downOverviewPage()
    expect(currentOverviewPage.value).toBe(3)
    nextOverviewPage()
    expect(currentOverviewPage.value).toBe(4)
    downOverviewPage()
    expect(currentOverviewPage.value).toBe(5)
    upOverviewPage()
    upOverviewPage()
    expect(currentOverviewPage.value).toBe(4)
    nextOverviewPage()
    nextOverviewPage()
    downOverviewPage()
    expect(currentOverviewPage.value).toBe(6)
    prevOverviewPage()
    expect(currentOverviewPage.value).toBe(4)
    prevOverviewPage()
    prevOverviewPage()
    expect(currentOverviewPage.value).toBe(1)
  })

  it('preserves wrapped navigation for linear decks', () => {
    setSlides([
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
    ])
    nextOverviewPage()
    expect(currentOverviewPage.value).toBe(2)
    downOverviewPage()
    expect(currentOverviewPage.value).toBe(4)
    downOverviewPage()
    expect(currentOverviewPage.value).toBe(5)
    upOverviewPage()
    expect(currentOverviewPage.value).toBe(3)
    prevOverviewPage()
    expect(currentOverviewPage.value).toBe(2)
    upOverviewPage()
    expect(currentOverviewPage.value).toBe(1)
  })
})
