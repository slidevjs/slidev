import { clamp, isNumber, range, uniq } from '@antfu/utils'

export * from './timesplit'

const RE_ASPECT_RATIO_SEPARATOR = /[:/x|]/
const RE_RANGE_FRAGMENT = /^(\d+)(?:\s*-\s*(\d*))?$/

function parseSafeInteger(value: string, min: number) {
  const integer = Number(value)
  return Number.isSafeInteger(integer) && integer >= min
    ? integer
    : undefined
}

/**
 * 1,3-5,8 => [1, 3, 4, 5, 8]
 */
export function parseRangeString(total: number, rangeStr?: string) {
  if (!rangeStr || rangeStr === 'all' || rangeStr === '*')
    return range(1, total + 1)

  if (rangeStr === 'none')
    return []

  const indexes: number[] = []
  for (const part of rangeStr.split(/[,;]/g)) {
    const match = RE_RANGE_FRAGMENT.exec(part.trim())
    if (!match)
      continue

    const start = parseSafeInteger(match[1], 1)
    const end = match[2] === undefined
      ? start
      : match[2] === ''
        ? total
        : parseSafeInteger(match[2], 1)

    if (start === undefined || end === undefined || start > end)
      continue

    const clampedEnd = Math.min(total, end)
    if (start <= clampedEnd)
      indexes.push(...range(start, clampedEnd + 1))
  }

  return uniq(indexes).sort((a, b) => a - b)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * A click step of `export.clicks`: a single click, or an inclusive range. `Infinity` stands for the last click.
 */
export type ExportClickStep = number | [number, number]

export interface ResolvedSlideExport {
  /**
   * Whether the slide is included in exports (`false` when `export: false`).
   */
  enabled: boolean
  /**
   * Resolved click steps: `false` for final state only, `true` for all click steps, or a list of click steps.
   */
  clicks: boolean | ExportClickStep[]
}

function parseExportClicks(value: unknown): { steps: boolean | ExportClickStep[], invalid: string[] } {
  if (typeof value === 'boolean')
    return { steps: value, invalid: [] }
  const parts = (Array.isArray(value)
    ? value
    : [value])
    .flatMap(part => String(part).split(/[,;]/g))
    .map(part => part.trim())
    .filter(Boolean)
  if (parts.length === 1 && parts[0] === 'all')
    return { steps: true, invalid: [] }
  if (parts.length === 1 && parts[0] === 'none')
    return { steps: [], invalid: [] }

  const steps: ExportClickStep[] = []
  const invalid: string[] = []
  for (const part of parts) {
    if (part === 'last') {
      steps.push(Infinity)
      continue
    }
    const match = RE_RANGE_FRAGMENT.exec(part)
    if (!match) {
      invalid.push(part)
      continue
    }
    const start = parseSafeInteger(match[1], 0)
    const end = match[2] === undefined
      ? undefined
      : match[2] === ''
        ? Infinity
        : parseSafeInteger(match[2], 0)
    // reject unsafe integers and reversed ranges like `3-1`
    if (start === undefined || (match[2] !== undefined && (end === undefined || end < start))) {
      invalid.push(part)
      continue
    }
    steps.push(end === undefined
      ? start
      : [start, end])
  }
  // `last` alone is the same as not exporting clicks
  if (steps.length && steps.every(step => step === Infinity))
    return { steps: false, invalid }
  steps.sort((a, b) => (typeof a === 'number'
    ? a
    : a[0]) - (typeof b === 'number'
    ? b
    : b[0]))
  return { steps, invalid }
}

/**
 * Merges `export` frontmatter options in precedence order (e.g. headmatter, `defaults`, per-slide).
 * Booleans override previous values; plain objects merge cleanly over plain objects.
 */
export function mergeSlideExport(...options: unknown[]): unknown {
  let result: unknown
  for (const option of options) {
    if (option == null)
      continue
    if (isPlainObject(result) && isPlainObject(option)) {
      result = {
        ...result,
        ...option,
      }
    }
    else {
      result = option
    }
  }
  return result
}

/**
 * Resolves the `export` frontmatter option of a slide against the `withClicks` export option.
 * Invalid click parts are dropped, see `validateSlideExport`.
 */
export function resolveSlideExport(exportOption: unknown, withClicks: boolean): ResolvedSlideExport {
  if (exportOption === false)
    return { enabled: false, clicks: [] }
  if (!isPlainObject(exportOption) || exportOption.clicks == null)
    return { enabled: true, clicks: withClicks }

  const { steps, invalid } = parseExportClicks(exportOption.clicks)
  if (invalid.length && Array.isArray(steps) && !steps.length)
    return { enabled: true, clicks: withClicks }
  return { enabled: true, clicks: steps }
}

/**
 * The error message for an invalid `export` frontmatter option, if any.
 */
export function validateSlideExport(exportOption: unknown): string | undefined {
  if (exportOption == null || typeof exportOption === 'boolean')
    return
  if (!isPlainObject(exportOption))
    return `Invalid \`export\` value ${JSON.stringify(exportOption)}: expected a boolean or an object such as { clicks: true | false | "0,2-3,last" }`
  if (exportOption.clicks == null)
    return
  const { invalid } = parseExportClicks(exportOption.clicks)
  if (invalid.length)
    return `Invalid \`export.clicks\` value ${JSON.stringify(exportOption.clicks)}: expected a boolean, "last", or click steps like "0,2-3,last"`
}

/**
 * The click steps to export, clamped to [clicksStart, total]
 *
 * false => [total], true => [clicksStart, ..., total], [0, [2, Infinity]] with total 4 => [0, 2, 3, 4]
 */
export function getExportClickSteps(clicks: boolean | ExportClickStep[], clicksStart: number, total: number): number[] {
  if (clicks === false)
    return [total]
  if (clicks === true)
    return range(clicksStart, total + 1)
  const steps = clicks.flatMap((step) => {
    if (typeof step === 'number') {
      return [
        clamp(step, clicksStart, total),
      ]
    }
    return range(clamp(step[0], clicksStart, total), clamp(step[1], clicksStart, total) + 1)
  })
  return uniq(steps).sort((a, b) => a - b)
}

/**
 * Accepts `16/9` `1:1` `3x4`
 */
export function parseAspectRatio(str: string | number) {
  if (isNumber(str)) {
    if (!Number.isFinite(str) || str <= 0)
      throw new Error(`Invalid aspect ratio "${str}"`)
    return str
  }
  const trimmed = str.trim()
  if (trimmed && !Number.isNaN(+trimmed)) {
    const ratio = +trimmed
    if (!Number.isFinite(ratio) || ratio <= 0)
      throw new Error(`Invalid aspect ratio "${str}"`)
    return ratio
  }
  const parts = trimmed.split(RE_ASPECT_RATIO_SEPARATOR)
  const [wStr = '', hStr = ''] = parts
  const w = Number(wStr.trim())
  const h = Number(hStr.trim())

  if (parts.length !== 2 || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0)
    throw new Error(`Invalid aspect ratio "${str}"`)

  return w / h
}
