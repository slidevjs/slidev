import type { SlidevMarkdown, SourceSlideInfo } from '@slidev/types'

/**
 * Moves `slides` right after the target slide, and returns the Markdown files that change.
 */
export function moveSlides(
  markdownFiles: Record<string, SlidevMarkdown>,
  slides: SourceSlideInfo[],
  targetMarkdown: SlidevMarkdown,
  targetIndex: number,
) {
  const oldSlides = targetMarkdown.slides.map(s => slides.includes(s)
    ? null
    : s)
  const before = oldSlides.slice(0, targetIndex + 1).filter(Boolean) as SourceSlideInfo[]
  const after = oldSlides.slice(targetIndex + 1).filter(Boolean) as SourceSlideInfo[]
  const changed: SlidevMarkdown[] = [
    {
      ...targetMarkdown,
      slides: [
        ...before,
        ...slides,
        ...after,
      ],
    },
  ]
  for (const markdown of Object.values(markdownFiles)) {
    if (markdown === targetMarkdown)
      continue
    const newSlides = markdown.slides.filter(s => !slides.includes(s))
    if (newSlides.length !== markdown.slides.length)
      changed.push({ ...markdown, slides: newSlides })
  }
  return {
    changed,
    newIndex: before.length,
  }
}
