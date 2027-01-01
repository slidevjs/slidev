import type { ExportArgs, ResolvedSlidevOptions, SlideInfo, SlidevConfig, TocItem } from '@slidev/types'
import { Buffer } from 'node:buffer'
import fs from 'node:fs/promises'
import process from 'node:process'
import { clearUndefined, ensureSuffix, slash } from '@antfu/utils'
import { outlinePdfFactory } from '@lillallol/outline-pdf'
import { getExportClickSteps, mergeSlideExport, parseRangeString, resolveSlideExport } from '@slidev/parser/core'
import { blue, cyan, dim, green, yellow } from 'ansis'
import { Presets, SingleBar } from 'cli-progress'
import MarkdownExit from 'markdown-exit'
import { resolve } from 'mlly'
import path, { dirname, relative } from 'pathe'
import * as pdfLib from 'pdf-lib'
import { PDFDocument } from 'pdf-lib'

export type { ExportArgs }

export interface ExportOptions {
  total: number
  range?: string
  slides: SlideInfo[]
  headmatter?: Record<string, any>
  port?: number
  base?: string
  format?: 'pdf' | 'png' | 'pptx' | 'pptx-editable' | 'md'
  output?: string
  timeout?: number
  wait?: number
  waitUntil: 'networkidle' | 'load' | 'domcontentloaded' | undefined
  dark?: boolean
  routerMode?: 'hash' | 'history'
  width?: number
  height?: number
  withClicks?: boolean
  executablePath?: string
  withToc?: boolean
  /**
   * Render slides slide by slide. Works better with global components, but PDF exports lose cross-slide links and accessibility tags.
   * @default false
   */
  perSlide?: boolean
  scale?: number
  omitBackground?: boolean
  /**
   * Called for each exported PNG frame with its filename, 1-based slide number, and rendered click step.
   * Only applies to the `png` format.
   */
  onPngFrame?: (frame: ExportPngFrame) => unknown
  /**
   * Generate tagged (accessible) PDF.
   * PDF tags are not preserved when merging multiple pages with `perSlide: true`.
   * @default true
   */
  tagged?: boolean
  userRoot?: string
  userWorkspaceRoot?: string
}

export function resolveExportDarkMode(dark: boolean | undefined, colorSchema: SlidevConfig['colorSchema']) {
  if (colorSchema === 'light dark' || colorSchema === 'dark light')
    return dark ?? colorSchema === 'dark light'
  return dark || colorSchema === 'dark'
}

export function getSlideExportOption(slide: SlideInfo | undefined, headmatter?: Record<string, any>) {
  return mergeSlideExport(
    headmatter?.export,
    (headmatter?.defaults as Record<string, unknown> | undefined)?.export,
    slide?.frontmatter?.export,
  )
}

export function resolveExportPages(
  total: number,
  slides: SlideInfo[],
  range: string | undefined,
  withClicks: boolean,
  headmatter?: Record<string, any>,
) {
  return parseRangeString(total, range).filter((no) => {
    const resolved = resolveSlideExport(getSlideExportOption(slides[no - 1], headmatter), withClicks)
    return resolved.enabled && (!Array.isArray(resolved.clicks) || resolved.clicks.length > 0)
  })
}

interface ExportPngResult {
  slideIndex: number
  /** The click step shown in the image. In per-slide mode, only resolved when `onPngFrame` is provided. */
  click?: number
  buffer: Buffer
  filename: string
}

/** Metadata for a single PNG image exported by `exportSlides` */
export interface ExportPngFrame {
  /** File name of the image, relative to the output directory */
  file: string
  /** Slide number, starting from 1 */
  slideNo: number
  /** The click step shown in the image */
  click: number
}

function addToTree(tree: TocItem[], info: SlideInfo, slideIndexes: Record<number, number>, level = 1) {
  const titleLevel = info.level
  if (titleLevel && titleLevel > level && tree.length > 0 && tree[tree.length - 1].titleLevel < titleLevel) {
    addToTree(tree[tree.length - 1].children, info, slideIndexes, level + 1)
  }
  else {
    tree.push({
      no: info.index,
      children: [],
      level,
      titleLevel: titleLevel ?? level,
      path: String(slideIndexes[info.index + 1]),
      hideInToc: Boolean(info.frontmatter?.hideInToc),
      title: info.title,
    })
  }
}

const titleMd = MarkdownExit({ html: true })

/** PDF and PPTX metadata is plain text, so drop the Markdown syntax of a slide title. */
function toPlainTitle(title: unknown) {
  return titleMd.parseInline(String(title ?? ''), {})
    .flatMap(token => token.children ?? [])
    .map(({ type, content }) => type === 'text' || type === 'code_inline'
      ? content
      : type === 'softbreak' || type === 'hardbreak' || /^<br\b/i.test(content)
        ? ' '
        : '')
    .join('')
    .trim()
}

function makeOutline(tree: TocItem[]): string {
  return tree.map(({ title, path, level, children }) => {
    // outline-pdf expects exactly one line per bookmark, even for YAML block titles.
    const label = toPlainTitle(title).replace(/[\r\n\u2028\u2029]+/g, ' ').trim()
    const rootOutline = label
      ? `${path}|${'-'.repeat(level - 1)}|${label}`
      : null

    const childrenOutline = makeOutline(children)

    return childrenOutline.length > 0
      ? `${rootOutline}\n${childrenOutline}`
      : rootOutline
  }).filter(outline => !!outline).join('\n')
}

export interface ExportNotesOptions {
  port?: number
  base?: string
  routerMode?: SlidevConfig['routerMode']
  output?: string
  timeout?: number
  wait?: number
  /**
   * Generate tagged (accessible) PDF.
   * @default true
   */
  tagged?: boolean
  userRoot?: string
  userWorkspaceRoot?: string
}

function createSlidevProgress(indeterminate = false) {
  function getSpinner(n = 0) {
    return [
      cyan('●'),
      green('◆'),
      blue('■'),
      yellow('▲'),
    ][n % 4]
  }
  let current = 0
  let spinner = 0
  let timer: any

  const progress = new SingleBar({
    clearOnComplete: true,
    hideCursor: true,
    format: `  {spin} ${yellow('rendering')}${indeterminate
      ? dim(yellow('...'))
      : ' {bar} {value}/{total}'}`,
    linewrap: false,
    barsize: 30,
  }, Presets.shades_grey)

  return {
    bar: progress,
    start(total: number) {
      progress.start(total, 0, {
        spin: getSpinner(spinner),
      })
      timer = setInterval(() => {
        spinner += 1
        progress.update(current, {
          spin: getSpinner(spinner),
        })
      }, 200)
    },
    update(v: number) {
      current = v
      progress.update(v, {
        spin: getSpinner(spinner),
      })
    },
    stop() {
      clearInterval(timer)
      progress.stop()
    },
  }
}

export async function exportNotes({
  port = 18724,
  base = '/',
  routerMode = 'history',
  output = 'notes',
  timeout = 30000,
  wait = 0,
  tagged = true,
  userRoot,
  userWorkspaceRoot,
}: ExportNotesOptions): Promise<string> {
  const { chromium } = await importPlaywright({ userRoot, userWorkspaceRoot })
  const browser = await chromium.launch()
  const context = await browser.newContext()
  const page = await context.newPage()

  const progress = createSlidevProgress(true)

  progress.start(1)

  if (!output.endsWith('.pdf'))
    output = `${output}.pdf`

  try {
    const route = routerMode === 'hash'
      ? '#/presenter/print'
      : 'presenter/print'
    await page.goto(`http://localhost:${port}${base}${route}`, { waitUntil: 'networkidle', timeout })
    await page.waitForLoadState('networkidle')
    await page.emulateMedia({ media: 'screen' })

    if (wait)
      await page.waitForTimeout(wait)

    await page.pdf({
      path: output,
      margin: {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
      },
      printBackground: true,
      preferCSSPageSize: true,
      tagged,
    })
  }
  finally {
    progress.stop()
    await browser.close()
  }

  return output
}

export async function exportSlides({
  port = 18724,
  total = 0,
  range,
  format = 'pdf',
  output = 'slides',
  slides,
  headmatter,
  base = '/',
  timeout = 30000,
  wait = 0,
  dark = false,
  routerMode = 'history',
  width = 1920,
  height = 1080,
  withClicks = false,
  executablePath = undefined,
  withToc = false,
  perSlide = false,
  scale = 1,
  waitUntil,
  omitBackground = false,
  onPngFrame,
  tagged = true,
  userRoot,
  userWorkspaceRoot,
}: ExportOptions) {
  const pages: number[] = resolveExportPages(total, slides, range, withClicks, headmatter)

  // Writers disagree about who creates the parent directory of `--output`, so
  // the ones calling `fs.writeFile` directly failed with ENOENT on a path like
  // `dist/slides.pptx`. Create it here, before the browser starts. `png` gets
  // only the parent: its `--output` is a directory that `genPagePng` creates.
  await fs.mkdir(dirname(path.resolve(output)), { recursive: true })

  const { chromium } = await importPlaywright({ userRoot, userWorkspaceRoot })
  const browser = await chromium.launch({
    executablePath,
  })
  const context = await browser.newContext({
    viewport: {
      width,
      // Calculate height for every slides to be in the viewport to trigger the rendering of iframes (twitter, youtube...)
      height: perSlide
        ? height
        : height * Math.max(1, pages.length),
    },
    deviceScaleFactor: scale,
  })
  const page = await context.newPage()
  const progress = createSlidevProgress(!perSlide)
  progress.start(pages.length)

  try {
    if (format === 'pdf') {
      await genPagePdf()
    }
    else if (format === 'png') {
      const pngs = await genPagePng(output)
      if (onPngFrame) {
        for (const { filename, slideIndex, click } of pngs) {
          await onPngFrame({
            file: filename,
            slideNo: slideIndex + 1,
            click: click!,
          })
        }
      }
    }
    else if (format === 'md') {
      await genPageMd()
    }
    else if (format === 'pptx') {
      const buffers = await genPagePng(false)
      await genPagePptx(buffers)
    }
    else if (format === 'pptx-editable') {
      await genPagePptxEditable()
    }
    else {
      throw new Error(`[slidev] Unsupported exporting format "${format}"`)
    }
  }
  finally {
    progress.stop()
    await browser.close()
  }

  const relativeOutput = slash(relative('.', output))
  return relativeOutput.startsWith('.')
    ? relativeOutput
    : `./${relativeOutput}`

  async function go(no: number | string, clicks?: string, printClicks = withClicks) {
    const query = new URLSearchParams()
    if (printClicks)
      query.set('print', 'clicks')
    else
      query.set('print', 'true')
    if (range)
      query.set('range', range)
    if (clicks)
      query.set('clicks', clicks)

    const url = routerMode === 'hash'
      ? `http://localhost:${port}${base}?${query}#${no}`
      : `http://localhost:${port}${base}${no}?${query}`
    await page.goto(url, {
      waitUntil,
      timeout,
    })
    if (waitUntil)
      await page.waitForLoadState(waitUntil)
    await page.emulateMedia({
      colorScheme: dark ? 'dark' : 'light',
      media: 'screen',
    })
    const slide = no === 'print'
      ? page.locator('body')
      : page.locator(`[data-slidev-no="${no}"]`)
    await slide.waitFor()

    // Wait for slides to be loaded
    {
      const elements = slide.locator('.slidev-slide-loading')
      const count = await elements.count()
      for (let index = 0; index < count; index++)
        await elements.nth(index).waitFor({ state: 'detached' })
    }
    // Check for "data-waitfor" attribute and wait for given element to be loaded
    {
      const elements = slide.locator('[data-waitfor]')
      const count = await elements.count()
      for (let index = 0; index < count; index++) {
        const element = elements.nth(index)
        const attribute = await element.getAttribute('data-waitfor')
        if (attribute) {
          await element.locator(attribute).waitFor({ state: 'visible' }).catch((e) => {
            console.error(e)
            process.exitCode = 1
          })
        }
      }
    }
    // Wait for frames to load
    {
      const frames = page.frames()
      await Promise.all(frames.map(frame => frame.waitForLoadState(undefined, { timeout })))
    }
    // Wait for async addon renders (e.g., Mermaid diagrams) marked with `data-slidev-export-pending`
    {
      const pending = page.locator('[data-slidev-export-pending]')
      if (await pending.count() > 0)
        await pending.first().waitFor({ state: 'detached', timeout })
    }
    // Hide offscreen helper containers marked with `data-slidev-export-hide`
    {
      const elements = page.locator('[data-slidev-export-hide]')
      const count = await elements.count()
      for (let index = 0; index < count; index++) {
        const element = elements.nth(index)
        await element.evaluate(node => node.style.display = 'none')
      }
    }
    // Wait for the given time
    if (wait)
      await page.waitForTimeout(wait)
  }

  async function getSlidesIndex() {
    const clicksBySlide: Record<string, number> = {}
    const slides = page.locator('.print-slide-container')
    const count = await slides.count()
    for (let i = 0; i < count; i++) {
      const id = (await slides.nth(i).getAttribute('id')) || ''
      const path = Number(id.split('-')[0])
      clicksBySlide[path] = (clicksBySlide[path] || 0) + 1
    }

    const slideIndexes = Object.fromEntries(Object.entries(clicksBySlide)
      .reduce<[string, number][]>((acc, [path, clicks], i) => {
        acc.push([path, clicks + (acc[i - 1]?.[1] ?? 0)])
        return acc
      }, []))
    return slideIndexes
  }

  // Exposed by SlideWrapper.vue once the slide is mounted
  async function getClicksTotal(no: number) {
    const total = await page
      .locator(`[data-slidev-no="${no}"][data-slidev-clicks-total]`)
      .getAttribute('data-slidev-clicks-total', { timeout })
    return +(total || 0)
  }

  async function getClicksCurrent(no: number) {
    const current = await page
      .locator(`[data-slidev-no="${no}"][data-slidev-clicks-total]`)
      .getAttribute('data-slidev-clicks', { timeout })
    return +(current || 0)
  }

  // Navigate to every click step the slide exports and capture each of them
  async function genPageWithClicks(
    capture: (no: number, clicks?: string) => Promise<any>,
    no: number,
  ) {
    const slide = slides[no - 1]
    const frontmatter = slide?.frontmatter ?? {}
    const resolved = resolveSlideExport(getSlideExportOption(slide, headmatter), withClicks)

    // `export: false` or `export: { clicks: [] }` skips the slide
    if (!resolved.enabled || (Array.isArray(resolved.clicks) && !resolved.clicks.length))
      return
    if (resolved.clicks === false) {
      await go(no, undefined, false)
      await capture(no)
      return
    }

    const clicksStart = +(frontmatter.clicksStart ?? 0)
    await go(no, undefined, true)
    const total = Math.max(clicksStart, await getClicksTotal(no))
    for (const step of getExportClickSteps(resolved.clicks, clicksStart, total)) {
      const clicks = step
        ? String(step)
        : undefined
      // the first step is already shown
      if (step !== clicksStart)
        await go(no, clicks, true)
      await capture(no, clicks)
    }
  }

  async function genPagePdfPerSlide() {
    const buffers: Buffer[] = []
    const slideIndexes: Record<number, number> = {}
    const genPdfBuffer = async (no: number) => {
      const pdf = await page.pdf({
        width,
        height,
        margin: {
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
        },
        pageRanges: '1',
        printBackground: true,
        preferCSSPageSize: true,
        tagged,
      })
      buffers.push(pdf)
      // Each capture contributes one page. Match the print route by targeting the last step of each slide.
      slideIndexes[no] = buffers.length
    }
    let idx = 0
    for (const i of pages) {
      await genPageWithClicks(genPdfBuffer, i)
      progress.update(++idx)
    }

    // Note: pdf-lib's `copyPages()` does not merge `/StructTreeRoot`, so PDF accessibility tags are not preserved across merged per-slide pages.
    let mergedPdf = await PDFDocument.create({})
    for (const pdfBytes of buffers) {
      const pdf = await PDFDocument.load(pdfBytes)
      const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices())
      copiedPages.forEach((page) => {
        mergedPdf.addPage(page)
      })
    }

    // Edit generated PDF: add metadata and (optionally) TOC
    addPdfMetadata(mergedPdf)

    if (withToc)
      mergedPdf = await addTocToPdf(mergedPdf, slideIndexes)

    const buffer = await mergedPdf.save()
    await fs.writeFile(output, buffer)
  }

  async function genPagePdfOnePiece() {
    await go('print')
    await page.pdf({
      path: output,
      width,
      height,
      margin: {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
      },
      printBackground: true,
      preferCSSPageSize: true,
      tagged,
    })

    // Edit generated PDF: add metadata and (optionally) TOC
    let pdfData = await fs.readFile(output)
    let pdf = await PDFDocument.load(pdfData)

    addPdfMetadata(pdf)

    if (withToc)
      pdf = await addTocToPdf(pdf, await getSlidesIndex())

    pdfData = Buffer.from(await pdf.save())
    await fs.writeFile(output, pdfData)
  }

  async function genPagePngOnePiece(writeToDisk: string | false) {
    const result: ExportPngResult[] = []
    await go('print')
    const slideContainers = page.locator('.print-slide-container')
    const count = await slideContainers.count()

    const ids = await slideContainers.evaluateAll(els => els.map(el => el.id))
    // Slides with `export: { clicks: ... }` can have multiple pages even without `--with-clicks`
    const pagesPerSlide: Record<number, number> = {}
    for (const id of ids) {
      const slideNo = +id.split('-')[0]
      pagesPerSlide[slideNo] = (pagesPerSlide[slideNo] || 0) + 1
    }

    for (let i = 0; i < count; i++) {
      const id = ids[i]
      // `<slide no>-<click step + 1>`, see PrintSlideClick.vue
      const [slideNo, clickNo] = id.split('-').map(Number)

      // Only process slides that are in the specified range
      if (!pages.includes(slideNo))
        continue

      progress.update(result.length + 1)

      const buffer = await slideContainers.nth(i).screenshot({
        omitBackground,
      })
      const filename = `${withClicks || pagesPerSlide[slideNo] > 1
        ? id
        : slideNo}.png`
      result.push({
        slideIndex: slideNo - 1,
        click: clickNo - 1,
        buffer,
        filename,
      })
      if (writeToDisk)
        await fs.writeFile(path.join(writeToDisk, filename), buffer)
    }
    return result
  }

  async function genPagePngPerSlide(writeToDisk: string | false) {
    const result: ExportPngResult[] = []
    const genScreenshot = async (no: number, clicks?: string) => {
      const buffer = await page.screenshot({
        omitBackground,
      })
      const filename = `${no.toString().padStart(2, '0')}${clicks
        ? `-${clicks}`
        : ''}.png`
      // Markdown and PPTX exports also use these PNGs, but do not expose PNG frame callbacks
      const click = format === 'png' && onPngFrame
        ? await getClicksCurrent(no)
        : undefined
      result.push({
        slideIndex: no - 1,
        click,
        buffer,
        filename,
      })
      if (writeToDisk) {
        await fs.writeFile(
          path.join(writeToDisk, filename),
          buffer,
        )
      }
    }
    for (const no of pages)
      await genPageWithClicks(genScreenshot, no)
    return result
  }

  function genPagePdf() {
    if (!output.endsWith('.pdf'))
      output = `${output}.pdf`
    return perSlide
      ? genPagePdfPerSlide()
      : genPagePdfOnePiece()
  }

  async function genPagePng(writeToDisk: string | false, cleanOutput = true) {
    if (writeToDisk) {
      if (cleanOutput)
        await fs.rm(writeToDisk, { force: true, recursive: true })
      await fs.mkdir(writeToDisk, { recursive: true })
    }
    return perSlide
      ? genPagePngPerSlide(writeToDisk)
      : genPagePngOnePiece(writeToDisk)
  }

  async function genPageMd() {
    const pngs = await genPagePng(dirname(output), false)
    const content = slides
      .filter(({ index }) => pages.includes(index + 1) && pngs.some(({ slideIndex }) => slideIndex === index))
      .map(({ title, index, note }) =>
        pngs.filter(({ slideIndex }) => slideIndex === index)
          .map(({ filename }) => `![${title || (index + 1)}](./${filename})\n\n`)
          .join('')
          + (note
            ? `${note.trim()}\n\n`
            : ''),
      )
      .join('---\n\n')
    await fs.writeFile(ensureSuffix('.md', output), content)
  }

  // Ported from https://github.com/marp-team/marp-cli/blob/main/src/converter.ts
  async function genPagePptx(pngs: ExportPngResult[]) {
    const { default: PptxGenJS } = await import('pptxgenjs')
    const pptx = new PptxGenJS()

    const layoutName = `${width}x${height}`
    pptx.defineLayout({
      name: layoutName,
      width: width / 96,
      height: height / 96,
    })
    pptx.layout = layoutName

    const titleSlide = slides[0]
    pptx.author = titleSlide?.frontmatter?.author
    pptx.company = 'Created using Slidev'
    if (titleSlide?.title)
      pptx.title = toPlainTitle(titleSlide.title)
    if (titleSlide?.frontmatter?.info)
      pptx.subject = titleSlide?.frontmatter?.info

    pngs.forEach(({ slideIndex, buffer }) => {
      const slide = pptx.addSlide()
      slide.background = {
        data: `data:image/png;base64,${buffer.toString('base64')}`,
      }

      const note = slides[slideIndex].note
      if (note)
        slide.addNotes(note)
    })

    const buffer = await pptx.write({
      outputType: 'nodebuffer',
    }) as Buffer
    if (!output.endsWith('.pptx'))
      output = `${output}.pptx`
    await fs.writeFile(output, buffer)
  }

  // Native shapes and editable text, rather than one picture per slide. The
  // walker, normalizer and builder live in ./pptx, so this is a delegation.
  async function genPagePptxEditable() {
    if (perSlide) {
      // Per-slide mode never renders the print page the measurement depends
      // on. Failing beats writing a deck missing every slide but the first.
      throw new Error('[slidev] `--per-slide` is not supported with `--format pptx-editable`')
    }

    const { exportPptxEditable, reportEditableExport } = await import('./pptx')
    const result = await exportPptxEditable({
      page,
      slides,
      width,
      height,
      pages,
      go,
    }, output)
    // So the "exported to ..." line names the file that was actually written.
    output = result.output

    // The progress bar repaints on a timer with the cursor hidden, so anything
    // written while it runs is interleaved with it or overwritten.
    progress.stop()
    reportEditableExport(result)
  }

  // Adds metadata (title, author, keywords) to PDF document, mutating it
  function addPdfMetadata(pdf: PDFDocument): void {
    const titleSlide = slides[0]
    if (titleSlide?.title)
      pdf.setTitle(toPlainTitle(titleSlide.title))
    if (titleSlide?.frontmatter?.info)
      pdf.setSubject(titleSlide.frontmatter.info)
    if (titleSlide?.frontmatter?.author)
      pdf.setAuthor(titleSlide.frontmatter.author)
    if (titleSlide?.frontmatter?.keywords) {
      if (Array.isArray(titleSlide?.frontmatter?.keywords))
        pdf.setKeywords(titleSlide?.frontmatter?.keywords)
      else
        pdf.setKeywords(titleSlide?.frontmatter?.keywords.split(','))
    }
  }

  async function addTocToPdf(pdf: PDFDocument, slideIndexes: Record<number, number>): Promise<PDFDocument> {
    const outlinePdf = outlinePdfFactory(pdfLib)

    // slides excluded with `export: false` or `export: { clicks: [] }` have no page to point to
    const tocTree = slides
      .filter(slide => String(slide.title || '').trim() && pages.includes(slide.index + 1) && slideIndexes[slide.index + 1] != null)
      .reduce((acc: TocItem[], slide) => {
        addToTree(acc, slide, slideIndexes)
        return acc
      }, [])

    const outline = makeOutline(tocTree)
    if (!outline)
      return pdf

    return await outlinePdf({ outline, pdf })
  }
}

export function getExportOptions(args: ExportArgs, options: ResolvedSlidevOptions, outFilename?: string): Omit<ExportOptions, 'port' | 'base'> {
  const config = {
    ...options.data.config.export,
    ...args,
    ...clearUndefined({
      waitUntil: args['wait-until'],
      withClicks: args['with-clicks'],
      executablePath: args['executable-path'],
      withToc: args['with-toc'],
      perSlide: args['per-slide'],
      omitBackground: args['omit-background'],
    }),
  }
  const {
    entry,
    output,
    format,
    timeout,
    wait,
    waitUntil,
    range,
    dark,
    withClicks,
    executablePath,
    withToc,
    perSlide,
    scale,
    omitBackground,
    tagged,
  } = config
  outFilename = output || outFilename || options.data.config.exportFilename || `${path.basename(entry, '.md')}-export`
  return {
    output: outFilename,
    slides: options.data.slides,
    headmatter: options.data.headmatter,
    total: options.data.slides.length,
    range,
    format: (format || 'pdf') as 'pdf' | 'png' | 'pptx' | 'pptx-editable' | 'md',
    timeout: timeout ?? 30000,
    wait: wait ?? 0,
    waitUntil: waitUntil === 'none'
      ? undefined
      : (waitUntil ?? 'networkidle') as 'networkidle' | 'load' | 'domcontentloaded',
    dark: resolveExportDarkMode(dark, options.data.config.colorSchema),
    // Export navigates by URL; memory routing ignores the URL, so fall back to history.
    routerMode: options.data.config.routerMode === 'memory'
      ? 'history'
      : options.data.config.routerMode,
    width: options.data.config.canvasWidth,
    height: Math.round(options.data.config.canvasWidth / options.data.config.aspectRatio),
    // Both pptx formats default to one slide per click step. Testing the
    // exact string here silently collapsed click steps for the editable one.
    withClicks: withClicks ?? !!format?.startsWith('pptx'),
    executablePath,
    withToc: withToc || false,
    perSlide: perSlide || false,
    scale: scale || 2,
    omitBackground: omitBackground ?? false,
    tagged: tagged ?? true,
    userRoot: options.userRoot,
    userWorkspaceRoot: options.userWorkspaceRoot,
  }
}

async function importPlaywright(
  roots?: { userRoot?: string, userWorkspaceRoot?: string },
): Promise<typeof import('playwright-chromium')> {
  const userRoot = roots?.userRoot || process.cwd()
  const userWorkspaceRoot = roots?.userWorkspaceRoot

  // 1. resolve from user root
  try {
    return await import(await resolve('playwright-chromium', { url: userRoot }))
  }
  catch { }

  // 2. resolve from user workspace root
  if (userWorkspaceRoot && userWorkspaceRoot !== userRoot) {
    try {
      return await import(await resolve('playwright-chromium', { url: userWorkspaceRoot }))
    }
    catch { }
  }

  // 3. resolve from global registry
  const { resolveGlobal } = await import('resolve-global')
  try {
    const imported = await import(resolveGlobal('playwright-chromium'))
    return imported.default ?? imported
  }
  catch { }

  // 4. resolve from current @slidev/export installation
  try {
    return await import('playwright-chromium')
  }
  catch { }

  throw new Error('The exporting for Slidev is powered by Playwright, please install it via `npm i -D playwright-chromium`')
}
