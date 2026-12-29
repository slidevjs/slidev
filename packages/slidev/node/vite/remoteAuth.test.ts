import type { IncomingMessage, ServerResponse } from 'node:http'
import { Buffer } from 'node:buffer'
import { Readable } from 'node:stream'
import { expect, it } from 'vitest'
import { createRemoteAuth } from './remoteAuth'

const auth = createRemoteAuth('example', '/talk/')

async function request(url: string, method = 'GET', cookie = '', body = '') {
  const req = Object.assign(Readable.from([
    Buffer.from(body),
  ]), {
    url,
    method,
    headers: { cookie, 'content-type': 'application/json' },
  }) as IncomingMessage
  const headers: Record<string, string> = {}
  const res = {
    setHeader: (key: string, value: string) => headers[key] = value,
    end() {},
  } as unknown as ServerResponse
  let passed = false
  await auth(req, res, () => {
    passed = true
  })
  return { passed, status: res.statusCode, headers }
}

it('exposes slides and sync reads but requires a session for presenter pages and writes', async () => {
  expect((await request('/talk/1')).passed).toBe(true)
  expect((await request('/@server-reactive/nav')).passed).toBe(true)
  expect((await request('/talk/presenter/2')).status).toBe(302)
  for (const path of ['/@server-reactive/nav', '/@server-ref/nav', '/@server-reactive/drawings?diff'])
    expect((await request(path, 'POST')).status).toBe(401)
})

it('issues an opaque session only on successful login and accepts it for privileged sync', async () => {
  const endpoint = '/talk/__slidev/auth'
  expect((await request(endpoint)).status).toBe(401)
  expect((await request(endpoint, 'POST', '', '{')).status).toBe(400)
  expect((await request(endpoint, 'POST', '', '{"password":"no"}')).status).toBe(401)
  const login = await request(endpoint, 'POST', '', '{"password":"example"}')
  expect(login.status).toBe(204)
  const cookie = login.headers['Set-Cookie']
  expect(cookie).toContain('HttpOnly')
  expect(cookie).toContain('SameSite=Strict')
  expect(cookie).not.toContain('example')
  const session = cookie.split(';')[0]
  expect((await request(endpoint, 'GET', session)).status).toBe(204)
  expect((await request('/talk/presenter/2', 'GET', session)).passed).toBe(true)
  expect((await request('/@server-reactive/nav', 'POST', session)).passed).toBe(true)
})
