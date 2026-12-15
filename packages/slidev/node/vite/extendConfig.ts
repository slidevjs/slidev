import type { AddonDepsConfigOptions, ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin, UserConfig } from 'vite'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ensureSuffix, slash, uniq } from '@antfu/utils'
import { createResolve } from 'mlly'
import { join } from 'pathe'
import { mergeConfig } from 'vite'
import { findDepPkgJsonPath } from 'vitefu'
import { findOptionalPkgRoot, isInstalledGlobally, resolveImportPath, toAtFS } from '../resolver'

const RE_SLIDEV_CLIENT = /^@slidev\/client$/
const RE_SLIDEV_CLIENT_SUBPATH = /^@slidev\/client\/(.*)/
const RE_SLIDEV_VIRTUAL = /^#slidev\/(.*)/
const RE_UNPLUGIN_ICONS = /^~icons\//
const RE_VUE_MODULES = /\/node_modules\/(?:@vue\/|vue\/)/
const RE_FILE_SAVER = /\/node_modules\/file-saver\//
const RE_PPTXGENJS = /^pptxgenjs$/
const MISSING_PPTXGENJS_ID = '\0slidev:missing-pptxgenjs'
const RE_MISSING_PPTXGENJS = /^\0slidev:missing-pptxgenjs$/

const INCLUDE_GLOBAL = [
  '@fix-webm-duration/fix',
  'file-saver',
  'lz-string',
  'recordrtc',
  'yaml',
  'ansis',
]

// @keep-sorted
const EXCLUDE_GLOBAL = [
  '@antfu/utils',
  '@shikijs/magic-move/vue',
  '@slidev/client',
  '@slidev/client/constants',
  '@slidev/client/context',
  '@slidev/client/logic/dark',
  '@slidev/parser',
  '@slidev/parser/core',
  '@slidev/rough-notation',
  '@slidev/types',
  '@unhead/vue',
  '@unocss/reset',
  '@vueuse/core',
  '@vueuse/math',
  '@vueuse/motion',
  '@vueuse/shared',
  'drauu',
  'floating-vue',
  'fuse.js',
  'shiki',
  'shiki/core',
  'vue-demi',
  'vue-router',
  'vue',
]

const EXCLUDE_LOCAL = EXCLUDE_GLOBAL

export async function createAddonDepsConfig(
  options: Pick<ResolvedSlidevOptions, 'mode' | 'userRoot'>,
  { root, packageName, include = [], exclude = [] }: AddonDepsConfigOptions,
): Promise<UserConfig> {
  if (!include.length && !exclude.length)
    return {}

  if (isInstalledGlobally.value) {
    const resolveAddonDep = createResolve({
      conditions: [
        'import',
        'module',
        'browser',
        'default',
        options.mode === 'build'
          ? 'production'
          : 'development',
      ],
      url: pathToFileURL(ensureSuffix('/', slash(root))),
    })
    return {
      resolve: include.length
        ? {
            alias: await Promise.all(include.map(async dep => ({
              find: dep,
              replacement: fileURLToPath(await resolveAddonDep(dep)),
            }))),
          }
        : undefined,
      optimizeDeps: {
        include,
        exclude,
      },
    }
  }

  const direct = await findDepPkgJsonPath(packageName, options.userRoot)
  const prefix = direct
    ? packageName
    : `@slidev/cli > ${packageName}`

  return {
    optimizeDeps: {
      include: include.map(dep => `${prefix} > ${dep}`),
      exclude,
    },
  }
}

export function createConfigPlugin(options: ResolvedSlidevOptions): Plugin {
  const resolveConditions = [
    'import',
    'module',
    'browser',
    'default',
    options.mode === 'build'
      ? 'production'
      : 'development',
  ]
  const resolveClientDep = createResolve({
    // Same as Vite's default resolve conditions
    conditions: resolveConditions,
    url: pathToFileURL(options.clientRoot),
  })
  let pptxInstalled = false

  return {
    name: 'slidev:config',
    async config(config) {
      const includeDeps = INCLUDE_GLOBAL.filter((dep) => {
        if ((dep === 'recordrtc' || dep === '@fix-webm-duration/fix') && options.utils.define.__SLIDEV_FEATURE_RECORD__ !== 'true')
          return false
        return true
      })

      const pptxSearchRoots = uniq([
        options.userRoot,
        ...(options.userProjectRoot
          ? [options.userProjectRoot]
          : []),
        options.clientRoot,
      ])
      const pptxRoot = await findOptionalPkgRoot('pptxgenjs', pptxSearchRoots)
      pptxInstalled = Boolean(pptxRoot)

      const pptxDirect = pptxInstalled && Boolean(await findDepPkgJsonPath('pptxgenjs', options.userRoot))
      const pptxOptimizeEntry = pptxInstalled && options.utils.define.__SLIDEV_FEATURE_BROWSER_EXPORTER__ === 'true'
        ? (isInstalledGlobally.value || pptxDirect
            ? ['pptxgenjs']
            : ['@slidev/cli > @slidev/client > pptxgenjs'])
        : []

      let pptxAlias: { find: string, replacement: string }[] = []
      if (pptxInstalled && isInstalledGlobally.value) {
        for (const root of pptxSearchRoots) {
          try {
            const resolved = await createResolve({
              conditions: resolveConditions,
              url: pathToFileURL(ensureSuffix('/', slash(root))),
            })('pptxgenjs')
            pptxAlias = [
              {
                find: 'pptxgenjs',
                replacement: fileURLToPath(resolved),
              },
            ]
            break
          }
          catch { }
        }
      }

      const injection: UserConfig = {
        define: options.utils.define,
        resolve: {
          alias: [
            {
              find: RE_SLIDEV_CLIENT,
              replacement: `${toAtFS(options.clientRoot)}/index.ts`,
            },
            {
              find: RE_SLIDEV_CLIENT_SUBPATH,
              replacement: `${toAtFS(options.clientRoot)}/$1`,
            },
            {
              find: RE_SLIDEV_VIRTUAL,
              replacement: '/@slidev/$1',
            },
            {
              find: 'vue',
              replacement: await resolveImportPath('vue/dist/vue.esm-bundler.js', true),
            },
            ...(isInstalledGlobally.value
              ? await Promise.all(INCLUDE_GLOBAL.map(async dep => ({
                  find: dep,
                  replacement: fileURLToPath(await resolveClientDep(dep)),
                })))
              : []
            ),
            ...pptxAlias,
          ],
          dedupe: ['vue'],
        },
        optimizeDeps: isInstalledGlobally.value
          ? {
              exclude: EXCLUDE_GLOBAL,
              include: [
                ...includeDeps,
                ...pptxOptimizeEntry,
              ],
            }
          : {
              // We need to specify the full deps path for non-hoisted modules
              exclude: EXCLUDE_LOCAL,
              include: [
                ...includeDeps.map(i => `@slidev/cli > @slidev/client > ${i}`),
                ...pptxOptimizeEntry,
              ],
            },
        css: {
          postcss: {
            plugins: [
              await import('postcss-nested').then(r => (r.default || r)()) as any,
            ],
          },
        },
        server: {
          fs: {
            strict: true,
            allow: uniq([
              options.userWorkspaceRoot,
              options.clientRoot,
              // Special case for PNPM global installation
              isInstalledGlobally.value
                ? slash(options.cliRoot).replace(/\/\.pnpm\/.*$/gi, '')
                : options.cliRoot,
              ...options.roots,
            ]),
          },
        },
        publicDir: join(options.userRoot, 'public'),
        build: {
          rolldownOptions: {
            output: {
              strictExecutionOrder: true,
              chunkFileNames(chunkInfo) {
                const DEFAULT = 'assets/[name]-[hash].js'

                // Already handled in codeSplitting
                if (chunkInfo.name.includes('/'))
                  return DEFAULT

                // Over 60% of the chunk is slidev client code, we put it into slidev chunk
                if (chunkInfo.moduleIds.filter(i => isSlidevClient(i)).length > chunkInfo.moduleIds.length * 0.6)
                  return 'assets/slidev/[name]-[hash].js'

                return DEFAULT
              },
              codeSplitting: {
                groups: [
                  {
                    name: 'modules/unplugin-icons',
                    test: RE_UNPLUGIN_ICONS,
                    includeDependenciesRecursively: false,
                  },
                  {
                    name: 'modules/vue',
                    test: RE_VUE_MODULES,
                    includeDependenciesRecursively: false,
                  },
                  {
                    name: 'modules/file-saver',
                    test: RE_FILE_SAVER,
                    includeDependenciesRecursively: false,
                  },
                ],
              },
            },
          },
        },
        cacheDir: isInstalledGlobally.value
          ? join(options.cliRoot, 'node_modules/.vite')
          : undefined,
      }

      function isSlidevClient(id: string) {
        return id.includes('/@slidev/') || id.includes('/slidev/packages/client/') || id.includes('/@vueuse/')
      }

      // function getNodeModuleName(path: string) {
      //   const nodeModuelsMatch = [...path.matchAll(/node_modules\/(@[^/]+\/[^/]+|[^/]+)\//g)]
      //   if (nodeModuelsMatch.length)
      //     return nodeModuelsMatch[nodeModuelsMatch.length - 1][1]
      // }

      return mergeConfig(injection, config)
    },
    resolveId: {
      filter: { id: RE_PPTXGENJS },
      handler(id) {
        if (!pptxInstalled && id === 'pptxgenjs')
          return MISSING_PPTXGENJS_ID
      },
    },
    load: {
      filter: { id: RE_MISSING_PPTXGENJS },
      async handler(id) {
        if (id === MISSING_PPTXGENJS_ID) {
          if (options.mode === 'dev')
            await options.utils.requestOptionalDependency?.('pptxgenjs', 'Browser PPTX export')
          return 'export default null\n'
        }
      },
    },
    configureServer(server) {
      // serve our index.html after vite history fallback
      return () => {
        server.middlewares.use(async (req, res, next) => {
          if (req.url === '/index.html') {
            let html: string
            try {
              // Inject `/@vite/client` and run other plugins' `transformIndexHtml` hooks.
              // Vite 8 relies on `/@vite/client` to install `define` globals in the browser.
              html = await server.transformIndexHtml(req.url, options.utils.indexHtml, req.originalUrl)
            }
            catch (e) {
              return next(e)
            }

            const headers = server.config.server.headers ?? {}

            for (const header in headers) {
              res.setHeader(header, headers[header]!)
            }

            res.setHeader('Content-Type', 'text/html')
            res.statusCode = 200
            res.end(html)
            return
          }
          next()
        })
      }
    },
  }
}
