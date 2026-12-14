import type { ResolvedSlidevOptions } from '@slidev/types'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'pathe'
import { afterEach, describe, expect, it } from 'vitest'
import { canonicalPath, getRoots, resolveEntry } from '../resolver'
import { createComponentsPlugin } from './components'

const tempDirs: string[] = []

function makeTempDir(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('canonicalPath', () => {
  it('returns the canonical filesystem path on disk and falls back for missing paths', () => {
    const base = makeTempDir('slidev-canonical-')
    const projectDir = join(base, 'CodingSlide01')
    mkdirSync(projectDir)

    const canonical = canonicalPath(projectDir)
    expect(canonical).toBe(canonicalPath(canonical))

    const lowerPath = join(base, 'codingslide01')
    if (existsSync(lowerPath))
      expect(canonicalPath(lowerPath)).toBe(canonical)

    const missing = join(base, 'does-not-exist', 'slides.md')
    expect(canonicalPath(missing)).toBe(missing)
  })
})

describe('resolveEntry and getRoots with mixed-case directories', () => {
  it('canonicalizes entry and userRoot when accessed with mismatched case', async () => {
    const base = makeTempDir('slidev-roots-')
    const projectDir = join(base, 'CodingSlide01')
    mkdirSync(projectDir)
    const entryFile = join(projectDir, 'slides.md')
    writeFileSync(entryFile, '# Hello\n')

    const lowerEntry = join(base, 'codingslide01', 'slides.md')
    const targetEntry = existsSync(lowerEntry)
      ? lowerEntry
      : entryFile

    const resolvedEntry = await resolveEntry(targetEntry)
    expect(resolvedEntry).toBe(canonicalPath(entryFile))

    const roots = await getRoots(resolvedEntry)
    expect(roots.userRoot).toBe(canonicalPath(projectDir))
  })
})

describe('createComponentsPlugin', () => {
  it('resolves builtin and user components even when roots have non-canonical casing', async () => {
    const base = makeTempDir('slidev-components-')
    const projectDir = join(base, 'CodingSlide01')
    const clientDir = join(projectDir, 'client')
    const builtinDir = join(clientDir, 'builtin')
    const userComponentsDir = join(projectDir, 'components')

    mkdirSync(builtinDir, { recursive: true })
    mkdirSync(userComponentsDir, { recursive: true })
    writeFileSync(join(builtinDir, 'Mermaid.vue'), '<template><div /></template>\n')
    writeFileSync(join(builtinDir, 'CodeBlockWrapper.vue'), '<template><pre /></template>\n')
    writeFileSync(join(userComponentsDir, 'Counter.vue'), '<template><span /></template>\n')

    const canonicalProject = canonicalPath(projectDir)
    const lowerProject = join(base, 'codingslide01')
    const inputProject = existsSync(lowerProject)
      ? lowerProject
      : projectDir
    const inputClient = join(inputProject, 'client')

    const plugin = createComponentsPlugin(
      {
        clientRoot: inputClient,
        roots: [inputProject],
      } as unknown as ResolvedSlidevOptions,
      {},
    ) as any

    // Simulate Vite normalizing `config.root` via `realpathSync.native`
    await plugin.configResolved?.({
      root: resolve(canonicalProject),
      build: { watch: false },
      command: 'build',
    })

    const code = [
      'import { resolveComponent as _resolveComponent } from "vue"',
      'export function render() {',
      '  const _component_Mermaid = _resolveComponent("Mermaid")',
      '  const _component_CodeBlockWrapper = _resolveComponent("CodeBlockWrapper")',
      '  const _component_Counter = _resolveComponent("Counter")',
      '  return [_component_Mermaid, _component_CodeBlockWrapper, _component_Counter]',
      '}',
    ].join('\n')

    const transformed = await plugin.transform(code, join(canonicalProject, 'slides.md__slidev_1.md'))
    expect(transformed?.code).toContain('Mermaid.vue')
    expect(transformed?.code).toContain('CodeBlockWrapper.vue')
    expect(transformed?.code).toContain('Counter.vue')
  })
})
