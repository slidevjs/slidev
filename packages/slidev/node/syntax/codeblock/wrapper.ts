import { defineCodeblockTransformer } from '@slidev/types'
import { escapeVueInCode, extractBracedExpression, normalizeRangeStr, quoteAttribute, RE_CODE_TITLE } from '../utils'

const RE_BLOCK_INFO = new RegExp([
  /^([\w'#+-]+)?([ \w\t'-]*)/.source,
  `(?:${RE_CODE_TITLE.source})?`,
  /[ \t]*(?:\{([\w,|\-* \t]+)\})?[ \t]*/.source,
].join(''))

export default defineCodeblockTransformer(async ({ info, renderHighlighted }) => {
  const match = info.match(RE_BLOCK_INFO)!
  const [, lang = '', meta = '', title = '', rangeStr = ''] = match
  let rest = info.slice(match[0].length)
  const options = rest.startsWith('{')
    ? extractBracedExpression(rest)
    : undefined
  if (options)
    rest = rest.slice(options.length)
  const ranges = normalizeRangeStr(rangeStr)
  const optionsProp = options
    ? `v-bind="${options.replaceAll('"', '&quot;')}"`
    : ''
  const code = await renderHighlighted({ info: `${lang} ${meta}${rest}` })
  return `<CodeBlockWrapper ${optionsProp} title=${quoteAttribute(title)} :ranges='${JSON.stringify(ranges)}'>${escapeVueInCode(code)}</CodeBlockWrapper>`
})
