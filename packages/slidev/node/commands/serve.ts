import type { ResolvedSlidevOptions, SlidevServerOptions } from '@slidev/types'
import type { InlineConfig } from 'vite'
import process from 'node:process'
import { join } from 'pathe'
import { createServer as createViteServer } from 'vite'
import { resolveViteConfigs } from './shared'

export async function createServer(
  options: ResolvedSlidevOptions,
  viteConfig: InlineConfig = {},
  serverOptions?: SlidevServerOptions,
) {
  // default open editor to code, #312
  process.env.EDITOR = process.env.EDITOR || 'code'

  const inlineConfig = await resolveViteConfigs(
    options,
    {
      optimizeDeps: {
        entries: [
          join(options.clientRoot, 'main.ts'),
        ],
      },
    } satisfies InlineConfig,
    viteConfig,
    'serve',
    serverOptions,
  )

  if (options.mode === 'dev' && inlineConfig.server?.watch !== null) {
    // Chokidar otherwise drops subsequent changes to the same file for 50ms.
    // Wait briefly for the last write instead, unless configured by the user.
    const server = inlineConfig.server ??= {}
    const watch = server.watch ??= {}
    watch.awaitWriteFinish ??= { stabilityThreshold: 5, pollInterval: 5 }
  }

  return await createViteServer(inlineConfig)
}
