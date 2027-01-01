import type { Connect } from 'vite'
import { Buffer } from 'node:buffer'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { slash } from '@antfu/utils'
import { afterEach, describe, expect, it } from 'vitest'
import { isInstalledGlobally } from './resolver'
import { applyNotesAutoRuby, createMakeAbsoluteImportGlob, getBodyJson, isPathInsideRoots, resolveFrontmatterBaseUrl, resolveImportGlobBaseRoot } from './utils'

describe('isPathInsideRoots', () => {
  it('accepts a path nested inside a root', () => {
    expect(isPathInsideRoots('/a/b/c', ['/a'])).toBe(true)
  })

  it('accepts a path that equals the root itself', () => {
    expect(isPathInsideRoots('/a', ['/a'])).toBe(true)
  })

  it('rejects a path outside every root', () => {
    expect(isPathInsideRoots('/x', ['/a'])).toBe(false)
  })

  it('rejects a `..`-escaping relative resolution', () => {
    expect(isPathInsideRoots('/a/../x', ['/a'])).toBe(false)
  })

  it('accepts when any of several roots contains the path', () => {
    expect(isPathInsideRoots('/b/c', ['/a', '/b'])).toBe(true)
  })
})

describe('applyNotesAutoRuby', () => {
  it('wraps a matched key in a ruby tag', () => {
    expect(applyNotesAutoRuby('私は勉強しています。', { 勉強: 'べんきょう' }))
      .toBe('私は<ruby>勉強<rt>べんきょう</rt></ruby>しています。')
  })

  it('prefers the longest key when one key starts with another', () => {
    expect(applyNotesAutoRuby('私は日本語を話す', { 日本: 'ni hon', 日本語: 'ni hon go' }))
      .toBe('私は<ruby>日本語<rt>ni hon go</rt></ruby>を話す')
  })

  it('matches keys containing regular expression characters literally', () => {
    expect(applyNotesAutoRuby('I write C++ code', { 'C++': 'see plus plus' }))
      .toBe('I write <ruby>C++<rt>see plus plus</rt></ruby> code')
    expect(applyNotesAutoRuby('the (foo) case', { '(foo)': 'ふー' }))
      .toBe('the <ruby>(foo)<rt>ふー</rt></ruby> case')
  })

  it('only matches whole words for alphanumeric keys', () => {
    expect(applyNotesAutoRuby('slidev slidevjs', { slidev: 'slide dev' }))
      .toBe('<ruby>slidev<rt>slide dev</rt></ruby> slidevjs')
  })

  it('returns the input untouched when there is no key', () => {
    expect(applyNotesAutoRuby('unchanged', {})).toBe('unchanged')
  })
})

describe('getBodyJson', () => {
  function request(...chunks: Buffer[]) {
    return Readable.from(chunks, { objectMode: false }) as Connect.IncomingMessage
  }

  it('parses a body that is split inside a character', async () => {
    const body = Buffer.from(JSON.stringify({ note: '日本語' }))
    for (let i = 1; i < body.length; i++) {
      expect(await getBodyJson(request(body.subarray(0, i), body.subarray(i))))
        .toEqual({ note: '日本語' })
    }
  })

  it('rejects a body that is not JSON', async () => {
    await expect(getBodyJson(request(Buffer.from('{')))).rejects.toThrow(SyntaxError)
  })
})

/* eslint-disable no-template-curly-in-string */
describe('resolveFrontmatterBaseUrl', () => {
  it('replaces ${BASE_URL} with / by default without double slashes', () => {
    expect(resolveFrontmatterBaseUrl('${BASE_URL}/logo.png')).toBe('/logo.png')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}logo.png')).toBe('/logo.png')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}/logo.png', '/')).toBe('/logo.png')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}logo.png', '/')).toBe('/logo.png')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}', '/')).toBe('/')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}/', '/')).toBe('/')
  })

  it('replaces ${BASE_URL} with a subpath base and normalizes trailing slash', () => {
    expect(resolveFrontmatterBaseUrl('${BASE_URL}/logo.png', '/talk/')).toBe('/talk/logo.png')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}logo.png', '/talk/')).toBe('/talk/logo.png')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}/logo.png', '/talk')).toBe('/talk/logo.png')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}logo.png', '/talk')).toBe('/talk/logo.png')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}/logo.png', './')).toBe('./logo.png')
    expect(resolveFrontmatterBaseUrl('${BASE_URL}logo.png', './')).toBe('./logo.png')
  })

  it('recursively resolves nested objects and arrays without mutating originals', () => {
    const date = new Date('2026-01-01T00:00:00.000Z')
    const input = {
      background: '${BASE_URL}/cover.jpg',
      image: {
        src: '${BASE_URL}/hero.png',
        width: 300,
      },
      gallery: [
        '${BASE_URL}/a.png',
        '${BASE_URL}b.png',
        { url: '${BASE_URL}/c.png', caption: 'Untouched' },
      ],
      plain: '/plain.png',
      otherPlaceholder: '${OTHER}/file.png',
      count: 42,
      enabled: true,
      empty: null,
      date,
    }

    const resolved = resolveFrontmatterBaseUrl(input, '/talk/')

    expect(resolved).toEqual({
      background: '/talk/cover.jpg',
      image: {
        src: '/talk/hero.png',
        width: 300,
      },
      gallery: [
        '/talk/a.png',
        '/talk/b.png',
        { url: '/talk/c.png', caption: 'Untouched' },
      ],
      plain: '/plain.png',
      otherPlaceholder: '${OTHER}/file.png',
      count: 42,
      enabled: true,
      empty: null,
      date,
    })

    // Original parsed objects are not mutated
    expect(input.background).toBe('${BASE_URL}/cover.jpg')
    expect(input.image.src).toBe('${BASE_URL}/hero.png')
    expect(input.gallery[0]).toBe('${BASE_URL}/a.png')
    expect((input.gallery[2] as { url: string }).url).toBe('${BASE_URL}/c.png')
  })

  it('replaces multiple placeholders within a single string', () => {
    expect(
      resolveFrontmatterBaseUrl('url(${BASE_URL}/a.png), url(${BASE_URL}b.png)', '/sub/'),
    ).toBe('url(/sub/a.png), url(/sub/b.png)')
  })
})

describe('resolveImportGlobBaseRoot', () => {
  const previous = isInstalledGlobally.value
  afterEach(() => {
    isInstalledGlobally.value = previous
  })

  it('writes import-glob proxies under the deck directory for a local install', () => {
    isInstalledGlobally.value = false
    const cliRoot = mkdtempSync(join(tmpdir(), 'slidev-cli-'))
    const userRoot = mkdtempSync(join(tmpdir(), 'slidev-deck-'))
    try {
      const base = resolveImportGlobBaseRoot({ cliRoot, userRoot })
      expect(base).toBe(userRoot)

      const proxy = createMakeAbsoluteImportGlob(base)([
        join(userRoot, 'slides.md'),
      ])
      expect(proxy).toContain(`${slash(userRoot)}/node_modules/.slidev/virtual/import-glob.`)
      expect(existsSync(join(userRoot, 'node_modules/.slidev/virtual'))).toBe(true)
    }
    finally {
      rmSync(cliRoot, { recursive: true, force: true })
      rmSync(userRoot, { recursive: true, force: true })
    }
  })

  it('uses the CLI root for a global install and leaves the deck directory untouched (#2628)', () => {
    isInstalledGlobally.value = true
    const cliRoot = mkdtempSync(join(tmpdir(), 'slidev-cli-'))
    const userRoot = mkdtempSync(join(tmpdir(), 'slidev-deck-'))
    try {
      const base = resolveImportGlobBaseRoot({ cliRoot, userRoot })
      expect(base).toBe(cliRoot)

      const proxy = createMakeAbsoluteImportGlob(base)([
        join(userRoot, 'slides.md'),
      ])
      expect(proxy).toContain(`${slash(cliRoot)}/node_modules/.slidev/virtual/import-glob.`)
      expect(proxy).not.toContain(slash(userRoot))
      expect(existsSync(join(cliRoot, 'node_modules/.slidev/virtual'))).toBe(true)
      expect(existsSync(join(userRoot, 'node_modules'))).toBe(false)
    }
    finally {
      rmSync(cliRoot, { recursive: true, force: true })
      rmSync(userRoot, { recursive: true, force: true })
    }
  })
})
