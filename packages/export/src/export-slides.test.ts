import type { ResolvedSlidevOptions, SlideInfo } from '@slidev/types'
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
  goto: vi.fn<(url: string, options: unknown) => void>(),
  get visitedUrls() {
    return this.goto.mock.calls.map(([url]) => url)
  },
  emulateMedia: vi.fn(),
  waitForTimeout: vi.fn(),
  waitForFunction: vi.fn().mockResolvedValue({
    jsonValue: async () => ({ failedImages: 0 }),
  }),
  printContainerIds: [] as string[],
  exportHelpers: [] as { style: { display: string } }[],
  clicksTotalBySlide: {} as Record<number, number>,
  pptxAddedSlides: 0,
  pptxAddedNotes: [] as string[],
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
        if (selector === '[data-slidev-export-hide]')
          return state.exportHelpers.length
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
        evaluate: async (fn: (node: typeof state.exportHelpers[number]) => void) => {
          if (selector === '[data-slidev-export-hide]')
            fn(state.exportHelpers[index])
        },
      }),
      evaluateAll: async (fn: (els: { id: string }[]) => any) => {
        if (selector === '.print-slide-container')
          return fn(state.printContainerIds.map(id => ({ id })))
        return []
      },
      getAttribute: async (attr: string) => {
        const match = selector.match(/data-slidev-no="(\d+)"/)
        if (match && attr === 'data-slidev-clicks-total')
          return String(state.clicksTotalBySlide[Number(match[1])] ?? 0)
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
            goto: state.goto,
            waitForLoadState: async () => {},
            emulateMedia: state.emulateMedia,
            waitForTimeout: state.waitForTimeout,
            waitForFunction: state.waitForFunction,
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
  vi.clearAllMocks()
  state.printContainerIds = []
  state.exportHelpers = []
  state.clicksTotalBySlide = {}
  state.pptxAddedSlides = 0
  state.pptxAddedNotes = []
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

    expect(state.outlineReceived).toContain('Intro')
    expect(state.outlineReceived).not.toContain('Hidden from Export')
    expect(state.outlineReceived).toContain('Click Steps')
    expect(state.outlineReceived).toContain('Final Only')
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

  it('keeps screen media and honors PDF tagging on the default notes page', async () => {
    const dir = await makeTempDir()

    await exportNotes({
      output: join(dir, 'notes-default.pdf'),
    })
    expect(state.visitedUrls).toEqual(['http://localhost:18724/presenter/print'])
    expect(state.emulateMedia).toHaveBeenCalledWith({ media: 'screen' })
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

  it.each([
    ['history', '/talk/overview?print=true'],
    ['hash', '/talk/?print=true#/overview'],
    ['memory', '/talk/overview?print=true'],
  ] as const)('prints overview handouts under the Vite base with %s routing', async (routerMode, route) => {
    const output = join(await makeTempDir(), 'handout')
    const result = await exportNotes({
      overview: true,
      routerMode,
      base: '/talk/',
      port: 3030,
      output,
      wait: 120,
      timeout: 4500,
      tagged: false,
    })

    expect(state.goto).toHaveBeenCalledWith(`http://localhost:3030${route}`, expect.objectContaining({ timeout: 4500 }))
    expect(state.emulateMedia).toHaveBeenCalledWith({ media: 'print' })
    expect(state.waitForTimeout).toHaveBeenCalledWith(120)
    expect(state.waitForFunction).toHaveBeenCalledWith(expect.any(Function), undefined, { timeout: 4500 })
    expect(result).toBe(`${output}.pdf`)
    expect(state.pdfCalls).toEqual([
      expect.objectContaining({
        path: result,
        tagged: false,
        printBackground: true,
        format: 'A4',
      }),
    ])
  })

  it('hides all addon helpers in overview handouts', async () => {
    state.exportHelpers = ['block', 'flex'].map(display => ({
      style: { display },
    }))
    const output = join(await makeTempDir(), 'handout')
    await exportNotes({ overview: true, output })
    expect(state.exportHelpers.map(node => node.style.display)).toEqual(['none', 'none'])
  })

  it('skips sourceless images and still prints when a handout image fails to decode', async () => {
    const placeholder = {
      getAttribute: () => null,
      decode: vi.fn(),
    }
    const broken = {
      currentSrc: '/missing.png',
      decode: vi.fn().mockRejectedValue(new Error('decode failed')),
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('document', {
      querySelector: (selector: string) => selector === '.overview-main',
      querySelectorAll: () => [],
      images: [placeholder, broken],
      fonts: {
        ready: Promise.resolve(),
      },
    })
    state.waitForFunction.mockImplementationOnce(async check => ({ jsonValue: check }))
    try {
      await exportNotes({
        overview: true,
        output: join(await makeTempDir(), 'handout'),
      })
      expect(placeholder.decode).not.toHaveBeenCalled()
      expect(broken.decode).toHaveBeenCalledOnce()
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Could not decode 1 image'))
      expect(state.pdfCalls).toHaveLength(1)
    }
    finally {
      vi.unstubAllGlobals()
      warn.mockRestore()
    }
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
