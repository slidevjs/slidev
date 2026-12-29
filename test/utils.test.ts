import type { ResolvedFontOptions, SlideInfo } from '@slidev/types'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { slash } from '@antfu/utils'
import MarkdownExit from 'markdown-exit'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { getExportClickSteps, mergeSlideExport, parseAspectRatio, parseRangeString, resolveSlideExport, validateSlideExport } from '../packages/parser/src'
import { getRoots, toAtFS } from '../packages/slidev/node/resolver'
import { createMakeAbsoluteImportGlob, generateCoollabsFontsUrl, generateGoogleFontsUrl, stringifyMarkdownTokens, updateFrontmatterPatch } from '../packages/slidev/node/utils'

describe('utils', () => {
  it('page-range', () => {
    expect(parseRangeString(5)).toEqual([1, 2, 3, 4, 5])
    expect(parseRangeString(5, 'all')).toEqual([1, 2, 3, 4, 5])
    expect(parseRangeString(2, '*')).toEqual([1, 2])
    expect(parseRangeString(5, '1')).toEqual([1])
    expect(parseRangeString(10, '1,2-3,5')).toEqual([1, 2, 3, 5])
    expect(parseRangeString(10, '1;2-3;5')).toEqual([1, 2, 3, 5])
    expect(parseRangeString(10, '6-')).toEqual([6, 7, 8, 9, 10])
    expect(parseRangeString(5, ' 1 ; 3 - 4 ')).toEqual([1, 3, 4])
  })

  it('rejects invalid page-range fragments', () => {
    expect(parseRangeString(5, '0,-3,abc,1.5,1e2,+2')).toEqual([])
    expect(parseRangeString(5, '0-3,3-0,4-2')).toEqual([])
    expect(parseRangeString(5, `${Number.MAX_SAFE_INTEGER + 1}`)).toEqual([])
    expect(parseRangeString(5, `1-${Number.MAX_SAFE_INTEGER + 1}`)).toEqual([])
  })

  it('clamps page ranges before expanding them', () => {
    expect(parseRangeString(5, '3-99')).toEqual([3, 4, 5])
    expect(parseRangeString(5, `3-${Number.MAX_SAFE_INTEGER}`)).toEqual([3, 4, 5])
    expect(parseRangeString(5, '9-')).toEqual([])
  })

  it('slide-export', () => {
    expect(resolveSlideExport(undefined, false)).toEqual({ enabled: true, clicks: false })
    expect(resolveSlideExport(undefined, true)).toEqual({ enabled: true, clicks: true })
    expect(resolveSlideExport(null, true)).toEqual({ enabled: true, clicks: true })
    expect(resolveSlideExport(false, false)).toEqual({ enabled: false, clicks: [] })
    expect(resolveSlideExport(false, true)).toEqual({ enabled: false, clicks: [] })
    expect(resolveSlideExport(true, false)).toEqual({ enabled: true, clicks: false })
    expect(resolveSlideExport(true, true)).toEqual({ enabled: true, clicks: true })
    expect(resolveSlideExport({}, true)).toEqual({ enabled: true, clicks: true })
    expect(resolveSlideExport({ format: 'pdf' }, false)).toEqual({ enabled: true, clicks: false })
    expect(resolveSlideExport({ clicks: false }, true)).toEqual({ enabled: true, clicks: false })
    expect(resolveSlideExport({ clicks: 'last' }, true)).toEqual({ enabled: true, clicks: false })
    expect(resolveSlideExport({ clicks: true }, false)).toEqual({ enabled: true, clicks: true })
    expect(resolveSlideExport({
      clicks: [5, 0, 2, 2],
    }, false)).toEqual({
      enabled: true,
      clicks: [0, 2, 2, 5],
    })
    expect(resolveSlideExport({ clicks: '0,2-3' }, false)).toEqual({
      enabled: true,
      clicks: [
        0,
        [2, 3],
      ],
    })
    expect(resolveSlideExport({ clicks: '3; 1-2' }, false)).toEqual({
      enabled: true,
      clicks: [
        [1, 2],
        3,
      ],
    })
    expect(resolveSlideExport({
      clicks: ['0', '2-3'],
    }, false)).toEqual({
      enabled: true,
      clicks: [
        0,
        [2, 3],
      ],
    })
    expect(resolveSlideExport({
      clicks: [0, 'last'],
    }, false)).toEqual({
      enabled: true,
      clicks: [0, Infinity],
    })
    expect(resolveSlideExport({ clicks: '2-' }, false)).toEqual({
      enabled: true,
      clicks: [
        [2, Infinity],
      ],
    })
    expect(resolveSlideExport({ clicks: 'all' }, false)).toEqual({ enabled: true, clicks: true })
    expect(resolveSlideExport({ clicks: 'none' }, true)).toEqual({ enabled: true, clicks: [] })
    expect(resolveSlideExport({ clicks: [] }, true)).toEqual({ enabled: true, clicks: [] })
    expect(resolveSlideExport({ clicks: '' }, true)).toEqual({ enabled: true, clicks: [] })
    expect(resolveSlideExport({
      clicks: [1.5, -1, 2],
    }, false)).toEqual({
      enabled: true,
      clicks: [2],
    })
    expect(resolveSlideExport({ clicks: 'foo' }, true)).toEqual({ enabled: true, clicks: true })
    expect(resolveSlideExport({ clicks: 'foo' }, false)).toEqual({ enabled: true, clicks: false })
    expect(resolveSlideExport('foo', true)).toEqual({ enabled: true, clicks: true })
    expect(resolveSlideExport({ clicks: '3-3' }, false)).toEqual({
      enabled: true,
      clicks: [
        [3, 3],
      ],
    })
    expect(resolveSlideExport({ clicks: '3-1' }, true)).toEqual({ enabled: true, clicks: true })
    expect(resolveSlideExport({ clicks: '3-1' }, false)).toEqual({ enabled: true, clicks: false })
    expect(resolveSlideExport({ clicks: '3-1,4' }, false)).toEqual({
      enabled: true,
      clicks: [4],
    })
    expect(resolveSlideExport({ clicks: '1 - 3, 5 -' }, false)).toEqual({
      enabled: true,
      clicks: [
        [1, 3],
        [5, Infinity],
      ],
    })
    expect(resolveSlideExport({ clicks: 'last,last' }, true)).toEqual({ enabled: true, clicks: false })
    expect(resolveSlideExport({ clicks: '99999999999999999999' }, false)).toEqual({ enabled: true, clicks: false })
    expect(resolveSlideExport({ clicks: '0-99999999999999999999' }, false)).toEqual({ enabled: true, clicks: false })

    // Precedence merging: headmatter / defaults / per-slide
    expect(mergeSlideExport(undefined, undefined)).toBeUndefined()
    expect(mergeSlideExport({ clicks: true }, false)).toBe(false)
    expect(mergeSlideExport(false, true)).toBe(true)
    expect(mergeSlideExport({ clicks: true }, true)).toBe(true)
    expect(mergeSlideExport(false, {
      clicks: [0, 2],
    })).toEqual({
      clicks: [0, 2],
    })
    expect(mergeSlideExport({ clicks: true, format: 'pdf' }, { clicks: '1-3' })).toEqual({ format: 'pdf', clicks: '1-3' })
    expect(mergeSlideExport({ clicks: true }, { clicks: false }, undefined)).toEqual({ clicks: false })
    expect(mergeSlideExport(false, undefined, undefined)).toBe(false)

    // Validation
    expect(validateSlideExport(undefined)).toBeUndefined()
    expect(validateSlideExport(null)).toBeUndefined()
    expect(validateSlideExport(true)).toBeUndefined()
    expect(validateSlideExport(false)).toBeUndefined()
    expect(validateSlideExport({})).toBeUndefined()
    expect(validateSlideExport({ format: 'pdf', withClicks: false })).toBeUndefined()
    expect(validateSlideExport({ clicks: true })).toBeUndefined()
    expect(validateSlideExport({ clicks: false })).toBeUndefined()
    expect(validateSlideExport({ clicks: 'last' })).toBeUndefined()
    expect(validateSlideExport({ clicks: '0,2-3,last' })).toBeUndefined()
    expect(validateSlideExport({ clicks: '1 - 3, 5 -' })).toBeUndefined()
    expect(validateSlideExport({ clicks: [] })).toBeUndefined()
    expect(validateSlideExport({ clicks: '3-3' })).toBeUndefined()
    expect(validateSlideExport('foo')).toMatch(/Invalid `export` value "foo"/)
    expect(validateSlideExport(123)).toMatch(/Invalid `export` value 123/)
    expect(validateSlideExport([0, 2])).toMatch(/Invalid `export` value \[0,2\]/)
    expect(validateSlideExport({ clicks: 'foo' })).toMatch(/Invalid `export\.clicks` value "foo"/)
    expect(validateSlideExport({
      clicks: [1, 'two'],
    })).toMatch(/Invalid `export\.clicks` value \[1,"two"\]/)
    expect(validateSlideExport({ clicks: '3-1' })).toMatch(/Invalid `export\.clicks` value "3-1"/)
    expect(validateSlideExport({ clicks: '3-1,4' })).toMatch(/Invalid `export\.clicks` value "3-1,4"/)
    expect(validateSlideExport({ clicks: '99999999999999999999' })).toMatch(/Invalid `export\.clicks` value "99999999999999999999"/)
    expect(validateSlideExport({ clicks: '0-99999999999999999999' })).toMatch(/Invalid `export\.clicks` value "0-99999999999999999999"/)

    expect(getExportClickSteps(false, 0, 3)).toEqual([3])
    expect(getExportClickSteps(true, 0, 3)).toEqual([0, 1, 2, 3])
    expect(getExportClickSteps(true, 2, 3)).toEqual([2, 3])
    expect(getExportClickSteps([], 0, 3)).toEqual([])
    expect(getExportClickSteps([0, 2, 5], 0, 3)).toEqual([0, 2, 3])
    expect(getExportClickSteps([0, 2, 5, 99], 1, 3)).toEqual([1, 2, 3])
    expect(getExportClickSteps([0, 2, 5], 0, 0)).toEqual([0])
    expect(getExportClickSteps([0, Infinity], 0, 3)).toEqual([0, 3])
    expect(getExportClickSteps([
      [2, Infinity],
    ], 0, 4)).toEqual([2, 3, 4])
    expect(getExportClickSteps([
      [0, 1],
      [1, 2],
    ], 0, 4)).toEqual([0, 1, 2])
  })

  it('aspect-ratio', () => {
    expect(parseAspectRatio(1)).toEqual(1)
    expect(parseAspectRatio('16/9')).toEqual(16 / 9)
    expect(parseAspectRatio('16 / 9 ')).toEqual(16 / 9)
    expect(parseAspectRatio('3:4')).toEqual(3 / 4)
    expect(parseAspectRatio('1x1')).toEqual(1)
    expect(parseAspectRatio('1')).toEqual(1)

    expect(() => parseAspectRatio('hello')).toThrow()
    expect(() => parseAspectRatio('1/0')).toThrow()
    // A zero, negative or non-finite ratio used to flow into the canvas size
    // maths instead of failing config parsing.
    for (const invalid of [
      '',
      ' ',
      '0',
      '-16/9',
      '16/-9',
      '-16/-9',
      '0/9',
      '16/9/2',
      '16/9abc',
      'Infinity',
      '16/Infinity',
      '1e308/1e-308',
    ]) {
      expect(() => parseAspectRatio(invalid), invalid).toThrow(/Invalid aspect ratio/)
    }
    for (const invalid of [
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expect(() => parseAspectRatio(invalid)).toThrow(/Invalid aspect ratio/)
    }
  })

  it('stringify-markdown-tokens', () => {
    const md = MarkdownExit({ html: true })
    const stringify = (src: string) => stringifyMarkdownTokens(md.parseInline(src, {}))

    expect(stringify('<span style="color:red">Composable</span> Vue')).toBe('Composable Vue')
    expect(stringify('<b>Whatever</b>')).toBe('Whatever')
    expect(stringify('Talk about `<details/>`')).toBe('Talk about <details/>')
    expect(stringify('What is Readonly\\<T\\> in TypeScript')).toBe('What is Readonly<T> in TypeScript')
    expect(stringify('Welcome to<br />*Slidev*')).toBe('Welcome to Slidev')
    expect(stringify('**Vue**: the good parts')).toBe('Vue: the good parts')
    expect(stringify('Type-safe APIs (with `tRPC`)')).toBe('Type-safe APIs (with tRPC)')
    expect(stringify('Intro to [Vite](https://vite.dev)!')).toBe('Intro to Vite!')
    expect(stringify('用<b>Vue</b>做演示')).toBe('用Vue做演示')
    expect(stringify('Hello ![logo](/logo.png) **Vue**!')).toBe('Hello Vue!')
    expect(stringify('**Slides**:\nfor  \ndevelopers')).toBe('Slides: for developers')
    expect(stringify('**Slides**!<div>For developers</div>')).toBe('Slides! For developers')
  })

  it('google-fonts', () => {
    expect(
      generateGoogleFontsUrl({
        webfonts: ['Fira Code', 'PT Serif'],
        weights: ['200', '400', '600'],
        provider: 'google',
      } as ResolvedFontOptions),
    ).toMatchSnapshot()

    expect(
      generateGoogleFontsUrl({
        webfonts: ['Fira Code', 'PT Serif'],
        weights: ['200', '400', '600'],
        italic: true,
        provider: 'google',
      } as ResolvedFontOptions),
    ).toMatchSnapshot()
  })

  it('google-fonts with duplicate weights', () => {
    expect(
      generateGoogleFontsUrl({
        webfonts: ['Roboto'],
        weights: ['400', '700', '400'],
        italic: true,
        provider: 'google',
      } as ResolvedFontOptions),
    ).toBe('https://fonts.googleapis.com/css2?family=Roboto:ital,wght@0,400;0,700;1,400;1,700&display=swap')
  })

  it('google-fonts with quoted family names', () => {
    expect(
      generateGoogleFontsUrl({
        webfonts: ['"Helvetica Neue"', '\'PT Serif\''],
        weights: ['400'],
        provider: 'google',
      } as ResolvedFontOptions),
    ).toBe('https://fonts.googleapis.com/css2?family=Helvetica+Neue:wght@400&family=PT+Serif:wght@400&display=swap')
  })

  it('coollabs-fonts', () => {
    expect(
      generateCoollabsFontsUrl({
        webfonts: ['Fira Code', 'PT Serif'],
        weights: ['200', '400', '600'],
        provider: 'google',
      } as ResolvedFontOptions),
    ).toMatchSnapshot()

    expect(
      generateCoollabsFontsUrl({
        webfonts: ['Fira Code', 'PT Serif'],
        weights: ['200', '400', '600'],
        italic: true,
        provider: 'google',
      } as ResolvedFontOptions),
    ).toMatchSnapshot()
  })

  it('roots', async () => {
    const { cliRoot, clientRoot, userRoot, userWorkspaceRoot } = await getRoots(resolve('slides.md'))
    const expectRelative = (v: string) => expect(slash(relative(__dirname, v)))
    expectRelative(cliRoot).toMatchInlineSnapshot(`"../packages/slidev"`)
    expectRelative(clientRoot).toMatchInlineSnapshot(`"../packages/client"`)
    expectRelative(userRoot).toMatchInlineSnapshot(`".."`)
    expectRelative(userWorkspaceRoot).toMatchInlineSnapshot(`".."`)
  })

  it('uses the latest entry for root and package lookups', async () => {
    async function project(entry?: string) {
      const { userRoot, userProjectRoot, userPkgJson } = await getRoots(entry)
      return [userRoot, userProjectRoot, userPkgJson.name]
    }

    const cli = slash(resolve('packages/slidev'))
    const client = slash(resolve('packages/client'))
    expect(await project(`${cli}/template.md`)).toEqual([cli, cli, '@slidev/cli'])
    expect(await project(`${client}/README.md`)).toEqual([client, client, '@slidev/client'])
    expect(await project()).toEqual([client, client, '@slidev/client'])
    expect(await project(`${cli}/template.md`)).toEqual([cli, cli, '@slidev/cli'])
  })

  it('proxies slidev import globs through a real filesystem module', () => {
    const root = mkdtempSync(join(tmpdir(), 'slidev-import-glob-'))
    const makeAbsoluteImportGlob = createMakeAbsoluteImportGlob(root)

    try {
      const proxyUrl = makeAbsoluteImportGlob([
        join(root, 'setup/main.ts'),
      ], { import: 'default' })
      const secondProxyUrl = makeAbsoluteImportGlob([
        join(root, 'theme/setup/main.ts'),
      ], { import: 'default' })

      expect(proxyUrl).toMatch(/^\/@fs\/.*\/node_modules\/\.slidev\/virtual\/import-glob\.[a-f0-9]{10}\.ts$/)
      expect(secondProxyUrl).toMatch(/^\/@fs\/.*\/node_modules\/\.slidev\/virtual\/import-glob\.[a-f0-9]{10}\.ts$/)
      expect(secondProxyUrl).not.toBe(proxyUrl)
      const content = readFileSync(fileURLToPath(`file://${proxyUrl.slice('/@fs'.length)}`), 'utf-8')
      const secondContent = readFileSync(fileURLToPath(`file://${secondProxyUrl.slice('/@fs'.length)}`), 'utf-8')
      expect(proxyUrl).toBe(toAtFS(join(root, `node_modules/.slidev/virtual/import-glob.${createHash('sha256').update(content).digest('hex').slice(0, 10)}.ts`)))
      expect(secondProxyUrl).toBe(toAtFS(join(root, `node_modules/.slidev/virtual/import-glob.${createHash('sha256').update(secondContent).digest('hex').slice(0, 10)}.ts`)))
      expect(content)
        .toBe('export default import.meta.glob(["../../../setup/main.ts"], {"eager":true,"exhaustive":true,"import":"default"})\n')
      expect(secondContent)
        .toBe('export default import.meta.glob(["../../../theme/setup/main.ts"], {"eager":true,"exhaustive":true,"import":"default"})\n')
    }
    finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('update frontmatter patch', async () => {
    const dragPos = {
      foo: '1,2,3,4',
    }
    function createFakeSource(yaml: string) {
      const doc = YAML.parseDocument(yaml)
      return {
        frontmatter: {},
        source: {
          frontmatter: doc.toJSON() || {},
          frontmatterRaw: yaml,
          frontmatterDoc: doc,
        },
      } as SlideInfo
    }
    function expectFrontmatter(slide: SlideInfo) {
      return expect(slide.source.frontmatterDoc?.toString())
    }

    const slide1 = createFakeSource(``)
    updateFrontmatterPatch(slide1.source, { dragPos })
    expectFrontmatter(slide1).toMatchInlineSnapshot(`
      "dragPos:
        foo: 1,2,3,4
      "
    `)

    const slide2 = createFakeSource(`
      # comment
      title: Hello  # another comment
      dragPos:
        bar: 5,6,7,8
    `)
    updateFrontmatterPatch(slide2.source, { dragPos })
    expectFrontmatter(slide2).toMatchInlineSnapshot(`
      "# comment
      title: Hello # another comment
      dragPos:
        foo: 1,2,3,4
      "
    `)

    // remove a field
    const slide3 = createFakeSource(`
      # comment
      title: Hello  # another comment
      dragPos:
        bar: 5,6,7,8
    `)
    updateFrontmatterPatch(slide3.source, { title: null })
    expectFrontmatter(slide3).toMatchInlineSnapshot(`
      "dragPos:
        bar: 5,6,7,8
      "
    `)
  })
})
