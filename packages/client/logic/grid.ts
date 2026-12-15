import type { SlideRoute } from '@slidev/types'

export function hasSlideGrid(slides: SlideRoute[]) {
  return slides.some(s => (s.meta.slide?.gridRow ?? 0) > 0)
}

export function formatGridCoord(col = 0, row = 0) {
  return `${col + 1}.${row + 1}`
}

/** Group slides into 2D grid columns ordered by column index. */
export function getGridColumns(slides: SlideRoute[]): SlideRoute[][] {
  const columns = new Map<number, SlideRoute[]>()
  for (const slide of slides) {
    const col = slide.meta.slide?.gridCol ?? 0
    let group = columns.get(col)
    if (!group) {
      group = []
      columns.set(col, group)
    }
    group.push(slide)
  }
  return [
    ...columns.keys(),
  ]
    .sort((a, b) => a - b)
    .map(col => columns.get(col)!)
}

/** Horizontal navigation starts at the top of the adjacent column. */
export function getGridTarget(slides: SlideRoute[], currentNo: number, colDelta: number, rowDelta: number) {
  const current = slides.find(s => s.no === currentNo)?.meta.slide
  if (!current)
    return
  const col = (current.gridCol ?? 0) + colDelta
  const row = colDelta
    ? 0
    : (current.gridRow ?? 0) + rowDelta
  return slides.find(s => s.meta.slide?.gridCol === col && s.meta.slide?.gridRow === row)
}
