import type { OptionalDepRequest, OptionalDepsManager, ResolvedSlidevOptions, SlidevServerOptions } from '@slidev/types'
import type { IncomingMessage } from 'node:http'
import type { Plugin } from 'vite'
import { Buffer } from 'node:buffer'
import { getOptionalInstallCommand, installOptionalPackage } from '../resolver'
import { localAccessError } from '../vite/localAccess'

export const OPTIONAL_DEPS_ENDPOINT = '/__slidev/optional-deps'
export const OPTIONAL_DEPS_INSTALL_ENDPOINT = '/__slidev/optional-deps/install'
export const OPTIONAL_DEPS_WS_EVENT = 'slidev:optional-deps'

const MAX_BODY_BYTES = 4096

export interface CreateOptionalDepsManagerOptions {
  cwd?: string
  getCommand?: (pkgName: string) => Promise<string>
  install?: (pkgName: string) => Promise<void>
  onInstalled?: (pkgName: string) => void
}

export class OptionalDepForbiddenError extends Error {
  readonly statusCode = 403
  constructor(packageName: string) {
    super(`Package "${packageName}" is not in the server optional-dependency allowlist.`)
    this.name = 'OptionalDepForbiddenError'
  }
}

export function createOptionalDepsManager(
  options: CreateOptionalDepsManagerOptions = {},
): OptionalDepsManager {
  const items = new Map<string, OptionalDepRequest>()
  const inFlight = new Map<string, Promise<OptionalDepRequest>>()
  const listeners = new Set<(items: OptionalDepRequest[]) => void>()
  let onInstalled = options.onInstalled

  const getCommand = options.getCommand ?? (pkg => getOptionalInstallCommand(pkg, options.cwd))
  const runInstall = options.install ?? (pkg => installOptionalPackage(pkg, options.cwd))

  function snapshot(): OptionalDepRequest[] {
    return Array.from(items.values(), item => ({ ...item }))
  }

  function notify() {
    const current = snapshot()
    for (const listener of listeners)
      listener(current)
  }

  return {
    async register(packageName: string, purpose: string): Promise<OptionalDepRequest> {
      const existing = items.get(packageName)
      if (existing)
        return { ...existing }

      const command = await getCommand(packageName)
      const entry: OptionalDepRequest = {
        id: packageName,
        packageName,
        purpose,
        command,
        status: 'pending',
      }
      items.set(packageName, entry)
      notify()
      return { ...entry }
    },

    list: snapshot,

    has(packageName: string): boolean {
      return items.has(packageName)
    },

    async install(packageName: string): Promise<OptionalDepRequest> {
      const entry = items.get(packageName)
      if (!entry)
        throw new OptionalDepForbiddenError(packageName)

      if (entry.status === 'installed')
        return { ...entry }

      const existing = inFlight.get(packageName)
      if (existing)
        return existing

      entry.status = 'installing'
      entry.error = undefined
      notify()

      const task = (async () => {
        try {
          await runInstall(packageName)
          entry.status = 'installed'
          entry.error = undefined
          notify()
          onInstalled?.(packageName)
          return { ...entry }
        }
        catch (err) {
          entry.status = 'error'
          entry.error = err instanceof Error
            ? err.message
            : String(err)
          notify()
          throw err
        }
        finally {
          inFlight.delete(packageName)
        }
      })()

      inFlight.set(packageName, task)
      return task
    },

    onChange(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    setOnInstalled(handler) {
      onInstalled = handler
    },
  }
}

function stripBase(urlPath: string, base?: string): string {
  const clean = urlPath.split('?')[0].replace(/\/+$/, '') || '/'
  if (!base || base === '/')
    return clean
  const normalizedBase = `/${base.replace(/^\/+|\/+$/g, '')}`
  if (clean === normalizedBase)
    return '/'
  if (clean.startsWith(`${normalizedBase}/`))
    return clean.slice(normalizedBase.length)
  return clean
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8')
        resolve(raw
          ? JSON.parse(raw)
          : {})
      }
      catch {
        reject(new Error('Invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

export function createOptionalDepsPlugin(
  options: ResolvedSlidevOptions,
  serverOptions: SlidevServerOptions = {},
): Plugin | null {
  if (options.mode !== 'dev')
    return null

  const manager = options.utils.optionalDeps
  if (!manager)
    return null

  return {
    name: 'slidev:optional-deps',
    apply: 'serve',

    configureServer(server) {
      const unsubscribe = manager.onChange((items) => {
        server.environments.client.hot.send(OPTIONAL_DEPS_WS_EVENT, items)
      })

      manager.setOnInstalled(() => {
        if (serverOptions.onRestart)
          serverOptions.onRestart()
        else
          server.environments.client.hot.send({ type: 'full-reload' })
      })

      server.httpServer?.once('close', () => {
        unsubscribe()
        manager.setOnInstalled(undefined)
      })

      server.middlewares.use(async (req, res, next) => {
        const path = stripBase(req.url || '/', options.base)

        if (req.method === 'GET' && path === OPTIONAL_DEPS_ENDPOINT) {
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({
            items: manager.list(),
          }))
          return
        }

        if (req.method === 'POST' && path === OPTIONAL_DEPS_INSTALL_ENDPOINT) {
          const error = localAccessError(options, req)
          if (error) {
            res.statusCode = error
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({
              error: error === 415
                ? 'Expected application/json'
                : 'Installation denied',
            }))
            return
          }
          let body: unknown
          try {
            body = await readJsonBody(req)
          }
          catch (err) {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({
              error: err instanceof Error
                ? err.message
                : 'Invalid request body',
            }))
            return
          }

          const packageName = body && typeof body === 'object' && 'packageName' in body
            ? (body as { packageName: unknown }).packageName
            : undefined

          if (typeof packageName !== 'string' || !packageName) {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Missing "packageName" field' }))
            return
          }

          if (!manager.has(packageName)) {
            res.statusCode = 403
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: `Package "${packageName}" is not in the server allowlist.` }))
            return
          }

          try {
            const item = await manager.install(packageName)
            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ item }))
          }
          catch (err) {
            const item = manager.list().find(i => i.packageName === packageName)
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({
              error: err instanceof Error
                ? err.message
                : String(err),
              item,
            }))
          }
          return
        }

        next()
      })
    },
  }
}
