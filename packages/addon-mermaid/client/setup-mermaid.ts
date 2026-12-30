import type { MermaidConfig } from 'mermaid'
import { clearUndefined, createSingletonPromise } from '@antfu/utils'
import mermaid from 'mermaid/dist/mermaid.esm.mjs'
import setups from '#slidev/setups/mermaid'

export default createSingletonPromise(async () => {
  const setupReturn: MermaidConfig = {}

  for (const setup of setups) {
    const config = await setup(mermaid)
    if (config)
      Object.assign(setupReturn, clearUndefined({ ...config }))
  }

  return setupReturn
})
