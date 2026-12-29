import type { ResolvedSlidevOptions } from '@slidev/types'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ViteDevServer } from 'vite'
import { describe, expect, it, vi } from 'vitest'

const handleMcpHttpRequestMock = vi.fn<(ctx: unknown, req: IncomingMessage, res: ServerResponse) => Promise<void>>(async () => {})
const mcpModuleFactory = vi.fn(() => ({
  handleMcpHttpRequest: handleMcpHttpRequestMock,
}))

vi.mock('@slidev/mcp', () => mcpModuleFactory())

describe('createMcpPlugin lazy loading', () => {
  it('loads @slidev/mcp only when a /__mcp request is handled', async () => {
    const { createMcpPlugin, MCP_ENDPOINT } = await import('./mcp')

    type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void> | void
    let middleware: Middleware | undefined
    const server = {
      middlewares: {
        use: (fn: Middleware) => {
          middleware = fn
        },
      },
      resolvedUrls: {
        local: ['http://localhost:3030/'],
        network: [],
      },
    } as unknown as ViteDevServer

    const options = {
      mode: 'dev',
      entry: '/tmp/slides.md',
      data: {
        config: {},
      },
    } as unknown as ResolvedSlidevOptions

    const plugin = createMcpPlugin(options)
    const configureServer = typeof plugin.configureServer === 'function'
      ? plugin.configureServer
      : plugin.configureServer?.handler
    configureServer?.call({} as any, server)

    expect(middleware).toBeTypeOf('function')
    expect(mcpModuleFactory).not.toHaveBeenCalled()

    // Non-MCP requests must not trigger loading @slidev/mcp
    const next = vi.fn()
    await middleware!({ url: '/index.html' } as IncomingMessage, {} as ServerResponse, next)
    expect(next).toHaveBeenCalledOnce()
    expect(mcpModuleFactory).not.toHaveBeenCalled()

    // An actual /__mcp request triggers lazy dynamic import of @slidev/mcp
    const req = {
      method: 'POST',
      url: MCP_ENDPOINT,
      headers: {
        'host': 'localhost:3030',
        'origin': 'http://localhost:3030',
        'content-type': 'application/json',
      },
      socket: { remoteAddress: '127.0.0.1' },
    } as IncomingMessage
    const res = {} as ServerResponse
    await middleware!(req, res, vi.fn())
    expect(mcpModuleFactory).toHaveBeenCalledOnce()
    expect(handleMcpHttpRequestMock).toHaveBeenCalledOnce()
    expect(handleMcpHttpRequestMock.mock.calls[0]?.[1]).toBe(req)
    expect(handleMcpHttpRequestMock.mock.calls[0]?.[2]).toBe(res)
  })
})
