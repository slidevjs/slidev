import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import { Buffer } from 'node:buffer'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import { extname, join, relative, resolve } from 'pathe'

const RE_WORKER_QUERY = /[?&]worker(?:&|$)/
const RE_INLINE_QUERY = /[?&]inline(?:&|$)/
const RE_CLOSING_SCRIPT = /<\/script/gi
const RE_CLOSING_STYLE = /<\/style/gi
const RE_STYLESHEET_REL = /\brel=["']stylesheet["']/i
const RE_REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/g

const MIME_TYPES: Record<string, string> = {
  '.avif': 'image/avif',
  '.eot': 'application/vnd.ms-fontobject',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.ogg': 'audio/ogg',
  '.ogv': 'video/ogg',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.wav': 'audio/wav',
  '.webm': 'video/webm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

function escapeRegExp(value: string) {
  return value.replace(RE_REGEXP_SPECIAL, '\\$&')
}

function toDataUri(bytes: Uint8Array, filePath: string): string | undefined {
  const mime = MIME_TYPES[extname(filePath).toLowerCase()]
  if (!mime)
    return undefined
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
}

async function collectPublicFiles(options: ResolvedSlidevOptions): Promise<Map<string, string>> {
  const roots = [
    {
      prefix: '',
      dir: resolve(options.userRoot, 'public'),
    },
    ...[
      ...options.addonRoots,
      ...options.themeRoots,
    ]
      .reverse()
      .map(root => ({
        prefix: 'theme/',
        dir: resolve(root, 'public'),
      })),
  ]
  const files = new Map<string, string>()
  for (const { prefix, dir } of roots) {
    if (!existsSync(dir))
      continue
    const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isFile())
        continue
      const fullPath = join(entry.parentPath, entry.name)
      const rel = `${prefix}${relative(dir, fullPath)}`
      if (!files.has(rel) && MIME_TYPES[extname(rel).toLowerCase()])
        files.set(rel, fullPath)
    }
  }
  return files
}

function replaceAssetReferences(source: string, rel: string, dataUri: string, optionalPrefix = false) {
  const escaped = escapeRegExp(rel)
  const prefix = optionalPrefix
    ? '(?:\\.\\.?/|/)?'
    : '(?:\\.\\.?/|/)'
  const quoted = new RegExp(`(['"\`])${prefix}${escaped}(?:\\?[^'"\`]*)?(#[^'"\`]*)?\\1`, 'g')
  const unquotedCssUrl = new RegExp(`url\\(\\s*${prefix}${escaped}(?:\\?[^)\\s]*)?(#[^)\\s]*)?\\s*\\)`, 'g')
  return source
    .replace(quoted, (_, quote: string, hash = '') => `${quote}${dataUri}${hash}${quote}`)
    .replace(unquotedCssUrl, (_, hash = '') => `url("${dataUri}${hash}")`)
}

export function createSingleFilePlugin(options: ResolvedSlidevOptions): Plugin {
  return {
    name: 'slidev:singlefile',
    enforce: 'post',
    config() {
      return {
        build: {
          assetsInlineLimit: () => true,
          cssCodeSplit: false,
          sourcemap: false,
          modulePreload: false,
          copyPublicDir: false,
        },
      }
    },
    resolveId: {
      order: 'pre',
      filter: {
        id: {
          include: RE_WORKER_QUERY,
          exclude: RE_INLINE_QUERY,
        },
      },
      async handler(id, importer, resolveOptions) {
        if (!RE_WORKER_QUERY.test(id) || RE_INLINE_QUERY.test(id))
          return null
        return this.resolve(`${id}&inline`, importer, { ...resolveOptions, skipSelf: true })
      },
    },
    outputOptions(output) {
      const { chunkFileNames: _, ...rest } = output
      return {
        ...rest,
        codeSplitting: false,
      }
    },
    generateBundle: {
      order: 'post',
      async handler(_output, bundle) {
        const htmlEntry = Object.values(bundle).find(
          item => item.type === 'asset' && item.fileName.endsWith('.html'),
        )
        if (!htmlEntry || htmlEntry.type !== 'asset')
          return

        let html = String(htmlEntry.source)
        const inlinedAssets = new Map<string, string>()

        for (const [fileName, item] of Object.entries(bundle)) {
          if (item === htmlEntry)
            continue

          if (item.type === 'chunk') {
            const scriptRe = new RegExp(
              `<script\\b[^>]*\\bsrc=["'](?:\\.?/)?${escapeRegExp(fileName)}["'][^>]*>\\s*</script>`,
              'gi',
            )
            let inlined = false
            html = html.replace(scriptRe, () => {
              inlined = true
              return `<script type="module">\n${item.code.replace(RE_CLOSING_SCRIPT, '<\\/script')}\n</script>`
            })
            if (!inlined)
              throw new Error(`[slidev] Standalone HTML export contains an uninlined JS chunk: ${fileName}`)
            delete bundle[fileName]
          }
          else if (item.type === 'asset' && fileName.endsWith('.css')) {
            const css = typeof item.source === 'string'
              ? item.source
              : Buffer.from(item.source).toString('utf8')
            const linkRe = new RegExp(
              `<link\\b[^>]*\\bhref=["'](?:\\.?/)?${escapeRegExp(fileName)}["'][^>]*\\/?>`,
              'gi',
            )
            html = html.replace(linkRe, match => (RE_STYLESHEET_REL.test(match)
              ? `<style>\n${css.replace(RE_CLOSING_STYLE, '<\\/style')}\n</style>`
              : match))
            delete bundle[fileName]
          }
          else if (item.type === 'asset') {
            const bytes = typeof item.source === 'string'
              ? Buffer.from(item.source)
              : item.source
            const dataUri = toDataUri(bytes, fileName)
            if (dataUri)
              inlinedAssets.set(fileName, dataUri)
            delete bundle[fileName]
          }
        }

        for (const [rel, dataUri] of inlinedAssets) {
          if (html.includes(rel))
            html = replaceAssetReferences(html, rel, dataUri, true)
        }

        const publicFiles = await collectPublicFiles(options)
        for (const [rel, fullPath] of publicFiles) {
          if (!html.includes(`/${rel}`))
            continue
          const dataUri = toDataUri(await fs.readFile(fullPath), rel)
          if (dataUri)
            html = replaceAssetReferences(html, rel, dataUri)
        }

        htmlEntry.source = html
      },
    },
  }
}
