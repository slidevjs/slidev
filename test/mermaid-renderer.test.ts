import type { ResolvedSlidevOptions } from '@slidev/types'
import type { VirtualModuleContext } from '../packages/slidev/node/virtual/types'
import { describe, expect, it } from 'vitest'
import { resolveSetupTemplate } from '../packages/slidev/node/virtual/setups'

describe('mermaid-renderer virtual module', () => {
  it('resolves /@slidev/setups/mermaid-renderer dynamically', () => {
    const template = resolveSetupTemplate('/@slidev/setups/mermaid-renderer')
    expect(template?.id).toBe('/@slidev/setups/mermaid-renderer')
  })

  it('generates content with mermaid-renderer glob', () => {
    const template = resolveSetupTemplate('/@slidev/setups/mermaid-renderer')!
    const context: VirtualModuleContext = {
      makeAbsoluteImportGlob: () => '/node_modules/.slidev/virtual/setups/mermaid-renderer.test.ts',
      resolve: async () => null,
    }
    const content = template.getContent.call(context, {
      userRoot: '/user/project',
      roots: ['/user/project'],
    } as ResolvedSlidevOptions)

    expect(content).toContain('mermaid-renderer')
    expect(content).toContain('import __slidev_setup_0 from "/node_modules/.slidev/virtual/setups/mermaid-renderer.test.ts"')
    expect(content).toContain('export default')
    expect(content).toContain('filter(Boolean)')
  })
})
