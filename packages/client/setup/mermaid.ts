import type { MermaidConfig } from 'mermaid'
import { clearUndefined, createSingletonPromise } from '@antfu/utils'
import setups from '#slidev/setups/mermaid'

export default createSingletonPromise(async () => {
  const setupReturn: MermaidConfig = {}

  for (const setup of setups) {
    const config = await setup()
    if (config)
      Object.assign(setupReturn, clearUndefined({ ...config }))
  }

  return setupReturn
})
