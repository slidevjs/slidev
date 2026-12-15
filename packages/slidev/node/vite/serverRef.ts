import type { ResolvedSlidevOptions, SlidevPluginOptions } from '@slidev/types'
import ServerRef from 'vite-plugin-vue-server-ref'
import { loadSnapshots, writeSnapshots } from '../integrations/snapshots'

const serverRefStates = new WeakMap<ResolvedSlidevOptions, Record<string, any>>()

/**
 * Access the server-side state shared with the clients via
 * `vite-plugin-vue-server-ref` (e.g. `nav` holds the current position of the
 * live presentation).
 */
export function getServerRefState(options: ResolvedSlidevOptions): Record<string, any> | undefined {
  return serverRefStates.get(options)
}

export async function createServerRefPlugin(
  options: ResolvedSlidevOptions,
  pluginOptions: SlidevPluginOptions,
) {
  const addonServerRefs = options.utils?.serverRefs
  const addonEntries = await Promise.all(
    [
      ...(addonServerRefs ?? []),
    ].map(async ([key, entry]) => [
      key,
      typeof entry.initial === 'function'
        ? await entry.initial()
        : entry.initial,
    ] as const),
  )

  const state: Record<string, any> = {
    sync: false,
    nav: {
      page: 0,
      clicks: 0,
      timer: {
        status: 'stopped',
        slides: {},
        startedAt: 0,
        pausedAt: 0,
      },
    },
    snapshots: await loadSnapshots(options),
    ...Object.fromEntries(addonEntries),
    ...pluginOptions.serverRef?.state,
  }
  serverRefStates.set(options, state)

  return ServerRef({
    debug: false, // process.env.NODE_ENV === 'development',
    state,
    onChanged(key, data, patch, timestamp) {
      pluginOptions.serverRef?.onChanged?.(key, data, patch, timestamp)
      addonServerRefs?.get(String(key))?.onChanged?.(data, patch, timestamp)

      if (key === 'snapshots')
        writeSnapshots(options, data)
    },
  })
}
