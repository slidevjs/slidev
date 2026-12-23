import type { ResolvedSlidevOptions } from '@slidev/types'
import type { IncomingMessage } from 'node:http'
import type { UserConfig } from 'vite'
import { describe, expect, it } from 'vitest'
import { createConfigPlugin } from './extendConfig'
import { localAccessError } from './localAccess'

const options = {
  mode: 'dev',
  data: { config: {} },
} as ResolvedSlidevOptions
const headers = { 'host': 'localhost:3030', 'origin': 'http://localhost:3030', 'content-type': 'application/json; charset=utf-8' }
const req = {
  method: 'POST',
  headers,
  socket: { remoteAddress: '127.0.0.1' } as IncomingMessage['socket'],
}

describe('local editor access', () => {
  it('keeps theme and addon paths out of the Vite filesystem allowlist', async () => {
    const plugin = createConfigPlugin({
      ...options,
      userWorkspaceRoot: '/workspace',
      userRoot: '/deck',
      clientRoot: '/client',
      cliRoot: '/cli',
      roots: ['/theme', '/addon', '/deck'],
      utils: { define: {} } as ResolvedSlidevOptions['utils'],
    })
    const configure = plugin.config as (config: UserConfig) => Promise<UserConfig>
    const config = await configure({})
    expect(config.server?.fs?.allow).toEqual([
      '/workspace',
      '/deck',
      '/client',
      '/cli',
    ])
  })

  it('requires a loopback peer even for native MCP clients', () => {
    const socket = { remoteAddress: '192.0.2.1' } as IncomingMessage['socket']
    expect(localAccessError(options, { ...req, socket }, true)).toBe(403)
  })

  it('allows same-origin local JSON requests', () => {
    expect(localAccessError(options, req)).toBeUndefined()
  })

  it.each(['', 'password'])('disables remote mode (%s), including tunnels', (remote) => {
    expect(localAccessError({ ...options, remote }, req)).toBe(403)
  })

  it('honors the current editor setting', () => {
    const disabled = {
      mode: 'dev',
      data: {
        config: { editor: false },
      },
    } as ResolvedSlidevOptions
    expect(localAccessError(disabled, req)).toBe(403)
    expect(localAccessError(disabled, req, true)).toBe(403)
  })

  it.each([
    { origin: undefined },
    { origin: 'http://localhost:3031' },
    { origin: 'https://localhost:3030' },
    { host: 'example.org', origin: 'http://example.org' },
    { 'sec-fetch-site': 'cross-site' },
  ])('requires a local same-origin browser request: %o', (changes) => {
    expect(localAccessError(options, {
      ...req,
      headers: {
        ...headers,
        ...changes,
      },
    })).toBe(403)
  })

  it('allows originless local MCP clients but rejects foreign origins and non-JSON POSTs', () => {
    const client = {
      ...req,
      headers: { ...headers, origin: undefined },
    }
    expect(localAccessError(options, client, true)).toBeUndefined()
    expect(localAccessError(options, {
      ...req,
      headers: { ...headers, origin: 'https://example.org' },
    }, true)).toBe(403)
    expect(localAccessError(options, {
      ...client,
      headers: { host: headers.host },
    }, true)).toBe(415)
    expect(localAccessError(options, {
      ...client,
      method: 'GET',
      headers: { host: headers.host },
    }, true)).toBeUndefined()
  })

  it('requires the JSON media type', () => {
    expect(localAccessError(options, {
      ...req,
      headers: { ...headers, 'content-type': 'text/plain' },
    })).toBe(415)
  })
})
