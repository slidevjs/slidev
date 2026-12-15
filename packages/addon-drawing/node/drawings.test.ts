import type { ResolvedSlidevOptions } from '@slidev/types'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isSafeDrawingKey, loadDrawings, writeDrawings } from './drawings'

function createOptions(entry: string, persist: string | false = '.slidev/drawings/slides'): ResolvedSlidevOptions {
  return {
    entry,
    data: {
      config: {
        canvasWidth: 980,
        aspectRatio: 16 / 9,
        drawings: {
          persist,
        },
      },
    },
  } as unknown as ResolvedSlidevOptions
}

describe('isSafeDrawingKey', () => {
  it('accepts numeric keys', () => expect(isSafeDrawingKey('/deck/.slidev/drawings', '3')).toBe(true))
  it('rejects traversal', () => expect(isSafeDrawingKey('/deck/.slidev/drawings', '../../evil')).toBe(false))
  it('rejects separators', () => expect(isSafeDrawingKey('/deck/.slidev/drawings', 'a/b')).toBe(false))
  it('rejects empty keys', () => expect(isSafeDrawingKey('/deck/.slidev/drawings', '')).toBe(false))
  it('rejects non-numeric keys', () => expect(isSafeDrawingKey('/deck/.slidev/drawings', 'abc')).toBe(false))
})

describe('writeDrawings', () => {
  let tempDir: string
  let options: ResolvedSlidevOptions
  let drawingsDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidev-drawings-'))
    options = createOptions(join(tempDir, 'slides.md'))
    drawingsDir = join(tempDir, '.slidev/drawings/slides')
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await rm(tempDir, { recursive: true, force: true })
  })

  it('writes persisted SVG files for non-empty drawings', async () => {
    await writeDrawings(options, {
      1: '<path d="M0 0 L10 10" />',
    })

    const file = join(drawingsDir, '1.svg')
    expect(existsSync(file)).toBe(true)
    expect(await readFile(file, 'utf-8')).toBe(
      '<svg width="980" height="551" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">\n<path d="M0 0 L10 10" />\n</svg>',
    )
  })

  it('removes persisted SVG files when cleared with empty, whitespace, or undefined values', async () => {
    await writeDrawings(options, {
      1: '<path d="M1 1" />',
      2: '<path d="M2 2" />',
      3: '<path d="M3 3" />',
      4: '<path d="M4 4" />',
    })

    await writeDrawings(options, {
      1: '',
      2: '   \n  ',
      3: undefined,
    })

    expect(existsSync(join(drawingsDir, '1.svg'))).toBe(false)
    expect(existsSync(join(drawingsDir, '2.svg'))).toBe(false)
    expect(existsSync(join(drawingsDir, '3.svg'))).toBe(false)
    expect(existsSync(join(drawingsDir, '4.svg'))).toBe(true)
  })

  it('does not throw or create the drawings directory when clearing a non-existent drawing', async () => {
    await expect(writeDrawings(options, { 1: '' })).resolves.toBeDefined()
    expect(existsSync(drawingsDir)).toBe(false)
  })

  it('ignores unsafe keys on both writes and deletes', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const outsideFile = join(tempDir, 'outside.svg')
    await writeFile(outsideFile, '<svg></svg>', 'utf-8')

    await writeDrawings(options, {
      '../../../outside': '',
      '../../evil': '<path d="M0 0" />',
    })

    expect(existsSync(outsideFile)).toBe(true)
    expect(existsSync(join(tempDir, '.slidev/evil.svg'))).toBe(false)
    expect(existsSync(drawingsDir)).toBe(false)
    expect(warnSpy).toHaveBeenCalledTimes(2)
  })

  it('does nothing when persist is false', async () => {
    const disabled = createOptions(join(tempDir, 'slides.md'), false)
    await writeDrawings(disabled, { 1: '<path d="M0 0" />' })
    expect(existsSync(join(tempDir, '.slidev'))).toBe(false)
  })
})

describe('loadDrawings', () => {
  let tempDir: string
  let options: ResolvedSlidevOptions
  let drawingsDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'slidev-drawings-'))
    options = createOptions(join(tempDir, 'slides.md'))
    drawingsDir = join(tempDir, '.slidev/drawings/slides')
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('round-trips drawings written by writeDrawings', async () => {
    const stroke = '<path d="M0 0 L10 10" />\n<line x1="1" y1="2" x2="3" y2="4" />'
    await writeDrawings(options, { 1: stroke })

    expect(await loadDrawings(options)).toEqual({ 1: stroke })
  })

  it('handles trailing newlines and CRLF line endings without leaking closing svg tags', async () => {
    await mkdir(drawingsDir, { recursive: true })
    await writeFile(
      join(drawingsDir, '1.svg'),
      '<svg width="980" height="551">\n<path d="M1 1" />\n</svg>\n',
      'utf-8',
    )
    await writeFile(
      join(drawingsDir, '2.svg'),
      '<svg width="980" height="551">\r\n<path d="M2 2" />\r\n<path d="M3 3" />\r\n</svg>\r\n\r\n',
      'utf-8',
    )

    expect(await loadDrawings(options)).toEqual({
      1: '<path d="M1 1" />',
      2: '<path d="M2 2" />\n<path d="M3 3" />',
    })
  })

  it('returns empty object when persist is disabled or directory is missing and ignores non-numeric files', async () => {
    expect(await loadDrawings(options)).toEqual({})
    expect(await loadDrawings(createOptions(join(tempDir, 'slides.md'), false))).toEqual({})

    await mkdir(drawingsDir, { recursive: true })
    await writeFile(join(drawingsDir, 'notes.svg'), '<svg>\n<path />\n</svg>', 'utf-8')
    expect(await loadDrawings(options)).toEqual({})
  })
})
