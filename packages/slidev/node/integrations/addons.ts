import type { ResolvedSlidevOptions, SlideInfo, SlidevConfig, SlidevDetectedFeatures } from '@slidev/types'
import { readdirSync } from 'node:fs'
import fs from 'node:fs/promises'
import { uniq } from '@antfu/utils'
import { resolve } from 'pathe'
import { satisfies } from 'verkit'
import { version } from '../../package.json'
import { createResolver, findOptionalPkgRoot, getRoots, promptForOptionalInstallation, resolveSourceFiles } from '../resolver'

const RE_PLANTUML = /^[ \t]*(?:`{3,}|~{3,})plantuml\b|<PlantUml\b/m
const RE_KATEX_BLOCK = /^[ \t]*(?:`{3,}|~{3,})katex\b/m
const RE_KATEX_TAG = /<KaTexBlockWrapper\b/
const RE_TYPST_BLOCK = /^[ \t]*(?:`{3,}|~{3,})typst\b/m
const RE_TYPST_TAG = /<TypstBlockWrapper\b/
const RE_TWOSLASH_BLOCK = /^[ \t]*(?:`{3}|~{3}|<<<)[^\n]*\btwoslash\b/m
const RE_V_MOTION = /\bv-motion\b/
const RE_ANIME = /\bv-anime\b|['"]@slidev\/addon-anime['"]/
const RE_JSX_SCRIPT = /<script\b[^>]+\blang\s*=\s*['"]?[jt]sx['"]?/i
const RE_JSX_FILE = /\.[jt]sx$/i
const JSX_SCAN_DIRS = ['components', 'layouts', 'setup'] as const
const SKIP_SCAN_DIRS = new Set(['node_modules', 'dist', '.git'])

export interface BuiltinAddonContext {
  config: SlidevConfig
  headmatter: Record<string, unknown>
  features: SlidevDetectedFeatures
  mode: ResolvedSlidevOptions['mode']
  setupRoots: string[]
  userPkgJson?: Record<string, any>
  slides?: SlideInfo[]
}

export interface BuiltinAddonDefinition {
  id: string
  packageName: string
  /**
   * User `setup/<name>.*` stems that activate this addon and trigger dev-server restart on change.
   */
  setupFiles?: string[]
  /**
   * When true, the addon is an optional peer dependency of `@slidev/cli` rather
   * than bundled by default. If missing when activated, Slidev routes
   * installation through `OptionalDepsManager` (browser prompt in dev,
   * interactive CLI prompt in build/export).
   */
  optional?: boolean
  /**
   * Human-readable reason shown in the optional dependency installer prompt.
   */
  purpose?: string | ((ctx: BuiltinAddonContext) => string)
  shouldActivate: (ctx: BuiltinAddonContext & { isExplicit: boolean, hasUserSetup: boolean }) => boolean
}

export interface MissingOptionalAddon {
  id: string
  packageName: string
  purpose: string
}

export interface ResolveBuiltinAddonsHooks {
  userRoot?: string
  userProjectRoot?: string
  resolveOptionalPkgRoot?: (pkgName: string, searchRoots: string[]) => Promise<string | undefined>
  installOptional?: (pkgName: string, purpose: string, cwd: string) => Promise<void>
}

function matchMode(setting: boolean | 'dev' | 'build' | undefined, mode: ResolvedSlidevOptions['mode']) {
  return setting === true || setting === mode
}

function hasSetupFile(roots: string[], name: string) {
  return resolveSourceFiles(roots, `setup/${name}`).length > 0
}

function hasSlideMatch(slides: SlideInfo[] | undefined, re: RegExp) {
  return !!slides?.some(s => re.test(s.source?.raw ?? s.content ?? ''))
}

function dirHasJsxFile(dir: string): boolean {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  }
  catch {
    return false
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIP_SCAN_DIRS.has(entry.name) && dirHasJsxFile(resolve(dir, entry.name)))
        return true
    }
    else if (RE_JSX_FILE.test(entry.name)) {
      return true
    }
  }
  return false
}

function hasJsxFiles(roots: string[]): boolean {
  return roots.some(root =>
    JSX_SCAN_DIRS.some(sub => dirHasJsxFile(resolve(root, sub))),
  )
}

function collectExplicitAddons(config: SlidevConfig, userPkgJson?: Record<string, any>) {
  return uniq([
    ...(Array.isArray(config.addons)
      ? config.addons
      : []),
    ...(Array.isArray(userPkgJson?.slidev?.addons)
      ? userPkgJson.slidev.addons
      : []),
  ])
}

export const BUILTIN_ADDONS: BuiltinAddonDefinition[] = [
  {
    id: 'monaco',
    packageName: '@slidev/addon-monaco',
    setupFiles: ['monaco', 'code-runners'],
    optional: true,
    purpose: 'Monaco editor',
    shouldActivate({ config, headmatter, features, mode, isExplicit, hasUserSetup }) {
      if (!matchMode(config.monaco, mode))
        return false
      return Boolean(
        features.monaco
        || isExplicit
        || hasUserSetup
        || headmatter.monaco !== undefined
        || (headmatter.config as Record<string, unknown> | undefined)?.monaco !== undefined,
      )
    },
  },
  {
    id: 'mermaid',
    packageName: '@slidev/addon-mermaid',
    setupFiles: ['mermaid', 'mermaid-renderer'],
    optional: true,
    purpose: 'Mermaid diagrams',
    shouldActivate({ features, isExplicit, hasUserSetup }) {
      return Boolean(features.mermaid || isExplicit || hasUserSetup)
    },
  },
  {
    id: 'plantuml',
    packageName: '@slidev/addon-plantuml',
    shouldActivate({ slides, isExplicit }) {
      return isExplicit || hasSlideMatch(slides, RE_PLANTUML)
    },
  },
  {
    id: 'katex',
    packageName: '@slidev/addon-katex',
    setupFiles: ['katex'],
    optional: true,
    purpose: 'KaTeX math rendering',
    shouldActivate({ config, headmatter, features, slides, isExplicit, hasUserSetup }) {
      const katexConfig = headmatter.katex ?? (headmatter.config as Record<string, unknown> | undefined)?.katex
      if (katexConfig === false)
        return false
      const hasKatexBlockOrTag = hasSlideMatch(slides, RE_KATEX_BLOCK) || hasSlideMatch(slides, RE_KATEX_TAG)
      if (config.math === 'typst' || config.math === false)
        return Boolean(hasKatexBlockOrTag || isExplicit)
      return Boolean(
        features.katex
        || hasKatexBlockOrTag
        || isExplicit
        || hasUserSetup
        || katexConfig !== undefined,
      )
    },
  },
  {
    id: 'typst',
    packageName: '@slidev/addon-typst',
    setupFiles: ['typst'],
    optional: true,
    purpose: ({ config }) => config.math === 'typst'
      ? 'Typst math ("math: typst")'
      : 'Typst rendering',
    shouldActivate({ config, headmatter, slides, isExplicit, hasUserSetup }) {
      const typstConfig = headmatter.typst ?? (headmatter.config as Record<string, unknown> | undefined)?.typst
      const useTypstMath = config.math === 'typst'
      const allowTypstBlocks = typstConfig !== false && config.typst !== false
      return Boolean(
        useTypstMath
        || isExplicit
        || hasUserSetup
        || (typstConfig !== undefined && typstConfig !== false && typstConfig !== null)
        || (allowTypstBlocks && (hasSlideMatch(slides, RE_TYPST_BLOCK) || hasSlideMatch(slides, RE_TYPST_TAG))),
      )
    },
  },
  {
    id: 'twoslash',
    packageName: '@slidev/addon-twoslash',
    optional: true,
    purpose: 'TwoSlash type hover',
    shouldActivate({ config, headmatter, mode, slides, isExplicit }) {
      if (!matchMode(config.twoslash, mode))
        return false
      return Boolean(
        hasSlideMatch(slides, RE_TWOSLASH_BLOCK)
        || isExplicit
        || headmatter.twoslash !== undefined
        || (headmatter.config as Record<string, unknown> | undefined)?.twoslash !== undefined,
      )
    },
  },
  {
    id: 'pwa',
    packageName: '@slidev/addon-pwa',
    shouldActivate({ config, mode, isExplicit }) {
      if (config.pwa === false)
        return false
      return Boolean(matchMode(config.pwa, mode) || isExplicit)
    },
  },
  {
    id: 'vueuse-motion',
    packageName: '@slidev/addon-vueuse-motion',
    optional: true,
    purpose: 'VueUse Motion animations (`v-motion`)',
    shouldActivate({ slides, isExplicit }) {
      return isExplicit || hasSlideMatch(slides, RE_V_MOTION)
    },
  },
  {
    id: 'anime',
    packageName: '@slidev/addon-anime',
    optional: true,
    purpose: 'Anime.js animations (`v-anime` / `@slidev/addon-anime`)',
    shouldActivate({ slides, isExplicit }) {
      return isExplicit || hasSlideMatch(slides, RE_ANIME)
    },
  },
  {
    id: 'drawing',
    packageName: '@slidev/addon-drawing',
    shouldActivate({ config, mode, isExplicit }) {
      if (config.drawings?.enabled === false)
        return false
      return Boolean(
        matchMode(config.drawings?.enabled, mode)
        || config.drawings?.persist
        || isExplicit,
      )
    },
  },
  {
    id: 'recording',
    packageName: '@slidev/addon-recording',
    shouldActivate({ config, mode, isExplicit }) {
      if (config.record === false)
        return false
      return Boolean(matchMode(config.record, mode) || isExplicit)
    },
  },
  {
    id: 'comark',
    packageName: '@slidev/addon-comark',
    optional: true,
    purpose: ({ config }) => config.comark
      ? 'Comark syntax (`comark: true`)'
      : config.mdc
        ? 'MDC syntax (`mdc: true`)'
        : 'Comark syntax (`@slidev/addon-comark`)',
    shouldActivate({ config, isExplicit }) {
      return Boolean(config.comark || config.mdc || isExplicit)
    },
  },
  {
    id: 'vue-jsx',
    packageName: '@slidev/addon-vue-jsx',
    optional: true,
    purpose: 'Vue JSX/TSX support (`@slidev/addon-vue-jsx`)',
    shouldActivate({ slides, setupRoots, isExplicit }) {
      return Boolean(
        isExplicit
        || hasSlideMatch(slides, RE_JSX_SCRIPT)
        || hasJsxFiles(setupRoots),
      )
    },
  },
]

export const OFFICIAL_ADDONS: Record<string, string> = Object.fromEntries(
  BUILTIN_ADDONS.map(a => [a.id, a.packageName]),
)

const OPTIONAL_BUILTIN_ADDONS = new Map<string, BuiltinAddonDefinition>(
  BUILTIN_ADDONS.filter(a => a.optional).flatMap(a => [
    [a.id, a],
    [a.packageName, a],
  ]),
)

export function detectBuiltinAddons(ctx: BuiltinAddonContext): BuiltinAddonDefinition[] {
  const explicitAddons = collectExplicitAddons(ctx.config, ctx.userPkgJson)
  return BUILTIN_ADDONS.filter(addon => addon.shouldActivate({
    ...ctx,
    isExplicit: explicitAddons.includes(addon.id) || explicitAddons.includes(addon.packageName),
    hasUserSetup: Boolean(addon.setupFiles?.some(name => hasSetupFile(ctx.setupRoots, name))),
  }))
}

export async function resolveAddons(addonsInConfig: string[]) {
  const { userRoot, userProjectRoot, userPkgJson } = await getRoots()
  const searchRoots = uniq([
    userRoot,
    ...(userProjectRoot
      ? [userProjectRoot]
      : []),
  ])
  const resolved: string[] = []

  const resolveAddonNameAndRoot = createResolver('addon', OFFICIAL_ADDONS)

  async function resolveAddon(name: string, parent: string) {
    const optionalBuiltin = OPTIONAL_BUILTIN_ADDONS.get(name)
    let pkgRoot: string | null | undefined
    if (optionalBuiltin) {
      // Optional built-in addons defer missing-package prompting to resolveBuiltinAddons
      // so dev mode can show the in-app OptionalDepPrompt without blocking startup.
      pkgRoot = await findOptionalPkgRoot(optionalBuiltin.packageName, searchRoots)
    }
    else {
      [, pkgRoot] = await resolveAddonNameAndRoot(name, parent)
    }
    if (!pkgRoot)
      return
    resolved.push(pkgRoot)
    const { slidev = {}, engines = {} } = JSON.parse(await fs.readFile(resolve(pkgRoot, 'package.json'), 'utf-8'))

    if (engines.slidev && !satisfies(version, engines.slidev, { includePrerelease: true }))
      throw new Error(`[slidev] addon "${name}" requires Slidev version range "${engines.slidev}" but found "${version}"`)

    if (Array.isArray(slidev.addons))
      await Promise.all(slidev.addons.map((addon: string) => resolveAddon(addon, pkgRoot)))
  }

  if (Array.isArray(addonsInConfig))
    await Promise.all(addonsInConfig.map((addon: string) => resolveAddon(addon, userRoot)))
  if (Array.isArray(userPkgJson.slidev?.addons))
    await Promise.all(userPkgJson.slidev.addons.map((addon: string) => resolveAddon(addon, userRoot)))

  return uniq(resolved)
}

export async function resolveBuiltinAddons(
  ctx: BuiltinAddonContext,
  hooks: ResolveBuiltinAddonsHooks = {},
): Promise<{ ids: string[], roots: string[], missingOptionalAddons: MissingOptionalAddon[] }> {
  const active = detectBuiltinAddons(ctx)
  if (!active.length)
    return { ids: [], roots: [], missingOptionalAddons: [] }

  const rootsInfo = hooks.userRoot
    ? { userRoot: hooks.userRoot, userProjectRoot: hooks.userProjectRoot ?? hooks.userRoot }
    : await getRoots()
  const { userRoot, userProjectRoot } = rootsInfo
  const projectRoot = userProjectRoot ?? userRoot
  const searchRoots = uniq([userRoot, projectRoot])
  const resolveOptionalPkgRoot = hooks.resolveOptionalPkgRoot ?? findOptionalPkgRoot
  const installOptional = hooks.installOptional ?? ((pkgName, purpose, cwd) => promptForOptionalInstallation(pkgName, purpose, { cwd }))

  const resolveAddonNameAndRoot = createResolver('addon', OFFICIAL_ADDONS)
  const roots: string[] = []
  const missingOptionalAddons: MissingOptionalAddon[] = []

  for (const addon of active) {
    if (addon.optional) {
      let pkgRoot = await resolveOptionalPkgRoot(addon.packageName, searchRoots)
      if (!pkgRoot) {
        const purpose = typeof addon.purpose === 'function'
          ? addon.purpose(ctx)
          : (addon.purpose ?? `The "${addon.id}" addon`)
        if (ctx.mode === 'dev') {
          missingOptionalAddons.push({
            id: addon.id,
            packageName: addon.packageName,
            purpose,
          })
          continue
        }
        await installOptional(addon.packageName, purpose, projectRoot)
        pkgRoot = await resolveOptionalPkgRoot(addon.packageName, searchRoots)
        if (!pkgRoot)
          throw new Error(`[slidev] Failed to resolve "${addon.packageName}", which is required by ${purpose}.`)
      }
      roots.push(pkgRoot)
      continue
    }

    const [, pkgRoot] = await resolveAddonNameAndRoot(addon.packageName, userRoot)
    if (pkgRoot)
      roots.push(pkgRoot)
  }

  return {
    ids: active.map(a => a.id),
    roots: uniq(roots),
    missingOptionalAddons,
  }
}
