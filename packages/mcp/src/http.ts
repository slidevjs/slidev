import type { IncomingMessage, ServerResponse } from 'node:http'
import type { SlidevMcpContext } from './server'
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node'
import { createSlidevMcpServer } from './server'

/**
 * Handle a single stateless MCP Streamable HTTP request using a fresh Slidev
 * MCP server and Node transport pair.
 */
export async function handleMcpHttpRequest(
  ctx: SlidevMcpContext,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const mcp = createSlidevMcpServer(ctx)
  const transport = new NodeStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  })
  res.on('close', () => {
    transport.close()
    mcp.close()
  })
  await mcp.connect(transport)
  await transport.handleRequest(req, res)
}
