import type { ResolvedSlidevOptions } from '@slidev/types'
import { describe, expect, it } from 'vitest'
import { createVuePlugin } from './vue'

describe('createVuePlugin', () => {
  it('returns lazy vite:vue-jsx plugin that preserves config defaults and transforms TSX on demand', async () => {
    const plugins = await createVuePlugin({} as ResolvedSlidevOptions, {})
    const jsxPlugin = plugins.find(p => p.name === 'vite:vue-jsx')
    expect(jsxPlugin).toBeDefined()

    const configHook = typeof jsxPlugin!.config === 'function'
      ? jsxPlugin!.config
      : jsxPlugin!.config?.handler
    const cfg = configHook?.call({
      meta: { rolldownVersion: '1.0.0' },
    } as any, {}, { command: 'build', mode: 'production' }) as any
    expect(cfg.oxc).toEqual({ include: /\.ts$/ })
    expect(cfg.optimizeDeps).toEqual({
      rolldownOptions: {
        transform: { jsx: 'preserve' },
      },
    })

    const transform = jsxPlugin!.transform as { filter?: { id?: RegExp }, handler: (code: string, id: string) => Promise<any> }
    expect(transform.filter?.id?.test('/app/Comp.tsx')).toBe(true)
    expect(transform.filter?.id?.test('/app/Comp.vue?vue&type=script&lang.tsx')).toBe(true)
    expect(transform.filter?.id?.test('/app/Comp.ts')).toBe(false)
    expect(transform.filter?.id?.test('/app/Comp.vue')).toBe(false)

    const configResolved = typeof jsxPlugin!.configResolved === 'function'
      ? jsxPlugin!.configResolved
      : jsxPlugin!.configResolved?.handler
    configResolved?.call({} as any, {
      command: 'build',
      isProduction: true,
      build: { sourcemap: false },
      root: '/app',
    } as any)

    const result = await transform.handler.call(
      {} as any,
      'export const Comp = () => <div class="hi">Hello</div>',
      '/app/Comp.tsx',
    )
    expect(result?.code).toContain('_createVNode("div"')
  })
})
