import type { SlideInfo } from '@slidev/types'
import type { Page } from 'playwright-chromium'
import type { EditableExportResult } from './index'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import JSZip from 'jszip'
import { join } from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportPptxEditable, reportEditableExport } from './index'

const RESULT: EditableExportResult = {
  slideCount: 1,
  fallbackSlides: [],
  fontsNamed: [],
  imagesDropped: 0,
  isolationMissed: 0,
  rastersFailed: 0,
  unparsedColors: [],
  unplaceablePseudos: [],
  generatedContentPictures: 0,
  output: 'slides.pptx',
}

describe('reportEditableExport', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says how many generated-content decorations became pictures', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    reportEditableExport({ ...RESULT, generatedContentPictures: 2 })
    expect(warn.mock.calls.flat().join('\n')).toContain('2 CSS decoration(s) with generated content')
  })

  it('says nothing about them when none did', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    reportEditableExport(RESULT)
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('exportPptxEditable metadata', () => {
  const tempRoots: string[] = []

  afterEach(async () => {
    await Promise.all(tempRoots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })))
  })

  async function exportCoreXml(title: unknown, frontmatter: Record<string, unknown>) {
    const dir = await fs.mkdtemp(join(tmpdir(), 'slidev-pptx-editable-meta-'))
    tempRoots.push(dir)
    const page = {
      addStyleTag: async () => {},
      evaluate: async (_fn: unknown, arg?: unknown) => arg
        ? {
            slides: [
              {
                no: 1,
                clickIndex: 0,
                containerId: '001-01',
                size: { w: 980, h: 552 },
                nodes: [],
              },
            ],
            styles: [],
            fontResolution: {},
            unplaceablePseudos: [],
          }
        : undefined,
    } as unknown as Page

    const result = await exportPptxEditable({
      page,
      slides: [
        { index: 0, title, frontmatter } as unknown as SlideInfo,
      ],
      width: 980,
      height: 552,
      pages: [1],
      go: async () => {},
    }, join(dir, 'deck.pptx'))

    const zip = await JSZip.loadAsync(await fs.readFile(result.output))
    return await zip.file('docProps/core.xml')!.async('string')
  }

  it('omits subject when info is true and coerces non-string title/author', async () => {
    const withoutInfo = await exportCoreXml(2026, { author: 42 })
    const withBoolInfo = await exportCoreXml(2026, { info: true, author: 42 })
    expect(withBoolInfo).toContain('<dc:title>2026</dc:title>')
    expect(withBoolInfo).toContain('<dc:creator>42</dc:creator>')
    expect(withBoolInfo).not.toContain('<dc:subject>true</dc:subject>')
    expect(withBoolInfo.match(/<dc:subject>.*?<\/dc:subject>/)?.[0])
      .toBe(withoutInfo.match(/<dc:subject>.*?<\/dc:subject>/)?.[0])
  })

  it('writes string info as subject', async () => {
    const xml = await exportCoreXml('Slidev Talk', { info: 'Deck summary', author: 'Alice' })
    expect(xml).toContain('<dc:title>Slidev Talk</dc:title>')
    expect(xml).toContain('<dc:creator>Alice</dc:creator>')
    expect(xml).toContain('<dc:subject>Deck summary</dc:subject>')
  })
})
