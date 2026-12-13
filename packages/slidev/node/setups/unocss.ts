import type { ResolvedSlidevOptions, UnoSetup } from '@slidev/types'
import type { Theme } from '@unocss/preset-uno'
import type { Preset } from 'unocss'
import type { IconsOptions } from 'unocss/preset-icons'
import type { VitePluginConfig } from 'unocss/vite'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { clearUndefined, isObject, partition, toArray, uniq } from '@antfu/utils'
import { resolve } from 'pathe'
import { mergeConfigs, presetIcons, resolvePresets } from 'unocss'
import { loadSetups } from '../setups/load'
import { loadModule } from '../utils'

function isInlineCollection(value: unknown): value is Record<string, unknown> {
  return isObject(value) && !('__iconifyCustomHmrIconLoader' in value)
}

function mergeIconsOptions(base: IconsOptions, incoming: IconsOptions): IconsOptions {
  const merged: IconsOptions = {
    ...base,
    ...clearUndefined({ ...incoming }),
  }

  if (base.collections || incoming.collections) {
    const collections = { ...base.collections }
    for (const [name, collection] of Object.entries(incoming.collections ?? {})) {
      if (collection === undefined)
        continue
      const existing = collections[name]
      collections[name] = isInlineCollection(existing) && isInlineCollection(collection)
        ? {
            ...existing,
            ...collection,
          }
        : collection
    }
    merged.collections = collections
  }

  if (base.extraProperties || incoming.extraProperties) {
    merged.extraProperties = {
      ...base.extraProperties,
      ...incoming.extraProperties,
    }
  }

  if (base.customizations || incoming.customizations) {
    merged.customizations = {
      ...base.customizations,
      ...incoming.customizations,
    }
  }

  if (base.iconifyCollectionsNames || incoming.iconifyCollectionsNames) {
    merged.iconifyCollectionsNames = uniq([
      ...(base.iconifyCollectionsNames ?? []),
      ...(incoming.iconifyCollectionsNames ?? []),
    ])
  }

  if (base.collectionsNodeResolvePath || incoming.collectionsNodeResolvePath) {
    merged.collectionsNodeResolvePath = uniq([
      ...toArray(incoming.collectionsNodeResolvePath),
      ...toArray(base.collectionsNodeResolvePath),
    ])
  }

  if (incoming.prefix !== undefined) {
    merged.prefix = uniq([
      ...toArray(base.prefix ?? 'i-'),
      ...toArray(incoming.prefix),
    ])
  }

  return merged
}

/**
 * UnoCSS deduplicates presets by `name` (keeping the first entry), which would
 * discard user/theme `presetIcons(...)` added after Slidev's built-in one.
 */
async function mergePresetIcons(config: VitePluginConfig<Theme>): Promise<VitePluginConfig<Theme>> {
  if (!config.presets?.length)
    return config

  const allPresets = (await Promise.all(
    config.presets.flatMap(toArray).filter(Boolean).map(p => resolvePresets(p)),
  )).flat()

  const [iconPresets, otherPresets] = partition(allPresets, p => p.name === '@unocss/preset-icons')
  if (iconPresets.length <= 1)
    return config

  const mergedOptions = iconPresets
    .map(p => (p.options ?? {}) as IconsOptions)
    .reduce(mergeIconsOptions)

  return {
    ...config,
    presets: [
      presetIcons(mergedOptions) as Preset<Theme>,
      ...otherPresets,
    ],
  }
}

async function loadStaticClientModule<T>(absolutePath: string): Promise<T> {
  try {
    return await import(pathToFileURL(absolutePath).href) as T
  }
  catch {
    return await loadModule<T>(absolutePath)
  }
}

export default async function setupUnocss(
  { clientRoot, roots, setupRoots = roots, data, utils }: ResolvedSlidevOptions,
  extraConfig?: Partial<VitePluginConfig<Theme>>,
) {
  function loadFileConfigs(root: string) {
    // `uno.config.ts` is not a Slidev-specific filename, so it stays on
    // `roots` and is never picked up from the surrounding project root.
    if (!roots.includes(root))
      return []
    return [
      resolve(root, 'uno.config.ts'),
      resolve(root, 'unocss.config.ts'),
    ].map(async (i) => {
      if (!existsSync(i))
        return undefined
      const loaded = await loadModule(i) as VitePluginConfig | { default: VitePluginConfig }
      return 'default' in loaded
        ? loaded.default
        : loaded
    })
  }

  const [safelist, clientUnoConfig, setupConfigs] = await Promise.all([
    loadStaticClientModule<any>(resolve(clientRoot, '.generated/unocss-tokens.ts')),
    loadStaticClientModule<{ default: VitePluginConfig }>(resolve(clientRoot, 'uno.config.ts')),
    loadSetups<UnoSetup>(setupRoots, 'unocss.ts', [], loadFileConfigs),
  ])

  const configs = [
    {
      presets: [
        presetIcons({
          collectionsNodeResolvePath: utils.iconsResolvePath,
          collections: {
            slidev: {
              logo: () => readFile(resolve(clientRoot, 'assets/logo.svg'), 'utf-8'),
            },
          },
        }),
      ],
      safelist,
    } satisfies VitePluginConfig,
    clientUnoConfig.default,
    ...setupConfigs,
    extraConfig,
  ].filter(Boolean) as VitePluginConfig<Theme>[]

  const config = await mergePresetIcons(mergeConfigs(configs))

  config.theme ||= {}
  config.theme.fontFamily ||= {}
  config.theme.fontFamily.sans ||= data.config.fonts.sans.join(',')
  config.theme.fontFamily.mono ||= data.config.fonts.mono.join(',')
  config.theme.fontFamily.serif ||= data.config.fonts.serif.join(',')
  config.theme.fontFamily.body ||= config.theme.fontFamily[data.config.fonts.body]

  return config
}
