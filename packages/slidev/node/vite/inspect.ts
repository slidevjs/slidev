import type { ResolvedSlidevOptions, SlidevPluginOptions } from '@slidev/types'
import { importOptionalDependency } from '../resolver'

export async function createInspectPlugin(
  options: ResolvedSlidevOptions,
  pluginOptions: SlidevPluginOptions,
) {
  if (!options.inspect)
    return

  const loadInspect = options.utils?.importOptionalDependency ?? importOptionalDependency
  let mod = await loadInspect<typeof import('vite-plugin-inspect')>('vite-plugin-inspect')
  if (!mod) {
    const installed = await options.utils?.requestOptionalDependency?.('vite-plugin-inspect', 'The "--inspect" option')
    if (installed)
      mod = await loadInspect<typeof import('vite-plugin-inspect')>('vite-plugin-inspect')
  }
  if (!mod)
    return

  const PluginInspect = mod.default
  return PluginInspect({
    dev: true,
    build: true,
    ...pluginOptions.inspect,
  })
}
