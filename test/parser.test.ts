import type { SlidevConfig, SlidevPreparserExtension } from '../packages/types/src'
import { basename, relative, resolve } from 'node:path'
import { objectMap, slash } from '@antfu/utils'
import fg from 'fast-glob'
import { describe, expect, it } from 'vitest'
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

  it('parses the --- nested separator including CRLF and trailing spaces', async () => {
    const data = await parse([
      '# Column 1',
      '',
      '--- nested   ',
      '',
      '# Sub-slide 1A',
      '',
      '--- nested',
      'layout: center',
      '---',
      '',
      '# Sub-slide 1B',
      '',
      '---',
      '',
      '# Column 2',
      '',
      '---',
      'nested: true',
      '---',
      '',
      '# Sub-slide 2A',
      '',
      '---',
      '',
      '# Column 3',
    ].join('\r\n'), 'file.md')
    expect(data.slides.length).toBe(6)
    expect(data.slides.map(s => s.frontmatter.nested)).toEqual([
      undefined,
      true,
      true,
      undefined,
      true,
      undefined,
    ])
    expect(data.slides[1].frontmatter).toEqual({ nested: true })
    expect(data.slides[2].frontmatter).toEqual({ layout: 'center', nested: true })
  })

  it.each([parse, parseSync])('preserves --- nested separators when saving edited notes (%#)', async (parseMarkdown) => {
    const markdown = '# Topic\n\n--- nested\n\n# Detail\n\n--- nested\nlayout: center\n---\n\n# More detail\n\n---\n\n# Next topic\n'
    const data = await parseMarkdown(markdown, 'file.md')
    expect(data.slides[2].frontmatter).toEqual({ layout: 'center', nested: true })
    expect(stringify(data)).toBe(markdown)
    data.slides[1].note = 'Edited note'
    prettify(data)
    const saved = stringify(data)
    const reloaded = await parseMarkdown(saved, 'file.md')
    expect(reloaded.slides.map(s => s.frontmatter.nested)).toEqual([undefined, true, true, undefined])
    expect(reloaded.slides[1].note).toBe('Edited note')
    expect(reloaded.slides[2].frontmatter.layout).toBe('center')
    expect(saved.match(/^--- nested$/gm)).toHaveLength(2)
    expect(saved).toContain('--- nested\nlayout: center\n---')
  })

  it.each([parse, parseSync])('preserves a nested separator on the first slide of a file (%#)', async (parseMarkdown) => {
    const markdown = '--- nested\n\n# Detail\n'
    const data = await parseMarkdown(markdown, 'detail.md')
    expect(data.slides[0].frontmatter.nested).toBe(true)
    expect(stringify(prettify(data))).toBe(markdown)
  })

  it('assigns grid coordinates after loading nested slides', async () => {
    const filepath = slash(resolve(userRoot, 'grid.md'))
    const data = await load({
      userRoot,
      roots: [userRoot],
    }, filepath, {
      [filepath]: '# Topic\n\n--- nested\n\n# Detail\n\n---\n\n# Next topic\n\n---\nnested: true\n---\n\n# More detail\n',
    })
    expect(data.slides.map(s => [s.gridCol, s.gridRow])).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ])
  })

  it.each([parse, parseSync])('preserves empty slides between horizontal separators (%#)', async (parseMarkdown) => {
    const data = await parseMarkdown('# First\n\n---\n\n---\n\n# Last\n', 'file.md')
    expect(data.slides.map(s => s.content)).toEqual(['# First', '', '# Last'])
  })

  it.each(['---\nsrc: ./minimal.md\nnested: true', '--- nested\nsrc: ./minimal.md'])('nests every imported slide with %s', async (frontmatter) => {
    const filepath = slash(resolve(userRoot, 'grid.md'))
    const imported = slash(resolve(userRoot, 'minimal.md'))
    const data = await load({
      userRoot,
      roots: [userRoot],
    }, filepath, {
      [filepath]: `# Chapter\n\n${frontmatter}\n---\n\n---\n\n# Next chapter\n`,
      [imported]: '# First detail\n\n---\n\n# Second detail\n',
    })
    expect(data.slides.map(s => [s.gridCol, s.gridRow])).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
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
