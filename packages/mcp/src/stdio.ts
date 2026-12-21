import type { McpServer } from '@modelcontextprotocol/server'
import { uniq } from '@antfu/utils'
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import * as parser from '@slidev/parser/fs'
import { dirname, resolve } from 'pathe'
import { version as defaultVersion } from '../package.json'
import { createSlidevMcpServer } from './server'

export interface StartMcpStdioOptions {
  /** Absolute path of the entry markdown file */
  entry: string
  /** Directory containing the entry markdown file. Defaults to `dirname(entry)`. */
  userRoot?: string
  /** Closest project root for resolving `setup/*` files. Defaults to `userRoot`. */
  userProjectRoot?: string
  /** Slidev version reported by the MCP server. Defaults to `@slidev/mcp`'s version. */
  version?: string
}

/**
 * Start a Slidev MCP server over stdio, operating on the markdown files
 * directly (no dev server required, so no live-navigation tool).
 *
 * Note: in stdio mode, stdout is reserved for the MCP protocol — nothing
 * else may be printed to it.
 */
export async function startMcpStdioServer(
  optionsOrEntry: string | StartMcpStdioOptions,
): Promise<McpServer> {
  const options: StartMcpStdioOptions = typeof optionsOrEntry === 'string'
    ? { entry: optionsOrEntry }
    : optionsOrEntry
  const entry = resolve(options.entry)
  const userRoot = options.userRoot ?? dirname(entry)
  const setupRoots = uniq([options.userProjectRoot ?? userRoot, userRoot])

  const server = createSlidevMcpServer({
    version: options.version ?? defaultVersion,
    entry,
    // Reload from disk on every tool call, as the files may be edited
    // externally between calls
    getData: () => parser.load({
      userRoot,
      roots: [userRoot],
      setupRoots,
    }, entry),
  })
  await server.connect(new StdioServerTransport())
  return server
}
