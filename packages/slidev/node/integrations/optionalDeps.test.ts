import type { ResolvedSlidevOptions } from '@slidev/types'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Buffer } from 'node:buffer'
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import * as resolver from '../resolver'
import { ensureOptionalDependency, promptForOptionalInstallation } from '../resolver'
import { createConfigPlugin } from '../vite/extendConfig'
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
  req.headers = { 'host': 'localhost:3030', 'origin': 'http://localhost:3030', 'content-type': 'application/json' }
  Object.assign(req, {
    socket: { remoteAddress: '::1' },
  })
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
        data: { config: {} },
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

    const denied = createMockReq('POST', OPTIONAL_DEPS_INSTALL_ENDPOINT, '{}')
    delete denied.headers.origin
    const deniedRes = createMockRes()
    await middleware(denied, deniedRes.res, vi.fn())
    expect(deniedRes.status).toBe(403)
    expect(install).not.toHaveBeenCalled()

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
    await middlewares[0]({
      url: MCP_ENDPOINT,
      method: 'GET',
      headers: { host: 'localhost:3030' },
      socket: { remoteAddress: '127.0.0.1' },
    }, res, vi.fn())

    expect(requestOptionalDependency).toHaveBeenCalledWith('@slidev/mcp', 'Slidev MCP server')
    expect(res.statusCode).toBe(503)
    const payload = JSON.parse(res.body)
    expect(payload.error.message).toContain('@slidev/mcp')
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
      expect(devPlugin.enforce).toBe('pre')
      const devConfig = await (devPlugin.config as any)({})
      expect(devConfig.optimizeDeps.exclude).toContain('pptxgenjs')
      const resolved = (devPlugin.resolveId as any).handler('pptxgenjs')
      expect(resolved).toBe('\0slidev:missing-pptxgenjs')
      expect((devPlugin.resolveId as any).handler(resolved)).toBe('\0slidev:missing-pptxgenjs')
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

  it('detectPackageManager gives existing lockfiles precedence over pnpm-workspace.yaml', async () => {
    const { mkdir, mkdtemp, rm, writeFile } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join } = await import('pathe')
    const prevGlobal = resolver.isInstalledGlobally.value
    resolver.isInstalledGlobally.value = false
    const dir = await mkdtemp(join(tmpdir(), 'slidev-pm-detect-'))
    try {
      await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'npm-proj', private: true }))
      await writeFile(join(dir, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3 }))
      await writeFile(join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - "."\n')
      await mkdir(join(dir, 'decks'), { recursive: true })

      expect(await resolver.detectPackageManager(dir)).toBe('npm')
      expect(await resolver.detectPackageManager(join(dir, 'decks'))).toBe('npm')
      expect(await resolver.getOptionalInstallCommand('@slidev/addon-mermaid', dir)).toBe('npm i -D @slidev/addon-mermaid')

      // Adding pnpm-lock.yaml in a sibling project detects pnpm
      const pnpmDir = await mkdtemp(join(tmpdir(), 'slidev-pm-pnpm-'))
      try {
        await writeFile(join(pnpmDir, 'package.json'), JSON.stringify({ name: 'pnpm-proj', private: true }))
        await writeFile(join(pnpmDir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n')
        expect(await resolver.detectPackageManager(pnpmDir)).toBe('pnpm')
        expect(await resolver.getOptionalInstallCommand('@slidev/addon-mermaid', pnpmDir)).toBe('pnpm add -D @slidev/addon-mermaid')
      }
      finally {
        await rm(pnpmDir, { recursive: true, force: true })
      }
    }
    finally {
      resolver.isInstalledGlobally.value = prevGlobal
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('does not load an optional dependency from an unrelated sibling project for a nested local entry', async () => {
    const { mkdir, mkdtemp, rm, writeFile } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join } = await import('pathe')
    const workspace = await mkdtemp(join(tmpdir(), 'slidev-sibling-isolation-'))
    const prevArgv1 = process.argv[1]
    try {
      // Project A: local CLI + nested entry decks/slides.md, NO @slidev/fake-sibling-export
      await mkdir(join(workspace, 'project-a/decks'), { recursive: true })
      await mkdir(join(workspace, 'project-a/node_modules/@slidev/cli/bin'), { recursive: true })
      await writeFile(join(workspace, 'project-a/package.json'), JSON.stringify({ name: 'project-a', private: true }))
      await writeFile(join(workspace, 'project-a/decks/slides.md'), '# A\n')
      await writeFile(join(workspace, 'project-a/node_modules/@slidev/cli/bin/slidev.mjs'), '')

      // Unrelated sibling Project B: has the optional package installed
      await mkdir(join(workspace, 'project-b/node_modules/@slidev/fake-sibling-export'), { recursive: true })
      await writeFile(join(workspace, 'project-b/node_modules/@slidev/fake-sibling-export/package.json'), JSON.stringify({
        name: '@slidev/fake-sibling-export',
        type: 'module',
        exports: './index.mjs',
      }))
      await writeFile(join(workspace, 'project-b/node_modules/@slidev/fake-sibling-export/index.mjs'), 'export const leaked = true\n')

      // Load a fresh resolver module with argv[1] pointing to project-a's local CLI
      process.argv[1] = join(workspace, 'project-a/node_modules/@slidev/cli/bin/slidev.mjs')
      vi.resetModules()
      const freshResolver = await import('../resolver')
      await freshResolver.getRoots(join(workspace, 'project-a/decks/slides.md'))

      expect(freshResolver.isInstalledGlobally.value).toBe(false)
      const loaded = await freshResolver.importOptionalDependency('@slidev/fake-sibling-export')
      expect(loaded).toBeUndefined()
    }
    finally {
      process.argv[1] = prevArgv1
      await rm(workspace, { recursive: true, force: true })
    }
  })
})
