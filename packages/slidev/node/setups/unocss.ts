import type { ResolvedSlidevOptions, UnoSetup } from '@slidev/types'
import type { Theme } from '@unocss/preset-uno'
import type { Preset } from 'unocss'
import type { IconsOptions } from 'unocss/preset-icons'
import type { VitePluginConfig } from 'unocss/vite'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { toArray, uniq } from '@antfu/utils'
import { resolve } from 'pathe'
import { mergeConfigs, presetIcons } from 'unocss'
import { loadSetups } from '../setups/load'
import { loadModule } from '../utils'

const PRESET_ICONS_NAME = '@unocss/preset-icons'

function omitUndefined<T extends Record<string, any>>(obj: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined),
  ) as Partial<T>
}

function isInlineCollection(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object'
    && value !== null
    && !Array.isArray(value)
    && !('__iconifyCustomHmrIconLoader' in value)
}

function mergeIconCollections(
  base: IconsOptions['collections'],
  incoming: IconsOptions['collections'],
): IconsOptions['collections'] {
  if (!base)
    return incoming
  if (!incoming)
    return base

  const merged: NonNullable<IconsOptions['collections']> = { ...base }
  for (const [name, collection] of Object.entries(incoming)) {
    if (collection === undefined)
      continue
    const existing = merged[name]
    if (existing === undefined) {
      merged[name] = collection
    }
    else if (isInlineCollection(existing) && isInlineCollection(collection)) {
      merged[name] = {
        ...existing,
        ...collection,
      }
    }
    else {
      console.warn(
        `[slidev] Duplicate UnoCSS icon collection "${name}" in presetIcons; the later configuration will override the earlier one.`,
      )
      merged[name] = collection
    }
  }
  return merged
}

function mergeCustomizations(
  base: IconsOptions['customizations'],
  incoming: IconsOptions['customizations'],
): IconsOptions['customizations'] {
  if (!base || !incoming)
    return incoming ?? base

  const merged: IconsOptions['customizations'] = {
    ...omitUndefined(base),
    ...omitUndefined(incoming),
  }
  if (base.iconCustomizer && incoming.iconCustomizer) {
    merged.iconCustomizer = async (collection, icon, props) => {
      await base.iconCustomizer!(collection, icon, props)
      await incoming.iconCustomizer!(collection, icon, props)
    }
  }
  if (base.transform && incoming.transform) {
    merged.transform = async (svg, collection, icon) =>
      incoming.transform!(await base.transform!(svg, collection, icon), collection, icon)
  }
  return merged
}

export function mergeIconsOptions(base: IconsOptions, incoming: IconsOptions): IconsOptions {
  const merged: IconsOptions = {
    ...omitUndefined(base),
    ...omitUndefined(incoming),
  }

  const collections = mergeIconCollections(base.collections, incoming.collections)
  if (collections !== undefined)
    merged.collections = collections

  if (base.extraProperties || incoming.extraProperties) {
    merged.extraProperties = {
      ...base.extraProperties,
      ...incoming.extraProperties,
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

  const customizations = mergeCustomizations(base.customizations, incoming.customizations)
  if (customizations !== undefined)
    merged.customizations = customizations

  if (base.processor && incoming.processor) {
    const baseProcessor = base.processor
    const incomingProcessor = incoming.processor
    merged.processor = (cssObject, meta) => {
      baseProcessor(cssObject, meta)
      incomingProcessor(cssObject, meta)
    }
  }

  return merged
}

/**
 * UnoCSS deduplicates presets by `name` (keeping the first entry), which would
 * discard user/theme `presetIcons(...)` presets added after Slidev's built-in
 * `presetIcons`. Collect and merge all `@unocss/preset-icons` instances into one.
 */
export async function mergePresetIconsInConfig(
  config: VitePluginConfig<Theme>,
): Promise<VitePluginConfig<Theme>> {
  if (!config.presets?.length)
    return config

  const collectedOptions: IconsOptions[] = []
  let firstIconPresetIndex = -1
  const nextPresets: NonNullable<VitePluginConfig<Theme>['presets']> = []

  async function processPreset(entry: unknown): Promise<unknown> {
    if (!entry)
      return entry
    const resolved = await (typeof entry === 'function'
      ? (entry as () => unknown)()
      : entry)
    if (!resolved)
      return undefined
    if (Array.isArray(resolved)) {
      const items: unknown[] = []
      for (const item of resolved) {
        const processed = await processPreset(item)
        if (processed)
          items.push(processed)
      }
      return items.length ? items : undefined
    }
    if (typeof resolved !== 'object')
      return resolved

    const preset = resolved as Preset<Theme>
    if (preset.name === PRESET_ICONS_NAME) {
      collectedOptions.push((preset.options ?? {}) as IconsOptions)
      return undefined
    }
    if (preset.presets) {
      const before = collectedOptions.length
      const nested = await processPreset(preset.presets)
      if (collectedOptions.length > before)
        return { ...preset, presets: (nested ?? []) as Preset<Theme>['presets'] }
    }
    return preset
  }

  for (const entry of config.presets) {
    const before = collectedOptions.length
    const processed = await processPreset(entry)
    if (collectedOptions.length > before && firstIconPresetIndex === -1)
      firstIconPresetIndex = nextPresets.length
    if (processed)
      nextPresets.push(processed as NonNullable<VitePluginConfig<Theme>['presets']>[number])
  }

  if (collectedOptions.length <= 1)
    return config

  nextPresets.splice(
    firstIconPresetIndex === -1
      ? 0
      : firstIconPresetIndex,
    0,
    presetIcons(collectedOptions.reduce(mergeIconsOptions)) as Preset<Theme>,
  )

  return {
    ...config,
    presets: nextPresets,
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

  const config = await mergePresetIconsInConfig(mergeConfigs(configs))

  config.theme ||= {}
  config.theme.fontFamily ||= {}
  config.theme.fontFamily.sans ||= data.config.fonts.sans.join(',')
  config.theme.fontFamily.mono ||= data.config.fonts.mono.join(',')
  config.theme.fontFamily.serif ||= data.config.fonts.serif.join(',')
  config.theme.fontFamily.body ||= config.theme.fontFamily[data.config.fonts.body]

  return config
}
