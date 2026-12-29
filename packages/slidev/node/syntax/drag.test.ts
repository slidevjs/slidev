import MagicString from 'magic-string-stack'
import MarkdownExit from 'markdown-exit'
import { expect, it } from 'vitest'
import MarkdownItVDrag from './drag'

it('v-drag component', async () => {
  const md = MarkdownExit({ html: true })
  const map = new Map<string, MagicString>()
  md.use(MarkdownItVDrag, map)

  const result = await md.renderAsync('<v-drag>Content</v-drag>', { id: 'test' })

  expect(result).toMatchInlineSnapshot(`
    "<p><v-drag :markdownSource="[0,1,0]">Content</v-drag></p>
    "
  `)
})

it('v-drag directive', async () => {
  const md = MarkdownExit({ html: true })
  const map = new Map<string, MagicString>()
  md.use(MarkdownItVDrag, map)

  const result = await md.renderAsync('<div v-drag>Content</div>', { id: 'test' })

  expect(result).toMatchInlineSnapshot(`"<div v-drag :markdownSource="[0,1,5]">Content</div>"`)
})

it('keeps the v-drag source range when the block ends the slide', async () => {
  const md = MarkdownExit({ html: true })
  const map = new Map<string, MagicString>()
  md.use(MarkdownItVDrag, map)

  // No trailing newline: the exclusive end line of the last block is past the
  // last line the transform source map covers.
  const source = [
    '# Test',
    '',
    '<div',
    '  v-drag="[284, 248, 166, NaN]"',
    '>',
    '  V-drag element',
    '</div>',
  ].join('\n')
  const id = '/slides.md'
  map.set(id, new MagicString(source))

  const result = await md.renderAsync(source, { id })

  // [start, end, index]: end is exclusive and must include the closing tag,
  // not collapse to the line after `<div`.
  expect(result).toContain('v-drag="[284, 248, 166, NaN]" :markdownSource="[2,7,7]"')
})

async function renderDrag(source: string) {
  const md = MarkdownExit({ html: true })
  const map = new Map<string, MagicString>()
  md.use(MarkdownItVDrag, map)
  const id = '/slides.md'
  map.set(id, new MagicString(source))
  return md.renderAsync(source, { id })
}

it('tags every v-drag directive in one HTML block', async () => {
  const source = [
    '<img v-drag="[100,100,120,NaN]" src="/a.png">',
    '<img v-drag="[500,300,120,NaN]" src="/b.png">',
  ].join('\n')

  const result = await renderDrag(source)

  expect(result).toContain('<img v-drag="[100,100,120,NaN]" :markdownSource="[0,2,5]" src="/a.png">')
  expect(result).toContain('<img v-drag="[500,300,120,NaN]" :markdownSource="[0,2,51]" src="/b.png">')
})

it('keeps each v-drag directive value in one paragraph', async () => {
  const source = [
    '<span v-drag="[100,100,150,40]">A</span>',
    '<span v-drag="[500,300,150,40]">B</span>',
  ].join('\n')

  const result = await renderDrag(source)

  expect(result).toContain('<span v-drag="[100,100,150,40]" :markdownSource="[0,2,6]">A</span>')
  expect(result).toContain('<span v-drag="[500,300,150,40]" :markdownSource="[0,2,47]">B</span>')
})

it('tags every v-drag component in one HTML block', async () => {
  const source = [
    '<div>',
    '<v-drag pos="100,100,150,40">A</v-drag>',
    '<v-drag pos="500,300,150,40">B</v-drag>',
    '</div>',
  ].join('\n')

  const result = await renderDrag(source)

  expect(result).toContain('<v-drag :markdownSource="[0,4,6]" pos="100,100,150,40">A</v-drag>')
  expect(result).toContain('<v-drag :markdownSource="[0,4,46]" pos="500,300,150,40">B</v-drag>')
})

it('points each markdownSource at its own v-drag element', async () => {
  const source = [
    '<div v-drag="[10,10,50,50]">',
    '<v-drag pos="100,100,150,40">A</v-drag>',
    '<img v-drag src="/a.png">',
    '</div>',
    '',
    'Text <span v-drag="[1,2,3,4]">B</span> and <v-drag-arrow /> and <span v-drag>C</span>',
  ].join('\n')
  const lines = source.split('\n')

  const result = await renderDrag(source)
  // The same lookup the client does when it writes a new position back
  const sources = Array.from(
    result.matchAll(/:markdownSource="\[(\d+),(\d+),(\d+)\]"/g),
    ([, start, end, idx]) => lines.slice(+start, +end).join('\n').slice(+idx),
  )

  expect(sources.map(s => s.match(/^<?v-drag[-\w]*/)?.[0])).toEqual([
    'v-drag',
    '<v-drag',
    'v-drag',
    'v-drag',
    '<v-drag-arrow',
    'v-drag',
  ])
  expect(sources[2]).toMatch(/^v-drag src="\/a.png">/)
  expect(sources[5]).toMatch(/^v-drag>C/)
})
