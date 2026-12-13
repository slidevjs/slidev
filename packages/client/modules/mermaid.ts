import type { MermaidConfig } from 'mermaid'
import { clearUndefined } from '@antfu/utils'
import lz from 'lz-string'
import mermaid from 'mermaid/dist/mermaid.esm.mjs'
import mermaidRenderers from '#slidev/setups/mermaid-renderer'
import { makeId } from '../logic/utils'
import setupMermaid from '../setup/mermaid'

mermaid.startOnLoad = false
mermaid.initialize({ startOnLoad: false })

const cache = new Map<string, string>()
let containerElement: Element | undefined
let renderQueue: Promise<unknown> = Promise.resolve()

function renderWithMermaid(id: string, code: string, config: MermaidConfig) {
  // Serialize initialize + render because Mermaid stores config globally and
  // reads it asynchronously inside its internal render queue.
  const run = renderQueue.then(async () => {
    mermaid.initialize(config)
    return await mermaid.render(id, code, containerElement)
  })
  renderQueue = run.catch(() => {})
  return run
}

export async function renderMermaid(
  lzEncoded: string,
  options: Record<string, any> = {},
  isDark = false,
) {
  containerElement ??= document.getElementById('mermaid-rendering-container')!
  const cleanedOptions = clearUndefined({ ...options })
  const key = `${lzEncoded}:${JSON.stringify(cleanedOptions)}:${isDark
    ? 'dark'
    : 'light'}`
  const _cache = cache.get(key)
  if (_cache)
    return _cache

  const code = lz.decompressFromBase64(lzEncoded)

  // custom renderer
  for (const setup of mermaidRenderers) {
    const renderer = await setup()
    if (renderer) {
      const rendererOptions = isDark && cleanedOptions.theme === undefined
        ? { theme: 'dark', ...cleanedOptions }
        : cleanedOptions
      const svg = await renderer(code, rendererOptions)
      cache.set(key, svg)
      return svg
    }
  }

  // fallback: existing mermaid
  const setupConfig = clearUndefined({
    ...await setupMermaid() || {},
  })
  const config: MermaidConfig = {
    startOnLoad: false,
    ...setupConfig,
    ...cleanedOptions,
  }
  config.theme ??= isDark
    ? 'dark'
    : 'default'

  const id = makeId()
  const { svg } = await renderWithMermaid(id, code, config)
  cache.set(key, svg)
  return svg
}
