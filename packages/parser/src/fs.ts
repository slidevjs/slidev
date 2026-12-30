import type {
  PreparserExtensionLoader,
  SlideInfo,
  SlidevData,
  SlidevMarkdown,
  SlidevPreparserExtension,
  SourceSlideInfo,
} from '@slidev/types'
import { existsSync } from 'node:fs'
import { glob, readFile, stat, writeFile } from 'node:fs/promises'
import { slash, uniq } from '@antfu/utils'
import { dirname, isAbsolute, relative, resolve } from 'pathe'
import YAML from 'yaml'
import { detectFeatures, mergeSlideExport, parse, parseRangeString, stringify, validateSlideExport } from './core'

/**
 * Whether `filePath` resolves inside any of `roots` (no `..` escape).
 * Inlined here (rather than imported from the `slidev` package) because
 * `@slidev/parser` must stay independent of `@slidev/slidev`.
 */
export function isPathInsideRoots(filePath: string, roots: string[]): boolean {
  return roots.some((root) => {
    const rel = relative(root, filePath)
    return rel === '' || (!!rel && !rel.startsWith('..') && !isAbsolute(rel))
  })
}

const RE_FRONTMATTER_START = /^\uFEFF?---(?:[^-].*)?$/
const RE_BLANK_LINE = /^\s*$/
const RE_FRONTMATTER_END = /^---$/
const RE_CRLF = /\r?\n/g
const RE_GLOB = /[*?[{]/

const naturalCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

async function expandSrcGlob(pattern: string, cwd: string, excludePath: string): Promise<string[]> {
  const matches: string[] = []
  for await (const entry of glob(pattern, { cwd, withFileTypes: true })) {
    const matchPath = slash(resolve(entry.parentPath, entry.name))
    if (matchPath === excludePath)
      continue
    if (entry.isFile()) {
      matches.push(matchPath)
    }
    else if (entry.isSymbolicLink()) {
      try {
        if ((await stat(matchPath)).isFile())
          matches.push(matchPath)
      }
      catch {
        // Ignore broken symlinks
      }
    }
  }
  return uniq(matches).sort((a, b) => naturalCollator.compare(a, b) || (a < b
    ? -1
    : a > b
      ? 1
      : 0))
}

export * from './core'

let preparserExtensionLoader: PreparserExtensionLoader | null = null

export function injectPreparserExtensionLoader(fn: PreparserExtensionLoader) {
  preparserExtensionLoader = fn
}

export interface LoadRootsInfo {
  roots: string[]
  userRoot: string
  /**
   * Roots to look up `setup/*` files in. Defaults to `roots`. Optional for
   * backward compatibility with other `@slidev/parser` consumers.
   */
  setupRoots?: string[]
  /**
   * When provided, `src:` includes resolving outside these roots are
   * rejected (recorded as an error) instead of being loaded. Optional for
   * backward compatibility with other `@slidev/parser` consumers.
   */
  allowedRoots?: string[]
}

/**
 * Slidev data without config and themeMeta,
 * because config and themeMeta depends on the theme to be loaded.
 */
export type LoadedSlidevData = Omit<SlidevData, 'config' | 'themeMeta'>

/**
 * Numbers in a `src:` range that point at no slide, such as `0` in `#0,2` or
 * `1.5` in `#1.5`. `parseRangeString` skips those fragments, so they are read
 * here as plain numbers to keep reporting them as missing slides.
 */
function findMissingSlideIndexes(total: number, range?: string) {
  const missing: number[] = []
  if (!range)
    return missing
  for (const part of range.split(/[,;]/g)) {
    const [start, end] = part.split('-', 2)
    const stop = !part.includes('-')
      ? +start + 1
      : end
        ? +end + 1
        : total + 1
    for (let index = +start; index < stop && index <= total; index++) {
      if (!Number.isInteger(index) || index < 1)
        missing.push(index)
    }
  }
  return missing
}

export async function load(
  options: LoadRootsInfo,
  filepath: string,
  sources: Record<string, string> | ((path: string) => Promise<string>) = {},
  mode?: string,
): Promise<LoadedSlidevData> {
  const loadSource = typeof sources === 'function'
    ? sources
    : async (path: string) => sources[path] ?? readFile(path, 'utf-8')

  const markdown = await loadSource(filepath)

  let extensions: SlidevPreparserExtension[] | undefined
  if (preparserExtensionLoader) {
    // #703
    // identify the headmatter, to be able to load preparser extensions
    // (strict parsing based on the parsing code)
    const lines = markdown.split(RE_CRLF)
    let hm = ''
    if (RE_FRONTMATTER_START.test(lines[0]) && !lines[1]?.match(RE_BLANK_LINE)) {
      let hEnd = 1
      while (hEnd < lines.length && !RE_FRONTMATTER_END.test(lines[hEnd].trimEnd()))
        hEnd++
      hm = lines.slice(1, hEnd).join('\n')
    }
    const o = YAML.parse(hm) as Record<string, unknown> ?? {}
    extensions = await preparserExtensionLoader(options.setupRoots ?? options.roots, o, filepath, mode)
  }

  const markdownFiles: Record<string, SlidevMarkdown> = {}
  const watchFiles: Record<string, Set<number>> = {}
  const slides: SlideInfo[] = []

  async function loadMarkdown(path: string, range?: string, frontmatterOverride?: Record<string, unknown>, importers?: SourceSlideInfo[]) {
    let md = markdownFiles[path]
    if (!md) {
      const raw = await loadSource(path)
      md = await parse(raw, path, extensions)
      markdownFiles[path] = md
      watchFiles[path] = new Set()
    }

    const directImporter = importers?.at(-1)
    const indexes = uniq([
      ...parseRangeString(md.slides.length, range),
      ...findMissingSlideIndexes(md.slides.length, range),
    ]).sort((a, b) => a - b)
    for (const index of indexes) {
      const subSlide = md.slides[index - 1]
      if (!subSlide) {
        // Only indexes from `findMissingSlideIndexes`, such as `#0` or `#1.5`,
        // reach here without a slide.
        md.errors ??= []
        md.errors.push({
          row: 0,
          message: `Slide ${index} does not exist in "${path}", which has ${md.slides.length} slides`,
        })
        continue
      }
      try {
        await loadSlide(md, subSlide, frontmatterOverride, importers)
      }
      catch (e) {
        md.errors ??= []
        md.errors.push({
          row: subSlide.start,
          message: `Error when loading slide: ${e}`,
        })
        continue
      }
      if (directImporter)
        (directImporter.imports ??= []).push(subSlide)
    }

    return md
  }

  async function loadSlide(md: SlidevMarkdown, slide: SourceSlideInfo, frontmatterOverride?: Record<string, unknown>, importChain?: SourceSlideInfo[]) {
    if (slide.frontmatter.disabled || slide.frontmatter.hide)
      return
    if (slide.frontmatter.src) {
      const [rawPath, rangeRaw] = slide.frontmatter.src.split('#')
      const baseDir = rawPath.startsWith('/')
        ? options.userRoot
        : dirname(slide.filepath)
      const relPath = rawPath.startsWith('/')
        ? rawPath.substring(1)
        : rawPath

      frontmatterOverride = {
        ...slide.frontmatter,
        ...frontmatterOverride,
      }
      delete frontmatterOverride.src

      const isGlob = RE_GLOB.test(rawPath)
      const paths = isGlob
        ? await expandSrcGlob(relPath, baseDir, slide.filepath)
        : [
            slash(resolve(baseDir, relPath)),
          ]

      if (isGlob && paths.length === 0) {
        md.errors ??= []
        md.errors.push({
          row: slide.start,
          message: `Imported markdown glob matched no files: ${slash(resolve(baseDir, relPath))}`,
        })
        return
      }

      const ancestorPaths = new Set((importChain ?? []).map(s => s.filepath))
      const nextImportChain = importChain
        ? [...importChain, slide]
        : [slide]

      for (const path of paths) {
        if (path === slide.filepath || ancestorPaths.has(path)) {
          md.errors ??= []
          md.errors.push({
            row: slide.start,
            message: `Circular import detected for "${slide.frontmatter.src}" (${path})`,
          })
          continue
        }

        if (options.allowedRoots && !isPathInsideRoots(path, options.allowedRoots)) {
          md.errors ??= []
          md.errors.push({
            row: slide.start,
            message: `Imported markdown escapes the project root: ${path}`,
          })
        }
        else if (!isGlob && !existsSync(path)) {
          md.errors ??= []
          md.errors.push({
            row: slide.start,
            message: `Imported markdown file not found: ${path}`,
          })
        }
        else {
          await loadMarkdown(path, rangeRaw, frontmatterOverride, nextImportChain)
        }
      }
    }
    else {
      const mergedExport = mergeSlideExport(slide.frontmatter.export, frontmatterOverride?.export)
      const frontmatter: Record<string, any> = {
        ...slide.frontmatter,
        ...frontmatterOverride,
        ...(mergedExport !== undefined
          ? { export: mergedExport }
          : {}),
      }
      for (const value of [
        frontmatter.export,
        typeof frontmatter.defaults === 'object' && frontmatter.defaults !== null && !Array.isArray(frontmatter.defaults)
          ? (frontmatter.defaults as Record<string, unknown>).export
          : undefined,
      ]) {
        const exportError = validateSlideExport(value)
        if (exportError) {
          md.errors ??= []
          md.errors.push({
            row: slide.start,
            message: exportError,
          })
        }
      }
      slides.push({
        frontmatter,
        content: slide.content,
        revision: slide.revision,
        frontmatterRaw: slide.frontmatterRaw,
        note: slide.note,
        title: slide.title,
        level: slide.level,
        index: slides.length,
        importChain,
        source: slide,
      })
    }
  }

  const entry = await loadMarkdown(slash(filepath))

  const headmatter = { ...entry.slides[0]?.frontmatter }
  if (slides[0]?.title)
    headmatter.title ??= slides[0].title

  // Nested slides continue down the current column; a subsequent nested `src:` import starts a new one.
  let col = 0
  let row = 0
  for (let i = 0; i < slides.length; i++) {
    if (i > 0) {
      const prevRoot = slides[i - 1].importChain?.[0]
      const currRoot = slides[i].importChain?.[0]
      const isSubsequentNestedImport = Boolean(
        currRoot?.frontmatter.nested
        && prevRoot?.frontmatter.nested
        && currRoot !== prevRoot,
      )
      if (slides[i].frontmatter.nested && !isSubsequentNestedImport) {
        row++
      }
      else {
        row = 0
        col++
      }
    }
    slides[i].gridCol = col
    slides[i].gridRow = row
  }

  return {
    slides,
    entry,
    headmatter,
    features: detectFeatures(slides.map(s => s.source.raw).join('\n')),
    markdownFiles,
    watchFiles,
  }
}

export async function save(markdown: SlidevMarkdown) {
  const fileContent = stringify(markdown)
  await writeFile(markdown.filepath, fileContent, 'utf-8')
  return fileContent
}
