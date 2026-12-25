import { existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import process from 'node:process'
import * as readline from 'node:readline'
import { blue, bold, cyan, dim, underline, yellow } from 'ansis'
import { getPort } from 'get-port-please'
import path from 'pathe'
import sirv from 'sirv'
import { version } from '../../package.json'

const RE_SCRIPT_TAG = /<script\b[^>]*>/gi
const RE_SCRIPT_MODULE = /\btype=["']module["']/i
const RE_SRC_ATTR = /\bsrc=["']([^"']+)["']/i
const RE_LINK_HREF_ATTR = /<link\b[^>]+?\bhref=["']([^"']+)["']/gi
const RE_ASSETS_BASE = /^(\/(?!\/)(?:[^?#]+?\/)?)assets\//

export interface PreviewDeck {
  name: string
  aliases: string[]
}

export interface PreviewOptions {
  outDir: string
  decks?: PreviewDeck[]
  base?: string
  port?: number
  open?: boolean
  remote?: boolean
}

export interface PreviewServer {
  port: number
  host: string
  base: string
  outDir: string
  url: string
  close: () => Promise<void>
}

export function normalizeBase(base?: string): string {
  if (!base || base === '/' || base === './' || base === '.')
    return '/'
  let normalized = base
  if (!normalized.startsWith('/'))
    normalized = `/${normalized}`
  if (!normalized.endsWith('/'))
    normalized = `${normalized}/`
  return normalized
}

export function inferBaseFromHtml(html: string): string {
  for (const [tag] of html.matchAll(RE_SCRIPT_TAG)) {
    if (!RE_SCRIPT_MODULE.test(tag))
      continue
    const src = tag.match(RE_SRC_ATTR)?.[1]
    const matched = src?.match(RE_ASSETS_BASE)?.[1]
    if (matched)
      return matched
  }

  for (const [, href] of html.matchAll(RE_LINK_HREF_ATTR)) {
    const matched = href.match(RE_ASSETS_BASE)?.[1]
    if (matched)
      return matched
  }

  return '/'
}

function decodePathSegment(segment: string) {
  try {
    return decodeURIComponent(segment)
  }
  catch {
    return undefined
  }
}

function isDeckPage(req: http.IncomingMessage, route: string, aliases: Set<string>) {
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return false
  const accept = req.headers.accept
  if (accept && accept !== '*/*' && !accept.includes('text/html'))
    return false
  if (route.startsWith('/assets/'))
    return false
  if (!path.extname(route))
    return true
  const alias = decodePathSegment(route.replace(/^\/(presenter\/|export\/)?/, ''))
  return alias !== undefined && aliases.has(alias)
}

export async function createPreviewServer(options: PreviewOptions): Promise<PreviewServer> {
  const outDir = path.resolve(options.outDir)
  if (!existsSync(outDir) || !statSync(outDir).isDirectory()) {
    throw new Error(`Build output directory "${outDir}" does not exist. Run \`slidev build\` first.`)
  }

  const staticOptions = { etag: true, dev: true }
  const decks = new Map(options.decks?.map(({ name, aliases }) => [
    name,
    {
      encodedName: encodeURIComponent(name),
      serve: sirv(path.join(outDir, name), staticOptions),
      aliases: new Set(aliases),
    },
  ]))
  const indexHtmlPath = path.join(outDir, 'index.html')
  if (!decks.size && !existsSync(indexHtmlPath)) {
    throw new Error(`No "index.html" found in "${outDir}". Run \`slidev build\` first.`)
  }

  const base = decks.size || options.base !== undefined
    ? normalizeBase(options.base)
    : inferBaseFromHtml(await readFile(indexHtmlPath, 'utf-8'))

  const host = options.remote ? '0.0.0.0' : 'localhost'
  const preferredPort = options.port ?? 3030
  const port = preferredPort === 0
    ? 0
    : await getPort({
        port: preferredPort,
        random: false,
        portRange: [
          preferredPort,
          Math.min(preferredPort + 970, 65535),
        ],
        host,
      })

  const serve = sirv(outDir, { ...staticOptions, single: !decks.size })

  const baseNoTrailing = base === '/'
    ? ''
    : base.slice(0, -1)

  const server = http.createServer((req, res) => {
    const rawUrl = req.url || '/'
    const qIndex = rawUrl.indexOf('?')
    const pathname = qIndex === -1
      ? rawUrl
      : rawUrl.slice(0, qIndex)
    const search = qIndex === -1
      ? ''
      : rawUrl.slice(qIndex)

    if (pathname === baseNoTrailing) {
      res.writeHead(302, { Location: `${base}${search}` })
      res.end()
      return
    }

    if (pathname.startsWith(base)) {
      const [segment] = pathname.slice(base.length).split('/', 1)
      const name = decodePathSegment(segment)
      const deck = name && decks.get(name)
      if (!deck) {
        req.url = rawUrl.slice(baseNoTrailing.length)
        serve(req, res)
        return
      }

      const route = pathname.slice(base.length + segment.length) || '/'
      if (segment !== deck.encodedName && (req.method === 'GET' || req.method === 'HEAD')) {
        res.writeHead(302, { Location: `${base}${deck.encodedName}${route}${search}` })
        res.end()
        return
      }

      req.url = route + search
      deck.serve(req, res, () => {
        if (!isDeckPage(req, route, deck.aliases)) {
          res.writeHead(404).end()
          return
        }
        req.url = '/index.html'
        deck.serve(req, res)
      })
      return
    }

    res.statusCode = 404
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.end(`Not found. The server is configured with a public base URL of ${base} - did you mean to visit ${base} instead?\n`)
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.off('error', reject)
      resolve()
    })
  })

  const address = server.address()
  const resolvedPort = address && typeof address === 'object'
    ? address.port
    : port
  const url = `http://localhost:${resolvedPort}${base}`

  function close() {
    return new Promise<void>((resolve, reject) => {
      server.close(err => err
        ? reject(err)
        : resolve())
      server.closeAllConnections()
    })
  }

  return {
    port: resolvedPort,
    host,
    base,
    outDir,
    url,
    close,
  }
}

export async function startPreview(options: PreviewOptions): Promise<PreviewServer> {
  const previewServer = await createPreviewServer(options)

  printPreviewInfo(previewServer, options.remote)

  if (options.open)
    await openPreviewInBrowser(previewServer.url)

  bindPreviewShortcut(previewServer.url, previewServer.close)

  return previewServer
}

function printPreviewInfo(preview: PreviewServer, remote?: boolean) {
  const baseText = preview.base.slice(0, -1)
  const portAndBase = `${preview.port}${baseText}`
  const lines = [
    '',
    '',
    `  ${cyan('●') + blue('■') + yellow('▲')}`,
    `${bold('  Slidev')}  ${blue(`v${version}`)} ${dim('(preview)')}`,
    '',
    dim('  outDir      ') + dim(path.normalize(path.dirname(preview.outDir)) + path.sep) + path.basename(preview.outDir),
    '',
    `${dim('  local       ')}  > ${cyan(`http://localhost:${bold(portAndBase)}/`)}`,
  ]

  if (remote) {
    for (const interfaces of Object.values(os.networkInterfaces())) {
      for (const details of interfaces || []) {
        if (String(details.family).endsWith('4') && !details.internal && !details.address.includes('127.0.0.1'))
          lines.push(`${dim('  network     ')}  > ${blue(`http://${details.address}:${preview.port}${preview.base}`)}`)
      }
    }
  }
  else {
    lines.push(`${dim('  network     ')}  > ${dim('pass --remote to enable')}`)
  }

  lines.push(
    '',
    `${dim('  shortcuts   ')}  > ${underline('o')}${dim('pen | ')}${underline('q')}${dim('uit')}`,
  )

  process.stdout.write(`${lines.join('\n')}\n`)
}

async function openPreviewInBrowser(url: string) {
  try {
    const { default: openBrowser } = await import('open')
    await openBrowser(url)
  }
  catch {
    console.warn(yellow(`\n  Could not open the browser automatically. Please open ${url} in your browser.\n`))
  }
}

function bindPreviewShortcut(url: string, close: () => Promise<void>) {
  if (!process.stdin.isTTY)
    return
  process.stdin.resume()
  process.stdin.setEncoding('utf8')
  readline.emitKeypressEvents(process.stdin)
  process.stdin.setRawMode(true)

  const quit = () => {
    close().finally(() => process.exit())
  }

  const onKeyPress = (str: string, key: { ctrl?: boolean, name?: string }) => {
    if (key?.ctrl && key?.name === 'c') {
      quit()
    }
    else if (str === 'o') {
      openPreviewInBrowser(url)
    }
    else if (str === 'q') {
      quit()
    }
  }

  process.stdin.on('keypress', onKeyPress)
}
