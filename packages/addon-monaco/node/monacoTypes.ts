import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { ensurePrefix, slash } from '@antfu/utils'
import fg from 'fast-glob'
import { dirname, resolve } from 'pathe'
import pm from 'picomatch'
import { findDepPkgJsonPath } from 'vitefu'

const RE_MONACO_TYPES = /^\/@slidev-monaco-types\//

export const addonRoot = fileURLToPath(new URL('..', import.meta.url))

export function toAtFS(filePath: string) {
  return `/@fs${ensurePrefix('/', slash(filePath))}`
}

export const setupMonacoUrl = toAtFS(resolve(addonRoot, 'client/setup-monaco.ts'))

export function createIsMonacoTypesIgnored(options: ResolvedSlidevOptions): (pkg: string) => boolean {
  if (typeof options.utils?.isMonacoTypesIgnored === 'function')
    return options.utils.isMonacoTypesIgnored
  const patterns = (options.data?.config?.monacoTypesIgnorePackages || []).map(i => pm.makeRe(i))
  return pkg => patterns.some(i => i.test(pkg))
}

export function createMonacoTypesLoader(options: ResolvedSlidevOptions): Plugin {
  const { userRoot } = options
  const isIgnored = createIsMonacoTypesIgnored(options)

  return {
    name: 'slidev:monaco-types-loader',

    resolveId: {
      filter: { id: RE_MONACO_TYPES },
      handler(id) {
        if (RE_MONACO_TYPES.test(id))
          return id
        return null
      },
    },

    load: {
      filter: { id: RE_MONACO_TYPES },
      async handler(id) {
        if (!id.startsWith('/@slidev-monaco-types/'))
          return null

        const url = new URL(id, 'http://localhost')
        if (url.pathname === '/@slidev-monaco-types/resolve') {
          const query = new URLSearchParams(url.search)
          const pkg = query.get('pkg')!
          const importer = query.get('importer') ?? userRoot

          const pkgJsonPath = await findDepPkgJsonPath(pkg, importer)
          if (!pkgJsonPath)
            throw new Error(`Package "${pkg}" not found in "${importer}"`)
          const root = slash(dirname(pkgJsonPath))

          const pkgJson = JSON.parse(await fs.readFile(pkgJsonPath, 'utf-8'))
          let deps = Object.keys(pkgJson.dependencies ?? {})
          deps = deps.filter(pkg => !isIgnored(pkg))

          return [
            `import "/@slidev-monaco-types/load?${new URLSearchParams({ root, name: pkgJson.name })}"`,
            ...deps.map(dep => `import "/@slidev-monaco-types/resolve?${new URLSearchParams({ pkg: dep, importer: root })}"`),
          ].join('\n')
        }

        if (url.pathname === '/@slidev-monaco-types/load') {
          const query = new URLSearchParams(url.search)
          const root = query.get('root')!
          const name = query.get('name')!
          const files = await fg(
            [
              '**/*.ts',
              '**/*.mts',
              '**/*.cts',
              'package.json',
            ],
            {
              cwd: root,
              followSymbolicLinks: true,
              ignore: ['**/node_modules/**'],
            },
          )

          if (!files.length)
            return '/** No files found **/'

          return [
            `import { addFile } from ${JSON.stringify(setupMonacoUrl)}`,
            ...files.map(file => `addFile(() => import(${
              JSON.stringify(`${toAtFS(resolve(root, file))}?monaco-types&raw`)
            }), ${JSON.stringify(`node_modules/${name}/${file}`)})`),
          ].join('\n')
        }
      },
    },
  }
}
