import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import { builtinModules } from 'node:module'
import { uniq } from '@antfu/utils'
import fg from 'fast-glob'
import { join, resolve } from 'pathe'
import { createIsMonacoTypesIgnored, setupMonacoUrl, toAtFS } from './monacoTypes'

export const VIRTUAL_MONACO_TYPES_ID = '/@slidev/monaco-types'
export const VIRTUAL_MONACO_RUN_DEPS_ID = '/@slidev/monaco-run-deps'

const RE_MONACO_VIRTUAL = /^\/@slidev\/monaco-(?:types|run-deps)$/

// Copied from https://github.com/microsoft/TypeScript-Website/blob/v2/packages/ata/src/edgeCases.ts
// Converts some of the known global imports to node so that we grab the right info
function mapModuleNameToModule(moduleSpecifier: string) {
  if (moduleSpecifier.startsWith('node:'))
    return 'node'
  if (builtinModules.includes(moduleSpecifier))
    return 'node'
  const mainPackageName = moduleSpecifier.split('/')[0]
  if (builtinModules.includes(mainPackageName) && !mainPackageName.startsWith('@'))
    return 'node'

  // strip module filepath e.g. lodash/identity => lodash
  const [a = '', b = ''] = moduleSpecifier.split('/')
  return a.startsWith('@')
    ? `${a}/${b}`
    : a
}

export async function generateMonacoTypesModule(options: ResolvedSlidevOptions): Promise<string> {
  const { userRoot, data } = options
  const monacoFeature = data.features.monaco
  const additionalPackages = data.config.monacoTypesAdditionalPackages || []
  if (!monacoFeature && !additionalPackages.length)
    return ''

  const typesRoot = join(userRoot, 'snippets')
  const files = await fg(['**/*.ts', '**/*.mts', '**/*.cts'], { cwd: typesRoot })
  let result = `import { addFile } from ${JSON.stringify(setupMonacoUrl)}\n`

  // User snippets
  for (const file of files) {
    const url = `${toAtFS(resolve(typesRoot, file))}?monaco-types&raw`
    result += `addFile(() => import(${JSON.stringify(url)}), ${JSON.stringify(file)})\n`
  }

  // Dependencies
  let deps = [...additionalPackages]
  if (monacoFeature && data.config.monacoTypesSource === 'local')
    deps.push(...monacoFeature.types)

  const isIgnored = createIsMonacoTypesIgnored(options)
  deps = uniq(deps.map((specifier) => {
    if (specifier[0] === '.')
      return ''
    return mapModuleNameToModule(specifier)
  }).filter(Boolean))
  deps = deps.filter(pkg => !isIgnored(pkg))

  for (const pkg of deps) {
    result += `import(${JSON.stringify(`/@slidev-monaco-types/resolve?${new URLSearchParams({ pkg })}`)})\n`
  }

  return result
}

export async function generateMonacoRunDepsModule(
  options: ResolvedSlidevOptions,
  resolveId: (specifier: string, importer: string) => Promise<{ id: string } | null>,
): Promise<string> {
  const { userRoot, data } = options
  const monacoFeature = data.features.monaco
  const deps = uniq([
    ...(monacoFeature
      ? monacoFeature.deps
      : []),
    ...(data.config.monacoTypesAdditionalPackages || []),
    ...(data.config.monacoRunAdditionalDeps || []),
  ])
  if (!deps.length)
    return 'export default {}\n'

  const importerPath = resolve(userRoot, './snippets/__importer__.ts')
  let result = ''
  const entries: Array<[string, number]> = []
  for (let i = 0; i < deps.length; i++) {
    const specifier = deps[i]
    const resolved = await resolveId(specifier, importerPath)
    if (!resolved)
      continue
    result += `import * as vendored${i} from ${JSON.stringify(resolved.id)}\n`
    entries.push([specifier, i])
  }
  result += 'export default {\n'
  for (const [specifier, i] of entries)
    result += `${JSON.stringify(specifier)}: vendored${i},\n`

  result += '}\n'
  return result
}

export function createMonacoVirtualPlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:monaco-virtual',

    resolveId: {
      filter: { id: RE_MONACO_VIRTUAL },
      handler(id) {
        if (id === VIRTUAL_MONACO_TYPES_ID || id === VIRTUAL_MONACO_RUN_DEPS_ID)
          return id
        return null
      },
    },

    load: {
      filter: { id: RE_MONACO_VIRTUAL },
      async handler(id) {
        if (id === VIRTUAL_MONACO_TYPES_ID) {
          return {
            code: await generateMonacoTypesModule(options),
            map: { mappings: '' },
          }
        }
        if (id === VIRTUAL_MONACO_RUN_DEPS_ID) {
          return {
            code: await generateMonacoRunDepsModule(options, (specifier, importer) => this.resolve(specifier, importer)),
            map: { mappings: '' },
          }
        }
      },
    },
  }
}
