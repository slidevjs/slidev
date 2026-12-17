import type MarkdownExit from 'markdown-exit'

export default function MarkdownItListComment(md: MarkdownExit) {
  // The component plugin ends an HTML block at an unindented blank line,
  // even inside a list comment. Keep the closing marker in the same token.
  md.block.ruler.before('html_block', 'list_comment', (state, start, end, silent) => {
    if (!md.options.html || state.parentType !== 'list' || state.sCount[start] - state.blkIndent >= 4)
      return false
    if (!state.src.startsWith('<!--', state.bMarks[start] + state.tShift[start]))
      return false
    if (silent)
      return true

    for (let line = start; line < end; line++) {
      if (state.sCount[line] < state.blkIndent && !state.isEmpty(line))
        break
      const close = state.src.slice(state.bMarks[line], state.eMarks[line]).indexOf('-->')
      if (close >= 0) {
        state.line = line + 1
        const token = state.push('html_block', '', 0)
        token.map = [start, state.line]
        // unplugin-vue-markdown extracts script and style tags even inside HTML comments.
        const trailing = state.src.slice(state.bMarks[line] + close + 3, state.eMarks[line] + 1)
        token.content = `<!---->${trailing}`
        return true
      }
    }
    return false
  })
}
