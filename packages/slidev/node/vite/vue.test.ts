import type { ResolvedSlidevOptions } from '@slidev/types'
import { describe, expect, it } from 'vitest'
import { createVuePlugin } from './vue'

describe('createVuePlugin', () => {
  it('returns only vite:vue without bundling vite:vue-jsx', () => {
    const plugin = createVuePlugin({} as ResolvedSlidevOptions, {})
    expect(plugin.name).toBe('vite:vue')
  })
})
