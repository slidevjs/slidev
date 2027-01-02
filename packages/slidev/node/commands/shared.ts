import type { ResolvedSlidevOptions, SlidevData, SlidevServerOptions } from '@slidev/types'
import type { ConfigEnv, InlineConfig } from 'vite'
import { uniq } from '@antfu/utils'
import MarkdownExit from 'markdown-exit'
import { basename, resolve } from 'pathe'
import { loadConfigFromFile, mergeConfig } from 'vite'
import { resolveSourceFiles } from '../resolver'
import markdownItLink from '../syntax/link'
import { stringifyMarkdownTokens } from '../utils'
import { ViteSlidevPlugin } from '../vite'

const RE_MD_EXTENSION = /\.md$/

export const sharedMd = MarkdownExit({ html: true })
sharedMd.use(markdownItLink)

export function getSlideTitle(data: SlidevData) {
  const tokens = sharedMd.parseInline(data.config.title, {})
  const title = stringifyMarkdownTokens(tokens)
  const slideTitle = data.config.titleTemplate.replace('%s', title)
  return slideTitle === 'Slidev - Slidev'
    ? 'Slidev'
    : slideTitle
}

/**
 * Output name of each entry: its file name without `.md`.
 *
 * Entries that share a file name would overwrite each other, so theirs start with
 * the folders that differ: `a/slides.md` and `b/slides.md` give `a-slides` and `b-slides`.
 */
export function resolveDeckNames(entries: string[]): string[] {
  const paths = entries.map(entry => resolve(entry).replace(RE_MD_EXTENSION, ''))
  const groups = [
    ...Map.groupBy(uniq(paths), path => basename(path)).entries(),
  ]
  const names = new Map<string, string>()
  const used = new Set(groups.filter(([, group]) => group.length === 1).map(([name]) => name))

  for (const [fileName, group] of groups) {
    if (group.length === 1) {
      names.set(group[0], fileName)
      continue
    }
    const segments = group.map(path => path.split('/'))
    const firstDifferent = segments[0].findIndex((segment, i) => segments.some(other => i === other.length - 1 || other[i] !== segment))
    for (const [i, path] of group.entries()) {
      // The colon is from a Windows drive
      const base = segments[i].slice(firstDifferent).join('-').replace(':', '')
      let name = base
      for (let n = 2; used.has(name); n++)
        name = `${base}-${n}`
      names.set(path, name)
      used.add(name)
    }
  }

  return paths.map(path => names.get(path)!)
}

export async function resolveViteConfigs(
  options: ResolvedSlidevOptions,
  baseConfig: InlineConfig,
  overrideConfigs: InlineConfig,
  command: 'serve' | 'build',
  serverOptions?: SlidevServerOptions,
) {
  // Merge theme & addon & user configs
  const configEnv: ConfigEnv = {
    mode: command === 'build'
      ? 'production'
      : 'development',
    command,
  }
  const files = resolveSourceFiles(options.roots, 'vite.config')
  const configs = await Promise.all(files.map(file => loadConfigFromFile(configEnv, file)))
  for (const config of configs) {
    if (!config?.config)
      continue
    baseConfig = mergeConfig(baseConfig, config.config)
  }

  // Merge command-specific overrides
  baseConfig = mergeConfig(baseConfig, overrideConfigs)

  // Merge common overrides
  baseConfig = mergeConfig(baseConfig, {
    configFile: false,
    root: options.userRoot,
    plugins: await ViteSlidevPlugin(options, baseConfig.slidev, serverOptions),
    define: {
      // Fixes Vue production mode breaking PDF Export #1245
      __VUE_PROD_DEVTOOLS__: false,
    },
  } satisfies InlineConfig)

  return baseConfig
}
