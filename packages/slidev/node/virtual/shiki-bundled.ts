import type { VirtualModuleTemplate } from './types'
import { bundledLanguagesInfo, bundledThemesInfo } from 'shiki'
import { resolveImportUrl } from '../resolver'

const DEFAULT_LANGS = [
  'markdown',
  'vue',
  'javascript',
  'typescript',
  'html',
  'css',
]
const DEFAULT_THEMES = ['vitesse-dark', 'vitesse-light']
const RE_MONACO_BLOCK_LANG = /^`{3,}([^`\s{]+)(?:[ \t][^{\n]*)?\{[^}\n]*\bmonaco(?:-run|-diff)?\b/gm

let langByName: Map<string, (typeof bundledLanguagesInfo)[number]> | undefined
let themeIds: Set<string> | undefined

function getShikiLookups() {
  if (!langByName || !themeIds) {
    langByName = new Map()
    for (const info of bundledLanguagesInfo) {
      langByName.set(info.id, info)
      for (const alias of info.aliases || [])
        langByName.set(alias, info)
    }
    themeIds = new Set(bundledThemesInfo.map(info => info.id))
  }
  return { langByName, themeIds }
}

/**
 * Generates a slimmed-down subset of Shiki's `bundledLanguages` and `bundledThemes`
 * containing only the languages and themes needed in the browser (for Monaco editor,
 * ShikiEditor, and code runners), avoiding bundling all ~240 Shiki grammars and ~65 themes.
 */
export const templateShikiBundled: VirtualModuleTemplate = {
  id: '/@slidev/shiki-bundled',
  async getContent({ data, utils }) {
    const { langByName, themeIds } = getShikiLookups()
    const requestedLangs = new Set<string>(utils.shikiLanguageNames ?? DEFAULT_LANGS)
    for (const slide of data.slides) {
      const raw = slide.source?.raw
      if (!raw)
        continue
      for (const match of raw.matchAll(RE_MONACO_BLOCK_LANG)) {
        if (match[1])
          requestedLangs.add(match[1])
      }
    }

    const matchedLangInfos = new Map<string, (typeof bundledLanguagesInfo)[number]>()
    for (const name of requestedLangs) {
      const info = langByName.get(name)
      if (info)
        matchedLangInfos.set(info.id, info)
    }

    const requestedThemes = new Set<string>(utils.shikiThemeNames ?? DEFAULT_THEMES)
    const matchedThemeIds: string[] = []
    for (const name of requestedThemes) {
      if (themeIds.has(name))
        matchedThemeIds.push(name)
    }

    const langInfos = [
      ...matchedLangInfos.values(),
    ]
    const [langUrls, themeUrls] = await Promise.all([
      Promise.all(langInfos.map(info => resolveImportUrl(`shiki/langs/${info.id}.mjs`))),
      Promise.all(matchedThemeIds.map(id => resolveImportUrl(`shiki/themes/${id}.mjs`))),
    ])

    const lines: string[] = []
    const langEntries: string[] = []
    langInfos.forEach((info, i) => {
      const varName = `_lang_${i}`
      lines.push(`const ${varName} = () => import(${JSON.stringify(langUrls[i])})`)
      const keys = [
        info.id,
        ...(info.aliases || []),
      ]
      for (const key of keys)
        langEntries.push(`  ${JSON.stringify(key)}: ${varName},`)
    })

    const themeEntries = matchedThemeIds.map(
      (id, i) => `  ${JSON.stringify(id)}: () => import(${JSON.stringify(themeUrls[i])}),`,
    )

    lines.push(
      'export const bundledLanguages = {',
      ...langEntries,
      '}',
      'export const bundledThemes = {',
      ...themeEntries,
      '}',
    )

    return lines.join('\n')
  },
}
