import type { FrontmatterStyle, SlidevDetectedFeatures, SlidevMarkdown, SlidevPreparserExtension, SourceSlideInfo } from '@slidev/types'
import { ensurePrefix } from '@antfu/utils'
import YAML from 'yaml'

const RE_FRONTMATTER = /^---.*\r?\n((?:[^\n]*\n)*?)---[^\S\n]*(?=\n|$)/
const RE_YAML_CODEBLOCK = /^\s*```ya?ml([\s\S]*?)```/
const RE_DOLLAR_INLINE = /\$.*?\$/
const RE_DOLLAR_BLOCK = /\$\$/
const RE_MONACO_BLOCK = /\{monaco.*\}/
const RE_MONACO_TAG = /<Monaco\b/
const RE_TWEET_TAG = /<Tweet\b/
const RE_BLUESKY_TAG = /<BlueSky\b/
const RE_MERMAID_CODEBLOCK = /^[ \t]*(?:`{3,}|~{3,})mermaid\b/m
const RE_MERMAID_TAG = /<Mermaid\b/
const RE_COMMENT_BLOCK_START = /^ {0,3}<!--/
const RE_LIST_ITEM = /^ {0,3}(?:[-+*]|\d+[.)])(?:[ \t]|$)/
const RE_LINK_REF_DEF = /^ {0,3}\[[^\]]+\]:/
// Earlier alternatives protect literal comment markers in inline Markdown and HTML.
const RE_INLINE_TOKEN = new RegExp([
  /\\[\\<`]/.source,
  /(?<!`)(`+)(?!`)[\s\S]+?(?<!`)\1(?!`)/.source,
  /<[a-z](?:[^"'<>]|"[^"]*"|'[^']*')*>/.source,
  /\]\(\s*(?:<[^>]*>|(?!<)(?:[^\s()]|\([^\s()]*\))+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/.source,
  /<!--(?:-?>|[\s\S]*?-->)/.source,
].join('|'), 'gi')
const RE_HEADING = /^(#+) (.*)$/m
const RE_CLOSING_HASHES = /(?:^|[ \t])#+[ \t]*$/
const RE_CODE_FENCE_START = /^([ \t]*)(`{3,}|~{3,})/
const RE_PREFORMATTED_START = /^[ \t]*<pre(?:[\t >]|$)/i
const RE_PREFORMATTED_END = /<\/pre\s*>/i
const RE_LEADING_FENCE = /^\s*(?:`+|~+)/
const RE_TILDE_FENCE = /^ {0,3}~~~/
const RE_SHALLOW_FENCE_INDENT = /^ {0,3}(?=[`~])/
// GFM table delimiter row without a leading pipe, such as `--- | ---`
const RE_TABLE_DELIMITER_ROW = /^-+:?[ \t]*\|(?:[ \t]*:?-+:?[ \t]*\|)*(?:[ \t]*:?-+:?)?$/
// Indented code, headings, quotes, lists and comments can't be a table header row
const RE_NOT_TABLE_HEADER = /^(?: {4}| {0,3}(?:\t|#{1,6}[ \t]|>|<!--|[-*+][ \t]|\d{1,9}[.)][ \t]))/
const RE_ESCAPED_PIPE = /\\\|/g
const RE_OUTER_PIPE = /^\||\|$/g
const RE_CRLF = /\r?\n/g
const RE_BOM = /^\uFEFF/

export interface SlidevParserOptions {
  noParseYAML?: boolean
  preserveCR?: boolean
}

function advanceHtmlCommentState(line: string, inHtmlComment: boolean) {
  let cursor = 0

  while (cursor < line.length) {
    if (inHtmlComment) {
      const end = line.indexOf('-->', cursor)
      if (end < 0)
        return true
      inHtmlComment = false
      cursor = end + 3
    }
    else {
      const start = line.indexOf('<!--', cursor)
      if (start < 0)
        return false
      const end = line.indexOf('-->', start + 4)
      if (end < 0)
        return true
      cursor = end + 3
    }
  }

  return inHtmlComment
}

function countTableCells(row: string) {
  return row.trim().replace(RE_ESCAPED_PIPE, '-').replace(RE_OUTER_PIPE, '').split('|').length
}

function isTableDelimiterRow(lines: string[], index: number) {
  if (!RE_TABLE_DELIMITER_ROW.test(lines[index].trimEnd()))
    return false
  // The header row is right above with as many cells, and a separator is not a header row
  const header = lines[index - 1]
  return !!header?.includes('|')
    && !header.startsWith('---')
    && !RE_NOT_TABLE_HEADER.test(header)
    && countTableCells(header) === countTableCells(lines[index])
}

function isClosingFence(line: string, opening: string) {
  const fence = opening.trimStart()
  const shallow = RE_SHALLOW_FENCE_INDENT.test(opening)
  // Openers indented further, as in nested lists, still need the same indentation
  if (!shallow && !line.startsWith(opening))
    return false
  const rest = shallow
    ? line.replace(RE_SHALLOW_FENCE_INDENT, '')
    : line.slice(opening.length - fence.length)
  // Only fence characters and trailing whitespace: a closing fence has no info string
  const run = rest.trimEnd()
  return run.length >= fence.length && run === fence[0].repeat(run.length)
}

function isBacktickCodeFence(line: string) {
  const fence = line.match(RE_LEADING_FENCE)![0]
  // Backtick fence info strings cannot contain backticks, so ```inline``` is inline code
  return !line.slice(fence.length).includes('`')
}

function stripInlineComments(text: string, replacement: string) {
  if (!text.includes('<!--'))
    return text
  return text.replace(RE_INLINE_TOKEN, token => token.startsWith('<!--')
    ? replacement
    : token)
}

function findUnclosedCommentStart(text: string) {
  if (!text.includes('<!--'))
    return -1
  const residual = text.replace(RE_INLINE_TOKEN, token => ' '.repeat(token.length))
  return residual.indexOf('<!--')
}

function matchCodeFence(line: string) {
  const opening = line.match(RE_CODE_FENCE_START)
  if (opening?.[2][0] === '`' && !isBacktickCodeFence(line))
    return null
  return opening
}

function continuesParagraph(line: string) {
  return !!line.trim()
    && !RE_COMMENT_BLOCK_START.test(line)
    && !RE_HEADING.test(line)
    && !RE_LIST_ITEM.test(line)
    && !RE_LINK_REF_DEF.test(line)
    && !matchCodeFence(line)
    && !RE_PREFORMATTED_START.test(line)
}

/** Scan visible blocks once for the first heading and image references. */
function extractSlideMetadata(content: string, frontmatter: Record<string, any>) {
  let heading: RegExpMatchArray | null = null
  const hasComments = content.includes('<!--')
  const lines = content.split(RE_CRLF)
  const result: string[] = []
  let inPreformattedHtml = false

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]

    if (inPreformattedHtml || RE_PREFORMATTED_START.test(line)) {
      inPreformattedHtml = !RE_PREFORMATTED_END.test(line)
      continue
    }

    const opening = matchCodeFence(line)
    if (opening) {
      const [opener, indent] = opening
      let j = i + 1
      for (; j < lines.length; j++) {
        if (isClosingFence(lines[j], opener))
          break
      }
      if (j < lines.length || RE_SHALLOW_FENCE_INDENT.test(opener)) {
        i = j
      }
      else {
        while (i + 1 < lines.length && (!lines[i + 1].trim() || lines[i + 1].startsWith(indent)))
          i++
      }
      continue
    }

    // Check the original marker so removing a comment cannot create a heading.
    const match = line.match(RE_HEADING)
    if (match) {
      heading ??= match
    }
    else if (RE_COMMENT_BLOCK_START.test(line)) {
      while (true) {
        while (!line.includes('-->') && i + 1 < lines.length)
          line = lines[++i]
        const end = line.indexOf('-->')
        if (end < 0) {
          line = ''
          i = lines.length
          break
        }
        line = line.slice(end + 3)
        const unclosed = findUnclosedCommentStart(line)
        if (unclosed < 0)
          break
        result.push(stripInlineComments(line.slice(0, unclosed), ' '))
        line = line.slice(unclosed)
      }
    }
    else if (hasComments && line.trim() && !RE_LINK_REF_DEF.test(line)) {
      // Inline code and comments may span soft breaks, but not block boundaries.
      while (i + 1 < lines.length && continuesParagraph(lines[i + 1]))
        line += `\n${lines[++i]}`
    }

    // Keep !<!-- -->[link](url) from becoming an image.
    result.push(stripInlineComments(line, ' '))
  }

  return {
    heading,
    images: collectImages(result.join('\n'), frontmatter),
  }
}

export function stringify(data: SlidevMarkdown) {
  return `${data.slides.map(stringifySlide).join('\n').trim()}\n`
}

export function stringifySlide(data: SourceSlideInfo, idx = 0) {
  return (data.raw.startsWith('---') || idx === 0)
    ? data.raw
    : `---\n${ensurePrefix('\n', data.raw)}`
}

export function prettifySlide(data: SourceSlideInfo) {
  const trimed = data.content.trim()
  data.content = trimed
    ? `\n${data.content.trim()}\n`
    : ''
  // A document with only comments has no contents, `nullStr` avoids printing `null` for it
  const doc = data.frontmatterDoc
  const frontmatter = doc?.toString(doc.contents
    ? {}
    : { nullStr: '' }).trim()
  data.raw = frontmatter
    ? data.frontmatterStyle === 'yaml'
      ? `\`\`\`yaml\n${frontmatter}\n\`\`\`\n${data.content}`
      : `---\n${frontmatter}\n---\n${data.content}`
    : data.content
  if (data.note)
    data.raw += `\n<!--\n${data.note.trim()}\n-->\n`
  return data
}

export function prettify(data: SlidevMarkdown) {
  data.slides.forEach(prettifySlide)
  return data
}

/**
 * Update frontmatter patch and preserve YAML comments.
 */
export function updateFrontmatterPatch(source: SourceSlideInfo, frontmatter: Record<string, any>) {
  let doc = source.frontmatterDoc
  if (!doc) {
    source.frontmatterStyle = 'frontmatter'
    source.frontmatterDoc = doc = new YAML.Document({})
  }
  for (const [key, value] of Object.entries(frontmatter)) {
    source.frontmatter[key] = value
    if (value == null) {
      doc.delete(key)
    }
    else {
      const valueNode = doc.createNode(value)
      let found = false
      YAML.visit(doc.contents, {
        Pair(_key, node, path) {
          if (path.length === 1 && YAML.isScalar(node.key) && node.key.value === key) {
            node.value = valueNode
            found = true
            return YAML.visit.BREAK
          }
        },
      })
      if (!found) {
        if (!YAML.isMap(doc.contents))
          doc.contents = doc.createNode({})
        doc.contents.add(
          doc.createPair(key, valueNode),
        )
      }
    }
  }
}

function matter(code: string, options: SlidevParserOptions) {
  let type: FrontmatterStyle | undefined
  let raw: string | undefined

  let content = code
    .replace(RE_FRONTMATTER, (_, f) => {
      type = 'frontmatter'
      raw = f
      return ''
    })

  if (type !== 'frontmatter') {
    content = content
      .replace(RE_YAML_CODEBLOCK, (_, f) => {
        type = 'yaml'
        raw = f
        return ''
      })
  }

  const doc = raw && !options.noParseYAML
    ? YAML.parseDocument(raw)
    : undefined

  return {
    type,
    raw,
    doc,
    data: doc?.toJSON(),
    content,
  }
}

const IMAGE_EXTENSIONS = /\.(?:png|jpe?g|gif|svg|webp|avif|ico|bmp|tiff?)$/i
const RE_MD_IMAGE_TITLE = /\s+(?:"[^"]*"|'[^']*')\s*$/

/**
 * Strip the optional CommonMark title and the angle-bracket form from a
 * markdown image destination, so `![a](/x.png "Title")` yields `/x.png`.
 */
function normalizeMarkdownImageTarget(target: string) {
  const url = target.trim().replace(RE_MD_IMAGE_TITLE, '').trim()
  return url.startsWith('<') && url.endsWith('>')
    ? url.slice(1, -1).trim()
    : url
}

/**
 * Read the inside of `![alt](...)` starting just after `(`, keeping balanced
 * parentheses and `<...>` destinations instead of stopping at the first `)`.
 */
function readMarkdownImageTarget(content: string, start: number): string | undefined {
  let depth = 1
  let inAngle = false
  let titleQuote: string | undefined

  for (let i = start; i < content.length; i++) {
    const char = content[i]
    if (char === '\\') {
      i++
      continue
    }
    if (inAngle) {
      if (char === '>')
        inAngle = false
      else if (char === '\n')
        return undefined
      continue
    }
    if (titleQuote) {
      if (char === titleQuote)
        titleQuote = undefined
      continue
    }
    if (char === '<' && !content.slice(start, i).trim()) {
      inAngle = true
    }
    else if ((char === '"' || char === '\'') && /\s/.test(content[i - 1] ?? '')) {
      titleQuote = char
    }
    else if (char === '(') {
      depth++
    }
    else if (char === ')') {
      depth--
      if (depth === 0)
        return content.slice(start, i)
    }
  }
  return undefined
}

/**
 * Extract image URLs from slide content and frontmatter.
 */
export function extractImagesUsage(content: string, frontmatter: Record<string, any>): string[] {
  return extractSlideMetadata(content, frontmatter).images
}

function collectImages(stripped: string, frontmatter: Record<string, any>) {
  const images = new Set<string>()

  // Collect from frontmatter keys
  for (const key of ['image', 'backgroundImage', 'background']) {
    const raw = frontmatter[key]
    const val = typeof raw === 'string'
      ? raw
      : key === 'image' && typeof raw?.src === 'string'
        ? raw.src
        : undefined
    if (val && !val.startsWith('data:')) {
      // For `background`, only include if it looks like an image URL
      if (key === 'background') {
        if (IMAGE_EXTENSIONS.test(val) || val.startsWith('/') || val.startsWith('http'))
          images.add(val)
      }
      else {
        images.add(val)
      }
    }
  }

  // Markdown images: ![alt](url), ![alt](url "title"), ![alt](<url>)
  const imageStart = /!\[[^\]]*\]\(/g
  let match = imageStart.exec(stripped)
  while (match) {
    const start = match.index + match[0].length
    const target = readMarkdownImageTarget(stripped, start)
    if (target !== undefined) {
      imageStart.lastIndex = start + target.length + 1
      const url = normalizeMarkdownImageTarget(target)
      if (url && !url.startsWith('data:'))
        images.add(url)
    }
    match = imageStart.exec(stripped)
  }

  // Vue component props: src="url", image="url"
  for (const [, url] of stripped.matchAll(/\b(?:src|image)=["']([^"']+)["']/g)) {
    if (url && !url.startsWith('data:') && !url.includes('{{') && IMAGE_EXTENSIONS.test(url))
      images.add(url.trim())
  }

  // Vue bound props: :src="'/path/to/img.png'"
  for (const [, url] of stripped.matchAll(/:(?:src|image)=["']'([^']+)'["']/g)) {
    if (url && !url.startsWith('data:') && IMAGE_EXTENSIONS.test(url))
      images.add(url.trim())
  }

  // CSS url() with image extension filter
  for (const [, url] of stripped.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    if (url && !url.startsWith('data:') && IMAGE_EXTENSIONS.test(url))
      images.add(url.trim())
  }

  return Array.from(images)
}

export function detectFeatures(code: string): SlidevDetectedFeatures {
  return {
    katex: !!code.match(RE_DOLLAR_INLINE) || !!code.match(RE_DOLLAR_BLOCK),
    monaco: RE_MONACO_BLOCK.test(code) || RE_MONACO_TAG.test(code)
      ? scanMonacoReferencedMods(code)
      : false,
    tweet: !!code.match(RE_TWEET_TAG),
    bluesky: !!code.match(RE_BLUESKY_TAG),
    mermaid: RE_MERMAID_CODEBLOCK.test(code) || RE_MERMAID_TAG.test(code),
  }
}

/**
 * Detect slide content that was parsed as frontmatter because the blank line
 * after `---` is missing, e.g. `---\n<!-- note -->\n\n---`.
 */
function isMisplacedFrontmatter(type: FrontmatterStyle | undefined, raw: string | undefined, data: unknown) {
  if (type !== 'frontmatter' || !raw?.trim())
    return false
  if (raw.trimStart().startsWith('<!--'))
    return true
  return data != null && (typeof data !== 'object' || Array.isArray(data))
}

/**
 * Keys produced by an HTML comment written inside frontmatter,
 * e.g. `layout: center\n<!-- note -->` gives `{ "<!-- note -->": null }`.
 */
function getHtmlCommentKeys(data: unknown) {
  if (data == null || typeof data !== 'object' || Array.isArray(data))
    return []
  return Object.keys(data).filter(key => key.trimStart().startsWith('<!--'))
}

function resolveFrontmatter(type: FrontmatterStyle | undefined, raw: string | undefined, data: any): Record<string, any> {
  if (isMisplacedFrontmatter(type, raw, data))
    return {}
  const commentKeys = getHtmlCommentKeys(data)
  if (!commentKeys.length)
    return data || {}
  const frontmatter = { ...data }
  for (const key of commentKeys)
    delete frontmatter[key]
  return frontmatter
}

const MISPLACED_FRONTMATTER_MESSAGE = 'Missing blank line after "---": the content below it was parsed as frontmatter and ignored. Add a blank line after "---" if it is slide content.'
const HTML_COMMENT_IN_FRONTMATTER_MESSAGE = 'HTML comments are not supported in frontmatter and were ignored. Use "#" for YAML comments.'

function checkMisplacedFrontmatter(slide: SourceSlideInfo, md: SlidevMarkdown) {
  const data = slide.frontmatterDoc?.toJSON()
  let message: string | undefined
  if (isMisplacedFrontmatter(slide.frontmatterStyle, slide.frontmatterRaw, data))
    message = MISPLACED_FRONTMATTER_MESSAGE
  else if (slide.frontmatterStyle === 'frontmatter' && getHtmlCommentKeys(data).length)
    message = HTML_COMMENT_IN_FRONTMATTER_MESSAGE
  if (!message)
    return
  md.errors ??= []
  md.errors.push({
    row: slide.start,
    message,
  })
}

export function parseSlide(raw: string, options: SlidevParserOptions = {}): Omit<SourceSlideInfo, 'filepath' | 'index' | 'start' | 'contentStart' | 'end'> {
  const matterResult = matter(raw, options)
  let note: string | undefined
  const frontmatter = resolveFrontmatter(matterResult.type, matterResult.raw, matterResult.data)
  let content = matterResult.content.trim()
  const revision = hash(raw.trim())

  const comments = Array.from(content.matchAll(/<!--([\s\S]*?)-->/g))
  if (comments.length) {
    const last = comments[comments.length - 1]
    if (last.index !== undefined && last.index + last[0].length >= content.length) {
      note = last[1].trim()
      content = content.slice(0, last.index).trim()
    }
  }

  const { heading, images } = extractSlideMetadata(content, frontmatter)
  let title
  let level
  const explicitTitle = frontmatter.title != null && frontmatter.title !== ''
    ? frontmatter.title
    : frontmatter.name != null && frontmatter.name !== ''
      ? frontmatter.name
      : undefined
  if (explicitTitle !== undefined) {
    // YAML reads an unquoted title such as `404` or `0` as a number
    title = String(explicitTitle)
  }
  else if (heading) {
    title = stripInlineComments(heading[2].replace(RE_CLOSING_HASHES, ''), '').trim()
    level = heading[1].length
  }
  if (frontmatter.level)
    level = frontmatter.level || 1

  return {
    raw,
    title,
    level,
    revision,
    content,
    contentRaw: content,
    frontmatter,
    frontmatterStyle: matterResult.type,
    frontmatterDoc: matterResult.doc,
    frontmatterRaw: matterResult.raw,
    note,
    images,
  }
}

export async function parse(
  markdown: string,
  filepath: string,
  extensions?: SlidevPreparserExtension[],
  options: SlidevParserOptions = {},
): Promise<SlidevMarkdown> {
  // a leading UTF-8 BOM would hide the headmatter, as the first line no longer starts with `---`
  markdown = markdown.replace(RE_BOM, '')
  const lines = markdown.split(options.preserveCR ? '\n' : RE_CRLF)
  const slides: SourceSlideInfo[] = []

  let start = 0
  let contentStart = 0
  let inHtmlComment = false

  async function slice(end: number) {
    if (start === end)
      return
    const raw = lines.slice(start, end).join('\n')
    const slide: SourceSlideInfo = {
      ...parseSlide(raw, options),
      filepath,
      index: slides.length,
      start,
      contentStart,
      end,
    }
    if (extensions) {
      for (const e of extensions) {
        if (e.transformSlide) {
          const newContent = await e.transformSlide(slide.content, slide.frontmatter)
          if (newContent !== undefined)
            slide.content = newContent
          if (typeof slide.frontmatter.title === 'string') {
            slide.title = slide.frontmatter.title
          }
          if (typeof slide.frontmatter.level === 'number') {
            slide.level = slide.frontmatter.level
          }
        }

        if (e.transformNote) {
          const newNote = await e.transformNote(slide.note, slide.frontmatter)
          if (newNote !== undefined)
            slide.note = newNote
        }
      }
    }
    slides.push(slide)
    start = end + 1
    contentStart = end + 1
  }

  if (extensions) {
    for (const e of extensions) {
      if (e.transformRawLines)
        await e.transformRawLines(lines)
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]
    const line = rawLine.trimEnd()
    if (inHtmlComment) {
      inHtmlComment = advanceHtmlCommentState(rawLine, true)
      continue
    }

    if (line.startsWith('---') && !isTableDelimiterRow(lines, i)) {
      await slice(i)

      const next = lines[i + 1]
      // found frontmatter, skip next dash
      if (line[3] !== '-' && next?.trim()) {
        start = i
        for (i += 1; i < lines.length; i++) {
          if (lines[i].trimEnd() === '---')
            break
        }
        contentStart = i + 1
      }
    }
    // skip code block
    else if (RE_TILDE_FENCE.test(line) || (line.trimStart().startsWith('```') && isBacktickCodeFence(line))) {
      const codeBlockLevel = line.match(RE_LEADING_FENCE)![0]
      let j = i + 1
      for (; j < lines.length; j++) {
        if (isClosingFence(lines[j], codeBlockLevel))
          break
      }
      // Update i only when code block ends
      if (j !== lines.length)
        i = j
    }
    else {
      inHtmlComment = advanceHtmlCommentState(rawLine, false)
    }
  }

  if (start <= lines.length - 1)
    await slice(lines.length)

  const md: SlidevMarkdown = {
    filepath,
    raw: markdown,
    slides,
  }
  for (const slide of slides)
    checkMisplacedFrontmatter(slide, md)
  return md
}

export function parseSync(
  markdown: string,
  filepath: string,
  options: SlidevParserOptions = {},
): SlidevMarkdown {
  markdown = markdown.replace(RE_BOM, '')
  const lines = markdown.split(options.preserveCR ? '\n' : RE_CRLF)
  const slides: SourceSlideInfo[] = []

  let start = 0
  let contentStart = 0
  let inHtmlComment = false

  function slice(end: number) {
    if (start === end)
      return
    const raw = lines.slice(start, end).join('\n')
    const slide: SourceSlideInfo = {
      ...parseSlide(raw, options),
      filepath,
      index: slides.length,
      start,
      contentStart,
      end,
    }
    slides.push(slide)
    start = end + 1
    contentStart = end + 1
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]
    const line = rawLine.trimEnd()
    if (inHtmlComment) {
      inHtmlComment = advanceHtmlCommentState(rawLine, true)
      continue
    }

    if (line.startsWith('---') && !isTableDelimiterRow(lines, i)) {
      slice(i)

      const next = lines[i + 1]
      // found frontmatter, skip next dash
      if (line[3] !== '-' && next?.trim()) {
        start = i
        for (i += 1; i < lines.length; i++) {
          if (lines[i].trimEnd() === '---')
            break
        }
        contentStart = i + 1
      }
    }
    // skip code block
    else if (RE_TILDE_FENCE.test(line) || (line.trimStart().startsWith('```') && isBacktickCodeFence(line))) {
      const codeBlockLevel = line.match(RE_LEADING_FENCE)![0]
      let j = i + 1
      for (; j < lines.length; j++) {
        if (isClosingFence(lines[j], codeBlockLevel))
          break
      }
      // Update i only when code block ends
      if (j !== lines.length)
        i = j
    }
    else {
      inHtmlComment = advanceHtmlCommentState(rawLine, false)
    }
  }

  if (start <= lines.length - 1)
    slice(lines.length)

  const md: SlidevMarkdown = {
    filepath,
    raw: markdown,
    slides,
  }
  for (const slide of slides)
    checkMisplacedFrontmatter(slide, md)
  return md
}

function scanMonacoReferencedMods(md: string) {
  const types = new Set<string>()
  const deps = new Set<string>()
  md.replace(
    /^```(\w+)\s*\{monaco([^}]*)\}\s*(\S[\s\S]*?)^```/gm,
    (full, lang = 'ts', kind: string, code: string) => {
      lang = lang.trim()
      const isDep = kind === '-run'
      if (['js', 'javascript', 'ts', 'typescript'].includes(lang)) {
        for (const [, , specifier] of code.matchAll(/\s+from\s+(["'])([/.\w@-]+)\1/g)) {
          if (specifier) {
            if (!'./'.includes(specifier))
              types.add(specifier) // All local TS files are loaded by globbing
            if (isDep)
              deps.add(specifier)
          }
        }
      }
      return ''
    },
  )
  return {
    types: Array.from(types),
    deps: Array.from(deps),
  }
}

function hash(str: string) {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i)
    hash |= 0
  }
  return hash.toString(36).slice(0, 12)
}

export * from './config'
export * from './utils'
