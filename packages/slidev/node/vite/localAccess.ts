import type { ResolvedSlidevOptions } from '@slidev/types'
import type { IncomingMessage } from 'node:http'

const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i

export function localAccessError(
  options: ResolvedSlidevOptions,
  req: Pick<IncomingMessage, 'method' | 'headers' | 'socket'>,
  mcp = false,
): 403 | 415 | undefined {
  // A bare --remote is an empty string. Tunnels also require --remote.
  if (options.mode !== 'dev' || options.remote !== undefined || options.data.config.editor === false)
    return 403

  const { host, origin, 'sec-fetch-site': site } = req.headers
  const peer = req.socket.remoteAddress
  if (!host || !localHost.test(host) || (peer !== '127.0.0.1' && peer !== '::1' && peer !== '::ffff:127.0.0.1'))
    return 403
  if (site !== undefined && site !== 'same-origin')
    return 403

  // Native MCP clients don't normally supply Origin or Fetch Metadata.
  const protocol = 'encrypted' in req.socket && req.socket.encrypted
    ? 'https'
    : 'http'
  if ((!mcp || origin !== undefined || site !== undefined) && origin !== `${protocol}://${host}`)
    return 403
  if (req.method === 'POST' && req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json')
    return 415
}
