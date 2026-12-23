import type MagicString from 'magic-string-stack'
import type MarkdownExit from 'markdown-exit'
import { SourceMapConsumer } from 'source-map-js'

// A `<v-drag>` component tag or a `v-drag` directive, matched in a single pass
// so that every match offset refers to the unmodified token content.
const dragRegex = /<(v-?drag-?\w*)([\s>])|(?<![</\w])v-drag(=".*?")?/gi

export default function MarkdownItVDrag(md: MarkdownExit, markdownTransformMap: Map<string, MagicString>) {
  const visited = new WeakSet()
  const sourceMapConsumers = new WeakMap<MagicString, SourceMapConsumer>()

  function getSourceMapConsumer(id: string | undefined) {
    const s = id && markdownTransformMap.get(id)
    if (!s)
      return undefined
    let smc = sourceMapConsumers.get(s)
    if (smc)
      return smc
    const sourceMap = s.generateMap()
    smc = new SourceMapConsumer({
      ...sourceMap,
      version: sourceMap.version.toString(),
      sourcesContent: sourceMap.sourcesContent?.map(content => content ?? ''),
    })
    sourceMapConsumers.set(s, smc)
    return smc
  }

  const _parse = md.parse
  md.parse = function (src, env) {
    const smc = getSourceMapConsumer(env?.id)
    // A generated line past the file (the exclusive end of a block that ends
    // the slide) is unmapped. `null - 1` is -1, and `Math.max(start + 1, -1)`
    // then shrinks the range to a single line, so the write-back misses `v-drag`.
    const toOriginalPos = (line: number) => {
      if (!smc)
        return line
      const mapped = smc.originalPositionFor({ line: line + 1, column: 0 }).line
      return mapped == null || mapped <= 0
        ? null
        : mapped - 1
    }
    function toMarkdownSource(map: [number, number], idx: number) {
      const start = toOriginalPos(map[0]) ?? map[0]
      let end = toOriginalPos(map[1])
      if (end == null) {
        end = start + 1
        for (let line = map[1] - 1; line > map[0]; line--) {
          const mapped = toOriginalPos(line)
          if (mapped != null) {
            end = mapped + 1
            break
          }
        }
      }
      return `[${start},${Math.max(start + 1, end)},${idx}]`
    }

    // Each match gets its own `markdownSource`, with `idx` being its offset in the token content
    function tagDragElements(content: string, map: [number, number], offset = 0) {
      return content.replace(dragRegex, (full, tag, space, value, idx) => {
        const source = toMarkdownSource(map, offset + idx)
        return tag
          ? `<${tag} :markdownSource="${source}"${space}`
          : `v-drag${value ?? ''} :markdownSource="${source}"`
      })
    }

    return _parse.call(this, src, env)
      .map((token) => {
        if (!['html_block', 'html_inline', 'inline'].includes(token.type) || !token.content.includes('drag') || visited.has(token))
          return token

        const map = token.map!
        // Inline tokens render their children, so tag each HTML child at its
        // own position in the inline content.
        let cursor = 0
        for (const child of token.children ?? []) {
          if (child.type !== 'html_inline')
            continue
          const found = token.content.indexOf(child.content, cursor)
          const offset = found < 0
            ? cursor
            : found
          cursor = offset + child.content.length
          child.content = tagDragElements(child.content, map, offset)
        }
        token.content = tagDragElements(token.content, map)

        visited.add(token)
        return token
      })
  }
}
