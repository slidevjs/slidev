import type { ResolvedSlidevOptions, SlidevPluginOptions, SlidevServerOptions } from '@slidev/types'
import type { PluginOption } from 'vite'
import { createOptionalDepsPlugin } from '../integrations/optionalDeps'
import setupVitePlugins from '../setups/vite-plugins'
import { createVueCompilerFlagsPlugin } from './compilerFlagsVue'
import { createComponentsPlugin } from './components'
import { createContextInjectionPlugin } from './contextInjection'
import { createConfigPlugin } from './extendConfig'
import { createHmrPatchPlugin } from './hmrPatch'
import { createIconsPlugin } from './icons'
import { createSlideImportGuardPlugin } from './importGuard'
import { createInspectPlugin } from './inspect'
import { createLayoutWrapperPlugin } from './layoutWrapper'
import { createSlidesLoader } from './loaders'
import { createMarkdownPlugin } from './markdown'
import { createMcpPlugin } from './mcp'
import { createRemoteAssetsPlugin } from './remoteAssets'
import { createRemoteAuthPlugin } from './remoteAuth'
import { createServerRefPlugin } from './serverRef'
import { createStaticCopyPlugin } from './staticCopy'
import { createUnocssPlugin } from './unocss'
import { createVuePlugin } from './vue'

export async function ViteSlidevPlugin(
  options: ResolvedSlidevOptions,
  pluginOptions: SlidevPluginOptions = {},
  serverOptions: SlidevServerOptions = {},
): Promise<PluginOption[]> {
  const addonPlugins = await setupVitePlugins(options, pluginOptions)

  return [
    ...await Promise.all([
      options.remote
        ? createRemoteAuthPlugin(options.remote)
        : null,
      createSlidesLoader(options, serverOptions),
      createMcpPlugin(options),
      createMarkdownPlugin(options, pluginOptions),
      createLayoutWrapperPlugin(options),
      createContextInjectionPlugin(),
      createVuePlugin(options, pluginOptions),
      createSlideImportGuardPlugin(options),
      createHmrPatchPlugin(),
      createComponentsPlugin(options, pluginOptions),
      createIconsPlugin(options, pluginOptions),
      createRemoteAssetsPlugin(options, pluginOptions),
      createServerRefPlugin(options, pluginOptions),
      createConfigPlugin(options),
      createVueCompilerFlagsPlugin(options),
      createUnocssPlugin(options, pluginOptions),
      createStaticCopyPlugin(options, pluginOptions),
      createInspectPlugin(options, pluginOptions),
      createOptionalDepsPlugin(options, serverOptions),
    ]),

    addonPlugins,
  ]
}
