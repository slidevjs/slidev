import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { Buffer } from 'node:buffer'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { TLSSocket } from 'node:tls'

const presenterPath = /^\/(?:entry|clicker|overview|notes|notes-edit|presenter|print|export)(?:\/|$)/i
// vite-plugin-vue-server-ref sends updates by POST; its broadcasts are public.
const serverRef = /^(?:\/@server-(?:ref|reactive)\/|server-(?:ref|reactive):)/

function digest(value: string) {
  return createHash('sha256').update(value).digest()
}

export function createRemoteAuth(password: string, base: string) {
  const expected = digest(password)
  const name = `slidev-${randomBytes(8).toString('hex')}=`
  const token = randomBytes(32).toString('hex')
  const session = digest(token)

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url || ''
    const path = url.split('?')[0]
    const route = path.startsWith(base)
      ? path.slice(base.length - 1)
      : path
    const login = route === '/__slidev/auth'
    const write = req.method === 'POST' && (serverRef.test(path) || serverRef.test(route))
    if (!login && !write && !presenterPath.test(route))
      return next()

    res.setHeader('Cache-Control', 'no-store')
    function finish(status: number) {
      res.statusCode = status
      res.end()
    }

    if (req.method === 'POST' && (login || write)) {
      if (req.headers['content-type']?.split(';')[0] !== 'application/json')
        return finish(415)
      if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
        return finish(403)
    }
    if (login && req.method === 'POST') {
      const chunks: Buffer[] = []
      let size = 0
      try {
        for await (const chunk of req) {
          size += chunk.length
          if (size > 8192)
            return finish(413)
          chunks.push(chunk)
        }
        const candidate = JSON.parse(Buffer.concat(chunks).toString())?.password
        if (typeof candidate !== 'string' || !timingSafeEqual(digest(candidate), expected))
          return finish(401)
      }
      catch {
        return finish(400)
      }
      // Server-ref posts to the origin root even for decks mounted under a base.
      const secure = req.socket instanceof TLSSocket || req.headers['x-forwarded-proto'] === 'https'
      res.setHeader('Set-Cookie', `${name}${token}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`)
      return finish(204)
    }

    const cookie = req.headers.cookie?.split(/;\s*/).find(part => part.startsWith(name))
    const authorized = cookie && timingSafeEqual(digest(cookie.slice(name.length)), session)
    if (login)
      return finish(authorized ? 204 : 401)
    if (authorized)
      return next()
    if (write)
      return finish(401)
    res.setHeader('Location', `${base}login?next=${encodeURIComponent(route)}`)
    return finish(302)
  }
}

export function createRemoteAuthPlugin(password: string): Plugin {
  return {
    name: 'slidev:remote-auth',
    apply: 'serve',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use(createRemoteAuth(password, server.config.base))
    },
  }
}
