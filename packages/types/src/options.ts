import type { KatexOptions } from 'katex'
import type { BuiltinLanguage, CodeOptionsMeta, CodeOptionsThemes, LanguageInput, ShorthandsBundle, TransformerOptions } from 'shiki'
import type { UserConfig } from 'vite'
import type { SlidevData } from './types'

export type SlidevShikiOptions = CodeOptionsThemes & TransformerOptions & CodeOptionsMeta & {
  /**
   * Custom meta string parser.
   * Return an object to merge with `meta`.
   */
  parseMetaString?: (metaString: string, code: string, lang: string) => Record<string, any> | undefined | null
  /**
   * Remove the trailing newline added by markdown-it's highlight function.
   * @default true
   */
  trimEndingNewline?: boolean
  /**
   * Default language used when a fenced code block has no language specified.
   * @default 'text'
   */
  defaultLanguage?: BuiltinLanguage | (string & {})
  /**
   * Fallback language used when the specified language is unknown to Shiki.
   * @default 'text'
   */
  fallbackLanguage?: BuiltinLanguage | (string & {})
  langs?: Array<LanguageInput | BuiltinLanguage>
  langAlias?: Record<string, string>
}

export interface AddonDepsConfigOptions {
  /**
   * Root directory of the addon package (used to resolve deps in global installs)
   */
  root: string
  /**
   * Package name of the addon (used for nested `optimizeDeps.include` paths)
   */
  packageName: string
  /**
   * Dependencies to include in Vite `optimizeDeps` (and alias in global installs)
   */
  include?: string[]
  /**
   * Dependencies to exclude from Vite `optimizeDeps`
   */
  exclude?: string[]
}

export interface RootsInfo {
  cliRoot: string
  clientRoot: string
  userRoot: string
  /**
   * Directory of the closest `package.json` at or above `userRoot`.
   * Equals `userRoot` when the entry sits next to the `package.json`,
   * and is an ancestor of it when the entry lives in a subdirectory.
   * Defaults to `userRoot` when omitted.
   */
  userProjectRoot?: string
  userPkgJson: Record<string, any>
  userWorkspaceRoot: string
}

export interface SlidevEntryOptions {
  /**
   * Markdown entry
   */
  entry: string

  /**
   * Theme id
   */
  theme?: string

  /**
   * Remote password
   */
  remote?: string

  /**
   * Enable inspect plugin
   */
  inspect?: boolean

  /**
   * Build with --download option
   */
  download?: boolean

  /**
   * Base URL in dev or build mode
   */
  base?: string

  /**
   * Exclude speaker notes from the built output
   */
  withoutNotes?: boolean

  /**
   * Override routerMode at build time
   */
  routerMode?: 'hash' | 'history' | 'memory'

  singleFile?: boolean
  dark?: boolean
}

export interface ResolvedSlidevOptions extends RootsInfo, SlidevEntryOptions {
  data: SlidevData
  themeRaw: string
  themeRoots: string[]
  addonRoots: string[]
  /**
   * Active built-in addon IDs auto-detected for this deck (e.g., `['monaco']`).
   */
  builtinAddons?: string[]
  /**
   * =`[...themeRoots, ...addonRoots, userRoot]` (`clientRoot` excluded)
   */
  roots: string[]
  /**
   * Roots to look up `setup/*` files in.
   * =`[...themeRoots, ...addonRoots, userProjectRoot, userRoot]`
   * Defaults to `roots` when omitted.
   *
   * `setup/*` filenames are owned by Slidev, so they are also read from
   * `userProjectRoot`. That keeps them working when the entry markdown lives
   * in a subdirectory of the project. Generically named files (`components/`,
   * `layouts/`, `styles/`, `uno.config.ts`, `vite.config.ts`) stay on `roots`.
   */
  setupRoots?: string[]
  mode: 'dev' | 'build' | 'export'
  utils: ResolvedSlidevUtils
}

export type OptionalDepStatus = 'pending' | 'installing' | 'installed' | 'error'

export interface OptionalDepRequest {
  id: string
  packageName: string
  purpose: string
  command: string
  status: OptionalDepStatus
  error?: string
}

export interface OptionalDepsManager {
  register: (packageName: string, purpose: string) => Promise<OptionalDepRequest>
  list: () => OptionalDepRequest[]
  has: (packageName: string) => boolean
  install: (packageName: string) => Promise<OptionalDepRequest>
  onChange: (listener: (items: OptionalDepRequest[]) => void) => () => void
  setOnInstalled: (handler: ((packageName: string) => void) | undefined) => void
}

export interface ServerRefEntry<T = any> {
  /**
   * Initial value (or async loader) for this server-ref key.
   */
  initial: T | (() => T | Promise<T>)
  /**
   * Called whenever a client updates this server-ref key.
   */
  onChanged?: (data: T, patch: any, timestamp: number) => void | Promise<void>
}

export interface ResolvedSlidevUtils {
  shiki: ShorthandsBundle<string, string>
  shikiOptions: SlidevShikiOptions
  shikiLanguageNames?: string[]
  shikiThemeNames?: string[]
  /**
   * @deprecated Handled internally by `@slidev/addon-katex`
   */
  katexOptions?: KatexOptions | null
  indexHtml: string
  define: Record<string, string>
  iconsResolvePath: string[]
  /**
   * @deprecated Handled internally by `@slidev/addon-monaco`
   */
  isMonacoTypesIgnored?: (pkg: string) => boolean
  getLayouts: () => Promise<Record<string, string>>
  /**
   * Extra Vue custom element tag names registered by addons (e.g., MathML tags for KaTeX).
   */
  vueCustomElements?: Set<string>
  /**
   * Extra browser Shiki language extractors registered by addons for `/@slidev/shiki-bundled`.
   */
  shikiBundledLangs?: Array<(options: ResolvedSlidevOptions) => Iterable<string>>
  /**
   * Addon virtual module IDs preserved during slide markdown HMR updates in `slidev:loader`.
   */
  hmrVirtualModules?: Set<string>
  /**
   * Extra server-ref entries registered by addons for `vite-plugin-vue-server-ref`.
   */
  serverRefs?: Map<string, ServerRefEntry>
  /**
   * Build Vite `optimizeDeps` and global-install `resolve.alias` config for an addon's dependencies.
   */
  createAddonDepsConfig?: (config: AddonDepsConfigOptions) => Promise<UserConfig>
  /**
   * Load Node-side `setup/<filename>.{mjs,js,mts,ts}` hooks across `setupRoots`.
   */
  loadSetups?: <F extends (...args: any) => any>(
    filename: string,
    args: Parameters<F>,
  ) => Promise<Awaited<ReturnType<F>>[]>
  /**
   * Import an optional peer dependency from the user's project, workspace, global, or CLI roots.
   */
  importOptionalDependency?: <T = any>(name: string) => Promise<T | undefined>
  /**
   * Request installation of a missing optional dependency.
   * In `dev` mode this registers the package for the in-app browser prompt and returns `false`;
   * in `build`/`export` mode it prompts in the CLI and returns `true` after installing.
   */
  requestOptionalDependency?: (pkgName: string, purpose: string) => Promise<boolean>
  /**
   * Server-side registry of missing optional dependencies (allowlist for dev-mode browser installs).
   */
  optionalDeps?: OptionalDepsManager
}

export interface SlidevServerOptions {
  /**
   * @returns `false` if server should be restarted
   */
  loadData?: (loadedSource: Record<string, string>) => Promise<SlidevData | false>
  /**
   * Called when an optional dependency is installed in dev mode and the server should restart.
   */
  onRestart?: () => void
}
