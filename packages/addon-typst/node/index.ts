import type { ResolvedSlidevOptions, TypstOptions, TypstSetup } from '@slidev/types'
import type { Plugin } from 'vite'
import type { TypstCompilerLike } from './typst'
import { NodeCompiler } from '@myriaddreamin/typst-ts-node-compiler'
import { defineCodeblockTransformer, defineTransformersSetup, defineVitePluginsSetup } from '@slidev/types'
import MarkdownItTypstMath, {
  detectMathMLSupport,
  renderTypstCodeblock,
  renderTypstMath,
  resolveTypstMathCss,
  TYPST_MATHML_ELEMENTS,
} from './typst'

const RE_TYPST_INFO = /^typst(?:\s+\{[^\n]*\})?\s*$/
const VIRTUAL_TYPST_STYLES_ID = 'virtual:slidev-typst-styles'
const RESOLVED_TYPST_STYLES_ID = `\0${VIRTUAL_TYPST_STYLES_ID}.css`

const typstOptionsCache = new WeakMap<string[], Promise<TypstOptions>>()
const compilerCache = new Map<string, TypstCompilerLike>()

function getTypstCompiler(compilerArgs?: Record<string, unknown>): TypstCompilerLike {
  const key = compilerArgs
    ? JSON.stringify(compilerArgs)
    : ''
  let compiler = compilerCache.get(key)
  if (!compiler) {
    compiler = (compilerArgs
      ? NodeCompiler.create(compilerArgs as any)
      : NodeCompiler.create()) as unknown as TypstCompilerLike
    compilerCache.set(key, compiler)
  }
  return compiler
}

export async function setupTypst(options: ResolvedSlidevOptions): Promise<TypstOptions> {
  const roots = options.setupRoots ?? options.roots
  let cached = typstOptionsCache.get(roots)
  if (!cached) {
    cached = (options.utils?.loadSetups?.<TypstSetup>('typst', []) ?? Promise.resolve([]))
      .then((loaded) => {
        const merged: TypstOptions = {}
        for (const item of loaded) {
          if (!item)
            continue
          if (item.prelude !== undefined) {
            merged.prelude = merged.prelude
              ? `${merged.prelude}\n${item.prelude}`
              : item.prelude
          }
          if (item.inputs) {
            merged.inputs = {
              ...merged.inputs,
              ...item.inputs,
            }
          }
          if (item.compilerArgs) {
            merged.compilerArgs = {
              ...merged.compilerArgs,
              ...item.compilerArgs,
            }
          }
          if (item.mathFormat !== undefined)
            merged.mathFormat = item.mathFormat
        }
        return merged
      })
    typstOptionsCache.set(roots, cached)
  }

  const fromSetup = await cached
  const rawHeadmatter = options.data.config.typst
  const fromHeadmatter = rawHeadmatter && typeof rawHeadmatter === 'object'
    ? rawHeadmatter
    : {}
  const preludeParts = [fromSetup.prelude, fromHeadmatter.prelude].filter(Boolean)

  return {
    ...fromSetup,
    prelude: preludeParts.length
      ? preludeParts.join('\n')
      : undefined,
    inputs: fromSetup.inputs || fromHeadmatter.inputs
      ? {
          ...fromSetup.inputs,
          ...fromHeadmatter.inputs,
        }
      : undefined,
  }
}

export const typstCodeblockTransformer = defineCodeblockTransformer(async ({ info, code, options }) => {
  if (options.data.config.typst === false || !RE_TYPST_INFO.test(info))
    return
  const typstOptions = await setupTypst(options)
  const compiler = getTypstCompiler(typstOptions.compilerArgs)
  return renderTypstCodeblock(compiler, code, typstOptions)
})

export const setupTransformers = defineTransformersSetup(() => ({
  codeblocks: [typstCodeblockTransformer],
  markdown: [
    async (md, options) => {
      if (options.data.config.math !== 'typst')
        return
      const typstOptions = await setupTypst(options)
      const compiler = getTypstCompiler(typstOptions.compilerArgs)
      md.use(MarkdownItTypstMath, compiler, typstOptions)
    },
  ],
}))

function createTypstStylesPlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:addon-typst-styles',
    resolveId(id) {
      if (id === VIRTUAL_TYPST_STYLES_ID)
        return RESOLVED_TYPST_STYLES_ID
    },
    async load(id) {
      if (id !== RESOLVED_TYPST_STYLES_ID)
        return
      if (options.data.config.math !== 'typst')
        return ''
      const typstOptions = await setupTypst(options)
      if (typstOptions.mathFormat === 'svg')
        return ''
      const compiler = getTypstCompiler(typstOptions.compilerArgs)
      return resolveTypstMathCss(compiler, options.data.config.fonts.math)
    },
  }
}

export const setupVitePlugins = defineVitePluginsSetup((options) => {
  for (const tag of TYPST_MATHML_ELEMENTS)
    options.utils?.vueCustomElements?.add(tag)
  return [
    createTypstStylesPlugin(options),
  ]
})

export {
  detectMathMLSupport,
  MarkdownItTypstMath,
  renderTypstCodeblock,
  renderTypstMath,
  resolveTypstMathCss,
  TYPST_MATHML_ELEMENTS,
}
export type { TypstCompilerLike }
