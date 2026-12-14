import type { Awaitable } from '@antfu/utils'
import type MagicString from 'magic-string-stack'
import type { ShikiTransformer } from 'shiki'
import type { ResolvedSlidevOptions } from './options'
import type { SlideInfo } from './types'
import type { SlidevPluginOptions } from './vite'

export type MarkdownItInstance = Parameters<NonNullable<NonNullable<SlidevPluginOptions['markdown']>['markdownSetup']>>[0]

export type MarkdownItPluginSetup = (
  md: MarkdownItInstance,
  options: ResolvedSlidevOptions,
  context: { target: 'slide' | 'note' },
) => Awaitable<void>

export type ShikiTransformersHook = (
  options: ResolvedSlidevOptions,
  meta: { raw?: string },
) => Awaitable<ShikiTransformer[] | undefined | void>

export interface MarkdownTransformContext {
  /**
   * The magic string instance for the current markdown content
   */
  s: MagicString

  /**
   * The slide info of the current slide
   */
  slide: SlideInfo

  /**
   * Resolved Slidev options
   */
  options: ResolvedSlidevOptions
}

export type MarkdownTransformer = (ctx: MarkdownTransformContext) => Awaitable<void>

export interface SnippetInfo {
  /**
   * Resolved absolute path to the imported snippet file
   */
  src: string

  /**
   * Path relative to `userRoot` (slash-normalized)
   */
  userRelativePath: string

  /**
   * Opt out of watching this snippet file for HMR reloads (e.g., when a
   * writable editor writes back to the same file).
   */
  disableWatch: () => void
}

export interface CodeblockTransformContext {
  /**
   * The language and meta info of the code block, i.e., the content after "```"
   */
  info: string

  /**
   * The content of the code block
   */
  code: string

  /**
   * Get the highlighted code HTML.
   */
  renderHighlighted: (override: { info?: string, code?: string }) => Awaitable<string>

  /**
   * The number of "`"
   */
  fence: number

  /**
   * The slide info of the current slide
   */
  slide: SlideInfo | null

  /**
   * Resolved Slidev options
   */
  options: ResolvedSlidevOptions

  /**
   * Metadata when this codeblock was expanded from a `<<<` snippet import
   */
  snippet?: SnippetInfo
}

export type CodeblockTransformer = (ctx: CodeblockTransformContext) => Awaitable<string | undefined | null>

function defineSetup<Fn>(fn: Fn) {
  return fn
}

export const defineMarkdownTransformer = defineSetup<MarkdownTransformer>
export const defineCodeblockTransformer = defineSetup<CodeblockTransformer>
