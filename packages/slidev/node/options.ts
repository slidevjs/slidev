import type { ResolvedSlidevOptions, ResolvedSlidevUtils, SlidevData, SlidevEntryOptions } from '@slidev/types'
import { objectMap, uniq } from '@antfu/utils'
import { mergeSlideExport, resolveSlideExport } from '@slidev/parser/core'
import { yellow } from 'ansis'
import fg from 'fast-glob'
import { createDebug } from 'obug'
import path from 'pathe'
import { resolveAddons, resolveBuiltinAddons } from './integrations/addons'
import { createOptionalDepsManager } from './integrations/optionalDeps'
import { getThemeMeta, resolveTheme } from './integrations/themes'
import { parser } from './parser'
import { getRoots, importOptionalDependency, promptForOptionalInstallation, resolveEntry, toAtFS } from './resolver'
import setupIndexHtml from './setups/indexHtml'
import { loadSetups } from './setups/load'
import setupShiki from './setups/shiki'
import { createAddonDepsConfig } from './vite/extendConfig'

const RE_FILE_EXTENSION = /\.\w+$/

const debug = createDebug('slidev:options')

export function resolveThemeRaw(theme: string | undefined, headmatter: Record<string, unknown>) {
  const themeRaw = theme || headmatter.theme as string | null | undefined
  return themeRaw === null
    ? 'none'
    : (themeRaw || 'default')
}

export async function resolveOptions(
  entryOptions: SlidevEntryOptions,
  mode: ResolvedSlidevOptions['mode'],
): Promise<ResolvedSlidevOptions> {
  const entry = await resolveEntry(entryOptions.entry)
  const rootsInfo = await getRoots(entry)
  const userProjectRoot = rootsInfo.userProjectRoot ?? rootsInfo.userRoot
  const initialLoaded = await parser.load(
    {
      userRoot: rootsInfo.userRoot,
      roots: [rootsInfo.userRoot],
      setupRoots: uniq([userProjectRoot, rootsInfo.userRoot]),
      allowedRoots: uniq([rootsInfo.userWorkspaceRoot, rootsInfo.userRoot]),
    },
    entry,
    undefined,
    mode,
  )

  // Load theme data first, because it may affect the config
  const themeRaw = resolveThemeRaw(entryOptions.theme, initialLoaded.headmatter)
  const [theme, themeRoot] = await resolveTheme(themeRaw, entry)
  const themeRoots = themeRoot
    ? [themeRoot]
    : []
  const themeMeta = themeRoot
    ? await getThemeMeta(theme, themeRoot)
    : undefined

  const initialConfig = parser.resolveConfig(initialLoaded.headmatter, themeMeta, entryOptions.entry)
  const explicitAddonRoots = await resolveAddons(initialConfig.addons)
  const bootstrapRoots = uniq([
    ...themeRoots,
    ...explicitAddonRoots,
    rootsInfo.userRoot,
  ])
  // `setup/*` filenames belong to Slidev, so they are also read from the
  // project root. Without this, every `setup/*` hook is silently skipped when
  // the entry markdown lives in a subdirectory, because `userRoot` is the
  // entry's own directory. See #2603.
  const bootstrapSetupRoots = uniq([
    ...themeRoots,
    ...explicitAddonRoots,
    userProjectRoot,
    rootsInfo.userRoot,
  ])
  const loaded = await parser.load(
    {
      userRoot: rootsInfo.userRoot,
      roots: bootstrapRoots,
      setupRoots: bootstrapSetupRoots,
      allowedRoots: uniq([rootsInfo.userWorkspaceRoot, ...bootstrapRoots]),
    },
    entry,
    undefined,
    mode,
  )
  const config = parser.resolveConfig(loaded.headmatter, themeMeta, entryOptions.entry)

  // These fields selected the roots used for the final load. Keep the
  // returned config aligned with the graph that was actually loaded if a
  // preparser changes them.
  config.theme = themeRaw
  config.addons = initialConfig.addons

  if (entryOptions.download)
    config.download ||= entryOptions.download

  if (entryOptions.routerMode)
    config.routerMode = entryOptions.routerMode

  let slides = loaded.slides
  if (entryOptions.singleFile) {
    config.routerMode = 'hash'
    config.download = false
    config.pwa = false
    config.preloadImages = false
    config.wakeLock = false
    const dark = entryOptions.dark ?? config.export?.dark
    if (dark !== undefined) {
      config.colorSchema = dark
        ? 'dark'
        : 'light'
    }
    const defaultsExport = (loaded.headmatter?.defaults as Record<string, unknown> | undefined)?.export
    slides = loaded.slides
      .filter((slide) => {
        const resolved = resolveSlideExport(
          mergeSlideExport(loaded.headmatter?.export, defaultsExport, slide.frontmatter?.export),
          false,
        )
        return resolved.enabled && (!Array.isArray(resolved.clicks) || resolved.clicks.length > 0)
      })
      .map((slide, index) => (slide.index === index
        ? slide
        : { ...slide, index }))
  }

  const {
    ids: builtinAddons,
    roots: builtinAddonRoots,
    missingOptionalAddons = [],
  } = await resolveBuiltinAddons({
    config,
    headmatter: loaded.headmatter,
    features: loaded.features,
    mode,
    setupRoots: bootstrapSetupRoots,
    userPkgJson: rootsInfo.userPkgJson,
    slides,
  })
  const addonRoots = uniq([
    ...builtinAddonRoots,
    ...explicitAddonRoots,
  ])
  const roots = builtinAddonRoots.length
    ? uniq([
        ...themeRoots,
        ...addonRoots,
        rootsInfo.userRoot,
      ])
    : bootstrapRoots
  const setupRoots = builtinAddonRoots.length
    ? uniq([
        ...themeRoots,
        ...addonRoots,
        userProjectRoot,
        rootsInfo.userRoot,
      ])
    : bootstrapSetupRoots

  debug({
    ...rootsInfo,
    ...entryOptions,
    config,
    mode,
    entry,
    themeRaw,
    theme,
    themeRoots,
    addonRoots,
    builtinAddons,
    roots,
    setupRoots,
  })

  const data: SlidevData = {
    ...loaded,
    slides,
    config,
    themeMeta,
  }

  const resolved: Omit<ResolvedSlidevOptions, 'utils'> = {
    ...rootsInfo,
    ...entryOptions,
    data,
    mode,
    entry,
    themeRaw,
    theme,
    themeRoots,
    addonRoots,
    builtinAddons,
    roots,
    setupRoots,
  }

  const utils = await createDataUtils(resolved)
  for (const missing of missingOptionalAddons)
    await utils.requestOptionalDependency?.(missing.packageName, missing.purpose)

  return {
    ...resolved,
    utils,
  }
}

export async function createDataUtils(resolved: Omit<ResolvedSlidevOptions, 'utils'>): Promise<ResolvedSlidevUtils> {
  let _layouts_cache_time = 0
  let _layouts_cache: Promise<Record<string, string>> | null = null

  const setupRoots = resolved.setupRoots ?? resolved.roots
  const [shikiUtils, indexHtml] = await Promise.all([
    setupShiki(setupRoots),
    setupIndexHtml(resolved),
  ])

  const optionalDeps = createOptionalDepsManager({
    cwd: resolved.userProjectRoot ?? resolved.userRoot,
  })

  return {
    ...shikiUtils,
    indexHtml,
    define: getDefine(resolved),
    iconsResolvePath: [resolved.clientRoot, ...resolved.roots].reverse(),
    vueCustomElements: new Set<string>(),
    shikiBundledLangs: [],
    hmrVirtualModules: new Set<string>(),
    serverRefs: new Map(),
    createAddonDepsConfig: addonConfig => createAddonDepsConfig(resolved, addonConfig),
    loadSetups: (filename, args) => loadSetups(setupRoots, filename, args),
    importOptionalDependency,
    optionalDeps,
    requestOptionalDependency: async (pkgName, purpose) => {
      if (resolved.mode === 'dev') {
        const req = await optionalDeps.register(pkgName, purpose)
        console.warn(yellow(`\n  [slidev] ${purpose} requires "${pkgName}". Run \`${req.command}\` or click Install in the browser.\n`))
        return false
      }
      await promptForOptionalInstallation(pkgName, purpose, {
        cwd: resolved.userProjectRoot ?? resolved.userRoot,
      })
      return true
    },
    getLayouts: () => {
      const now = Date.now()
      if (_layouts_cache && now - _layouts_cache_time < 2000)
        return _layouts_cache
      _layouts_cache_time = now
      return _layouts_cache = worker()

      async function worker() {
        const layouts: Record<string, string> = {}
        const layoutPaths = await Promise.all(
          [resolved.clientRoot, ...resolved.roots]
            .map(root => fg('layouts/**/*.{vue,js,mjs,ts,mts}', {
              cwd: root,
              absolute: true,
              suppressErrors: true,
            })),
        )
        for (const layoutPath of layoutPaths.flat(1)) {
          const layoutName = path.basename(layoutPath).replace(RE_FILE_EXTENSION, '')
          layouts[layoutName] = layoutPath
        }
        return layouts
      }
    },
  }
}

function getDefine(options: Omit<ResolvedSlidevOptions, 'utils'>): Record<string, string> {
  const matchMode = (mode: string | boolean) => mode === true || mode === options.mode
  return objectMap(
    {
      __DEV__: options.mode === 'dev',
      __SLIDEV_CLIENT_ROOT__: toAtFS(options.clientRoot),
      __SLIDEV_HASH_ROUTE__: options.data.config.routerMode === 'hash',
      // Export navigates by URL, so memory routing (which ignores the URL) is
      // disabled during export and falls back to history.
      __SLIDEV_MEMORY_ROUTE__: options.data.config.routerMode === 'memory' && options.mode !== 'export',
      __SLIDEV_FEATURE_DRAWINGS__: matchMode(options.data.config.drawings.enabled),
      __SLIDEV_FEATURE_EDITOR__: options.mode === 'dev' && options.data.config.editor !== false,
      __SLIDEV_FEATURE_DRAWINGS_PERSIST__: !!options.data.config.drawings.persist,
      __SLIDEV_FEATURE_RECORD__: matchMode(options.data.config.record),
      __SLIDEV_FEATURE_PRESENTER__: matchMode(options.data.config.presenter),
      __SLIDEV_FEATURE_PRINT__: options.mode === 'export' || (options.mode === 'build' && [true, 'true', 'auto'].includes(options.data.config.download)),
      __SLIDEV_FEATURE_BROWSER_EXPORTER__: matchMode(options.data.config.browserExporter),
      __SLIDEV_FEATURE_WAKE_LOCK__: matchMode(options.data.config.wakeLock),
      __SLIDEV_HAS_SERVER__: options.mode !== 'build',
    },
    (v, k) => [
      v,
      JSON.stringify(k),
    ],
  )
}
