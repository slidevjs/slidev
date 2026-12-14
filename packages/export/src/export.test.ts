import type { SlideInfo } from '@slidev/types'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('mlly', () => ({
  resolve: async () => {
    throw new Error('playwright unavailable in unit test')
  },
}))

vi.mock('resolve-global', () => ({
  resolveGlobal: () => {
    throw new Error('playwright unavailable in unit test')
  },
}))

vi.mock('playwright-chromium', () => {
  throw new Error('playwright unavailable in unit test')
})

const { exportSlides, getSlideExportOption, resolveExportDarkMode, resolveExportPages } = await import('./index')

/**
 * `exportSlides` writes to `--output` through several writers, and they used
 * to disagree about whose job it was to create the parent directory:
 * `page.pdf({ path })` creates it, `genPagePng` creates it, and everything
 * calling `fs.writeFile` directly did not. `dist/slides.pptx` then failed
 * with ENOENT while one-piece PDF wrote the same path happily.
 *
 * A real export needs a browser and a dev server, neither of which belongs in
 * a unit test, and it never gets that far here: Playwright resolution is mocked
 * to fail, so every call below rejects before anything renders. That is enough,
 * because the directory is created first. The matcher pins each rejection to
 * that known failure, so an error from the `mkdir` itself fails the test
 * instead of satisfying it.
 */

const NO_PLAYWRIGHT = /powered by Playwright/

const tempRoots: string[] = []

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })))
})

async function tempRoot() {
  const root = await fs.mkdtemp(join(tmpdir(), 'slidev-export-'))
  tempRoots.push(root)
  return root
}

function exportInto(output: string, format: 'pdf' | 'pptx' | 'pptx-editable') {
  return exportSlides({
    output,
    format,
    slides: [],
    total: 0,
    waitUntil: undefined,
  })
}

describe('exportSlides creates the output directory', () => {
  it.each([
    ['pptx', 'slides.pptx'],
    ['pptx-editable', 'slides.pptx'],
    ['pdf', 'slides.pdf'],
  ] as const)('creates a missing directory for %s', async (format, filename) => {
    const output = join(await tempRoot(), 'dist', filename)

    await expect(exportInto(output, format)).rejects.toThrow(NO_PLAYWRIGHT)
    await expect(fs.stat(dirname(output))).resolves.toBeTruthy()
  })

  it('creates nested directories', async () => {
    const output = join(await tempRoot(), 'a', 'b', 'c', 'slides.pptx')

    await expect(exportInto(output, 'pptx')).rejects.toThrow(NO_PLAYWRIGHT)
    await expect(fs.stat(dirname(output))).resolves.toBeTruthy()
  })

  it('accepts an output with no directory part', async () => {
    // Resolves to the working directory, which exists, so the rejection has
    // to come from the missing Playwright rather than from the `mkdir`.
    await expect(exportInto('slides.pptx', 'pptx')).rejects.toThrow(NO_PLAYWRIGHT)
  })
})

describe('resolveExportDarkMode', () => {
  it.each([
    ['light dark', false],
    ['dark light', true],
  ] as const)('uses the first scheme for "%s" when there is no override', (colorSchema, expected) => {
    expect(resolveExportDarkMode(undefined, colorSchema)).toBe(expected)
  })

  it.each([
    ['light dark', true, true],
    ['dark light', false, false],
  ] as const)('honors an explicit override for "%s"', (colorSchema, override, expected) => {
    expect(resolveExportDarkMode(override, colorSchema)).toBe(expected)
  })

  it.each([
    ['auto', false],
    ['light', false],
    ['dark', true],
  ] as const)('preserves the default for "%s"', (colorSchema, expected) => {
    expect(resolveExportDarkMode(undefined, colorSchema)).toBe(expected)
  })

  it.each([
    ['auto', true, true],
    ['light', true, true],
    ['dark', false, true],
  ] as const)('preserves existing override behavior for "%s"', (colorSchema, override, expected) => {
    expect(resolveExportDarkMode(override, colorSchema)).toBe(expected)
  })
})

describe('resolveExportPages', () => {
  const makeSlides = (frontmatters: Record<string, any>[]) =>
    frontmatters.map((frontmatter, index) => ({
      index,
      frontmatter,
      content: '',
      title: `Slide ${index + 1}`,
    }) as unknown as SlideInfo)

  it('excludes slides with export: false even when withClicks is true', () => {
    const slides = makeSlides([
      {},
      { export: false },
      {
        export: { clicks: true },
      },
      {
        export: { clicks: [] },
      },
      { export: true },
    ])
    expect(resolveExportPages(slides.length, slides, undefined, false)).toEqual([1, 3, 5])
    expect(resolveExportPages(slides.length, slides, undefined, true)).toEqual([1, 3, 5])
    expect(resolveExportPages(slides.length, slides, '2-4', true)).toEqual([3])
  })

  it('respects headmatter and defaults precedence with per-slide overrides', () => {
    const headmatter = { export: false }
    const slides = makeSlides([
      headmatter,
      {},
      { export: true },
      {
        export: {
          clicks: [0, 2],
        },
      },
    ])
    expect(resolveExportPages(slides.length, slides, undefined, true, headmatter)).toEqual([3, 4])

    const withClicksHeadmatter = {
      export: { clicks: true },
    }
    const slides2 = makeSlides([
      withClicksHeadmatter,
      { export: false },
      {
        export: { clicks: false },
      },
    ])
    expect(resolveExportPages(slides2.length, slides2, undefined, false, withClicksHeadmatter)).toEqual([1, 3])
    expect(getSlideExportOption(slides2[1], withClicksHeadmatter)).toBe(false)
    expect(getSlideExportOption(slides2[2], withClicksHeadmatter)).toEqual({ clicks: false })
  })
})
