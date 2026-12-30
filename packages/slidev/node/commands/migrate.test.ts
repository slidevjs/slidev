import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runMigrate, scanMigration } from './migrate'

const tempDirs: string[] = []

async function createTempProject(files: Record<string, string>) {
  const dir = await mkdtemp(join(tmpdir(), 'slidev-migrate-test-'))
  tempDirs.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel)
    await mkdir(join(full, '..'), { recursive: true })
    await writeFile(full, content, 'utf-8')
  }
  return dir
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0))
    await rm(dir, { recursive: true, force: true })
})

describe('slidev migrate', () => {
  it('detects optional built-in addons including src-imported slides and mode-scoped config', async () => {
    const dir = await createTempProject({
      'package.json': JSON.stringify({ name: 'test-deck', private: true }),
      'slides.md': [
        '---',
        'theme: none',
        'monaco: dev',
        'twoslash: build',
        'comark: true',
        '---',
        '',
        '# Slide 1',
        '',
        '<div v-motion :initial="{ x: -20 }" :enter="{ x: 0 }">Hi</div>',
        '',
        'Inline math $x^2$',
        '',
        '---',
        'src: ./extra.md',
        '---',
      ].join('\n'),
      'extra.md': [
        '# Imported',
        '',
        '```mermaid',
        'graph TD',
        '  A --> B',
        '```',
        '',
        '```typst',
        '$ a + b $',
        '```',
      ].join('\n'),
    })

    const result = await scanMigration([
      join(dir, 'slides.md'),
    ], {}, {
      checkInstalled: async () => false,
      getCommand: async pkgs => `pnpm add -D ${pkgs.join(' ')}`,
    })

    expect(result.missing.map(f => f.packageName)).toEqual([
      '@slidev/addon-comark',
      '@slidev/addon-katex',
      '@slidev/addon-mermaid',
      '@slidev/addon-monaco',
      '@slidev/addon-twoslash',
      '@slidev/addon-typst',
      '@slidev/addon-vueuse-motion',
    ])
    expect(result.advisories.map(a => a.packageName)).toEqual(expect.arrayContaining([
      '@slidev/addon-vueuse-motion',
      '@slidev/addon-comark',
    ]))
  })

  it('detects export, MCP, inspect, Vue JSX/TSX, and Phosphor icons', async () => {
    const dir = await createTempProject({
      'package.json': JSON.stringify({
        name: 'full-features',
        private: true,
        scripts: {
          'dev': 'slidev --inspect --mcp',
          'export': 'slidev export',
          'export:html': 'slidev export --format html',
        },
      }),
      'slides.md': [
        '---',
        'theme: none',
        'browserExporter: true',
        '---',
        '',
        '# Icons',
        '',
        '<div class="i-ph:rocket-bold" />',
      ].join('\n'),
      'components/Widget.tsx': 'export default () => <div>Hi</div>\n',
    })

    const result = await scanMigration([
      join(dir, 'slides.md'),
    ], {}, {
      checkInstalled: async () => false,
      getCommand: async pkgs => `pnpm add -D ${pkgs.join(' ')}`,
    })

    expect(result.missing.map(f => f.packageName)).toEqual([
      '@iconify-json/ph',
      '@slidev/addon-vue-jsx',
      '@slidev/export',
      '@slidev/mcp',
      'pptxgenjs',
    ])
    expect(result.advisories).toEqual([
      expect.objectContaining({
        packageName: '--inspect',
        message: expect.stringContaining('vite.config.ts'),
      }),
    ])
  })

  it('detects Phosphor icons in global layers', async () => {
    const dir = await createTempProject({
      'package.json': JSON.stringify({ name: 'global-layers', private: true }),
      'slides.md': '---\ntheme: none\n---\n\n# Slide\n',
      'global-bottom.vue': '<template>\n  <ph-github-logo />\n</template>\n',
      'custom-nav-controls.vue': '<template>\n  <button class="i-ph:rocket-bold" />\n</template>\n',
      'slide-top.vue': '<template>\n  <carbon-logo-github />\n</template>\n',
    })

    const result = await scanMigration([
      join(dir, 'slides.md'),
    ], {}, {
      checkInstalled: async () => false,
    })

    expect(result.missing.map(f => f.packageName)).toEqual(['@iconify-json/ph'])
    expect(result.missing[0].reasons.sort()).toEqual([
      'Phosphor icon usage (custom-nav-controls.vue)',
      'Phosphor icon usage (global-bottom.vue)',
    ])
  })

  it('does not flag @slidev/export when only standalone HTML export script is present', async () => {
    const dir = await createTempProject({
      'package.json': JSON.stringify({
        name: 'html-only',
        private: true,
        scripts: {
          'export:html': 'slidev export --format html',
        },
      }),
      'slides.md': '---\ntheme: none\n---\n\n# Minimal\n',
    })

    const result = await scanMigration([
      join(dir, 'slides.md'),
    ], {}, {
      checkInstalled: async () => false,
    })

    expect(result.findings).toEqual([])
    expect(result.missing).toEqual([])
  })

  it('filters out already-installed packages (idempotent)', async () => {
    const dir = await createTempProject({
      'package.json': JSON.stringify({
        name: 'already-migrated',
        private: true,
        devDependencies: {
          '@slidev/addon-katex': '^54.0.0',
          '@slidev/addon-mermaid': '^54.0.0',
        },
      }),
      'slides.md': [
        '---',
        'theme: none',
        '---',
        '',
        '$a + b$',
        '',
        '```mermaid',
        'graph TD',
        '  A --> B',
        '```',
      ].join('\n'),
    })

    const logs: string[] = []
    const install = vi.fn()
    const result = await runMigrate(
      {
        entries: [
          join(dir, 'slides.md'),
        ],
        yes: true,
      },
      {
        install,
        log: msg => logs.push(msg),
      },
    )

    expect(result.findings).toHaveLength(2)
    expect(result.missing).toEqual([])
    expect(install).not.toHaveBeenCalled()
    expect(logs.join('\n')).toContain('already installed')
  })

  it('supports --dry-run, --yes, --no-dev, and non-TTY safely', async () => {
    const dir = await createTempProject({
      'package.json': JSON.stringify({ name: 'dry-test', private: true }),
      'slides.md': '---\ntheme: none\n---\n\n$x + y$\n',
    })

    const install = vi.fn(async () => {})
    const dryLogs: string[] = []
    await runMigrate(
      {
        entries: [
          join(dir, 'slides.md'),
        ],
        dryRun: true,
      },
      {
        checkInstalled: async () => false,
        getCommand: async pkgs => `pnpm add -D ${pkgs.join(' ')}`,
        install,
        log: msg => dryLogs.push(msg),
      },
    )
    expect(install).not.toHaveBeenCalled()
    expect(dryLogs.join('\n')).toContain('@slidev/addon-katex')
    expect(dryLogs.join('\n')).toContain('Dry run')

    // Non-TTY without --yes prints command and does not hang or install
    const nonTtyLogs: string[] = []
    await runMigrate(
      {
        entries: [
          join(dir, 'slides.md'),
        ],
      },
      {
        isTTY: false,
        checkInstalled: async () => false,
        getCommand: async pkgs => `pnpm add -D ${pkgs.join(' ')}`,
        install,
        log: msg => nonTtyLogs.push(msg),
      },
    )
    expect(install).not.toHaveBeenCalled()
    expect(nonTtyLogs.join('\n')).toContain('Non-interactive terminal')

    // --yes with --no-dev installs in one batch with dev=false
    await runMigrate(
      {
        entries: [
          join(dir, 'slides.md'),
        ],
        yes: true,
        dev: false,
      },
      {
        isTTY: false,
        checkInstalled: async () => false,
        getCommand: async pkgs => `pnpm add ${pkgs.join(' ')}`,
        install,
        log: () => {},
      },
    )
    expect(install).toHaveBeenCalledWith(['@slidev/addon-katex'], expect.any(String), false)
  })

  it('uses userWorkspaceRoot boundary for src-imported slides outside the entry package', async () => {
    const dir = await createTempProject({
      'pnpm-workspace.yaml': 'packages:\n  - "decks/*"\n',
      'decks/talk/package.json': JSON.stringify({ name: 'talk', private: true }),
      'decks/talk/slides.md': [
        '---',
        'theme: none',
        '---',
        '',
        '# Main',
        '',
        '---',
        'src: ../../common/extra.md',
        '---',
      ].join('\n'),
      'common/extra.md': [
        '# Shared Diagram',
        '',
        '```mermaid',
        'graph TD',
        '  A --> B',
        '```',
      ].join('\n'),
    })

    const result = await scanMigration([
      join(dir, 'decks/talk/slides.md'),
    ], {}, {
      checkInstalled: async () => false,
      getCommand: async pkgs => `pnpm add -D ${pkgs.join(' ')}`,
    })

    expect(result.missing.map(f => f.packageName)).toEqual(['@slidev/addon-mermaid'])
  })

  it('rejects entries from different package roots before installing, while allowing multiple entries in one project', async () => {
    const dir = await createTempProject({
      'proj-a/package.json': JSON.stringify({ name: 'proj-a', private: true }),
      'proj-a/slides.md': '---\ntheme: none\n---\n\n# A\n',
      'proj-a/sub/deck2.md': '---\ntheme: none\n---\n\n$x^2$\n',
      'proj-b/package.json': JSON.stringify({ name: 'proj-b', private: true }),
      'proj-b/slides.md': '---\ntheme: none\n---\n\n```mermaid\ngraph TD\n  A --> B\n```\n',
    })

    const install = vi.fn()
    await expect(runMigrate(
      {
        entries: [
          join(dir, 'proj-a/slides.md'),
          join(dir, 'proj-b/slides.md'),
        ],
        yes: true,
      },
      {
        checkInstalled: async () => false,
        install,
        log: () => {},
      },
    )).rejects.toThrow(/different package roots/)
    expect(install).not.toHaveBeenCalled()

    // Multiple entries under the same package.json succeed
    const sameProjectResult = await scanMigration([
      join(dir, 'proj-a/slides.md'),
      join(dir, 'proj-a/sub/deck2.md'),
    ], {}, {
      checkInstalled: async () => false,
      getCommand: async pkgs => `pnpm add -D ${pkgs.join(' ')}`,
    })
    expect(sameProjectResult.missing.map(f => f.packageName)).toEqual(['@slidev/addon-katex'])
  })

  it('inspects chained script invocations separately and detects slidev build --download', async () => {
    const cases: Array<{ script: string, expectsExport: boolean }> = [
      { script: 'slidev export --format html && slidev export', expectsExport: true },
      { script: 'slidev export && slidev export --format html', expectsExport: true },
      { script: 'slidev export --format=html; slidev export --format pdf', expectsExport: true },
      { script: 'slidev build --download', expectsExport: true },
      { script: 'slidev build --base /slides/ --download=true', expectsExport: true },
      { script: 'slidev export --format html', expectsExport: false },
      { script: 'slidev export --format=html && echo done', expectsExport: false },
      { script: 'slidev build --no-download', expectsExport: false },
      { script: 'slidev build --download=false', expectsExport: false },
    ]

    for (const { script, expectsExport } of cases) {
      const dir = await createTempProject({
        'package.json': JSON.stringify({
          name: 'script-case',
          private: true,
          scripts: { run: script },
        }),
        'slides.md': '---\ntheme: none\n---\n\n# Slide\n',
      })

      const result = await scanMigration([
        join(dir, 'slides.md'),
      ], {}, {
        checkInstalled: async () => false,
      })

      const hasExport = result.missing.some(f => f.packageName === '@slidev/export')
      expect(hasExport, `script "${script}"`).toBe(expectsExport)
    }
  })

  it('gives package-lock.json precedence over pnpm-workspace.yaml for install command', async () => {
    const dir = await createTempProject({
      'package.json': JSON.stringify({ name: 'npm-starter', private: true }),
      'package-lock.json': JSON.stringify({ name: 'npm-starter', lockfileVersion: 3 }),
      'pnpm-workspace.yaml': 'packages:\n  - "."\n',
      'slides.md': '---\ntheme: none\n---\n\n$x^2$\n',
    })

    const result = await scanMigration([
      join(dir, 'slides.md'),
    ], {}, {
      checkInstalled: async () => false,
    })

    expect(result.installCommand).toBe('npm i -D @slidev/addon-katex')
  })
})
