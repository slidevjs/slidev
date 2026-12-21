import type { ResolvedSlidevOptions, SlidevPluginOptions, VitePluginsSetup } from '@slidev/types'
import type { PluginOption } from 'vite'
import { loadSetups } from './load'

export default async function setupVitePlugins(
  options: ResolvedSlidevOptions,
  pluginOptions?: SlidevPluginOptions,
): Promise<PluginOption> {
  const plugins = await loadSetups<VitePluginsSetup>(options.setupRoots ?? options.roots, 'vite-plugins.ts', [options, pluginOptions])
  return plugins
}
