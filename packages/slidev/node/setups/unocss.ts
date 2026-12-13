import type { ResolvedSlidevOptions, UnoSetup } from '@slidev/types'
import type { Theme } from '@unocss/preset-uno'
import type { VitePluginConfig } from 'unocss/vite'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'pathe'
import { mergeConfigs, presetIcons } from 'unocss'
import { loadSetups } from '../setups/load'
import { loadModule } from '../utils'

export default async function setupUnocss(
  { clientRoot, roots, setupRoots = roots, data, utils }: ResolvedSlidevOptions,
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
      safelist: await loadModule(resolve(clientRoot, '.generated/unocss-tokens.ts')),
    } satisfies VitePluginConfig,
    (await loadModule<{ default: VitePluginConfig }>(resolve(clientRoot, 'uno.config.ts'))).default,
    ...await loadSetups<UnoSetup>(setupRoots, 'unocss.ts', [], loadFileConfigs),
  ].filter(Boolean) as VitePluginConfig<Theme>[]

  const config = mergeConfigs(configs)

  config.theme ||= {}
  config.theme.fontFamily ||= {}
  config.theme.fontFamily.sans ||= data.config.fonts.sans.join(',')
  config.theme.fontFamily.mono ||= data.config.fonts.mono.join(',')
  config.theme.fontFamily.serif ||= data.config.fonts.serif.join(',')
  config.theme.fontFamily.body ||= config.theme.fontFamily[data.config.fonts.body]

  return config
}
