import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveOptions } from './options'

const mocks = vi.hoisted(() => ({
  getRoots: vi.fn(),
  getThemeMeta: vi.fn(),
  load: vi.fn(),
  resolveAddons: vi.fn(),
  resolveBuiltinAddons: vi.fn(),
  resolveConfig: vi.fn(),
  resolveEntry: vi.fn(),
  resolveTheme: vi.fn(),
}))

vi.mock('./integrations/addons', () => ({
  resolveAddons: mocks.resolveAddons,
  resolveBuiltinAddons: mocks.resolveBuiltinAddons,
}))

vi.mock('./integrations/themes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./integrations/themes')>()
  return {
    ...actual,
    getThemeMeta: mocks.getThemeMeta,
    resolveTheme: mocks.resolveTheme,
  }
})

vi.mock('./parser', () => ({
  parser: {
    load: mocks.load,
    resolveConfig: mocks.resolveConfig,
  },
}))

vi.mock('./resolver', () => ({
  createResolver: vi.fn(),
  getOptionalInstallCommand: vi.fn(async (pkg: string) => `pnpm add -D ${pkg}`),
  getRoots: mocks.getRoots,
  importOptionalDependency: vi.fn(),
  installOptionalPackage: vi.fn(),
  promptForOptionalInstallation: vi.fn(),
  resolveEntry: mocks.resolveEntry,
  toAtFS: (value: string) => value,
}))

vi.mock('./setups/indexHtml', () => ({
  default: vi.fn().mockResolvedValue(''),
}))
vi.mock('./setups/shiki', () => ({
  default: vi.fn().mockResolvedValue({}),
}))

describe('resolveOptions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolveEntry.mockResolvedValue('/project/slides.md')
    mocks.getRoots.mockResolvedValue({
      clientRoot: '/client',
      userPkgJson: {},
      userRoot: '/project',
      userProjectRoot: '/project',
      userWorkspaceRoot: '/workspace',
    })
    mocks.resolveTheme.mockResolvedValue(['slidev-theme-test', '/theme'])
    mocks.getThemeMeta.mockResolvedValue({})
    mocks.resolveAddons.mockResolvedValue(['/addon'])
    mocks.resolveBuiltinAddons.mockResolvedValue({ ids: [], roots: [] })
    mocks.resolveConfig.mockReturnValue({
      addons: ['slidev-addon-test'],
      browserExporter: false,
      drawings: { enabled: false, persist: false },
      monacoTypesIgnorePackages: [],
      presenter: false,
      pwa: false,
      record: false,
      routerMode: 'history',
    })
  })

  it('applies standalone policy and excludes export: false slides before generating build utilities', async () => {
    mocks.load.mockResolvedValue({
      headmatter: {},
      slides: [
        { index: 0, frontmatter: {}, title: 'Intro' },
        {
          index: 1,
          frontmatter: { export: false },
          title: 'Hidden',
        },
        { index: 2, frontmatter: {}, title: 'Outro' },
      ],
    })
    const options = await resolveOptions({
      entry: '/project/slides.md',
      singleFile: true,
      dark: true,
      base: './',
    }, 'build')
    expect(options.data.config).toMatchObject({
      routerMode: 'hash',
      colorSchema: 'dark',
      pwa: false,
      download: false,
      preloadImages: false,
      wakeLock: false,
    })
    expect(options.data.slides.map(s => [s.index, s.title])).toEqual([
      [0, 'Intro'],
      [1, 'Outro'],
    ])
    expect(options.utils.define.__SLIDEV_HASH_ROUTE__).toBe('true')
    expect(options.utils.define.__SLIDEV_HAS_SERVER__).toBe('false')
    expect(options.utils.define.__SLIDEV_FEATURE_WAKE_LOCK__).toBe('false')
    expect(mocks.resolveBuiltinAddons).toHaveBeenCalledWith(expect.objectContaining({
      config: expect.objectContaining({ pwa: false }),
      slides: options.data.slides,
    }))
  })

  it('reloads with bootstrap roots while resolving final non-discovery config', async () => {
    const initialData = {
      headmatter: {
        addons: ['slidev-addon-bootstrap'],
        routerMode: 'hash',
        theme: 'bootstrap',
        title: 'before',
      },
      slides: [
        { content: 'before addon preparser' },
      ],
    }
    const reloadedData = {
      headmatter: {
        addons: ['slidev-addon-final'],
        routerMode: 'memory',
        theme: 'final',
        title: 'after',
      },
      slides: [
        { content: 'after addon preparser' },
      ],
    }
    const initialConfig = {
      addons: ['slidev-addon-bootstrap'],
      routerMode: 'hash',
      theme: 'bootstrap',
    }
    const finalConfig = {
      addons: ['slidev-addon-final'],
      browserExporter: false,
      download: false,
      drawings: { enabled: false, persist: false },
      monacoTypesIgnorePackages: [],
      presenter: false,
      pwa: false,
      record: false,
      routerMode: 'memory',
      theme: 'final',
      title: 'after',
    }
    mocks.load
      .mockResolvedValueOnce(initialData)
      .mockResolvedValueOnce(reloadedData)
    mocks.resolveConfig
      .mockReturnValueOnce(initialConfig)
      .mockReturnValueOnce(finalConfig)

    const options = await resolveOptions({
      download: true,
      entry: '/project/slides.md',
    }, 'dev')

    expect(mocks.load).toHaveBeenNthCalledWith(1, {
      allowedRoots: ['/workspace', '/project'],
      roots: ['/project'],
      setupRoots: ['/project'],
      userRoot: '/project',
    }, '/project/slides.md', undefined, 'dev')
    expect(mocks.resolveTheme).toHaveBeenCalledWith('bootstrap', '/project/slides.md')
    expect(mocks.resolveConfig).toHaveBeenNthCalledWith(
      1,
      initialData.headmatter,
      {},
      '/project/slides.md',
    )
    expect(mocks.resolveAddons).toHaveBeenCalledWith(initialConfig.addons)
    expect(mocks.load).toHaveBeenNthCalledWith(2, {
      allowedRoots: [
        '/workspace',
        '/theme',
        '/addon',
        '/project',
      ],
      roots: ['/theme', '/addon', '/project'],
      setupRoots: ['/theme', '/addon', '/project'],
      userRoot: '/project',
    }, '/project/slides.md', undefined, 'dev')
    expect(mocks.resolveConfig).toHaveBeenNthCalledWith(
      2,
      reloadedData.headmatter,
      {},
      '/project/slides.md',
    )
    expect(mocks.load).toHaveBeenCalledTimes(2)
    expect(mocks.resolveTheme).toHaveBeenCalledTimes(1)
    expect(mocks.resolveAddons).toHaveBeenCalledTimes(1)
    expect(mocks.resolveConfig).toHaveBeenCalledTimes(2)
    expect(options.roots).toEqual(['/theme', '/addon', '/project'])
    expect(options.setupRoots).toEqual(['/theme', '/addon', '/project'])
    expect(options.data.config).toBe(finalConfig)
    expect(options.data.config).toMatchObject({
      addons: ['slidev-addon-bootstrap'],
      download: true,
      routerMode: 'memory',
      theme: 'bootstrap',
      title: 'after',
    })
    expect(options.data.config.theme).toBe(options.themeRaw)
    expect(options.data.headmatter).toEqual(reloadedData.headmatter)
    expect(options.data.slides).toEqual(reloadedData.slides)
  })

  it('looks up setup files in the project root when the entry is in a subdirectory', async () => {
    mocks.resolveEntry.mockResolvedValue('/project/slides/deck.md')
    mocks.getRoots.mockResolvedValue({
      clientRoot: '/client',
      userPkgJson: {},
      userRoot: '/project/slides',
      userProjectRoot: '/project',
      userWorkspaceRoot: '/workspace',
    })
    mocks.load.mockResolvedValue({ headmatter: {}, slides: [] })

    const options = await resolveOptions({ entry: '/project/slides/deck.md' }, 'dev')

    // `roots` is unchanged: generically named directories keep resolving
    // relative to the entry only
    expect(options.roots).toEqual(['/theme', '/addon', '/project/slides'])
    // `setup/*` is additionally read from the project root, at a lower
    // precedence than the entry's own directory
    expect(options.setupRoots).toEqual([
      '/theme',
      '/addon',
      '/project',
      '/project/slides',
    ])
    expect(mocks.load).toHaveBeenNthCalledWith(1, {
      allowedRoots: ['/workspace', '/project/slides'],
      roots: ['/project/slides'],
      setupRoots: ['/project', '/project/slides'],
      userRoot: '/project/slides',
    }, '/project/slides/deck.md', undefined, 'dev')
  })

  it('keeps setupRoots equal to roots when the entry sits in the project root', async () => {
    mocks.load.mockResolvedValue({ headmatter: {}, slides: [] })

    const options = await resolveOptions({ entry: '/project/slides.md' }, 'dev')

    expect(options.setupRoots).toEqual(options.roots)
  })

  it('prepends auto-detected builtin addon roots before explicit addons and deduplicates', async () => {
    mocks.load.mockResolvedValue({
      headmatter: {},
      slides: [],
      features: {
        monaco: { types: [], deps: [] },
      },
    })
    mocks.resolveAddons.mockResolvedValue(['/addon', '/addon-monaco'])
    mocks.resolveBuiltinAddons.mockResolvedValue({
      ids: ['monaco'],
      roots: ['/addon-monaco'],
    })

    const options = await resolveOptions({ entry: '/project/slides.md' }, 'dev')

    expect(options.builtinAddons).toEqual(['monaco'])
    expect(options.addonRoots).toEqual(['/addon-monaco', '/addon'])
    expect(options.roots).toEqual([
      '/theme',
      '/addon-monaco',
      '/addon',
      '/project',
    ])
  })

  it('registers missing optional built-in addons in optionalDeps during dev mode without crashing', async () => {
    mocks.load.mockResolvedValue({
      headmatter: { math: 'typst' },
      slides: [],
      features: { katex: false },
    })
    mocks.resolveBuiltinAddons.mockResolvedValue({
      ids: ['typst'],
      roots: [],
      missingOptionalAddons: [
        {
          id: 'typst',
          packageName: '@slidev/addon-typst',
          purpose: 'Typst math ("math: typst")',
        },
      ],
    })

    const options = await resolveOptions({ entry: '/project/slides.md' }, 'dev')

    expect(options.builtinAddons).toEqual(['typst'])
    expect(options.utils.optionalDeps?.has('@slidev/addon-typst')).toBe(true)
    expect(options.utils.optionalDeps?.list()).toEqual([
      expect.objectContaining({
        packageName: '@slidev/addon-typst',
        purpose: 'Typst math ("math: typst")',
        status: 'pending',
      }),
    ])
  })
})
