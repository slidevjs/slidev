import type { ResolvedSlidevOptions, SlidevConfig, SlidevDetectedFeatures } from '@slidev/types'
import fs from 'node:fs/promises'
import { uniq } from '@antfu/utils'
import { resolve } from 'pathe'
import { satisfies } from 'verkit'
import { version } from '../../package.json'
import { createResolver, getRoots, resolveSourceFiles } from '../resolver'

export const OFFICIAL_ADDONS: Record<string, string> = {
  monaco: '@slidev/addon-monaco',
}

export interface BuiltinAddonContext {
  config: SlidevConfig
  headmatter: Record<string, unknown>
  features: SlidevDetectedFeatures
  mode: ResolvedSlidevOptions['mode']
  setupRoots: string[]
  userPkgJson?: Record<string, any>
}

export interface BuiltinAddonDefinition {
  id: string
  packageName: string
  shouldActivate: (ctx: BuiltinAddonContext & { explicitAddons: string[] }) => boolean
}

function matchMode(setting: boolean | 'dev' | 'build' | undefined, mode: ResolvedSlidevOptions['mode']) {
  return setting === true || setting === mode
}

function hasSetupFile(roots: string[], name: string) {
  return resolveSourceFiles(roots, `setup/${name}`).length > 0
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
    shouldActivate({ config, headmatter, features, mode, setupRoots, explicitAddons }) {
      if (!matchMode(config.monaco, mode))
        return false
      if (features.monaco)
        return true
      if (headmatter.monaco !== undefined || (headmatter.config as Record<string, unknown> | undefined)?.monaco !== undefined)
        return true
      if (explicitAddons.includes('monaco') || explicitAddons.includes('@slidev/addon-monaco'))
        return true
      if (hasSetupFile(setupRoots, 'monaco') || hasSetupFile(setupRoots, 'code-runners'))
        return true
      return false
    },
  },
]

export function detectBuiltinAddons(ctx: BuiltinAddonContext): BuiltinAddonDefinition[] {
  const enriched = {
    ...ctx,
    explicitAddons: collectExplicitAddons(ctx.config, ctx.userPkgJson),
  }
  return BUILTIN_ADDONS.filter(addon => addon.shouldActivate(enriched))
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
