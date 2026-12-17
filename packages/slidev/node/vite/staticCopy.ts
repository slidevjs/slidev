import type { ResolvedSlidevOptions, SlidevPluginOptions } from '@slidev/types'
import { existsSync } from 'node:fs'
import fg from 'fast-glob'
import { join, relative } from 'pathe'

export async function createStaticCopyPlugin(
  { themeRoots, addonRoots }: ResolvedSlidevOptions,
  pluginOptions: SlidevPluginOptions,
) {
  const publicDirs = [
    ...themeRoots,
    ...addonRoots,
  ].map(i => join(i, 'public')).filter(existsSync)
  if (!publicDirs.length)
    return
  const { viteStaticCopy } = await import('vite-plugin-static-copy')
  return viteStaticCopy({
    silent: true,
    targets: publicDirs.map(dir => ({
      src: `${fg.escapePath(dir)}/**/*`,
      dest: 'theme',
      rename: (_name, _ext, fullPath) => ({
        stripBase: true,
        name: relative(dir, fullPath),
      }),
    })),
    ...pluginOptions.staticCopy,
  })
}
