/* eslint-disable no-template-curly-in-string */
import type { ResolvedSlidevOptions, SlideInfo } from '@slidev/types'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../packages/parser/src/config'
import setupIndexHtml from '../packages/slidev/node/setups/indexHtml'
import { createSlidesLoader } from '../packages/slidev/node/vite/loaders'

const clientRoot = fileURLToPath(new URL('../packages/client', import.meta.url))

function createSlide(index: number, frontmatter: Record<string, any>, images?: string[]): SlideInfo {
  return {
    index,
    frontmatter,
    content: '',
    images,
    source: {
      filepath: '/project/slides.md',
      index,
      start: 0,
      end: 0,
      raw: '',
      contentRaw: '',
      content: '',
      frontmatter,
      images,
      revision: '',
    },
  } as unknown as SlideInfo
}

function createOptions(
  headmatter: Record<string, any>,
  slides: Array<{ frontmatter: Record<string, any>, images?: string[] }>,
  base?: string,
): ResolvedSlidevOptions {
  const allSlides = [
    createSlide(0, headmatter),
    ...slides.map((s, i) => createSlide(i + 1, s.frontmatter, s.images)),
  ]
  return {
    data: {
      headmatter,
      config: resolveConfig(headmatter),
      slides: allSlides,
      features: { katex: false },
      markdownFiles: {},
      watchFiles: {},
    },
    clientRoot,
    userRoot: '/project',
    roots: ['/project'],
    entry: '/project/slides.md',
    mode: 'build',
    base,
    utils: {},
    withoutNotes: true,
  } as unknown as ResolvedSlidevOptions
}

async function loadFrontmatterModules(options: ResolvedSlidevOptions, resolvedViteBase?: string) {
  const plugin = createSlidesLoader(options, {})
  if (resolvedViteBase) {
    const configResolved = plugin.configResolved as ((config: { base: string }) => void) | undefined
    configResolved?.({ base: resolvedViteBase })
  }
  const { handler: load } = plugin.load as { handler: (id: string) => Promise<{ code: string }> }
  const slides = await Promise.all(options.data.slides.map(async (_, i) => {
    const { code } = await load.call({}, `/project/slides.md__slidev_${i + 1}.frontmatter`)
    return {
      frontmatter: JSON.parse(code.match(/^export const frontmatterData = (.*)$/m)![1]),
      code,
    }
  }))
  const { code: configsCode } = await load.call({
    resolve: async () => null,
  }, '/@slidev/configs')
  const configs = JSON.parse(configsCode.replace(/^export default /, ''))
  return { slides, configs }
}

// https://github.com/slidevjs/slidev/issues/2055
describe('frontmatter ${BASE_URL} placeholder resolution', () => {
  it('resolves ${BASE_URL} with --base /talk/ across headmatter, defaults, and nested slide frontmatter', async () => {
    const headmatter = {
      favicon: '${BASE_URL}/favicon.png',
      themeConfig: {
        logo: '${BASE_URL}/brand/logo.svg',
      },
      defaults: {
        footerLogo: '${BASE_URL}footer.png',
      },
    }
    const slideFrontmatter = {
      layout: 'image',
      background: '${BASE_URL}/bg.jpg',
      image: {
        src: '${BASE_URL}/hero.png',
        width: '40%',
      },
      attachments: [
        '${BASE_URL}/a.pdf',
        '${BASE_URL}b.pdf',
        { href: '${BASE_URL}/c.csl', label: 'CSL' },
      ],
      ordinary: '/static.png',
      title: 'Hello World',
    }
    const options = createOptions(
      headmatter,
      [
        {
          frontmatter: slideFrontmatter,
          images: ['${BASE_URL}/hero.png', '${BASE_URL}/bg.jpg'],
        },
      ],
      '/talk/',
    )

    const { slides, configs } = await loadFrontmatterModules(options)

    expect(slides[0].frontmatter.favicon).toBe('/talk/favicon.png')
    expect(slides[0].frontmatter.themeConfig).toEqual({ logo: '/talk/brand/logo.svg' })
    expect(slides[0].frontmatter.footerLogo).toBe('/talk/footer.png')

    expect(slides[1].frontmatter).toMatchObject({
      layout: 'image',
      footerLogo: '/talk/footer.png',
      background: '/talk/bg.jpg',
      image: {
        src: '/talk/hero.png',
        width: '40%',
      },
      attachments: [
        '/talk/a.pdf',
        '/talk/b.pdf',
        { href: '/talk/c.csl', label: 'CSL' },
      ],
      ordinary: '/static.png',
      title: 'Hello World',
    })
    expect(slides[1].code).toContain('"/talk/hero.png"')
    expect(slides[1].code).not.toContain('${BASE_URL}')

    expect(configs.favicon).toBe('/talk/favicon.png')
    expect(configs.themeConfig).toEqual({ logo: '/talk/brand/logo.svg' })

    // Original parsed frontmatter objects stay untouched for editor / HMR diffing
    expect(headmatter.favicon).toBe('${BASE_URL}/favicon.png')
    expect(headmatter.themeConfig.logo).toBe('${BASE_URL}/brand/logo.svg')
    expect(slideFrontmatter.image.src).toBe('${BASE_URL}/hero.png')
  })

  it('resolves ${BASE_URL}/a and ${BASE_URL}a identically under default --base /', async () => {
    const options = createOptions(
      {},
      [
        {
          frontmatter: {
            withSlash: '${BASE_URL}/a.png',
            withoutSlash: '${BASE_URL}a.png',
            untouched: '/already-root.png',
            external: 'https://example.com/a.png',
          },
        },
      ],
    )

    const { slides } = await loadFrontmatterModules(options)

    expect(slides[1].frontmatter).toEqual({
      withSlash: '/a.png',
      withoutSlash: '/a.png',
      untouched: '/already-root.png',
      external: 'https://example.com/a.png',
    })
  })

  it('picks up base from Vite resolved config when options.base is unset', async () => {
    const options = createOptions(
      {
        themeConfig: { logo: '${BASE_URL}/logo.png' },
      },
      [
        {
          frontmatter: { background: '${BASE_URL}/cover.jpg' },
        },
      ],
    )

    const { slides, configs } = await loadFrontmatterModules(options, '/from-vite/')

    expect(slides[1].frontmatter.background).toBe('/from-vite/cover.jpg')
    expect(configs.themeConfig.logo).toBe('/from-vite/logo.png')
  })

  it('resolves ${BASE_URL} in index.html favicon, seoMeta, and preloaded images without double-prefixing', async () => {
    const options = createOptions(
      {
        favicon: '${BASE_URL}/favicon.svg',
        seoMeta: {
          ogImage: '${BASE_URL}/og.png',
          twitterImage: '${BASE_URL}twitter.png',
        },
      },
      [
        {
          frontmatter: { image: '${BASE_URL}/hero.png' },
          images: ['${BASE_URL}/hero.png', '/plain.png'],
        },
      ],
      '/talk/',
    )

    const html = await setupIndexHtml(options)

    expect(html).toContain('href="/talk/favicon.svg"')
    expect(html).toContain('content="/talk/og.png"')
    expect(html).toContain('content="/talk/twitter.png"')
    expect(html).toContain('href="/talk/hero.png"')
    expect(html).toContain('href="/talk/plain.png"')
    expect(html).not.toContain('${BASE_URL}')
    expect(html).not.toContain('/talk/talk/')
  })
})
