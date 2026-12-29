import type { ResolvedSlidevOptions } from '@slidev/types'
import type { VirtualModuleContext } from './types'
import { expect, it, vi } from 'vitest'
import { templateConfigs } from './configs'

vi.mock('../commands/shared', () => ({
  getSlideTitle: () => 'Deck',
}))

it('publishes only the presenter protection flag', async () => {
  for (const remote of [undefined, '', 'example-password']) {
    const options = {
      remote,
      data: { config: {} },
    } as ResolvedSlidevOptions
    const source = await templateConfigs.getContent.call({} as VirtualModuleContext, options)
    expect(source).not.toContain('example-password')
    expect(JSON.parse(source.slice('export default '.length)).remote).toBe(remote === 'example-password')
  }
})
