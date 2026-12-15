import type MagicString from 'magic-string-stack'
import MarkdownExit from 'markdown-exit'
import path from 'pathe'
import * as shiki from 'shiki'
import { describe, expect, it, vi } from 'vitest'
import { useMarkdownItPlugins } from '.'
import { createOptionalDepsManager } from '../integrations/optionalDeps'

function createBaseOptions(overrides: {
  mode?: 'dev' | 'build' | 'export'
  config?: Record<string, any>
  utils?: Record<string, any>
} = {}) {
  return {
    userRoot: path.join(__dirname, '../../../../test/fixtures/'),
    mode: overrides.mode ?? 'dev',
    data: {
      watchFiles: {},
      slides: [
        {
          index: 0,
          source: {
            filepath: path.join(__dirname, '../../../../test/fixtures/test.md'),
          },
        },
      ],
      config: overrides.config ?? {},
      features: {},
    },
    utils: {
      shiki,
      shikiOptions: { theme: 'nord' },
      ...overrides.utils,
    },
  } as any
}

describe('optional @comark/markdown-it loading', () => {
  it('never attempts to load @comark/markdown-it when comark and mdc are disabled', async () => {
    const md = MarkdownExit({ html: true })
    const importOptionalDependency = vi.fn()
    const requestOptionalDependency = vi.fn()

    await useMarkdownItPlugins(
      md,
      createBaseOptions({
        config: { comark: false, mdc: false },
        utils: { importOptionalDependency, requestOptionalDependency },
      }),
      new Map<string, MagicString>(),
      [],
    )

    expect(importOptionalDependency).not.toHaveBeenCalled()
    expect(requestOptionalDependency).not.toHaveBeenCalled()
  })

  it('queues @comark/markdown-it in OptionalDepsManager and stays alive in dev mode when missing', async () => {
    const md = MarkdownExit({ html: true })
    const optionalDeps = createOptionalDepsManager({
      getCommand: async pkg => `pnpm add -D ${pkg}`,
      install: vi.fn(),
    })
    const importOptionalDependency = vi.fn().mockResolvedValue(undefined)
    const requestOptionalDependency = vi.fn(async (pkgName: string, purpose: string) => {
      await optionalDeps.register(pkgName, purpose)
      return false
    })

    await useMarkdownItPlugins(
      md,
      createBaseOptions({
        mode: 'dev',
        config: { mdc: true },
        utils: { optionalDeps, importOptionalDependency, requestOptionalDependency },
      }),
      new Map<string, MagicString>(),
      [],
    )

    expect(importOptionalDependency).toHaveBeenCalledWith('@comark/markdown-it')
    expect(requestOptionalDependency).toHaveBeenCalledWith('@comark/markdown-it', 'MDC syntax ("mdc: true")')
    expect(optionalDeps.list()).toEqual([
      {
        id: '@comark/markdown-it',
        packageName: '@comark/markdown-it',
        purpose: 'MDC syntax ("mdc: true")',
        command: 'pnpm add -D @comark/markdown-it',
        status: 'pending',
      },
    ])

    // Rendering still works without crashing even though Comark was not installed yet
    const html = await md.renderAsync('# Hello\n\n- [x] task[^1]\n\n[^1]: note')
    expect(html).toContain('<h1>Hello</h1>')
    expect(html).toContain('footnote-ref')
  })

  it('prompts for installation and re-imports @comark/markdown-it in build mode when missing', async () => {
    const md = MarkdownExit({ html: true })
    const realComark = await import('@comark/markdown-it')
    const importOptionalDependency = vi.fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(realComark)
    const requestOptionalDependency = vi.fn().mockResolvedValue(true)

    await useMarkdownItPlugins(
      md,
      createBaseOptions({
        mode: 'build',
        config: { comark: true },
        utils: { importOptionalDependency, requestOptionalDependency },
      }),
      new Map<string, MagicString>(),
      [],
    )

    expect(importOptionalDependency).toHaveBeenCalledTimes(2)
    expect(requestOptionalDependency).toHaveBeenCalledWith('@comark/markdown-it', 'Comark syntax ("comark: true")')

    const html = await md.renderAsync('Hello [world]{.highlight}')
    expect(html).toContain('<span class="highlight">world</span>')
  })

  it('throws a descriptive error in build mode if @comark/markdown-it still cannot be loaded after installation', async () => {
    const md = MarkdownExit({ html: true })
    const importOptionalDependency = vi.fn().mockResolvedValue(undefined)
    const requestOptionalDependency = vi.fn().mockResolvedValue(true)

    await expect(useMarkdownItPlugins(
      md,
      createBaseOptions({
        mode: 'build',
        config: { mdc: true },
        utils: { importOptionalDependency, requestOptionalDependency },
      }),
      new Map<string, MagicString>(),
      [],
    )).rejects.toThrow('Failed to load "@comark/markdown-it"')
  })
})
