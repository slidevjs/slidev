import type { ResolvedSlidevOptions, SlideInfo, SlidevConfig, SlidevDetectedFeatures } from '@slidev/types'
import fs from 'node:fs/promises'
import { uniq } from '@antfu/utils'
import { resolve } from 'pathe'
import { satisfies } from 'verkit'
import { version } from '../../package.json'
import { createResolver, getRoots, resolveSourceFiles } from '../resolver'

const RE_PLANTUML = /^[ \t]*(?:`{3,}|~{3,})plantuml\b|<PlantUml\b/m
const RE_KATEX_TAG = /<KaTexBlockWrapper\b/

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
  shouldActivate: (ctx: BuiltinAddonContext & { isExplicit: boolean }) => boolean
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
    shouldActivate({ config, headmatter, features, mode, setupRoots, isExplicit }) {
      if (!matchMode(config.monaco, mode))
        return false
      return Boolean(
        features.monaco
        || isExplicit
        || headmatter.monaco !== undefined
        || (headmatter.config as Record<string, unknown> | undefined)?.monaco !== undefined
        || hasSetupFile(setupRoots, 'monaco')
        || hasSetupFile(setupRoots, 'code-runners'),
      )
    },
  },
  {
    id: 'mermaid',
    packageName: '@slidev/addon-mermaid',
    shouldActivate({ features, setupRoots, isExplicit }) {
      return Boolean(
        features.mermaid
        || isExplicit
        || hasSetupFile(setupRoots, 'mermaid')
        || hasSetupFile(setupRoots, 'mermaid-renderer'),
      )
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
    shouldActivate({ headmatter, features, setupRoots, slides, isExplicit }) {
      const katexConfig = headmatter.katex ?? (headmatter.config as Record<string, unknown> | undefined)?.katex
      if (katexConfig === false)
        return false
      return Boolean(
        features.katex
        || isExplicit
        || katexConfig !== undefined
        || hasSlideMatch(slides, RE_KATEX_TAG)
        || hasSetupFile(setupRoots, 'katex'),
      )
    },
  },
]

export const OFFICIAL_ADDONS: Record<string, string> = Object.fromEntries(
  BUILTIN_ADDONS.map(a => [a.id, a.packageName]),
)

export function detectBuiltinAddons(ctx: BuiltinAddonContext): BuiltinAddonDefinition[] {
  const explicitAddons = collectExplicitAddons(ctx.config, ctx.userPkgJson)
  return BUILTIN_ADDONS.filter(addon => addon.shouldActivate({
    ...ctx,
    isExplicit: explicitAddons.includes(addon.id) || explicitAddons.includes(addon.packageName),
  }))
}

export async function resolveAddons(addonsInConfig: string[]) {
  const { userRoot, userPkgJson } = await getRoots()
  const resolved: string[] = []

  const resolveAddonNameAndRoot = createResolver('addon', OFFICIAL_ADDONS)

  async function resolveAddon(name: string, parent: string) {
    const [, pkgRoot] = await resolveAddonNameAndRoot(name, parent)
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

export async function resolveBuiltinAddons(ctx: BuiltinAddonContext): Promise<{ ids: string[], roots: string[] }> {
  const active = detectBuiltinAddons(ctx)
  if (!active.length)
    return { ids: [], roots: [] }

  const { userRoot } = await getRoots()
  const resolveAddonNameAndRoot = createResolver('addon', OFFICIAL_ADDONS)
  const roots: string[] = []
  for (const addon of active) {
    const [, pkgRoot] = await resolveAddonNameAndRoot(addon.packageName, userRoot)
    if (pkgRoot)
      roots.push(pkgRoot)
  }

  return {
    ids: active.map(a => a.id),
    roots: uniq(roots),
  }
}
