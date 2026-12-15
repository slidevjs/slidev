import type { MermaidConfig } from 'mermaid'
import { clearUndefined } from '@antfu/utils'
import lz from 'lz-string'
import mermaid from 'mermaid/dist/mermaid.esm.mjs'
import mermaidRenderers from '#slidev/setups/mermaid-renderer'
import setupMermaid from './setup-mermaid'

mermaid.startOnLoad = false
mermaid.initialize({ startOnLoad: false })

function makeId(length = 5) {
  const result = []
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
  const charactersLength = characters.length
  for (let i = 0; i < length; i++)
    result.push(characters.charAt(Math.floor(Math.random() * charactersLength)))
  return result.join('')
}

const cache = new Map<string, string>()
let containerElement: Element | undefined
let renderQueue: Promise<unknown> = Promise.resolve()
let pendingRenders = 0

function renderWithMermaid(id: string, code: string, config: MermaidConfig) {
  // Serialize initialize + render because Mermaid stores config globally and
  // reads it asynchronously inside its internal render queue.
  if (++pendingRenders === 1)
    containerElement?.setAttribute?.('data-slidev-export-pending', '')
  const run = renderQueue.then(async () => {
    try {
      mermaid.initialize(config)
      return await mermaid.render(id, code, containerElement)
    }
    finally {
      if (--pendingRenders === 0)
        containerElement?.removeAttribute?.('data-slidev-export-pending')
    }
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
  const config: MermaidConfig = {
    startOnLoad: false,
    ...await setupMermaid(),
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
