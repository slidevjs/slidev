import type { Awaitable } from '@antfu/utils'
import type { KatexOptions } from 'katex'
import type { Mermaid, MermaidConfig } from 'mermaid'
import type * as monaco from 'monaco-editor'
import type { BuiltinLanguage, BuiltinTheme, CodeOptionsMeta, CodeOptionsThemes, CodeToHastOptionsCommon, LanguageInput, LanguageRegistration, MaybeArray } from 'shiki'
import type { VitePluginConfig as UnoCssConfig } from 'unocss/vite'
import type { PluginOption as VitePluginOption } from 'vite'
import type { App, ComputedRef, Ref } from 'vue'
import type { Router, RouteRecordRaw } from 'vue-router'
import type { CodeRunnerProviders } from './code-runner'
import type { ContextMenuItem } from './context-menu'
import type { TypstConfig } from './frontmatter'
import type { ResolvedSlidevOptions } from './options'
import type { CodeblockTransformer, MarkdownItPluginSetup, MarkdownTransformer, ShikiTransformersHook } from './transform'
import type { SlidevPreparserExtension } from './types'
import type { SlidevPluginOptions } from './vite'

export interface AppContext {
  app: App
  router: Router
}

export interface MonacoSetupReturn {
  editorOptions?: monaco.editor.IEditorOptions
}

export interface NavOperations {
  next: () => void
  prev: () => Promise<void>
  nextSlide: () => void
  prevSlide: () => Promise<void>
  go: (index: number) => void
  goFirst: () => void
  goLast: () => void
  /** Navigate to the previous column in the 2D grid (no-op when not in grid mode) */
  goLeft: () => void
  /** Navigate to the next column in the 2D grid (no-op when not in grid mode) */
  goRight: () => void
  /** Navigate to the previous nested slide in the current column (no-op when not in grid mode) */
  goUp: () => void
  /** Navigate to the next nested slide in the current column (no-op when not in grid mode) */
  goDown: () => void
  downloadPDF: () => Promise<void>
  toggleDark: () => void
  toggleOverview: () => void
  toggleDrawing: () => void
  escapeOverview: () => void
  showGotoDialog: () => void
}

export interface ShortcutOptions {
  key: string | Ref<boolean>
  fn?: () => void
  autoRepeat?: boolean
  name?: string
}

export interface ShikiContext {
  /**
   * @deprecated Pass directly the theme name it's supported by Shiki.
   * For custom themes, load it manually via `JSON.parse(fs.readFileSync(path, 'utf-8'))` and pass the raw JSON object instead.
   */
  loadTheme: (path: string) => Promise<any>
}

export type ShikiSetupReturn
  = Partial<
    & Omit<CodeToHastOptionsCommon<BuiltinLanguage>, 'lang'>
    & CodeOptionsThemes<BuiltinTheme>
    & CodeOptionsMeta
    & {
      langs: (MaybeArray<LanguageRegistration> | BuiltinLanguage)[] | Record<string, LanguageInput>
    }
  >

export interface TransformersSetupReturn {
  pre: (MarkdownTransformer | false)[]
  /**
   * @deprecated It has the same effect as `pre`
   */
  preCodeblock: (MarkdownTransformer | false)[]
  /**
   * @deprecated It has the same effect as `pre`
   */
  postCodeblock: (MarkdownTransformer | false)[]
  /**
   * @deprecated It has the same effect as `pre`
   */
  post: (MarkdownTransformer | false)[]

  codeblocks: (CodeblockTransformer | false)[]

  /**
   * Markdown-it plugins applied to slide and speaker-note rendering.
   */
  markdown?: (MarkdownItPluginSetup | false)[]

  /**
   * Dynamic Node-side Shiki transformers resolved per codeblock render.
   */
  shiki?: (ShikiTransformersHook | false)[]
}

export interface TypstOptions extends TypstConfig {
  /**
   * Extra arguments passed to `NodeCompiler.create(args)`.
   */
  compilerArgs?: Record<string, unknown>
  /**
   * Output format for `$...$` and `$$...$$` math when `math: 'typst'` is enabled.
   * Defaults to `'mathml'` when the installed compiler supports Typst >=0.15 MathML,
   * falling back to `'svg'` otherwise.
   */
  mathFormat?: 'mathml' | 'svg'
}

// node side
export type ShikiSetup = (shiki: ShikiContext) => Awaitable<ShikiSetupReturn | void>
export type KatexSetup = () => Awaitable<Partial<KatexOptions> | void>
export type TypstSetup = () => Awaitable<Partial<TypstOptions> | void>
export type UnoSetup = () => Awaitable<Partial<UnoCssConfig> | void>
export type TransformersSetup = () => Awaitable<Partial<TransformersSetupReturn>>
export type PreparserSetup = (context: {
  filepath: string
  headmatter: Record<string, unknown>
  mode?: string
}) => Awaitable<SlidevPreparserExtension[]>
export type VitePluginsSetup = (options: ResolvedSlidevOptions, pluginOptions?: SlidevPluginOptions) => Awaitable<VitePluginOption>

// client side
export type MonacoSetup = (m: typeof monaco) => Awaitable<MonacoSetupReturn | void>
export type AppSetup = (context: AppContext) => Awaitable<void>
export type RootSetup = () => Awaitable<void>
export type RoutesSetup = (routes: RouteRecordRaw[]) => RouteRecordRaw[]
export type MermaidSetup = (mermaid: Mermaid) => Awaitable<Partial<MermaidConfig> | void>
export type MermaidRenderFn = (code: string, options: Record<string, any>) => Awaitable<string>
export type MermaidRendererSetup = () => Awaitable<MermaidRenderFn | void>
export type ShortcutsSetup = (nav: NavOperations, defaultShortcuts: ShortcutOptions[]) => Array<ShortcutOptions>
export type CodeRunnersSetup = (runners: CodeRunnerProviders) => Awaitable<CodeRunnerProviders | void>
export type ContextMenuSetup = (items: ComputedRef<ContextMenuItem[]>) => ComputedRef<ContextMenuItem[]>

function defineSetup<Fn>(fn: Fn) {
  return fn
}

export const defineShikiSetup = defineSetup<ShikiSetup>
export const defineUnoSetup = defineSetup<UnoSetup>
export const defineMonacoSetup = defineSetup<MonacoSetup>
export const defineAppSetup = defineSetup<AppSetup>
export const defineRootSetup = defineSetup<RootSetup>
export const defineRoutesSetup = defineSetup<RoutesSetup>
export const defineMermaidSetup = defineSetup<MermaidSetup>
export const defineMermaidRendererSetup = defineSetup<MermaidRendererSetup>
export const defineKatexSetup = defineSetup<KatexSetup>
export const defineTypstSetup = defineSetup<TypstSetup>
export const defineShortcutsSetup = defineSetup<ShortcutsSetup>
export const defineTransformersSetup = defineSetup<TransformersSetup>
export const definePreparserSetup = defineSetup<PreparserSetup>
export const defineVitePluginsSetup = defineSetup<VitePluginsSetup>
export const defineCodeRunnersSetup = defineSetup<CodeRunnersSetup>
export const defineContextMenuSetup = defineSetup<ContextMenuSetup>
