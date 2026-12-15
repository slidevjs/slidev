import type { ResolvedSlidevOptions } from '@slidev/types'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Buffer } from 'node:buffer'
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import * as resolver from '../resolver'
import { ensureOptionalDependency, promptForOptionalInstallation } from '../resolver'
import { createConfigPlugin } from '../vite/extendConfig'
import { createInspectPlugin } from '../vite/inspect'
import { createMcpPlugin, MCP_ENDPOINT } from '../vite/mcp'
import {
  createOptionalDepsManager,
  createOptionalDepsPlugin,
  OPTIONAL_DEPS_ENDPOINT,
  OPTIONAL_DEPS_INSTALL_ENDPOINT,
  OPTIONAL_DEPS_WS_EVENT,
  OptionalDepForbiddenError,
} from './optionalDeps'

function createMockReq(method: string, url: string, body?: string) {
  const req = new EventEmitter() as IncomingMessage
  req.method = method
  req.url = url
  req.destroy = vi.fn(() => req) as any
  if (body !== undefined) {
    queueMicrotask(() => {
      req.emit('data', Buffer.from(body, 'utf-8'))
      req.emit('end')
    })
  }
  return req
}

function createMockRes() {
  const headers: Record<string, string> = {}
  let payload = ''
  const res = {
    statusCode: 0,
    setHeader(key: string, value: string) {
      headers[key.toLowerCase()] = value
    },
    end(chunk?: string) {
      if (chunk)
        payload += chunk
    },
  } as unknown as ServerResponse
  return {
    res,
    get status() {
      return res.statusCode
    },
    get json() {
      return JSON.parse(payload)
    },
  }
}

describe('createOptionalDepsManager', () => {
  it('registers allowlisted packages, deduplicates, and transitions pending -> installing -> installed', async () => {
    const snapshots: string[][] = []
    const installed: string[] = []
    let finishInstall!: () => void

    const manager = createOptionalDepsManager({
      getCommand: async pkg => `pnpm add -D ${pkg}`,
      install: () => new Promise<void>((resolve) => {
        finishInstall = resolve
      }),
      onInstalled: pkg => installed.push(pkg),
    })

    manager.onChange(items => snapshots.push(items.map(i => `${i.packageName}:${i.status}`)))

    const req1 = await manager.register('vite-plugin-pwa', 'The "pwa" option')
    const req2 = await manager.register('vite-plugin-pwa', 'The "pwa" option')
    expect(req1).toEqual({
      id: 'vite-plugin-pwa',
      packageName: 'vite-plugin-pwa',
      purpose: 'The "pwa" option',
      command: 'pnpm add -D vite-plugin-pwa',
      status: 'pending',
    })
    expect(req2).toEqual(req1)
    expect(manager.list()).toHaveLength(1)

    // Concurrent calls serialize to a single install invocation
    const p1 = manager.install('vite-plugin-pwa')
    const p2 = manager.install('vite-plugin-pwa')
    expect(manager.list()[0].status).toBe('installing')

    finishInstall()
    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1.status).toBe('installed')
    expect(r2.status).toBe('installed')
    expect(installed).toEqual(['vite-plugin-pwa'])
    expect(snapshots).toEqual([
      ['vite-plugin-pwa:pending'],
      ['vite-plugin-pwa:installing'],
      ['vite-plugin-pwa:installed'],
    ])
  })

  it('rejects arbitrary non-allowlisted package names', async () => {
    const install = vi.fn()
    const manager = createOptionalDepsManager({
      getCommand: async pkg => `npm i -D ${pkg}`,
      install,
    })

    await expect(manager.install('arbitrary-untrusted-pkg')).rejects.toBeInstanceOf(OptionalDepForbiddenError)
    expect(install).not.toHaveBeenCalled()
  })

  it('records error status when installation fails and allows retrying', async () => {
    const install = vi.fn()
      .mockRejectedValueOnce(new Error('network offline'))
      .mockResolvedValueOnce(undefined)

    const manager = createOptionalDepsManager({
      getCommand: async pkg => `npm i -D ${pkg}`,
      install,
    })
    await manager.register('vite-plugin-pwa', 'The "pwa" option')

    await expect(manager.install('vite-plugin-pwa')).rejects.toThrow('network offline')
    expect(manager.list()[0]).toMatchObject({
      status: 'error',
      error: 'network offline',
    })

    const retried = await manager.install('vite-plugin-pwa')
    expect(retried.status).toBe('installed')
    expect(retried.error).toBeUndefined()
  })
})

describe('createOptionalDepsPlugin', () => {
  it('returns null outside dev mode', () => {
    const manager = createOptionalDepsManager()
    const plugin = createOptionalDepsPlugin({
      mode: 'build',
      utils: { optionalDeps: manager },
    } as unknown as ResolvedSlidevOptions)
    expect(plugin).toBeNull()
  })

  it('serves GET list, enforces 403 allowlist on POST install, and restarts on success', async () => {
    const install = vi.fn(async () => {})
    const onRestart = vi.fn()
    const hotSend = vi.fn()
    const manager = createOptionalDepsManager({
      getCommand: async pkg => `pnpm add -D ${pkg}`,
      install,
    })
    await manager.register('vite-plugin-pwa', 'The "pwa" option')

    const plugin = createOptionalDepsPlugin(
      {
        mode: 'dev',
        base: '/',
        utils: { optionalDeps: manager },
      } as unknown as ResolvedSlidevOptions,
      { onRestart },
    )!
    expect(plugin).not.toBeNull()

    let middleware!: (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>
    const configureServer = plugin.configureServer as (server: any) => void
    configureServer({
      environments: {
        client: {
          hot: { send: hotSend },
        },
      },
      middlewares: {
        use: (fn: typeof middleware) => {
          middleware = fn
        },
      },
    })

    // GET /__slidev/optional-deps
    const getRes = createMockRes()
    await middleware(createMockReq('GET', OPTIONAL_DEPS_ENDPOINT), getRes.res, vi.fn())
    expect(getRes.status).toBe(200)
    expect(getRes.json.items).toHaveLength(1)
    expect(getRes.json.items[0].packageName).toBe('vite-plugin-pwa')

    // POST malformed JSON -> 400
    const badRes = createMockRes()
    await middleware(createMockReq('POST', OPTIONAL_DEPS_INSTALL_ENDPOINT, '{bad'), badRes.res, vi.fn())
    expect(badRes.status).toBe(400)

    // POST unknown package -> 403 (strict allowlist)
    const forbiddenRes = createMockRes()
    await middleware(
      createMockReq('POST', OPTIONAL_DEPS_INSTALL_ENDPOINT, JSON.stringify({ packageName: 'left-pad' })),
      forbiddenRes.res,
      vi.fn(),
    )
    expect(forbiddenRes.status).toBe(403)
    expect(install).not.toHaveBeenCalled()

    // POST allowlisted package -> 200 + WS broadcast + restart
    const okRes = createMockRes()
    await middleware(
      createMockReq('POST', OPTIONAL_DEPS_INSTALL_ENDPOINT, JSON.stringify({ packageName: 'vite-plugin-pwa' })),
      okRes.res,
      vi.fn(),
    )
    expect(okRes.status).toBe(200)
    expect(okRes.json.item.status).toBe('installed')
    expect(install).toHaveBeenCalledWith('vite-plugin-pwa')
    expect(onRestart).toHaveBeenCalledTimes(1)
    expect(hotSend).toHaveBeenCalledWith(OPTIONAL_DEPS_WS_EVENT, expect.any(Array))
  })
})

describe('promptForOptionalInstallation (CLI)', () => {
  it('prints actionable install command and exits when stdin is not a TTY', async () => {
    const errors: string[] = []
    const exit = vi.fn()
    const install = vi.fn()

    await promptForOptionalInstallation('vite-plugin-pwa', 'The "pwa" option', {
      isTTY: false,
      logError: msg => errors.push(msg),
      exit,
      install,
    })

    expect(exit).toHaveBeenCalledWith(1)
    expect(install).not.toHaveBeenCalled()
    expect(errors[0]).toContain('The "pwa" option requires the "vite-plugin-pwa" package')
    expect(errors[0]).toContain('vite-plugin-pwa')
  })

  it('installs package when user confirms in interactive TTY', async () => {
    const exit = vi.fn()
    const install = vi.fn(async () => {})

    await promptForOptionalInstallation('vite-plugin-pwa', 'The "pwa" option', {
      isTTY: true,
      prompt: async () => true,
      exit,
      install,
    })

    expect(exit).not.toHaveBeenCalled()
    expect(install).toHaveBeenCalledWith('vite-plugin-pwa')
  })

  it('exits without installing when user declines in interactive TTY', async () => {
    const exit = vi.fn()
    const install = vi.fn(async () => {})

    await promptForOptionalInstallation('vite-plugin-pwa', 'The "pwa" option', {
      isTTY: true,
      prompt: async () => false,
      exit,
      install,
    })

    expect(exit).toHaveBeenCalledWith(1)
    expect(install).not.toHaveBeenCalled()
  })

  it('supports prompting for multiple missing packages at once', async () => {
    const errors: string[] = []
    const exit = vi.fn()

    await promptForOptionalInstallation(['@modelcontextprotocol/server', 'zod'], 'Slidev MCP server', {
      isTTY: false,
      logError: msg => errors.push(msg),
      exit,
    })

    expect(exit).toHaveBeenCalledWith(1)
    expect(errors[0]).toContain('Slidev MCP server requires the "@modelcontextprotocol/server, zod" packages')
    expect(errors[0]).toContain('@modelcontextprotocol/server zod')
  })

  it('ensureOptionalDependency prompts when package is missing and throws if still unresolved', async () => {
    const errors: string[] = []
    const exit = vi.fn()

    await expect(
      ensureOptionalDependency('@slidev/nonexistent-export-test-pkg', 'Slidev export', {
        isTTY: false,
        logError: msg => errors.push(msg),
        exit,
      }),
    ).rejects.toThrow('Failed to resolve "@slidev/nonexistent-export-test-pkg"')

    expect(exit).toHaveBeenCalledWith(1)
    expect(errors[0]).toContain('Slidev export requires the "@slidev/nonexistent-export-test-pkg" package')
  })
})

describe('optional feature plugins', () => {
  it('createInspectPlugin requests vite-plugin-inspect in dev when missing and retries after install', async () => {
    const requestOptionalDependency = vi.fn(async () => false)
    const missingPlugin = await createInspectPlugin(
      {
        inspect: true,
        utils: {
          importOptionalDependency: async () => undefined,
          requestOptionalDependency,
        },
      } as any,
      {},
    )
    expect(missingPlugin).toBeUndefined()
    expect(requestOptionalDependency).toHaveBeenCalledWith('vite-plugin-inspect', 'The "--inspect" option')

    let installed = false
    const fakePlugin = { name: 'vite-plugin-inspect' }
    const installedPlugin = await createInspectPlugin(
      {
        inspect: true,
        utils: {
          importOptionalDependency: async () => installed
            ? {
                default: () => fakePlugin,
              }
            : undefined,
          requestOptionalDependency: async () => {
            installed = true
            return true
          },
        },
      } as any,
      {},
    )
    expect(installedPlugin).toBe(fakePlugin)
  })

  it('createMcpPlugin registers missing MCP packages and responds with 503 JSON-RPC error', async () => {
    const requestOptionalDependency = vi.fn(async () => false)
    const plugin = createMcpPlugin({
      mode: 'dev',
      entry: '/fake/slides.md',
      userRoot: '/fake',
      userProjectRoot: '/fake',
      data: { config: {} },
      utils: {
        importOptionalDependency: async () => undefined,
        requestOptionalDependency,
      },
    } as any)

    const middlewares: any[] = []
    ;(plugin.configureServer as any)({
      middlewares: {
        use: (fn: any) => middlewares.push(fn),
      },
      resolvedUrls: {
        local: ['http://localhost:3030/'],
      },
    })

    const res: any = {
      statusCode: 0,
      headers: {} as Record<string, string>,
      body: '',
      headersSent: false,
      setHeader(k: string, v: string) {
        this.headers[k] = v
      },
      end(chunk: string) {
        this.body = chunk
      },
    }
    await middlewares[0]({ url: MCP_ENDPOINT }, res, vi.fn())

    expect(requestOptionalDependency).toHaveBeenCalledWith('@modelcontextprotocol/node', 'Slidev MCP server')
    expect(requestOptionalDependency).toHaveBeenCalledWith('@modelcontextprotocol/server', 'Slidev MCP server')
    expect(requestOptionalDependency).toHaveBeenCalledWith('zod', 'Slidev MCP server')
    expect(res.statusCode).toBe(503)
    const payload = JSON.parse(res.body)
    expect(payload.error.message).toContain('@modelcontextprotocol/node')
    expect(payload.error.message).toContain('zod')
  })

  it('createConfigPlugin stubs missing pptxgenjs and requests install only in dev mode', async () => {
    const spy = vi.spyOn(resolver, 'findOptionalPkgRoot').mockResolvedValue(undefined)
    try {
      const makePlugin = (mode: 'dev' | 'build', requestOptionalDependency: any) => createConfigPlugin({
        mode,
        userRoot: '/nonexistent-slidev-root',
        userProjectRoot: '/nonexistent-slidev-root',
        userWorkspaceRoot: '/nonexistent-slidev-root',
        clientRoot: '/nonexistent-slidev-client',
        cliRoot: '/nonexistent-slidev-cli',
        roots: ['/nonexistent-slidev-root'],
        utils: {
          define: {
            __SLIDEV_FEATURE_BROWSER_EXPORTER__: 'true',
            __SLIDEV_FEATURE_RECORD__: 'false',
          },
          requestOptionalDependency,
        },
      } as any)

      const devRequest = vi.fn(async () => false)
      const devPlugin = makePlugin('dev', devRequest)
      await (devPlugin.config as any)({})
      const resolved = (devPlugin.resolveId as any).handler('pptxgenjs')
      expect(resolved).toBe('\0slidev:missing-pptxgenjs')
      const devLoaded = await (devPlugin.load as any).handler(resolved)
      expect(devLoaded).toBe('export default null\n')
      expect(devRequest).toHaveBeenCalledWith('pptxgenjs', 'Browser PPTX export')

      const buildRequest = vi.fn(async () => false)
      const buildPlugin = makePlugin('build', buildRequest)
      await (buildPlugin.config as any)({})
      const buildLoaded = await (buildPlugin.load as any).handler(resolved)
      expect(buildLoaded).toBe('export default null\n')
      expect(buildRequest).not.toHaveBeenCalled()
    }
    finally {
      spy.mockRestore()
    }
  })
})
