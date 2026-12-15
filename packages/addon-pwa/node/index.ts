import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin, PluginOption } from 'vite'
import { defineVitePluginsSetup } from '@slidev/types'

type VitePWAFn = (options: Record<string, any>) => PluginOption

const PWA_PACKAGE = 'vite-plugin-pwa'
const VIRTUAL_PWA_ID = 'virtual:pwa-register'
const RESOLVED_PWA_ID = `\0${VIRTUAL_PWA_ID}`
const RE_VIRTUAL_PWA_ID = /^virtual:pwa-register$/
const RE_RESOLVED_PWA_ID = /^\0virtual:pwa-register$/

export async function createPWAPlugin(options: ResolvedSlidevOptions): Promise<PluginOption> {
  const VitePWA = await resolveVitePWA(options)
  if (!VitePWA)
    return createDevPWARegisterStubPlugin()

  const base = options.base ?? '/'
  const title = options.data.config.title || 'Slidev'

  return VitePWA({
    registerType: 'autoUpdate',
    injectRegister: null,
    base,
    workbox: {
      maximumFileSizeToCacheInBytes: 100 * 1024 * 1024,
      globPatterns: [
        '**/*.{js,css,html,woff,woff2,ttf,png,jpg,jpeg,svg,gif,webp,avif,ico,mp4,webm,ogv,mov,m4v,mp3,wav,ogg,oga,m4a,aac,flac,opus,weba}',
      ],
      navigateFallback: 'index.html',
      navigateFallbackDenylist: [/^\/(presenter|clicker|notes|overview|print|export)/],
    },
    // No icons: a PWA feature must not depend on a remote/CDN asset, and the
    // deck's own favicon may be a URL. Manifest stays valid without icons.
    manifest: {
      name: title,
      short_name: 'Slidev',
      start_url: base,
      display: 'fullscreen',
      theme_color: '#121212',
      background_color: '#121212',
    },
  })
}

async function importVitePWA(options: ResolvedSlidevOptions): Promise<VitePWAFn | undefined> {
  const mod = options.utils?.importOptionalDependency
    ? await options.utils.importOptionalDependency<{ VitePWA?: VitePWAFn, default?: { VitePWA?: VitePWAFn } }>(PWA_PACKAGE)
    : await import(PWA_PACKAGE).catch(() => undefined)
  return mod?.VitePWA ?? mod?.default?.VitePWA
}

/**
 * Resolve `vite-plugin-pwa`'s `VitePWA` factory.
 * When missing:
 * - In `dev` mode, registers `vite-plugin-pwa` for the in-app browser install prompt
 *   and returns `undefined` so the dev server stays alive to display the prompt.
 * - In `build`/`export` mode, prompts via the CLI and re-imports after install.
 */
async function resolveVitePWA(options: ResolvedSlidevOptions): Promise<VitePWAFn | undefined> {
  let VitePWA = await importVitePWA(options)
  if (VitePWA)
    return VitePWA

  const installed = await options.utils?.requestOptionalDependency?.(PWA_PACKAGE, 'The "pwa" option')
  if (installed === false && options.mode === 'dev')
    return undefined

  VitePWA = await importVitePWA(options)
  if (!VitePWA)
    throw new Error(`[slidev] Failed to load "${PWA_PACKAGE}", which is required by the "pwa" option.`)

  return VitePWA
}

/**
 * Dev-only fallback used solely while `vite-plugin-pwa` is awaiting installation
 * via the browser OptionalDepPrompt, so `@slidev/addon-pwa/setup/main.ts` still
 * resolves without crashing the page.
 */
export function createDevPWARegisterStubPlugin(): Plugin {
  return {
    name: 'slidev:pwa-dev-missing-stub',
    resolveId: {
      filter: { id: RE_VIRTUAL_PWA_ID },
      handler(id) {
        return id === VIRTUAL_PWA_ID
          ? RESOLVED_PWA_ID
          : undefined
      },
    },
    load: {
      filter: { id: RE_RESOLVED_PWA_ID },
      handler(id) {
        if (id === RESOLVED_PWA_ID)
          return 'export const __SLIDEV_PWA_STUB__ = true\nexport function registerSW() { return () => Promise.resolve() }\n'
      },
    },
  }
}

export const setupVitePlugins = defineVitePluginsSetup(async options => [
  await createPWAPlugin(options),
])
