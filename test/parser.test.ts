import type { SlidevConfig, SlidevPreparserExtension } from '../packages/types/src'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, relative, resolve } from 'node:path'
import { objectMap, slash } from '@antfu/utils'
import fg from 'fast-glob'
import { afterEach, describe, expect, it } from 'vitest'
import { extractImagesUsage, parseSync } from '../packages/parser/src/core'
import { getDefaultConfig, load, parse, prettify, resolveConfig, stringify } from '../packages/parser/src/fs'
import { getExportClickSteps, resolveSlideExport } from '../packages/parser/src/utils'

function configDiff(v: SlidevConfig) {
  const defaults = getDefaultConfig()
  const res: Record<string, any> = {}
  for (const key of Object.keys(v) as (keyof SlidevConfig)[]) {
    if (JSON.stringify(v[key]) !== JSON.stringify(defaults[key]))
      res[key] = v[key]
  }
  return res
}

function replaceCRLF(s: string) {
  return s.replace(/\r\n/g, '\n')
}

describe('advance debounce config', () => {
  it('is disabled by default and resolves deck and nested config values', () => {
    expect(getDefaultConfig().advanceDebounce).toBe(0)
    expect(resolveConfig({}).advanceDebounce).toBe(0)
    expect(resolveConfig({ advanceDebounce: 100 }).advanceDebounce).toBe(100)
    expect(resolveConfig({
      config: { advanceDebounce: 250 },
    }).advanceDebounce).toBe(250)
  })
})

describe('math and fonts.math config', () => {
  it('defaults to katex and accepts typst or false in headmatter', () => {
    expect(getDefaultConfig().math).toBe('katex')
    expect(resolveConfig({}).math).toBe('katex')
    expect(resolveConfig({ math: 'typst' }).math).toBe('typst')
    expect(resolveConfig({ math: false }).math).toBe(false)
  })

  it('resolves fonts.math with math fallback without adding it to webfonts', () => {
    const resolved = resolveConfig({
      fonts: {
        sans: 'Inter',
        math: 'STIX Two Math',
      },
    })
    expect(resolved.fonts.math).toEqual(['"STIX Two Math"', 'math'])
    expect(resolved.fonts.webfonts).toContain('Inter')
    expect(resolved.fonts.webfonts).not.toContain('STIX Two Math')
  })
})

describe('md parser', () => {
  const userRoot = resolve(__dirname, 'fixtures/markdown')
  const files = fg.sync('*.md', {
    cwd: userRoot,
    absolute: true,
  })

  for (const file of files) {
    it(basename(file), async () => {
      const data = await load({
        userRoot,
        roots: [userRoot],
      }, file)

      expect(stringify(data.entry).trim()).toEqual(replaceCRLF(data.entry.raw.trim()))

      prettify(data.entry)

      // File path tests & convert to relative paths
      data.markdownFiles = objectMap(data.markdownFiles, (path, md) => {
        expect(md.filepath).toBe(path)
        const relativePath = slash(relative(userRoot, path))
        md.slides.forEach((slide) => {
          expect(slide.filepath).toBe(path)
          slide.filepath = relativePath
        })
        md.filepath = relativePath
        return [relativePath, md]
      })

      expect(data.slides).toMatchSnapshot('slides')
      expect(configDiff(resolveConfig(data.headmatter, {}))).toMatchSnapshot('config')
      expect(data.features).toMatchSnapshot('features')
    })
  }

  it('parse', async () => {
    const data = await parse(`
a

---

b

---
layout: z
---
c
----
d
----
e

---

f

`, 'file.md')
    expect(data.slides.map(i => i.content.trim()))
      .toEqual(Array.from('abcdef'))
    expect(data.slides[2].frontmatter)
      .toEqual({ layout: 'z' })
    expect(data.slides[3].frontmatter)
      .toEqual({ })
  })

  it('parse section matter', async () => {
    const data = await parse(`
a

---

b

---section2
layout: z
---
c
----   section 3
d
---- section-4
e

---

f

`, 'file.md')
    expect(data.slides.map(i => i.content.trim()))
      .toEqual(Array.from('abcdef'))
    expect(data.slides[2].frontmatter)
      .toEqual({ layout: 'z' })
    expect(data.slides[3].frontmatter)
      .toEqual({ })
  })

  it('does not take the slide title from a heading inside a code block', async () => {
    const data = await parse([
      '```bash',
      '# Install the CLI',
      'npm i -g @slidev/cli',
      '```',
      '',
      '## Getting started',
      '',
      '---',
      '',
      '```bash',
      '# Only a code comment',
      '```',
      '',
    ].join('\n'), 'file.md')

    expect(data.slides[0].title).toBe('Getting started')
    expect(data.slides[0].level).toBe(2)
    expect(data.slides[1].title).toBe(undefined)
  })

  it.each([
    ['tilde', '~~~md', '~~~', []],
    [
      'indented tilde',
      '  ~~~md',
      ' ~~~',
      [],
    ],
    [
      'longer closing tilde',
      '~~~md',
      '~~~~',
      [],
    ],
    [
      'closing fence followed by code',
      '~~~md',
      '~~~',
      ['~~~not-a-closing-fence', '# Still inside the example'],
    ],
    [
      'nested shorter backticks',
      '````md',
      '````',
      ['```', '# Nested example', '```'],
    ],
    [
      'mismatched fences',
      '~~~md',
      '~~~',
      ['```', '# Still inside the example', '```'],
    ],
  ])('ignores %s code blocks when extracting slide metadata', async (_, opening, closing, inner) => {
    const markdown = [
      '![before](/before.png)',
      opening,
      '# Example heading',
      '![example](/example.png)',
      ...inner,
      closing,
      '## Actual heading',
      '![after](/after.png)',
    ].join('\n')

    for (const data of [
      await parse(markdown, 'file.md'),
      parseSync(markdown, 'file.md'),
    ]) {
      const { title, level, images } = data.slides[0]
      expect({ title, level, images }).toEqual({
        title: 'Actual heading',
        level: 2,
        images: ['/before.png', '/after.png'],
      })
    }
  })

  it('ignores hidden metadata without changing slide source or speaker notes', async () => {
    const content = '<!--\n# Hidden\n![a](ghost.png)\n-->\n\n## Actual heading\n\n![b](/visible.png)'
    const markdown = `${content}\n\n<!-- Speaker note -->\n`
    for (const data of [
      await parse(markdown, 'file.md'),
      parseSync(markdown, 'file.md'),
    ]) {
      expect(data.slides).toHaveLength(1)
      expect(data.slides[0]).toMatchObject({
        title: 'Actual heading',
        level: 2,
        images: ['/visible.png'],
        raw: markdown,
        content,
        contentRaw: content,
        note: 'Speaker note',
        start: 0,
        contentStart: 0,
        end: 11,
      })
      expect(data.raw).toBe(markdown)
      expect(stringify(data)).toBe(markdown)
    }
  })

  async function expectVisibleMetadata(markdown: string, images: string[]) {
    for (const data of [
      await parse(markdown, 'file.md'),
      parseSync(markdown, 'file.md'),
    ]) {
      expect(data.slides[0]).toMatchObject({ title: 'Actual heading', level: 2, images })
    }
  }

  it.each([
    ['no comment', ''],
    ['inline comments', '<!-- ![a](ghost.png) --><!-- <img src="hidden.png"> -->'],
    ['a fence inside a comment', '\n<!--\n~~~\n-->\n'],
    ['an inline comment spanning a soft break', '<!-- open\n![hidden](ghost.png) -->'],
    ['an unmatched inline comment opener', ' Use <!-- to start a comment.\n\n'],
    ['a comment marker in fenced code', '\n```html\n<!--\n```\n'],
    ['a comment marker in inline code', '`<!--` and ``a ` <!--``'],
  ])('keeps visible metadata around %s', async (_, middle) => {
    const markdown = `![before](before.png)${middle}![after](after.png)\n## Actual heading`
    await expectVisibleMetadata(markdown, ['before.png', 'after.png'])
  })

  it.each([
    ['inline code', '`<!--`'],
    ['an escaped marker', '\\<!--'],
    ['an unmatched marker before a list item', 'Use <!-- here.\n-'],
    ['a reference definition after a blank line', 'Intro\n\n[link]: guide.md "<!--"\n'],
    ['a backtick run inside multiline code', '`start\n``` <!-- marker`'],
    ['a literal marker before a soft break', '`<!-- comment\nstarts here`'],
    ['a literal marker after a soft break', '`start\ninline <!-- here`'],
    ['an indented literal marker after a soft break', '`start\n    <!--`'],
  ])('keeps visible images between %s and a real comment', async (_, marker) => {
    const content = `${marker} ![a](visible.png) <!-- ![b](ghost.png) -->`
    expect(extractImagesUsage(content, {})).toEqual(['visible.png'])
    await expectVisibleMetadata(`${content}\n## Actual heading`, ['visible.png'])
  })

  it.each(['<!-->', '<!--->'])('ends %s before the next inline comment', async (marker) => {
    const markdown = `## Actual${marker} heading <!-- hidden -->\nText ${marker} ![a](visible.png) <!-- hidden --> end`
    await expectVisibleMetadata(markdown, ['visible.png'])
  })

  it.each([
    [
      'literal HTML tags in code around a hidden block',
      '`<textarea>`\n\n<!--\n# Hidden\n![a](ghost.png)\n-->\n\n## Actual heading\n![x](visible.png)\n\n`</textarea>`',
      ['visible.png'],
    ],
    [
      'quoted HTML attributes',
      `<img alt="<!--" src="logo.png"> <!-- <img src="ghost.png"> -->

## Actual heading
<img alt='<!--' src='visible.png'>`,
      ['logo.png', 'visible.png'],
    ],
    [
      'a comment marker in an image destination',
      '![a](image<!--v2-->.png)\n## Actual heading',
      ['image<!--v2-->.png'],
    ],
    [
      'Markdown image titles',
      `![example]( img.png "Syntax: <!--") ![next](b.png) <!-- ![hidden](ghost.png) -->
## Actual heading
![last](c.png 'Syntax: <!--')`,
      ['img.png', 'b.png', 'c.png'],
    ],
    [
      'Markdown link titles after parenthesized URLs',
      `[example](page(1) "Syntax: <!--") ![next](b.png) <!-- ![hidden](ghost.png) -->
## Actual heading`,
      ['b.png'],
    ],
    [
      'a nested opener inside an inline comment',
      'Text <!-- ![hidden](ghost.png) <!-- more -->\n## Actual heading\n![visible](visible.png)',
      ['visible.png'],
    ],
    [
      'a multiline comment opened after another block comment on the same line',
      '<!-- first --> ![before](before.png) <!-- second\n# Hidden\n![hidden](ghost.png)\n--> ![after](after.png)\n## Actual heading',
      ['before.png', 'after.png'],
    ],
    [
      'inline code after a block comment on the same line',
      '<!-- first --> `<!--`\n## Actual heading\n![visible](visible.png)',
      ['visible.png'],
    ],
    [
      'Markdown markers separated by comments',
      `##<!-- gap --> heading
!<!-- split -->[label](other.png)
<!-- hidden --># Fake
## Actual heading
![visible](visible.png)`,
      ['visible.png'],
    ],
  ])('preserves visible metadata with %s', async (_, markdown, images) => {
    await expectVisibleMetadata(markdown, images)
  })

  it('hides the rest of the slide after an unclosed block comment', () => {
    const markdown = '## Actual heading\n<!--\n\n![hidden](ghost.png)'
    expect(parseSync(markdown, 'file.md').slides[0].images).toEqual([])
  })

  it('keeps both parts of a heading split by a comment', () => {
    const slide = parseSync('## Actual<!-- hidden --> heading', 'file.md').slides[0]
    expect(slide.title).toBe('Actual heading')
  })

  it('preserves explicit metadata and visible images around comments', () => {
    const markdown = '---\ntitle: Explicit\nlevel: 3\nimage: cover.png\n---\n# Other\n<!-- ![a](ghost.png) -->\n![b](visible.png)'
    expect(parseSync(markdown, 'file.md').slides[0]).toMatchObject({
      title: 'Explicit',
      level: 3,
      images: ['cover.png', 'visible.png'],
    })
  })

  it.each([
    ['two spaces', '- <!--\n\n  ![hidden](ghost.png)\n  -->'],
    ['a tab', '- <!--\n\n\t![hidden](ghost.png)\n\t-->'],
    ['a tab after the list marker', '-\t<!--\n\n\t![hidden](ghost.png)\n\t-->'],
    ['a tab reaching a 4-column list indent', '-   <!--\n\n\t![hidden](ghost.png)\n\t-->'],
    ['five spaces reaching a 5-column list indent', '-    <!--\n\n     ![hidden](ghost.png)\n     -->'],
    ['a nested list item', '- Parent\n    - <!--\n\n      ![hidden](ghost.png)\n      -->'],
    ['a tab-indented nested list item', '- Parent\n\t- <!--\n\n\t  ![hidden](ghost.png)\n\t  -->'],
    ['an ordered list item', '10. <!--\n\n\t![hidden](ghost.png)\n\t-->'],
    ['a fence inside a list item comment', '- <!--\n  ~~~\n  ![hidden](ghost.png)\n  -->'],
    ['CRLF line endings in a nested list item', '- Parent\r\n    - <!--\r\n\r\n      ![hidden](ghost.png)\r\n      -->'],
    ['a blockquote', '> <!--\n>\n> ![hidden](ghost.png)\n> -->'],
  ])('ignores hidden images inside block comments indented with %s', async (_, block) => {
    const eol = block.includes('\r\n')
      ? '\r\n'
      : '\n'
    const md = [
      '# Contents',
      '',
      '<Toc />',
      '',
      '---',
      '',
      block,
      '',
      '## Actual heading',
      '',
      '![visible](/visible.png)',
      '',
    ].join(eol)
    for (const data of [
      await parse(md, 'slides.md'),
      parseSync(md, 'slides.md'),
    ]) {
      expect(data.slides[1]).toMatchObject({
        title: 'Actual heading',
        level: 2,
        images: ['/visible.png'],
      })
      expect(stringify(data)).toBe(md.replace(/\r\n/g, '\n'))
    }
    expect(extractImagesUsage(md.split('---')[1], {})).toEqual(['/visible.png'])
  })

  it.each([
    [
      'an unclosed list item comment before the next item',
      '- <!--\n- ![visible](/visible.png)\n- <!-- closed -->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'an unclosed nested list item comment before a sibling item',
      '- Parent\n    - <!--\n  - ![visible](/visible.png)\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a 3-space line that exits a 5-column list item indent',
      '-    <!--\n\n   ![visible](/visible.png)\n   -->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a 3-space line that exits a 4-column ordered list item',
      '10. <!--\n\n   ![visible](/visible.png)\n   -->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a visible image following a nested list item comment',
      '- Parent\n    - <!--\n\n      ![hidden](ghost.png)\n      -->\n\n      ![visible](/visible.png)\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'an empty list item comment',
      '- <!---->\n\n![visible](/visible.png)\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a visible image after --> on the closing line',
      '- <!--\n\n  ![hidden](ghost.png)\n  --> ![after](/after.png)\n\n## Actual heading',
      ['/after.png'],
    ],
    [
      'consecutive --> markers inside a list item comment',
      '- <!--\n  --> ![after](/after.png) -->\n  -->\n\n## Actual heading',
      ['/after.png'],
    ],
    [
      'a heading marker after --> on the same list item line',
      '- <!-- hidden -->## Fake heading\n\n## Actual heading\n![visible](/visible.png)',
      ['/visible.png'],
    ],
    [
      'an unclosed blockquote comment ending at a blank line',
      '> <!--\n\n![visible](/visible.png)\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a fenced HTML comment inside a blockquote',
      '> ```html\n> <!--\n> ```\n> ![visible](/visible.png)\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a 4-space indented code example outside a list',
      'Intro\n\n    - <!--\n\n![visible](/visible.png)\n\n## Actual heading',
      ['/visible.png'],
    ],
  ])('preserves visible metadata across container boundaries for %s', async (_, markdown, images) => {
    await expectVisibleMetadata(markdown, images)
  })

  it.each([
    [
      'a * * * thematic break',
      'Text <!--\n* * *\n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a - - - thematic break',
      'Text <!--\n- - -\n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a _ _ _ thematic break',
      'Text <!--\n_ _ _\n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a 2. list item following a thematic break',
      '* * *\n2. <!--\n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a 2. list item following a 4-space indented code block',
      'Intro\n\n    code\n2. <!--\n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a - setext underline',
      'Text <!--\n-\n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a === setext underline',
      'Text <!--\n  ===  \n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a lazy === line exiting a blockquote',
      '> Text <!--\n===\n![hidden](ghost.png)\n-->\n\n## Actual heading',
      [],
    ],
    [
      'a plain continuation line without a thematic break',
      'Text <!--\nplain continuation\n![hidden](ghost.png)\n-->\n\n## Actual heading',
      [],
    ],
    [
      'an ordered list starting at 2 following a paragraph',
      'Paragraph\n2. <!--\n![hidden](ghost.png)\n-->\n\n## Actual heading',
      [],
    ],
    [
      'an ordered list starting at 2) following a paragraph',
      'Paragraph\n2) <!--\n![hidden](ghost.png)\n-->\n\n## Actual heading',
      [],
    ],
    [
      'an ordered list starting at 2 inside a blockquote paragraph',
      '> Paragraph\n> 2. <!--\n> ![hidden](ghost.png)\n> -->\n\n## Actual heading',
      [],
    ],
    [
      'an ordered list starting at 2 exiting a blockquote paragraph',
      '> Paragraph\n2. <!--\n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'an empty 1. list marker inside a paragraph comment',
      'Text <!--\n1.  \n![hidden](ghost.png)\n-->\n\n## Actual heading',
      [],
    ],
    [
      'an empty + list marker inside a paragraph comment',
      'Text <!--\n+\n![hidden](ghost.png)\n-->\n\n## Actual heading',
      [],
    ],
    [
      'a 1. list item interrupting a paragraph before an unindented image',
      'Paragraph\n1. <!--\n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a 01. list item interrupting a paragraph before an unindented image',
      'Paragraph\n01. <!--\n![visible](/visible.png)\n-->\n\n## Actual heading',
      ['/visible.png'],
    ],
    [
      'a 1. list item interrupting a paragraph with an indented block comment',
      'Paragraph\n1. <!--\n   ![hidden](ghost.png)\n   -->\n\n## Actual heading',
      [],
    ],
  ])('respects CommonMark paragraph interruption rules for %s', async (_, markdown, images) => {
    await expectVisibleMetadata(markdown, images)
  })

  it('preserves slide metadata following HTML preformatted content', async () => {
    const markdown = [
      '<pre>',
      '~~~',
      '</pre>',
      '',
      '## Actual heading',
      '![actual](/actual.png)',
    ].join('\n')

    for (const result of [
      await parse(markdown, 'file.md'),
      parseSync(markdown, 'file.md'),
    ]) {
      expect(result.slides[0]).toMatchObject({ title: 'Actual heading', level: 2 })
      expect(extractImagesUsage(result.slides[0].content, {})).toEqual(['/actual.png'])
    }
  })

  it('ignores slide separators inside tilde code blocks', async () => {
    const markdown = '# A\n\n~~~md\n---\ntitle: x\n---\n~~~\n\n---\n\n# B\n'

    const data = await parse(markdown, 'file.md')
    expect(data.slides.map(i => i.content.trim())).toEqual(['# A\n\n~~~md\n---\ntitle: x\n---\n~~~', '# B'])
    expect(data.slides[0].frontmatter).toEqual({})
    expect(parseSync(markdown, 'file.md').slides.map(i => i.content.trim())).toEqual(['# A\n\n~~~md\n---\ntitle: x\n---\n~~~', '# B'])
  })

  it.each(['```', '~~~'])('closes a %s block whatever the indentation of the closing fence', async (fence) => {
    const indents = [
      ['  ', ''],
      ['', '  '],
      ['', ''],
      ['  ', '  '],
      ['', '   '],
      ['    ', '    '],
    ]
    for (const [open, close] of indents) {
      // `~~~` indented four spaces is not a fence
      if (fence === '~~~' && open === '    ')
        continue
      const block = `${open}${fence}yaml\n---\ntitle: x\n---\n${close}${fence}`
      const markdown = `# A\n\n${block}\n\n---\n\n# B\n`
      const expected = [`# A\n\n${block}`, '# B']

      expect((await parse(markdown, 'file.md')).slides.map(i => i.content.trim())).toEqual(expected)
      expect(parseSync(markdown, 'file.md').slides.map(i => i.content.trim())).toEqual(expected)
    }
  })

  it.each(['```', '~~~'])('does not close a %s block at a fence indented four spaces', async (fence) => {
    const block = `${fence}md\n    ${fence}\n\n---\n\n${fence}`
    const markdown = `# A\n\n${block}\n\n---\n\n# B\n`
    const expected = [`# A\n\n${block}`, '# B']

    expect((await parse(markdown, 'file.md')).slides.map(i => i.content.trim())).toEqual(expected)
    expect(parseSync(markdown, 'file.md').slides.map(i => i.content.trim())).toEqual(expected)
  })

  it.each([
    ['```', 'ts'],
    ['~~~', 'js'],
  ])('does not close a %s block at a fence with an info string', async (fence, info) => {
    for (const indent of ['', '  ']) {
      const block = `${fence}md\n${indent}${fence}${info}\n\n---\n\n${fence}`
      const markdown = `# A\n\n${block}\n\n---\n\n# B\n`
      const expected = [`# A\n\n${block}`, '# B']

      expect((await parse(markdown, 'file.md')).slides.map(i => i.content.trim())).toEqual(expected)
      expect(parseSync(markdown, 'file.md').slides.map(i => i.content.trim())).toEqual(expected)
    }
  })

  it('does not treat indented tildes as a code fence', async () => {
    for (const indent of ['    ', '\t']) {
      const markdown = `# A\n\n${indent}~~~\n\n---\n\n# B\n\n${indent}~~~\n`
      const expected = [`# A\n\n${indent}~~~`, `# B\n\n${indent}~~~`]

      expect((await parse(markdown, 'file.md')).slides.map(i => i.content.trim())).toEqual(expected)
      expect(parseSync(markdown, 'file.md').slides.map(i => i.content.trim())).toEqual(expected)
    }
  })

  it('splits slides across inline triple-backtick code spans at the start of a line', async () => {
    const block = '```ts\nconst a = 1\n```'
    for (const indent of ['', '  ']) {
      const markdown = `# A\n\n${indent}\`\`\`inline\`\`\` code\n\n---\n\n# B\n\n${block}\n`
      const expected = [`# A\n\n${indent}\`\`\`inline\`\`\` code`, `# B\n\n${block}`]

      expect((await parse(markdown, 'file.md')).slides.map(i => i.content.trim())).toEqual(expected)
      expect(parseSync(markdown, 'file.md').slides.map(i => i.content.trim())).toEqual(expected)
    }
  })

  it('splits slides across a longer backtick fence containing triple backticks', async () => {
    const block = '````md\n```ts\nconst a = 1\n```\n````'
    const markdown = `# A\n\n${block}\n\n---\n\n# B\n`
    const expected = [`# A\n\n${block}`, '# B']

    expect((await parse(markdown, 'file.md')).slides.map(i => i.content.trim())).toEqual(expected)
    expect(parseSync(markdown, 'file.md').slides.map(i => i.content.trim())).toEqual(expected)
  })

  it('ignores a leading UTF-8 BOM', async () => {
    const markdown = '﻿---\ntheme: seriph\ntitle: Hello\n---\n\n# Slide 1\n\n---\n\n# Slide 2\n'

    const data = await parse(markdown, 'file.md')
    expect(data.slides.map(i => i.content.trim())).toEqual(['# Slide 1', '# Slide 2'])
    expect(data.slides[0].frontmatter).toEqual({ theme: 'seriph', title: 'Hello' })

    const userRoot = resolve(__dirname, 'fixtures/markdown')
    const filepath = slash(resolve(userRoot, 'bom.md'))
    const loaded = await load({
      userRoot,
      roots: [userRoot],
    }, filepath, { [filepath]: markdown })
    expect(loaded.headmatter).toEqual({ theme: 'seriph', title: 'Hello' })
  })

  it.each(['\n', '\r\n'])('keeps triple hyphens in frontmatter values with %j line endings', async (eol) => {
    const markdown = [
      '---',
      'title: "Before --- after"',
      'description: |-',
      '  First line',
      '  ---',
      '  Last line',
      'layout: center',
      '---  ',
      '',
      '# Slide content',
    ].join(eol)
    const expected = {
      frontmatter: {
        title: 'Before --- after',
        description: 'First line\n---\nLast line',
        layout: 'center',
      },
      content: '# Slide content',
    }

    expect((await parse(markdown, 'file.md')).slides).toMatchObject([expected])
    expect(parseSync(markdown, 'file.md').slides).toMatchObject([expected])
  })

  it('ignores slide separators inside HTML comments', async () => {
    const data = await parse(`---
src: ./pages/one.md
---

<!--
---
src: ./pages/two.md
---
-->

---
src: ./pages/three.md
---
`, 'slides.md')

    expect(data.slides).toHaveLength(2)
    expect(data.slides.map(slide => slide.frontmatter.src))
      .toEqual(['./pages/one.md', './pages/three.md'])
  })

  describe('missing blank line after `---`', () => {
    const cases = {
      'a multi-line comment': '<!--\nnote\n-->',
      'a comment containing a colon': '<!-- note: something -->',
      'plain text': 'hello',
      'a list': '- a\n- b',
    }

    for (const [name, body] of Object.entries(cases)) {
      it(`records an error for ${name}`, async () => {
        const data = await parse(`# Slide 1\n\n---\n${body}\n\n---\n\n# Slide 3\n`, 'slides.md')

        expect(data.slides).toHaveLength(2)
        expect(data.slides[1].frontmatter).toEqual({})
        expect(data.errors).toEqual([
          {
            row: 2,
            message: expect.stringContaining('blank line'),
          },
        ])
      })
    }

    it('does not record an error when the blank line exists', async () => {
      const data = await parse(`# Slide 1\n\n---\n\n<!--\nnote\n-->\n\n---\n\n# Slide 3\n`, 'slides.md')

      expect(data.slides[1].note).toBe('note')
      expect(data.errors).toBeUndefined()
    })

    it('does not record an error for a valid or comment-only frontmatter', async () => {
      const data = await parse(`# Slide 1\n\n---\nlayout: center\n---\n\n# Slide 2\n\n---\n# layout: center\n---\n\n# Slide 3\n`, 'slides.md')

      expect(data.slides[1].frontmatter).toEqual({ layout: 'center' })
      expect(data.slides[2].frontmatter).toEqual({})
      expect(data.errors).toBeUndefined()
    })
  })

  it('ignores an HTML comment inside frontmatter and records an error', async () => {
    const data = await parse(`# Slide 1\n\n---\nlayout: center\n<!-- note -->\n---\n\n# Slide 2\n`, 'slides.md')

    expect(data.slides[1].frontmatter).toEqual({ layout: 'center' })
    expect(data.errors).toEqual([
      {
        row: 2,
        message: expect.stringContaining('HTML comments are not supported in frontmatter'),
      },
    ])
  })

  it('detects slide separator even when comment opens on the same line', async () => {
    const data = await parse(`a

----<!--
hidden
-->

b
`, 'file.md')

    expect(data.slides).toHaveLength(2)
    expect(data.slides.map(s => s.content.trim())).toEqual(['a', 'hidden\n-->\n\nb'])
  })

  it('assigns grid coordinates for inline nested: true frontmatter and ignores nested: true on slide 1', async () => {
    const filepath = slash(resolve(userRoot, 'grid.md'))
    const data = await load({
      userRoot,
      roots: [userRoot],
    }, filepath, {
      [filepath]: [
        '---',
        'nested: true',
        '---',
        '',
        '# Column 1',
        '',
        '---',
        'nested: true',
        '---',
        '',
        '# Detail 1A',
        '',
        '---',
        'nested: true',
        'layout: center',
        '---',
        '',
        '# Detail 1B',
        '',
        '---',
        '',
        '# Column 2',
        '',
        '---',
        'nested: true',
        '---',
        '',
        '# Detail 2A',
        '',
        '---',
        '',
        '# Column 3',
      ].join('\n'),
    })
    expect(data.slides.map(s => [s.gridCol, s.gridRow])).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [2, 0],
    ])
    expect(data.slides[2].frontmatter).toMatchObject({ nested: true, layout: 'center' })
  })

  it('nests every slide imported via src: when nested: true is set on the stub', async () => {
    const filepath = slash(resolve(userRoot, 'grid.md'))
    const imported = slash(resolve(userRoot, 'minimal.md'))
    const data = await load({
      userRoot,
      roots: [userRoot],
    }, filepath, {
      [filepath]: '# Chapter 1\n\n---\nsrc: ./minimal.md\nnested: true\n---\n\n---\n\n# Chapter 2\n',
      [imported]: '# First detail\n\n---\n\n# Second detail\n\n---\n\n# Third detail\n',
    })
    expect(data.slides.map(s => [s.gridCol, s.gridRow])).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 0],
    ])
  })

  it('keeps the first imported slide at row 0 when a nested src: stub starts the deck', async () => {
    const filepath = slash(resolve(userRoot, 'grid.md'))
    const imported = slash(resolve(userRoot, 'minimal.md'))
    const data = await load({
      userRoot,
      roots: [userRoot],
    }, filepath, {
      [filepath]: '---\nsrc: ./minimal.md\nnested: true\n---\n\n---\n\n# Chapter 2\n',
      [imported]: '# First detail\n\n---\n\n# Second detail\n',
    })
    expect(data.slides.map(s => [s.gridCol, s.gridRow])).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
    ])
  })

  it('preserves internal nested: true slides inside a non-nested src: import', async () => {
    const filepath = slash(resolve(userRoot, 'grid.md'))
    const topic = slash(resolve(userRoot, 'minimal.md'))
    const data = await load({
      userRoot,
      roots: [userRoot],
    }, filepath, {
      [filepath]: '# Intro\n\n---\nsrc: ./minimal.md\n---\n\n---\n\n# Outro\n',
      [topic]: '# Topic Main\n\n---\nnested: true\n---\n\n# Topic Detail A\n\n---\nnested: true\n---\n\n# Topic Detail B\n',
    })
    expect(data.slides.map(s => [s.gridCol, s.gridRow])).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 0],
    ])
  })

  it('does not treat --- nested as a special nested separator', async () => {
    const filepath = slash(resolve(userRoot, 'grid.md'))
    const data = await load({
      userRoot,
      roots: [userRoot],
    }, filepath, {
      [filepath]: '# Topic 1\n\n--- nested\n\n# Topic 2\n',
    })
    expect(data.slides.map(s => s.frontmatter.nested)).toEqual([undefined, undefined])
    expect(data.slides.map(s => [s.gridCol, s.gridRow])).toEqual([
      [0, 0],
      [1, 0],
    ])
  })

  async function parseWithExtension(
    src: string,
    transformRawLines: (lines: string[]) => void | Promise<void> = () => {},
    more = {},
    moreExts: SlidevPreparserExtension[] = [],
  ) {
    return await parse(
      src,
      'file.md',
      [
        { transformRawLines, ...more },
        ...moreExts,
      ] as any,
    )
  }

  it('parse with-extension replace', async () => {
    const data = await parseWithExtension(`---
ga: bu
---
a @@v@@

---

b
@@v@@

@@v@@ = @@v@@
`, (lines) => {
      for (const i in lines)
        lines[i] = lines[i].replace(/@@v@@/g, 'thing')
    })

    expect(data.slides.map(i => i.content.trim().replace(/\n/g, '%')).join('/'))
      .toEqual('a thing/b%thing%%thing = thing')
  })

  it('parse with-extension custom-separator', async () => {
    const data = await parseWithExtension(`---
ga: bu
---
a @@v@@

SEPARATOR

b
@@v@@

@@v@@ = @@v@@
`, (lines) => {
      for (const i in lines)
        lines[i] = lines[i].replace(/^SEPARATOR$/g, '---')
    })

    expect(data.slides.map(i => i.content.trim().replace(/\n/g, '%')).join('/'))
      .toEqual('a @@v@@/b%@@v@@%%@@v@@ = @@v@@')
  })

  it('parse with-extension eg-easy-cover', async () => {
    function cov(i: string, more = '.jpg') {
      return `---
layout: cover
background: ${i}${more}
---

`
    }
    const data = await parseWithExtension(`@cov 1.jpg
@cov 2.jpg
# 2
---

# 3
@cov 4.jpg
`, (lines) => {
      let i = 0
      while (i < lines.length) {
        if (lines[i].startsWith('@cov ')) {
          const repl = [
            ...cov(lines[i].substring(5), '').split('\n'),
          ]
          lines.splice(i, 1, ...repl)
        }
        i++
      }
    })

    expect(data.slides.map(s => s.content.trim().replace(/\n/g, '%')).join('/'))
      .toEqual('/# 2/# 3/'.replace(/\n/g, '%'))
    expect(data.slides[0].frontmatter)
      .toEqual({ layout: 'cover', background: '1.jpg' })
    expect(data.slides[1].frontmatter)
      .toEqual({ layout: 'cover', background: '2.jpg' })
    expect(data.slides[3].frontmatter)
      .toEqual({ layout: 'cover', background: '4.jpg' })
  })

  it('parse with-extension sequence', async () => {
    const data = await parseWithExtension(`
a..A
a.a.A.A
.a.A.
`, undefined, {}, [
      {
        name: 'test',
        transformRawLines(lines: string[]) {
          for (const i in lines)
            lines[i] = lines[i].replace(/A/g, 'B').replace(/a/g, 'A')
        },
      },
      {
        name: 'test',
        transformRawLines(lines: string[]) {
          for (const i in lines)
            lines[i] = lines[i].replace(/A/g, 'C')
        },
      },
    ])
    expect(data.slides.map(i => i.content.trim().replace(/\n/g, '%')).join('/'))
      .toEqual('C..B%C.C.B.B%.C.B.')
  })

  // Generate cartesian product of given iterables:
  function* cartesian(...all: any[]): Generator<any[], void, void> {
    const [head, ...tail] = all
    const remainder = tail.length
      ? cartesian(...tail)
      : [[]]
    for (const r of remainder) {
      for (const h of head)
        yield [h, ...r]
    }
  }
  const B = [0, 1]
  const Bs = [B, B, B, B, B, B]
  const bNames = '_swScCF'

  for (const desc of cartesian(...Bs)) {
    const [withSlideBefore, withFrontmatter, withSlideAfter, prependContent, appendContent, addFrontmatter] = desc
    it(`parse with-extension wrap ${desc.map((b, i) => bNames[b * (i + 1)]).join('')}`, async () => {
      const code = [
        withSlideBefore
          ? [
              '.',
              '',
              '---',
            ]
          : [],
        (!withSlideBefore && withFrontmatter)
          ? [
              '---',
            ]
          : [],
        withFrontmatter
          ? [
              'm: M',
              'n: N',
              '---',
            ]
          : [],
        '',
        'ccc',
        '@a',
        '@b',
        'ddd',
        '',
        withSlideAfter
          ? [
              '',
              '---',
              '',
              '..',
            ]
          : [],
      ].flat().join('\n')

      const data = await parseWithExtension(
        code,
        undefined,
        {
          transformSlide(content: string, frontmatter: any) {
            const lines = content.split('\n')
            let i = 0
            let appendBeforeCount = 0
            let appendAfterCount = 0
            while (i < lines.length) {
              const l = lines[i]
              if (l.startsWith('@')) {
                const t = l.substring(1)
                lines.splice(i, 1)
                if (prependContent)
                  lines.splice(appendBeforeCount++, 0, `<${t}>`)
                if (appendContent)
                  lines.splice(lines.length - appendAfterCount++, 0, `</${t}>`)
                if (addFrontmatter)
                  frontmatter[`add${t}`] = 'add'
                i--
              }
              i++
            }
            return lines.join('\n')
          },
        },
      )

      function project(s: string) {
        // like the trim in other tests, the goal is not to test newlines here
        return s.replace(/%{2,}/g, '%')
      }
      expect(project(data.slides.map(i => i.content.replace(/\n/g, '%')).join('/')))
        .toEqual(project([
          ...withSlideBefore
            ? ['./']
            : [],
          ...prependContent
            ? ['<a>%<b>%']
            : [],
          'ccc%ddd',
          ...appendContent
            ? ['%</b>%</a>']
            : [],
          ...withSlideAfter
            ? ['/..']
            : [],
        ].join('')))

      if (withFrontmatter || addFrontmatter) {
        expect(data.slides[withSlideBefore ? 1 : 0].frontmatter)
          .toEqual({
            ...withFrontmatter
              ? { m: 'M', n: 'N' }
              : {},
            ...addFrontmatter
              ? { adda: 'add', addb: 'add' }
              : {},
          })
      }
    })
  }

  describe('extractImagesUsage', () => {
    it('extracts from frontmatter image key', () => {
      const images = extractImagesUsage('', { image: '/path/to/image.png' })
      expect(images).toEqual(['/path/to/image.png'])
    })

    it('extracts from frontmatter image object src', () => {
      const images = extractImagesUsage('', {
        image: { src: '/path/to/image.png', width: '30%' },
      })
      expect(images).toEqual(['/path/to/image.png'])
      expect(extractImagesUsage('', {
        image: { src: 'data:image/png;base64,abc123' },
      })).toEqual([])
    })

    it('extracts from frontmatter backgroundImage key', () => {
      const images = extractImagesUsage('', { backgroundImage: 'https://example.com/bg.jpg' })
      expect(images).toEqual(['https://example.com/bg.jpg'])
    })

    it('extracts from frontmatter background key with image extension', () => {
      const images = extractImagesUsage('', { background: '/assets/bg.webp' })
      expect(images).toEqual(['/assets/bg.webp'])
    })

    it('extracts from frontmatter background key with URL', () => {
      const images = extractImagesUsage('', { background: 'https://example.com/image.png' })
      expect(images).toEqual(['https://example.com/image.png'])
    })

    it('ignores frontmatter background key without image extension or URL', () => {
      const images = extractImagesUsage('', { background: 'gradient-to-r' })
      expect(images).toEqual([])
    })

    it('ignores data URLs in frontmatter', () => {
      const images = extractImagesUsage('', { image: 'data:image/png;base64,abc123' })
      expect(images).toEqual([])
    })

    it('extracts markdown image syntax', () => {
      const content = '![alt text](/images/photo.jpg)'
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/images/photo.jpg'])
    })

    it('extracts multiple markdown images', () => {
      const content = `
![first](/img1.png)
Some text
![second](https://example.com/img2.jpg)
![third](./relative/path.svg)
      `
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/img1.png', 'https://example.com/img2.jpg', './relative/path.svg'])
    })

    it('ignores the optional title in markdown images', () => {
      const content = `![alt](/images/photo.jpg "A photo")
![alt](/images/other.png 'Another')`
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/images/photo.jpg', '/images/other.png'])
    })

    it('unwraps angle-bracketed markdown image destinations', () => {
      const content = '![alt](</images/my photo.jpg>)'
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/images/my photo.jpg'])
    })

    it('keeps parentheses in markdown image destinations', () => {
      const content = [
        '![plain](/images/photo(1).png)',
        '![angle](</images/my photo(2).jpg>)',
        '![nested](/images/a(b(c)).webp "A (titled) image")',
        '![after](/after.png)',
      ].join('\n')
      expect(extractImagesUsage(content, {})).toEqual([
        '/images/photo(1).png',
        '/images/my photo(2).jpg',
        '/images/a(b(c)).webp',
        '/after.png',
      ])
    })

    it('ignores data URLs in markdown images', () => {
      const content = '![inline](data:image/png;base64,abc123)'
      const images = extractImagesUsage(content, {})
      expect(images).toEqual([])
    })

    it('extracts Vue component src prop', () => {
      const content = '<img src="/assets/logo.png" />'
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/assets/logo.png'])
    })

    it('extracts Vue component image prop', () => {
      const content = '<MyImage image="/path/to/image.jpg" />'
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/path/to/image.jpg'])
    })

    it('ignores Vue props without image extensions', () => {
      const content = '<div src="/some/path" />'
      const images = extractImagesUsage(content, {})
      expect(images).toEqual([])
    })

    it('ignores Vue props with template expressions', () => {
      const content = '<img src="{{imagePath}}.png" />'
      const images = extractImagesUsage(content, {})
      expect(images).toEqual([])
    })

    it('extracts Vue bound props with string literals', () => {
      const content = `<img :src="'/static/image.png'" />`
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/static/image.png'])
    })

    it('extracts CSS url()', () => {
      const content = `
<div style="background: url(/bg/image.png)">
<style>
  .class { background-image: url('/another/image.jpg'); }
</style>
      `
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/bg/image.png', '/another/image.jpg'])
    })

    it('ignores CSS url() without image extensions', () => {
      const content = `<div style="background: url(/fonts/font.woff2)">`
      const images = extractImagesUsage(content, {})
      expect(images).toEqual([])
    })

    it('strips code blocks to avoid false positives', () => {
      const content = `
Some content
![real image](/real.png)

\`\`\`markdown
![fake image](/fake.png)
<img src="/also-fake.jpg" />
\`\`\`

![another real](/real2.jpg)
      `
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/real.png', '/real2.jpg'])
    })

    it.each([
      ['2-space', '  ', '```'],
      ['4-space', '    ', '```'],
      ['tab', '\t', '```'],
      ['8-space nested list', '        ', '```'],
      ['4-space tilde', '    ', '~~~'],
      ['tab tilde', '\t', '~~~'],
      ['4-space 4-backtick', '    ', '````'],
    ])('strips %s indented fenced code blocks', (_, indent, fence) => {
      const content = [
        '![before](/before.png)',
        `${indent}${fence}md`,
        `${indent}![img](fake.png)`,
        `${indent}<img src="fake-img.png" />`,
        `${indent}<Image src="fake-comp.png" />`,
        `${indent}${fence}`,
        '![after](/after.png)',
      ].join('\n')

      expect(extractImagesUsage(content, {})).toEqual(['/before.png', '/after.png'])
    })

    it('strips indented fenced code blocks with CRLF line endings and nested fences', async () => {
      const markdown = [
        '- Level 1',
        '  - Level 2',
        '    ````md',
        '    ```ts',
        '    ![fake-nested](fake-nested.png)',
        '    ```',
        '    ````ts',
        '    <img src="still-inside.png" />',
        '    ````',
        '',
        '![real](/real.png)',
      ].join('\r\n')

      expect(extractImagesUsage(markdown, {})).toEqual(['/real.png'])
      expect((await parse(markdown, 'file.md')).slides[0].images).toEqual(['/real.png'])
      expect(parseSync(markdown, 'file.md').slides[0].images).toEqual(['/real.png'])
    })

    it('keeps real indented HTML and Vue image tags inside containers', () => {
      const content = [
        '  <div>',
        '    <img src="real.png" />',
        '    <Image src="real-comp.webp" />',
        '    <pre>',
        '    ~~~',
        '    <img src="pre-fake.png" />',
        '    </pre>',
        '    ```md',
        '    ![code-fake](code-fake.png)',
        '    ```',
        '    <img src="after-code.png" />',
        '  </div>',
      ].join('\n')

      expect(extractImagesUsage(content, {})).toEqual(['real.png', 'real-comp.webp', 'after-code.png'])
    })

    it('handles unclosed fenced code blocks without swallowing real content after unclosed indented examples', async () => {
      const unclosedTopLevel = [
        '![before](/before.png)',
        '```md',
        '![fake](/fake.png)',
      ].join('\n')
      expect(extractImagesUsage(unclosedTopLevel, {})).toEqual(['/before.png'])

      const unclosedIndentedAtEnd = [
        '![before](/before.png)',
        '    ```md',
        '    ![fake](/fake.png)',
      ].join('\n')
      expect(extractImagesUsage(unclosedIndentedAtEnd, {})).toEqual(['/before.png'])

      const unclosedIndentedBeforeReal = [
        'Example fence:',
        '',
        '    ~~~',
        '    ![fake](/fake.png)',
        '',
        '## Actual heading',
        '![real](/real.png)',
      ].join('\n')
      expect(extractImagesUsage(unclosedIndentedBeforeReal, {})).toEqual(['/real.png'])
      expect((await parse(unclosedIndentedBeforeReal, 'file.md')).slides[0]).toMatchObject({
        title: 'Actual heading',
        level: 2,
        images: ['/real.png'],
      })

      const unclosedAcrossSlides = [
        '![before](/before.png)',
        '```md',
        '![fake](/fake.png)',
        '',
        '---',
        '',
        '![next](/next.png)',
      ].join('\n')
      const parsed = await parse(unclosedAcrossSlides, 'file.md')
      expect(parsed.slides.map(s => s.images)).toEqual([
        ['/before.png'],
        ['/next.png'],
      ])
    })

    it('does not treat a triple-backtick inline code span as an unclosed fenced block', () => {
      const content = [
        '```inline```',
        '![real](/real.png)',
      ].join('\n')

      expect(extractImagesUsage(content, {})).toEqual(['/real.png'])
    })

    it('handles multiple sources combined', () => {
      const content = `
# Title
![markdown](/md.png)
<img src="/vue.jpg" />
<div style="background: url(/css.webp)">
      `
      const frontmatter = {
        image: '/frontmatter.png',
        background: 'https://example.com/bg.svg',
      }
      const images = extractImagesUsage(content, frontmatter)
      expect(images).toContain('/frontmatter.png')
      expect(images).toContain('https://example.com/bg.svg')
      expect(images).toContain('/md.png')
      expect(images).toContain('/vue.jpg')
      expect(images).toContain('/css.webp')
      expect(images).toHaveLength(5)
    })

    it('deduplicates identical URLs', () => {
      const content = `
![img](/same.png)
![img2](/same.png)
<img src="/same.png" />
      `
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/same.png'])
    })

    it('trims whitespace from extracted URLs', () => {
      const content = '![img]( /path/with/spaces.png )'
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/path/with/spaces.png'])
    })

    it('handles various image extensions', () => {
      const content = `
![png](/img.png)
![jpg](/img.jpg)
![jpeg](/img.jpeg)
![gif](/img.gif)
![svg](/img.svg)
![webp](/img.webp)
![avif](/img.avif)
![ico](/img.ico)
![bmp](/img.bmp)
![tiff](/img.tiff)
      `
      const images = extractImagesUsage(content, {})
      expect(images).toHaveLength(10)
    })

    it('handles case-insensitive image extensions', () => {
      const content = `
<img src="/image.PNG" />
<img src="/image.JpG" />
<img src="/image.WEBP" />
      `
      const images = extractImagesUsage(content, {})
      expect(images).toEqual(['/image.PNG', '/image.JpG', '/image.WEBP'])
    })
  })

  describe('resolveConfig drawings', () => {
    it('applies drawings defaults from the theme', () => {
      const config = resolveConfig({}, {
        defaults: {
          drawings: { presenterOnly: true },
        },
      } as any)
      expect(config.drawings).toEqual({
        enabled: true,
        persist: false,
        presenterOnly: true,
        syncAll: true,
      })
    })

    it('applies drawings from the nested `config` headmatter key', () => {
      const config = resolveConfig({
        config: {
          drawings: { syncAll: false },
        },
      })
      expect(config.drawings.syncAll).toBe(false)
    })

    it('lets headmatter override the theme defaults', () => {
      const config = resolveConfig(
        {
          drawings: { enabled: false },
        },
        {
          defaults: {
            drawings: { enabled: true, presenterOnly: true },
          },
        } as any,
      )
      expect(config.drawings.enabled).toBe(false)
      expect(config.drawings.presenterOnly).toBe(true)
    })
  })

  it('slide export frontmatter', async () => {
    const root = resolve(__dirname, 'fixtures/markdown/export')
    const data = await load({
      userRoot: root,
      roots: [root],
    }, resolve(root, 'slides.md'))
    expect(data.headmatter.export).toEqual({ withClicks: false })

    const steps = (withClicks: boolean) => data.slides.map(({ frontmatter }) => {
      const resolved = resolveSlideExport(frontmatter.export, withClicks)
      if (!resolved.enabled)
        return []
      return getExportClickSteps(
        resolved.clicks,
        frontmatter.clicksStart ?? 0,
        frontmatter.clicks ?? 3,
      )
    })

    expect(steps(false)).toEqual([
      [3],
      [3],
      [3],
      [0, 1, 2, 3],
      [0, 2, 5],
      [1, 2, 3],
      [0, 3],
      [2, 3],
      [],
      [],
    ])
    expect(steps(true)).toEqual([
      [0, 1, 2, 3],
      [3],
      [3],
      [0, 1, 2, 3],
      [0, 2, 5],
      [1, 2, 3],
      [0, 3],
      [2, 3],
      [],
      [],
    ])
  })

  it('keeps config.export as an object when headmatter sets export: false', () => {
    const config = resolveConfig({ export: false })
    expect(config.export).toEqual({})
  })

  it('reports invalid export values', async () => {
    const root = resolve(__dirname, 'fixtures/markdown/export')
    const data = await load({
      userRoot: root,
      roots: [root],
    }, resolve(root, 'invalid.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors).toEqual([
      {
        row: 2,
        message: expect.stringContaining('Invalid `export` value "foo"'),
      },
      {
        row: 8,
        message: expect.stringContaining('Invalid `export.clicks` value "foo"'),
      },
      {
        row: 15,
        message: expect.stringContaining('Invalid `export.clicks` value [1,"two",3]'),
      },
      {
        row: 22,
        message: expect.stringContaining('Invalid `export.clicks` value "3-1"'),
      },
      {
        row: 29,
        message: expect.stringContaining('Invalid `export` value [0,2]'),
      },
    ])
  })

  it('detects circular src imports without overflowing', async () => {
    const root = resolve(__dirname, 'fixtures/markdown/circular')
    const data = await load({
      userRoot: root,
      roots: [root],
    }, resolve(root, 'a.md'))
    // Must return (not hang / overflow) and record a circular-import diagnostic
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors.some(e => /circular/i.test(e.message))).toBe(true)
  })

  it('records an error when a src: import selects a slide below the first one', async () => {
    const root = resolve(__dirname, 'fixtures/markdown/out-of-range')
    const data = await load({
      userRoot: root,
      roots: [root],
    }, resolve(root, 'entry.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors.map(e => e.message)).toEqual([
      expect.stringContaining('Slide 0 does not exist'),
    ])
  })

  it('records an error for slide 0 in a mixed src: range and ignores slides past the end', async () => {
    const root = resolve(__dirname, 'fixtures/markdown/out-of-range')
    const data = await load({
      userRoot: root,
      roots: [root],
    }, resolve(root, 'mixed.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors.map(e => e.message)).toEqual([
      expect.stringContaining('Slide 0 does not exist'),
    ])
    expect(data.slides.map(s => s.title)).toEqual(['Entry', 'Two'])
  })

  it('records an error when a src: import escapes the allowed roots', async () => {
    const root = resolve(__dirname, 'fixtures/markdown/escaping/root')
    const data = await load({
      userRoot: root,
      roots: [root],
      allowedRoots: [root],
    }, resolve(root, 'entry.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors.some(e => /escapes the project root/i.test(e.message))).toBe(true)
  })
})

describe('glob src: imports', () => {
  const tempDirs: string[] = []

  async function createTempDeck(files: Record<string, string>, dirs: string[] = []) {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-glob-'))
    tempDirs.push(dir)
    for (const d of dirs)
      await mkdir(join(dir, d), { recursive: true })
    for (const [rel, content] of Object.entries(files)) {
      const full = join(dir, rel)
      await mkdir(resolve(full, '..'), { recursive: true })
      await writeFile(full, content, 'utf-8')
    }
    return dir
  }

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
  })

  it('expands glob patterns in natural numeric order', async () => {
    const root = await createTempDeck({
      'slides.md': '# Cover\n\n---\nsrc: pages/*.md\n---\n',
      'pages/10-end.md': '# Ten\n',
      'pages/2-intro.md': '# Two\n',
      'pages/1-start.md': '# One\n',
    })
    const data = await load({
      userRoot: root,
      roots: [root],
    }, join(root, 'slides.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors).toEqual([])
    expect(data.slides.map(s => s.title)).toEqual(['Cover', 'One', 'Two', 'Ten'])
  })

  it('supports nested **/*.md globs and skips matched directories', async () => {
    const root = await createTempDeck({
      'slides.md': '---\nsrc: ./pages/**/*.md\n---\n',
      'pages/10/b.md': '# Ten B\n',
      'pages/2/a.md': '# Two A\n',
      'pages/1-top.md': '# One Top\n',
    }, ['pages/dir.md'])
    const data = await load({
      userRoot: root,
      roots: [root],
    }, join(root, 'slides.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors).toEqual([])
    expect(data.slides.map(s => s.title)).toEqual(['One Top', 'Two A', 'Ten B'])
  })

  it('preserves #range suffix when expanding glob imports', async () => {
    const root = await createTempDeck({
      'slides.md': '# Entry\n\n---\nsrc: ./pages/*.md#2\n---\n',
      'pages/1.md': '# One A\n\n---\n\n# One B\n',
      'pages/2.md': '# Two A\n\n---\n\n# Two B\n',
    })
    const data = await load({
      userRoot: root,
      roots: [root],
    }, join(root, 'slides.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors).toEqual([])
    expect(data.slides.map(s => s.title)).toEqual(['Entry', 'One B', 'Two B'])
  })

  it('applies nested: true and frontmatter overrides to all glob-matched slides', async () => {
    const root = await createTempDeck({
      'slides.md': [
        '# Chapter 1',
        '',
        '---',
        'src: ./pages/*.md',
        'nested: true',
        'layout: center',
        '---',
        '',
        '---',
        '',
        '# Chapter 2',
      ].join('\n'),
      'pages/1.md': '---\nclass: first\n---\n\n# Sub 1\n',
      'pages/2.md': '# Sub 2\n',
    })
    const data = await load({
      userRoot: root,
      roots: [root],
    }, join(root, 'slides.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors).toEqual([])
    expect(data.slides.map(s => [s.title, s.gridCol, s.gridRow])).toEqual([
      ['Chapter 1', 0, 0],
      ['Sub 1', 0, 1],
      ['Sub 2', 0, 2],
      ['Chapter 2', 1, 0],
    ])
    expect(data.slides[1].frontmatter).toMatchObject({ nested: true, layout: 'center', class: 'first' })
    expect(data.slides[2].frontmatter).toMatchObject({ nested: true, layout: 'center' })
    expect(data.slides[1].frontmatter.src).toBeUndefined()
  })

  it('skips the importing file itself when matched by a broad pattern', async () => {
    const root = await createTempDeck({
      'slides.md': '# Entry\n\n---\nsrc: "*.md"\n---\n',
      '1.md': '# First\n',
      '2.md': '# Second\n',
    })
    const data = await load({
      userRoot: root,
      roots: [root],
    }, join(root, 'slides.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors).toEqual([])
    expect(data.slides.map(s => s.title)).toEqual(['Entry', 'First', 'Second'])
  })

  it('detects circular imports through glob expansion without overflowing', async () => {
    const root = await createTempDeck({
      'a.md': '# A\n\n---\nsrc: ./b.md\n---\n',
      'b.md': '# B\n\n---\nsrc: "*.md"\n---\n',
      'c.md': '# C\n',
    })
    const data = await load({
      userRoot: root,
      roots: [root],
    }, join(root, 'a.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors.some(e => /circular/i.test(e.message))).toBe(true)
    expect(data.slides.map(s => s.title)).toEqual(['A', 'B', 'C'])
  })

  it('rejects glob matches that escape allowedRoots', async () => {
    const container = await createTempDeck({
      'outside/secret.md': '# Secret\n',
      'project/slides.md': '# Entry\n\n---\nsrc: ../outside/*.md\n---\n',
    })
    const root = join(container, 'project')
    const data = await load({
      userRoot: root,
      roots: [root],
      allowedRoots: [root],
    }, join(root, 'slides.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors.some(e => /escapes the project root/i.test(e.message))).toBe(true)
    expect(data.slides.map(s => s.title)).toEqual(['Entry'])
  })

  it('resolves leading / glob patterns against userRoot and supports brace/char globs', async () => {
    const root = await createTempDeck({
      'slides.md': '---\nsrc: ./sections/intro.md\n---\n',
      'sections/intro.md': '# Intro\n\n---\nsrc: /pages/{2,10}.md\n---\n',
      'pages/2.md': '# Two\n',
      'pages/5.md': '# Five\n',
      'pages/10.md': '# Ten\n',
    })
    const data = await load({
      userRoot: root,
      roots: [root],
    }, join(root, 'slides.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors).toEqual([])
    expect(data.slides.map(s => s.title)).toEqual(['Intro', 'Two', 'Ten'])
  })

  it('records an error when a glob matches zero files', async () => {
    const root = await createTempDeck({
      'slides.md': '# Entry\n\n---\nsrc: ./missing/*.md\n---\n',
    })
    const data = await load({
      userRoot: root,
      roots: [root],
    }, join(root, 'slides.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors).toHaveLength(1)
    expect(errors[0].message).toMatch(/glob matched no files/i)
  })

  it('records an error when a broad glob only matches the importing file itself', async () => {
    const root = await createTempDeck({
      'slides.md': '# Only\n\n---\nsrc: "*.md"\n---\n',
    })
    const data = await load({
      userRoot: root,
      roots: [root],
    }, join(root, 'slides.md'))
    const errors = Object.values(data.markdownFiles).flatMap(md => md.errors ?? [])
    expect(errors).toHaveLength(1)
    expect(errors[0].message).toMatch(/glob matched no files/i)
    expect(data.slides.map(s => s.title)).toEqual(['Only'])
  })
})
