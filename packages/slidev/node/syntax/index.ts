import type { CodeblockTransformer, MarkdownItPluginSetup, ResolvedSlidevOptions, ShikiTransformersHook } from '@slidev/types'
import type MagicString from 'magic-string'
import type MarkdownExit from 'markdown-exit'
import { taskLists as MarkdownItTaskList } from '@hedgedoc/markdown-it-plugins'
// @ts-expect-error missing types
import MarkdownItFootnote from 'markdown-it-footnote'
import MarkdownItGitHubAlerts from 'markdown-it-github-alerts'
import { MarkdownItCodeblocks } from './codeblock'
import MarkdownItVDrag from './drag'
import MarkdownItEscapeInlineCode from './escape-code'
import MarkdownItFootnoteVClick from './footnote'
import MarkdownItLink from './link'
import MarkdownItStyleScoped from './scoped'
import MarkdownItShiki from './shiki'
import MarkdownItSlotSugar from './slot-sugar'
import MarkdownItSnippet from './snippet'

export async function useMarkdownItPlugins(
  md: MarkdownExit,
  options: ResolvedSlidevOptions,
  markdownTransformMap: Map<string, MagicString>,
  codeblockTransformers: (CodeblockTransformer | false)[],
  markdownPlugins: (MarkdownItPluginSetup | false)[] = [],
  shikiHooks: (ShikiTransformersHook | false)[] = [],
) {
  md.use(MarkdownItSnippet, options)
  md.use(await MarkdownItShiki(options, shikiHooks))
  md.use(MarkdownItCodeblocks, options, codeblockTransformers)

  md.use(MarkdownItLink)
  md.use(MarkdownItEscapeInlineCode)
  md.use(MarkdownItFootnote)
  md.use(MarkdownItFootnoteVClick)
  md.use(MarkdownItTaskList, { enabled: true, lineNumber: true, label: true })
  md.use(MarkdownItVDrag, markdownTransformMap)
  md.use(MarkdownItSlotSugar)
  for (const plugin of markdownPlugins) {
    if (plugin)
      await plugin(md, options, { target: 'slide' })
  }
  md.use(MarkdownItStyleScoped)
  md.use(MarkdownItGitHubAlerts as any)
}
