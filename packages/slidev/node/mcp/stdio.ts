import process from 'node:process'
import { uniq } from '@antfu/utils'
import { version } from '../../package.json'
import { parser } from '../parser'
import { getRoots, importOptionalDependency, promptForOptionalInstallation } from '../resolver'
import { createSlidevMcpServer, loadMcpCoreDeps } from './server'

/**
 * Start a Slidev MCP server over stdio, operating on the markdown files
 * directly (no dev server required, so no live-navigation tool).
 *
 * Note: in stdio mode, stdout is reserved for the MCP protocol — nothing
 * else may be printed to it.
 */
export async function startMcpStdioServer(entry: string) {
  const { userRoot, userProjectRoot } = await getRoots(entry)
  const cwd = userProjectRoot ?? userRoot

  const loadAll = async () => {
    const [core, stdioMod] = await Promise.all([
      loadMcpCoreDeps(),
      importOptionalDependency<typeof import('@modelcontextprotocol/server/stdio')>('@modelcontextprotocol/server/stdio'),
    ])
    const missing = uniq([
      ...core.missing,
      ...(stdioMod
        ? []
        : ['@modelcontextprotocol/server']),
    ])
    return { deps: core.deps, stdioMod, missing }
  }

  let loaded = await loadAll()
  if (loaded.missing.length) {
    await promptForOptionalInstallation(loaded.missing, 'Slidev MCP server', {
      cwd,
      // In stdio mode stdout carries JSON-RPC frames; only prompt interactively when both stdin and stdout are TTYs.
      isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    })
    loaded = await loadAll()
  }
  if (!loaded.deps || !loaded.stdioMod)
    throw new Error(`[slidev] Failed to resolve ${loaded.missing.map(p => `"${p}"`).join(', ')} required by Slidev MCP server.`)

  const server = await createSlidevMcpServer({
    version,
    entry,
    // Reload from disk on every tool call, as the files may be edited
    // externally between calls
    getData: () => parser.load({
      userRoot,
      roots: [userRoot],
      setupRoots: uniq([cwd, userRoot]),
    }, entry),
  }, loaded.deps)
  await server.connect(new loaded.stdioMod.StdioServerTransport())
}
