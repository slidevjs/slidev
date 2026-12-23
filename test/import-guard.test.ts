import type { ResolvedSlidevOptions } from '@slidev/types'
import type { ResolvedConfig } from 'vite'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createSlideImportGuardPlugin, extractImportSources, isPublicAsset } from '../packages/slidev/node/vite/importGuard'

describe('slide-import-guard', () => {
  describe('isPublicAsset', () => {
    let publicDir: string

    beforeAll(() => {
      publicDir = mkdtempSync(join(tmpdir(), 'slidev-public-'))
      mkdirSync(join(publicDir, 'avatars'), { recursive: true })
      writeFileSync(join(publicDir, 'logo.png'), '')
      writeFileSync(join(publicDir, 'avatars', 'foo.png'), '')
    })

    afterAll(() => {
      rmSync(publicDir, { recursive: true, force: true })
    })

    it('exempts a root-absolute URL pointing at an existing public asset', () => {
      // The exact case from the bug: `<img src="/logo.png">` compiles to
      // `import _imports_0 from '/logo.png'`.
      expect(isPublicAsset('/logo.png', { publicDir })).toBe(true)
      expect(isPublicAsset('/avatars/foo.png', { publicDir })).toBe(true)
    })

    it('ignores query and hash suffixes when mapping to disk', () => {
      expect(isPublicAsset('/logo.png?url', { publicDir })).toBe(true)
      expect(isPublicAsset('/logo.png#frag', { publicDir })).toBe(true)
    })

    it('does not exempt root-absolute URLs missing from the public dir', () => {
      expect(isPublicAsset('/nope.png', { publicDir })).toBe(false)
    })

    it('does not exempt path-traversal URLs escaping the public dir', () => {
      expect(isPublicAsset('/../logo.png', { publicDir })).toBe(false)
      expect(isPublicAsset('/../../etc/passwd', { publicDir })).toBe(false)
    })

    it('does not exempt Vite internal URLs', () => {
      expect(isPublicAsset('/@fs/logo.png', { publicDir })).toBe(false)
      expect(isPublicAsset('/@id/virtual', { publicDir })).toBe(false)
    })

    it('does not exempt bare or relative imports', () => {
      expect(isPublicAsset('vue', { publicDir })).toBe(false)
      expect(isPublicAsset('./local.png', { publicDir })).toBe(false)
      expect(isPublicAsset('../local.png', { publicDir })).toBe(false)
    })

    it('is disabled when publicDir is falsy', () => {
      expect(isPublicAsset('/logo.png', { publicDir: '' })).toBe(false)
    })
  })

  describe('createSlideImportGuardPlugin', () => {
    let root: string
    let allow: string
    let theme: string
    let addon: string
    let outside: string

    beforeAll(() => {
      root = mkdtempSync(join(tmpdir(), 'slidev-guard-'))
      allow = join(root, 'workspace')
      theme = join(root, 'theme')
      addon = join(root, 'addon')
      outside = join(root, 'outside')
      for (const dir of [allow, theme, addon, outside]) {
        mkdirSync(join(dir, 'layouts'), { recursive: true })
        writeFileSync(join(dir, 'layouts', 'cover.vue'), '')
      }
      mkdirSync(join(addon, 'client'), { recursive: true })
      writeFileSync(join(addon, 'client', 'index.ts'), '')
    })

    afterAll(() => {
      rmSync(root, { recursive: true, force: true })
    })

    function runGuard(
      options: Pick<ResolvedSlidevOptions, 'themeRoots' | 'addonRoots'>,
      code: string,
      resolved: Record<string, string>,
    ) {
      const plugin = createSlideImportGuardPlugin(options)
      const config = {
        publicDir: '',
        server: {
          fs: {
            allow: [allow],
            strict: true,
          },
        },
      } as ResolvedConfig
      ;(plugin.configResolved as (config: ResolvedConfig) => void)(config)
      const transform = plugin.transform as {
        handler: (this: unknown, code: string, id: string) => Promise<unknown>
      }
      const context = {
        resolve: async (value: string) => {
          const id = resolved[value]
          return id
            ? { id, external: false }
            : null
        },
        error: (message: string) => {
          throw new Error(message)
        },
      }
      return transform.handler.call(context, code, '/deck/slides.md__slidev_1.md')
    }

    it('allows injected theme layout imports outside server.fs.allow', async () => {
      const value = '/@fs/theme/layouts/cover.vue'
      await expect(runGuard(
        {
          themeRoots: [theme],
          addonRoots: [],
        },
        `import InjectedLayout from "${value}"\n`,
        {
          [value]: join(theme, 'layouts', 'cover.vue'),
        },
      )).resolves.toBeNull()
    })

    it('allows active addon bare imports outside server.fs.allow', async () => {
      const value = '@slidev/addon-anime'
      await expect(runGuard(
        {
          themeRoots: [],
          addonRoots: [addon],
        },
        `import { useAnime } from "${value}"\n`,
        {
          [value]: join(addon, 'client', 'index.ts'),
        },
      )).resolves.toBeNull()
    })

    it('still rejects imports outside server.fs.allow and trusted roots', async () => {
      const value = '/@fs/outside/layouts/cover.vue'
      await expect(runGuard(
        {
          themeRoots: [theme],
          addonRoots: [addon],
        },
        `import Secret from "${value}"\n`,
        {
          [value]: join(outside, 'layouts', 'cover.vue'),
        },
      )).rejects.toThrow('resolves outside of Vite server.fs.allow')
    })

    it('still rejects bare workspace imports not resolved to a trusted root', async () => {
      const value = 'workspace-pkg'
      await expect(runGuard(
        {
          themeRoots: [theme],
          addonRoots: [addon],
        },
        `import Secret from "${value}"\n`,
        {
          [value]: join(outside, 'layouts', 'cover.vue'),
        },
      )).rejects.toThrow('resolves outside of Vite server.fs.allow')
    })
  })

  describe('extractImportSources', () => {
    it('finds the static import the SFC compiler emits for a public img src', () => {
      const compiled = `import _imports_0 from '/logo.png'\nexport default {}\n`
      const sources = extractImportSources(compiled, 'slides.md__slidev_1.md')
      expect(sources.map(s => s.value)).toContain('/logo.png')
    })
  })
})
