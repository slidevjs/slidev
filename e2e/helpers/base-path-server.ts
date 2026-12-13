import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { x } from 'tinyexec'

export type RouterMode = 'history' | 'hash'

export interface RunPnpmOptions {
  cwd?: string
  env?: NodeJS.ProcessEnv
  stdio?: 'inherit' | 'pipe'
}

export interface StartBasePathServerOptions {
  fixtureRoot?: string
  buildFixture?: (routerMode: RouterMode, outDir: string) => Promise<void>
}

interface PendingStart {
  epoch: number
  promise: Promise<string>
}

const servers = new Map<RouterMode, { server: Server, baseUrl: string }>()
const pendingStarts = new Map<RouterMode, PendingStart>()
let lifecycleEpoch = 0

const repoRoot = join(import.meta.dirname, '../..')
const base = '/deck/'
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.ttf', 'font/ttf'],
  ['.json', 'application/json'],
])

async function fileExists(file: string) {
  try {
    const info = await stat(file)
    return info.isFile()
  }
  catch {
    return false
  }
}

/**
 * Runs `pnpm` cross-platform via `tinyexec` without `shell: true` (avoiding
 * Windows `execFileSync('pnpm.cmd', ...)` `EINVAL` after CVE-2024-27980).
 */
export async function runPnpm(args: string[], options: RunPnpmOptions = {}) {
  const {
    cwd = repoRoot,
    env,
    stdio = 'inherit',
  } = options

  return await x('pnpm', args, {
    inheritEnv: env === undefined,
    throwOnError: true,
    nodeOptions: {
      cwd,
      env,
      stdio,
    },
  })
}

async function closeServer(server: Server) {
  server.closeIdleConnections?.()
  await new Promise<void>((resolve, reject) => {
    server.close(error => (error
      ? reject(error)
      : resolve()))
  })
}

function createStaticServer(root: string) {
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')

    if (!url.pathname.startsWith(base)) {
      res.writeHead(404).end('Not found')
      return
    }

    const rel = decodeURIComponent(url.pathname.slice(base.length)) || 'index.html'
    let file = normalize(join(root, rel))
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403).end('Forbidden')
      return
    }

    if (!await fileExists(file))
      file = join(root, 'index.html')

    res.writeHead(200, { 'content-type': contentTypes.get(extname(file)) ?? 'application/octet-stream' })
    createReadStream(file).pipe(res)
  })
}

/**
 * Builds the basic fixture with a non-root `--base` in the given router mode and
 * serves the static output (with SPA fallback) on an ephemeral port.
 *
 * Returns the served base URL, e.g. `http://127.0.0.1:52341/deck/`.
 */
export async function startBasePathServer(
  routerMode: RouterMode = 'history',
  options: StartBasePathServerOptions = {},
): Promise<string> {
  const existing = servers.get(routerMode)
  if (existing)
    return existing.baseUrl

  const pending = pendingStarts.get(routerMode)
  if (pending && pending.epoch === lifecycleEpoch)
    return pending.promise

  const epoch = lifecycleEpoch
  const prior = pending?.promise
  const promise = (async () => {
    if (prior)
      await prior.catch(() => {})

    if (epoch !== lifecycleEpoch)
      throw new Error('Base path server was stopped during startup')

    const fixtureRoot = options.fixtureRoot ?? join(import.meta.dirname, '../fixtures/basic')
    const outDir = `dist-${routerMode}`
    const root = join(fixtureRoot, outDir)

    if (options.buildFixture) {
      await options.buildFixture(routerMode, outDir)
    }
    else {
      await runPnpm([
        '--filter',
        './e2e/fixtures/basic',
        'build',
        '--base',
        base,
        '--router-mode',
        routerMode,
        '--out',
        outDir,
      ])
    }

    if (epoch !== lifecycleEpoch)
      throw new Error('Base path server was stopped during startup')

    const server = createStaticServer(root)
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', resolve)
      })

      if (epoch !== lifecycleEpoch)
        throw new Error('Base path server was stopped during startup')

      const { port } = server.address() as AddressInfo
      const baseUrl = `http://127.0.0.1:${port}${base}`
      servers.set(routerMode, { server, baseUrl })
      return baseUrl
    }
    catch (error) {
      if (server.listening)
        await closeServer(server).catch(() => {})
      throw error
    }
  })()

  const entry: PendingStart = { epoch, promise }
  pendingStarts.set(routerMode, entry)
  try {
    return await promise
  }
  finally {
    if (pendingStarts.get(routerMode) === entry)
      pendingStarts.delete(routerMode)
  }
}

export async function stopBasePathServer() {
  lifecycleEpoch++
  const inFlight = Array.from(pendingStarts.values(), ({ promise }) => promise)
  if (inFlight.length > 0)
    await Promise.allSettled(inFlight)

  const active = Array.from(servers.values())
  servers.clear()
  await Promise.all(active.map(({ server }) => closeServer(server)))
}
