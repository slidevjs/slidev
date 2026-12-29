import type { SlidevMarkdown, SourceSlideInfo } from '@slidev/types'

export interface SlideDeletionLines {
  startLine: number
  endLine: number
}

export function getSlideDeletionLines(slides: SourceSlideInfo[], index: number): SlideDeletionLines | undefined {
  if (index <= 0 || index >= slides.length)
    return undefined
  const previous = slides[index - 1]
  const slide = slides[index]
  // `previous.end` is the separator line, which is also the frontmatter opener when the slide has one.
  return {
    startLine: previous.end,
    endLine: slide.end,
  }
}

/**
 * Only ordinary slides of the entry file, so that the headmatter, imported files and nested groups stay intact.
 */
export function canDeleteSlide(entry: SlidevMarkdown, slide: SourceSlideInfo) {
  return slide.filepath === entry.filepath
    && slide.index > 0
    && !slide.imports
    && !slide.frontmatter.src
    && !slide.frontmatter.nested
    && !entry.slides[slide.index + 1]?.frontmatter.nested
}

export function hasSameSlides(a: SlidevMarkdown, b: SlidevMarkdown) {
  return a.slides.length === b.slides.length
    && a.slides.every((slide, index) => slide.raw === b.slides[index].raw)
}
