import { realpathSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { extractImagesUsage, parse, parseSync, stringify } from '../packages/parser/src/core'
import { createServer, resolveOptions } from '../packages/slidev/node'

const visible = '## Actual heading\n\n![visible](/visible.png)'
const blankLine = '- <!--\n\n  ![hidden](ghost.png)\n  -->'

it.each([
  ['a fence', '- <!--\n  ~~~\n  -->'],
  ['a blank line', blankLine],
  ['a tab-indented image', '- <!--\n\n\t![hidden](ghost.png)\n\t-->'],
  ['an image in an ordered list', '1. <!--\n   ![hidden](ghost.png)\n   -->'],
])('ignores %s inside a list item comment when extracting metadata', async (_, comment) => {
  const markdown = `${comment}\n\n${visible}\n`
  for (const data of [
    await parse(markdown, 'slides.md'),
    parseSync(markdown, 'slides.md'),
  ]) {
    expect(data.slides[0]).toMatchObject({
      title: 'Actual heading',
      level: 2,
      images: ['/visible.png'],
      content: markdown.trim(),
    })
    expect(stringify(data)).toBe(markdown)
  }
  expect(extractImagesUsage(markdown, {})).toEqual(['/visible.png'])
})

it('keeps the next list item visible when a comment is not closed in its item', () => {
  const markdown = '- <!--\n- ![visible](/visible.png)\n- <!-- another comment -->'
  expect(extractImagesUsage(markdown, {})).toEqual(['/visible.png'])
})

it('compiles a list comment across a blank line and preserves the text after it', async () => {
  const root = realpathSync.native(await mkdtemp(join(tmpdir(), 'slidev-list-comment-')))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const entry = join(root, 'slides.md')
  await writeFile(entry, `${blankLine} Visible text\n\n## Actual heading\n`)
  const options = await resolveOptions({ entry, theme: 'none' }, 'dev')
  const server = await createServer(options, {
    server: { middlewareMode: true },
  })
  onTestFinished(() => server.close())

  const result = await server.environments.client.transformRequest(`${options.data.slides[0].source.filepath}__slidev_1.md`)
  expect(result?.code).toContain('Visible text')
  expect(result?.code).toContain('Actual heading')
  expect(result?.code).not.toContain('ghost.png')
  expect(options.utils.indexHtml).not.toContain('ghost.png')
}, 30_000)
