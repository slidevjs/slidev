import type { ResolvedSlidevOptions, SlideInfo } from '@slidev/types'
import type { ExportPngFrame } from './index'
import { Buffer } from 'node:buffer'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { PDFDocument } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'

// 1x1 transparent PNG bytes so pptxgenjs and fs.writeFile receive valid image payloads
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const state = {
  visitedUrls: [] as string[],
  printContainerIds: [] as string[],
  clicksTotalBySlide: {} as Record<number, number>,
  readAttributes: [] as string[],
  pptxAddedSlides: 0,
  pptxAddedNotes: [] as string[],
  pptxMetadata: {} as Record<string, unknown>,
  outlineReceived: '' as string,
  pdfCalls: [] as { path?: string, tagged?: boolean }[],
}

async function createMinimalPdfBytes(pageCount = 1) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pageCount; i++)
    doc.addPage([200, 100])
  return Buffer.from(await doc.save())
}

vi.mock('mlly', () => ({
  resolve: async () => {
    throw new Error('force fallback to workspace playwright-chromium')
  },
}))

vi.mock('resolve-global', () => ({
  resolveGlobal: () => {
    throw new Error('force fallback to workspace playwright-chromium')
  },
}))

vi.mock('@lillallol/outline-pdf', () => ({
  outlinePdfFactory: () => async ({ outline, pdf }: { outline: string, pdf: PDFDocument }) => {
    state.outlineReceived = outline
    return pdf
  },
}))

vi.mock('pptxgenjs', () => ({
  default: class MockPptxGenJS {
    title?: unknown
    author?: unknown
    subject?: unknown
    defineLayout() {}
    addSlide() {
      state.pptxAddedSlides++
      return {
        background: undefined,
        addNotes(note: string) {
          state.pptxAddedNotes.push(note)
        },
      }
    }

    async write() {
      state.pptxMetadata = {
        title: this.title,
        author: this.author,
        subject: this.subject,
      }
      return Buffer.from('mock-pptx')
    }
  },
}))

vi.mock('playwright-chromium', () => {
  function makeLocator(selector: string) {
    return {
      waitFor: async () => {},
      count: async () => {
        if (selector === '.print-slide-container')
          return state.printContainerIds.length
        return 0
      },
      nth: (index: number) => ({
        waitFor: async () => {},
        getAttribute: async (attr: string) => {
          if (selector === '.print-slide-container' && attr === 'id')
            return state.printContainerIds[index]
          return null
        },
        screenshot: async () => TINY_PNG,
        evaluate: async () => {},
      }),
      evaluateAll: async (fn: (els: { id: string }[]) => any) => {
        if (selector === '.print-slide-container')
          return fn(state.printContainerIds.map(id => ({ id })))
        return []
      },
      getAttribute: async (attr: string) => {
        state.readAttributes.push(attr)
        const match = selector.match(/data-slidev-no="(\d+)"/)
        const total = state.clicksTotalBySlide[Number(match?.[1])] ?? 0
        if (match && attr === 'data-slidev-clicks-total')
          return String(total)
        if (match && attr === 'data-slidev-clicks') {
          // `print=true` shows the final state, otherwise the slide is at the `clicks` query
          const query = new URL(state.visitedUrls.at(-1)!).searchParams
          return String(query.get('print') === 'true'
            ? total
            : Math.min(Number(query.get('clicks') ?? 0), total))
        }
        return null
      },
      locator: (sub: string) => makeLocator(sub),
    }
  }

  return {
    chromium: {
      launch: async () => ({
        newContext: async () => ({
          newPage: async () => ({
            goto: async (url: string) => {
              state.visitedUrls.push(url)
            },
            waitForLoadState: async () => {},
            emulateMedia: async () => {},
            waitForTimeout: async () => {},
            frames: () => [],
            locator: (selector: string) => makeLocator(selector),
            pdf: async (opts?: { path?: string, tagged?: boolean }) => {
              state.pdfCalls.push(opts ?? {})
              const bytes = await createMinimalPdfBytes(Math.max(1, state.printContainerIds.length || 1))
              if (opts?.path)
                await fs.writeFile(opts.path, bytes)
              return bytes
            },
            screenshot: async () => TINY_PNG,
          }),
        }),
        close: async () => {},
      }),
    },
  }
})

const { exportNotes, exportSlides, getExportOptions } = await import('./index')

const tempRoots: string[] = []

afterEach(async () => {
  state.visitedUrls = []
  state.printContainerIds = []
  state.clicksTotalBySlide = {}
  state.readAttributes = []
  state.pptxAddedSlides = 0
  state.pptxAddedNotes = []
  state.pptxMetadata = {}
  state.outlineReceived = ''
  state.pdfCalls = []
  await Promise.all(tempRoots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })))
})

async function makeTempDir() {
  const dir = await fs.mkdtemp(join(tmpdir(), 'slidev-export-slides-'))
  tempRoots.push(dir)
  return dir
}

function makeSlides(): SlideInfo[] {
  return [
    {
      index: 0,
      title: 'Intro',
      level: 1,
      note: 'Note 1',
      frontmatter: {},
    },
    {
      index: 1,
      title: 'Hidden from Export',
      level: 1,
      note: 'Note 2',
      frontmatter: { export: false },
    },
    {
      index: 2,
      title: 'Click Steps',
      level: 1,
      note: 'Note 3',
      frontmatter: {
        export: {
          clicks: [0, 2],
        },
      },
    },
    {
      index: 3,
      title: 'Final Only',
      level: 1,
      note: 'Note 4',
      frontmatter: {
        export: { clicks: false },
      },
    },
  ] as unknown as SlideInfo[]
}

describe('exportSlides with export frontmatter option', () => {
  it('excludes export: false slides from PDF TOC in one-piece PDF export', async () => {
    const dir = await makeTempDir()
    const slides = makeSlides()
    // Simulate `/print` output where slide 2 (`export: false`) is not rendered
    state.printContainerIds = ['1', '3-0', '3-2', '4']

    await exportSlides({
      output: join(dir, 'slides.pdf'),
      format: 'pdf',
      slides,
      total: slides.length,
      withClicks: true,
      withToc: true,
      waitUntil: undefined,
    })

    expect(state.outlineReceived).toBe('1||Intro\n3||Click Steps\n4||Final Only')
  })

  it('keeps multiline slide titles on one PDF outline line', async () => {
    const dir = await makeTempDir()
    const slides = makeSlides()
    slides[0].title = 'First line\r\nsecond line\n'
    slides[2].title = '  \n'
    slides[3].level = 2
    state.printContainerIds = ['1', '3', '4']

    await exportSlides({
      output: join(dir, 'titles.pdf'),
      format: 'pdf',
      slides,
      total: slides.length,
      withToc: true,
      waitUntil: undefined,
    })

    expect(state.outlineReceived).toBe('1||First line second line\n3|-|Final Only')
  })

  it('skips export: false and respects export.clicks in per-slide PDF export', async () => {
    const dir = await makeTempDir()
    const slides = makeSlides()
    state.clicksTotalBySlide = { 1: 1, 2: 3, 3: 3, 4: 2 }

    const out = join(dir, 'per-slide.pdf')
    await exportSlides({
      output: out,
      format: 'pdf',
      perSlide: true,
      slides,
      total: slides.length,
      withClicks: true,
      withToc: true,
      waitUntil: undefined,
    })

    // Slide 2 (`export: false`) must never be navigated to
    expect(state.visitedUrls.some(url => url.includes('/2?'))).toBe(false)
    // Slide 3 has clicks [0, 2] -> visits /3 (click 0) and /3?print=clicks&clicks=2
    expect(state.visitedUrls.some(url => url.includes('/3?print=clicks&clicks=2'))).toBe(true)
    expect(state.visitedUrls.some(url => url.includes('/3?print=clicks&clicks=1'))).toBe(false)
    // Slide 4 has clicks: false -> single visit with print=true (final state only)
    expect(state.visitedUrls).toContain('http://localhost:18724/4?print=true')

    const pdf = await PDFDocument.load(await fs.readFile(out))
    // Slide 1 (clicks 0,1 = 2 pages) + Slide 2 (0) + Slide 3 (clicks 0,2 = 2 pages) + Slide 4 (final = 1 page) = 5 pages
    expect(pdf.getPageCount()).toBe(5)
    // Like one-piece export, each entry targets the last captured step of the slide.
    expect(state.outlineReceived).toBe('2||Intro\n4||Click Steps\n5||Final Only')
  })

  it('excludes export: false slides from one-piece PNG and PPTX exports', async () => {
    const dir = await makeTempDir()
    const slides = makeSlides()
    // Even if a container id for slide 2 were present, exportPages filters it out
    state.printContainerIds = ['1', '2', '3-0', '3-2', '4']

    const pngDir = join(dir, 'pngs')
    await exportSlides({
      output: pngDir,
      format: 'png',
      slides,
      total: slides.length,
      withClicks: false,
      waitUntil: undefined,
    })

    const files = (await fs.readdir(pngDir)).sort()
    expect(files).toEqual(['1.png', '3-0.png', '3-2.png', '4.png'])

    await exportSlides({
      output: join(dir, 'deck.pptx'),
      format: 'pptx',
      slides,
      total: slides.length,
      withClicks: true,
      waitUntil: undefined,
    })

    expect(state.pptxAddedSlides).toBe(4)
    expect(state.pptxAddedNotes).toEqual(['Note 1', 'Note 3', 'Note 3', 'Note 4'])
  })

  it('excludes export: false slides from Markdown export', async () => {
    const dir = await makeTempDir()
    const slides = makeSlides()
    state.printContainerIds = ['1', '3-0', '3-2', '4']

    const out = join(dir, 'slides.md')
    await exportSlides({
      output: out,
      format: 'md',
      slides,
      total: slides.length,
      withClicks: false,
      waitUntil: undefined,
    })

    const md = await fs.readFile(out, 'utf-8')
    expect(md).toContain('![Intro](./1.png)')
    expect(md).not.toContain('Hidden from Export')
    expect(md).not.toContain('Note 2')
    expect(md).toContain('![Click Steps](./3-0.png)')
    expect(md).toContain('![Click Steps](./3-2.png)')
    expect(md).toContain('![Final Only](./4.png)')
  })

  it('handles headmatter export: false with per-slide export: true opt-in', async () => {
    const dir = await makeTempDir()
    const headmatter = { export: false }
    const slides = [
      {
        index: 0,
        title: 'Cover',
        level: 1,
        frontmatter: headmatter,
      },
      {
        index: 1,
        title: 'Skipped',
        level: 1,
        frontmatter: {},
      },
      {
        index: 2,
        title: 'Opted In',
        level: 1,
        frontmatter: { export: true },
      },
    ] as unknown as SlideInfo[]
    state.printContainerIds = ['3']

    const pngDir = join(dir, 'opt-in-pngs')
    await exportSlides({
      output: pngDir,
      format: 'png',
      slides,
      headmatter,
      total: slides.length,
      withClicks: false,
      waitUntil: undefined,
    })

    expect(await fs.readdir(pngDir)).toEqual(['3.png'])
  })
})

describe('onPngFrame export option', () => {
  function makeClickSlides(): SlideInfo[] {
    return [
      {},
      {
        export: {
          clicks: [3],
        },
      },
      { export: false },
      {
        export: {
          clicks: [0, 2, 'last'],
        },
      },
    ].map((frontmatter, index) => ({
      index,
      title: `Slide ${index + 1}`,
      level: 1,
      frontmatter,
    })) as unknown as SlideInfo[]
  }

  const printContainerIds = [
    '001-02',
    '002-04',
    '004-01',
    '004-03',
    '004-05',
  ]
  const clicksTotalBySlide = { 1: 1, 2: 3, 3: 0, 4: 4 }

  it('reports one-piece PNGs with their slide number and click step', async () => {
    const dir = await makeTempDir()
    const slides = makeClickSlides()
    state.printContainerIds = printContainerIds

    const frames: ExportPngFrame[] = []
    const pngDir = join(dir, 'pngs')
    await exportSlides({
      output: pngDir,
      format: 'png',
      onPngFrame: frame => frames.push(frame),
      slides,
      total: slides.length,
      waitUntil: undefined,
    })

    expect(frames).toEqual([
      { file: '1.png', slideNo: 1, click: 1 },
      { file: '2.png', slideNo: 2, click: 3 },
      { file: '004-01.png', slideNo: 4, click: 0 },
      { file: '004-03.png', slideNo: 4, click: 2 },
      { file: '004-05.png', slideNo: 4, click: 4 },
    ])
    expect((await fs.readdir(pngDir)).sort())
      .toEqual(frames.map(frame => frame.file).sort())
  })

  it('respects range and withClicks when reporting PNG frames', async () => {
    const dir = await makeTempDir()
    const slides = makeClickSlides()
    state.printContainerIds = printContainerIds

    const frames: ExportPngFrame[] = []
    const pngDir = join(dir, 'pngs')
    await exportSlides({
      output: pngDir,
      format: 'png',
      range: '2-4',
      withClicks: true,
      onPngFrame: frame => frames.push(frame),
      slides,
      total: slides.length,
      waitUntil: undefined,
    })

    expect(frames).toEqual([
      { file: '002-04.png', slideNo: 2, click: 3 },
      { file: '004-01.png', slideNo: 4, click: 0 },
      { file: '004-03.png', slideNo: 4, click: 2 },
      { file: '004-05.png', slideNo: 4, click: 4 },
    ])
  })

  it('reports per-slide PNGs with their slide number and click step', async () => {
    const dir = await makeTempDir()
    const slides = makeClickSlides()
    state.clicksTotalBySlide = clicksTotalBySlide

    const frames: ExportPngFrame[] = []
    await exportSlides({
      output: dir,
      format: 'png',
      perSlide: true,
      onPngFrame: frame => frames.push(frame),
      slides,
      total: slides.length,
      waitUntil: undefined,
    })

    expect(frames).toEqual([
      // Final state, which the file name does not tell
      { file: '01.png', slideNo: 1, click: 1 },
      { file: '02-3.png', slideNo: 2, click: 3 },
      { file: '04.png', slideNo: 4, click: 0 },
      { file: '04-2.png', slideNo: 4, click: 2 },
      { file: '04-4.png', slideNo: 4, click: 4 },
    ])
    expect(await fs.readdir(dir)).not.toContain('manifest.json')
  })

  it('does not look up click steps when onPngFrame is omitted', async () => {
    const dir = await makeTempDir()
    const slides = makeClickSlides()
    state.clicksTotalBySlide = clicksTotalBySlide

    await exportSlides({
      output: join(dir, 'pngs'),
      format: 'png',
      perSlide: true,
      slides,
      total: slides.length,
      waitUntil: undefined,
    })

    expect(state.readAttributes).not.toContain('data-slidev-clicks')
  })

  it.each([
    ['md', 'slides.md'],
    ['pptx', 'slides.pptx'],
  ] as const)('does not invoke onPngFrame or look up click steps for per-slide %s exports', async (format, output) => {
    const dir = await makeTempDir()
    const slides = makeClickSlides()
    state.clicksTotalBySlide = clicksTotalBySlide

    const onPngFrame = vi.fn()
    await exportSlides({
      output: join(dir, output),
      format,
      perSlide: true,
      withClicks: true,
      onPngFrame,
      slides,
      total: slides.length,
      waitUntil: undefined,
    })

    expect(onPngFrame).not.toHaveBeenCalled()
    expect(state.readAttributes).toContain('data-slidev-clicks-total')
    expect(state.readAttributes).not.toContain('data-slidev-clicks')
  })
})

it.each([
  ['hash', '/talk/#/presenter/print'],
  ['history', '/talk/presenter/print'],
  ['memory', '/talk/presenter/print'],
] as const)('exportNotes opens the presenter print route under the base in %s mode', async (routerMode, path) => {
  const dir = await makeTempDir()
  await exportNotes({
    base: '/talk/',
    routerMode,
    output: join(dir, 'notes.pdf'),
  })

  expect(state.visitedUrls).toEqual([`http://localhost:18724${path}`])
})

describe('tagged PDF export option', () => {
  it('passes tagged: true by default and tagged: false when opted out for one-piece PDF', async () => {
    const dir = await makeTempDir()
    const slides = makeSlides()
    state.printContainerIds = ['1']

    await exportSlides({
      output: join(dir, 'default.pdf'),
      format: 'pdf',
      slides,
      total: slides.length,
      waitUntil: undefined,
    })
    expect(state.pdfCalls).toHaveLength(1)
    expect(state.pdfCalls[0].tagged).toBe(true)

    state.pdfCalls = []
    await exportSlides({
      output: join(dir, 'untagged.pdf'),
      format: 'pdf',
      tagged: false,
      slides,
      total: slides.length,
      waitUntil: undefined,
    })
    expect(state.pdfCalls).toHaveLength(1)
    expect(state.pdfCalls[0].tagged).toBe(false)
  })

  it('passes tagged option to page.pdf in per-slide PDF export', async () => {
    const dir = await makeTempDir()
    const slides = makeSlides().slice(0, 1)

    await exportSlides({
      output: join(dir, 'per-slide-default.pdf'),
      format: 'pdf',
      perSlide: true,
      slides,
      total: slides.length,
      waitUntil: undefined,
    })
    expect(state.pdfCalls).toHaveLength(1)
    expect(state.pdfCalls[0].tagged).toBe(true)

    state.pdfCalls = []
    await exportSlides({
      output: join(dir, 'per-slide-untagged.pdf'),
      format: 'pdf',
      perSlide: true,
      tagged: false,
      slides,
      total: slides.length,
      waitUntil: undefined,
    })
    expect(state.pdfCalls).toHaveLength(1)
    expect(state.pdfCalls[0].tagged).toBe(false)
  })

  it('passes tagged: true by default and tagged: false when opted out for exportNotes', async () => {
    const dir = await makeTempDir()

    await exportNotes({
      output: join(dir, 'notes-default.pdf'),
    })
    expect(state.pdfCalls).toHaveLength(1)
    expect(state.pdfCalls[0].tagged).toBe(true)

    state.pdfCalls = []
    await exportNotes({
      output: join(dir, 'notes-untagged.pdf'),
      tagged: false,
    })
    expect(state.pdfCalls).toHaveLength(1)
    expect(state.pdfCalls[0].tagged).toBe(false)
  })

  it('resolves tagged default and CLI/headmatter precedence in getExportOptions', () => {
    const makeResolvedOptions = (exportConfig: Record<string, any> = {}) => ({
      userRoot: '/tmp',
      userWorkspaceRoot: '/tmp',
      data: {
        slides: [],
        headmatter: {},
        config: {
          export: exportConfig,
          colorSchema: 'auto',
          routerMode: 'history',
          canvasWidth: 980,
          aspectRatio: 16 / 9,
        },
      },
    }) as unknown as ResolvedSlidevOptions

    expect(getExportOptions({ entry: 'slides.md' }, makeResolvedOptions()).tagged).toBe(true)
    expect(getExportOptions({ entry: 'slides.md', tagged: false }, makeResolvedOptions()).tagged).toBe(false)
    expect(getExportOptions({ entry: 'slides.md' }, makeResolvedOptions({ tagged: false })).tagged).toBe(false)
    expect(getExportOptions({ entry: 'slides.md', tagged: true }, makeResolvedOptions({ tagged: false })).tagged).toBe(true)
  })
})

describe('document metadata in PDF and PPTX exports', () => {
  it.each([false, true])('handles info: true and non-string YAML metadata in PDF export (perSlide=%s)', async (perSlide) => {
    const dir = await makeTempDir()
    const slides = [
      {
        index: 0,
        title: 2026,
        level: 1,
        frontmatter: {
          info: true,
          author: 42,
          keywords: 2026,
        },
      },
    ] as unknown as SlideInfo[]
    state.printContainerIds = ['1']

    const out = join(dir, 'meta.pdf')
    await exportSlides({
      output: out,
      format: 'pdf',
      perSlide,
      slides,
      total: slides.length,
      waitUntil: undefined,
    })

    const pdf = await PDFDocument.load(await fs.readFile(out))
    expect(pdf.getTitle()).toBe('2026')
    expect(pdf.getSubject()).toBeUndefined()
    expect(pdf.getAuthor()).toBe('42')
    expect(pdf.getKeywords()).toBe('2026')
  })

  it('writes string info, author, and mixed keyword arrays into PDF metadata', async () => {
    const dir = await makeTempDir()
    const slides = [
      {
        index: 0,
        title: 'Slidev Talk',
        level: 1,
        frontmatter: {
          info: 'Deck summary',
          author: 'Alice',
          keywords: ['vue', 2026],
        },
      },
    ] as unknown as SlideInfo[]
    state.printContainerIds = ['1']

    const out = join(dir, 'meta-string.pdf')
    await exportSlides({
      output: out,
      format: 'pdf',
      slides,
      total: slides.length,
      waitUntil: undefined,
    })

    const pdf = await PDFDocument.load(await fs.readFile(out))
    expect(pdf.getTitle()).toBe('Slidev Talk')
    expect(pdf.getSubject()).toBe('Deck summary')
    expect(pdf.getAuthor()).toBe('Alice')
    expect(pdf.getKeywords()).toBe('vue 2026')
  })

  it('omits PPTX subject for info: true and preserves string info', async () => {
    const dir = await makeTempDir()
    state.printContainerIds = ['1']

    await exportSlides({
      output: join(dir, 'bool-info.pptx'),
      format: 'pptx',
      slides: [
        {
          index: 0,
          title: 2026,
          level: 1,
          frontmatter: {
            info: true,
            author: 42,
          },
        },
      ] as unknown as SlideInfo[],
      total: 1,
      waitUntil: undefined,
    })
    expect(state.pptxMetadata).toEqual({
      title: '2026',
      author: '42',
      subject: undefined,
    })

    await exportSlides({
      output: join(dir, 'string-info.pptx'),
      format: 'pptx',
      slides: [
        {
          index: 0,
          title: 'Slidev Talk',
          level: 1,
          frontmatter: {
            info: 'Deck summary',
            author: 'Alice',
          },
        },
      ] as unknown as SlideInfo[],
      total: 1,
      waitUntil: undefined,
    })
    expect(state.pptxMetadata).toEqual({
      title: 'Slidev Talk',
      author: 'Alice',
      subject: 'Deck summary',
    })
  })
})
