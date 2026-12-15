import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateIndexHtml, resolveDeckHref, writeIndexHtml } from './buildIndex'

describe('buildIndex', () => {
  describe('resolveDeckHref', () => {
    it('builds relative URL-encoded hrefs when base is omitted or relative', () => {
      expect(resolveDeckHref('deck-one')).toBe('./deck-one/')
      expect(resolveDeckHref('deck two')).toBe('./deck%20two/')
      expect(resolveDeckHref('deck two', './')).toBe('./deck%20two/')
      expect(resolveDeckHref('deck two', '')).toBe('./deck%20two/')
    })

    it('uses explicit scoped deckBase when provided', () => {
      expect(resolveDeckHref('deck-one', '/talks/deck-one/')).toBe('/talks/deck-one/')
      expect(resolveDeckHref('deck two', '/talks/deck%20two/')).toBe('/talks/deck%20two/')
      expect(resolveDeckHref('deck-one', 'https://cdn.example.com/talks/deck-one/')).toBe('https://cdn.example.com/talks/deck-one/')
    })
  })

  describe('generateIndexHtml', () => {
    it('renders self-contained HTML with light/dark scheme and deck links', () => {
      const html = generateIndexHtml([
        { name: 'intro', title: 'Intro to Slidev - Slidev', href: './intro/' },
        { name: 'untitled', title: 'untitled', href: './untitled/' },
      ])

      expect(html).toContain('<!doctype html>')
      expect(html).toContain('prefers-color-scheme: dark')
      expect(html).toContain('<span class="count">2 decks</span>')
      expect(html).toContain('<a href="./intro/">')
      expect(html).toContain('<span class="title">Intro to Slidev - Slidev</span>')
      expect(html).toContain('<span class="name">intro</span>')
      expect(html).toContain('<a href="./untitled/">')
      expect(html).toContain('<span class="title">untitled</span>')
      expect(html).not.toContain('<span class="name">untitled</span>')
      expect(html).toContain('https://sli.dev')
    })

    it('escapes HTML special characters in titles, names, and hrefs', () => {
      const html = generateIndexHtml([
        {
          name: 'a & "b"',
          title: `<script>alert("xss")</script> & 'quoted'`,
          href: '/talks/?a=1&b="2"',
        },
      ])

      expect(html).not.toContain('<script>')
      expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#039;quoted&#039;')
      expect(html).toContain('<span class="name">a &amp; &quot;b&quot;</span>')
      expect(html).toContain('href="/talks/?a=1&amp;b=&quot;2&quot;"')
    })
  })

  describe('writeIndexHtml', () => {
    let dir: string

    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), 'slidev-build-index-'))
    })

    afterEach(async () => {
      await rm(dir, { recursive: true, force: true })
    })

    it('writes index.html when absent and refuses to overwrite an existing one', async () => {
      const decks = [
        { name: 'deck-one', title: 'Deck One', href: './deck-one/' },
        { name: 'deck-two', title: 'Deck Two', href: './deck-two/' },
      ]

      expect(await writeIndexHtml(dir, decks)).toBe(true)
      const generated = await readFile(join(dir, 'index.html'), 'utf-8')
      expect(generated).toContain('Deck One')
      expect(generated).toContain('Deck Two')

      const custom = '<!doctype html><title>Custom Index</title>'
      await writeFile(join(dir, 'index.html'), custom, 'utf-8')

      expect(await writeIndexHtml(dir, decks)).toBe(false)
      expect(await readFile(join(dir, 'index.html'), 'utf-8')).toBe(custom)
    })
  })
})
