import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import process from 'node:process'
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
const modeTails = new Map<RouterMode, Promise<void>>()
let lifecycleEpoch = 0

const base = '/deck/'
const STRIPPED_ENV_VARS = new Set(['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS'])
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
 * Returns a copy of `sourceEnv` without Electron/Node host flags so spawned
 * build tools execute under plain Node regardless of variable casing.
 */
export function createBuildEnv(sourceEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(sourceEnv)) {
    if (!STRIPPED_ENV_VARS.has(key.toUpperCase()))
      env[key] = value
  }
  return env
}

/**
 * Runs `pnpm` cross-platform without `shell: true` (preventing Windows
 * `EINVAL` on `.cmd` shims under Node's CVE-2024-27980 fix and `DEP0190`).
 */
export async function runPnpm(args: string[], options: RunPnpmOptions = {}) {
  const {
    cwd = join(import.meta.dirname, '..'),
    env = createBuildEnv(),
    stdio = 'inherit',
  } = options

  // `tinyexec` merges `process.env` back unless `inheritEnv` is false, and
  // prepends `dirname(process.execPath)` to `PATH` unless `nodePath` is false.
  return await x('pnpm', args, {
    inheritEnv: false,
    nodePath: false,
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

  const startEpoch = lifecycleEpoch
  const prevTail = modeTails.get(routerMode)
  let tail!: Promise<void>

  const startup = Promise.resolve().then(async () => {
    try {
      // Serialize per router mode so an obsolete startup finishes building and
      // cleaning up before a subsequent startup builds into `dist-${routerMode}`.
      if (prevTail)
        await prevTail

      if (lifecycleEpoch !== startEpoch)
        throw new Error('Base path server was stopped during startup')

      const existingAfterWait = servers.get(routerMode)
      if (existingAfterWait)
        return existingAfterWait.baseUrl

      const outDir = `dist-${routerMode}`
      const fixtureRoot = options.fixtureRoot ?? join(import.meta.dirname, 'fixtures/basic')
      const root = join(fixtureRoot, outDir)

      if (options.buildFixture) {
        await options.buildFixture(routerMode, outDir)
      }
      else {
        await runPnpm([
          '--filter',
          './cypress/fixtures/basic',
          'build',
          '--base',
          base,
          '--router-mode',
          routerMode,
          '--out',
          outDir,
        ])
      }

      if (lifecycleEpoch !== startEpoch)
        throw new Error('Base path server was stopped during startup')

      const server = createStaticServer(root)
      await new Promise<void>((resolve, reject) => {
        function onError(error: Error) {
          server.off('listening', onListening)
          reject(error)
        }
        function onListening() {
          server.off('error', onError)
          resolve()
        }
        server.once('error', onError)
        server.once('listening', onListening)
        server.listen(0, '127.0.0.1')
      })

      if (lifecycleEpoch !== startEpoch) {
        await closeServer(server)
        throw new Error('Base path server was stopped during startup')
      }

      const { port } = server.address() as AddressInfo
      const baseUrl = `http://127.0.0.1:${port}${base}`
      servers.set(routerMode, { server, baseUrl })
      return baseUrl
    }
    finally {
      if (pendingStarts.get(routerMode)?.promise === startup)
        pendingStarts.delete(routerMode)
      if (modeTails.get(routerMode) === tail)
        modeTails.delete(routerMode)
    }
  })

  tail = startup.then(
    () => {},
    () => {},
  )
  modeTails.set(routerMode, tail)
  pendingStarts.set(routerMode, { epoch: startEpoch, promise: startup })
  return startup
}

export async function stopBasePathServer() {
  lifecycleEpoch++
  pendingStarts.clear()

  const activeServers = Array.from(servers.values())
  servers.clear()

  const inFlightTails = Array.from(modeTails.values())

  await Promise.all([
    ...activeServers.map(({ server }) => closeServer(server)),
    ...inFlightTails,
  ])
  return null
}
