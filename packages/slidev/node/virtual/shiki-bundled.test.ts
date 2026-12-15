import type { ResolvedSlidevOptions } from '@slidev/types'
import { extractMonacoBlockLanguages } from '@slidev/addon-monaco'
import { describe, expect, it } from 'vitest'
import { templateShikiBundled } from './shiki-bundled'

function makeOptions(overrides: {
  shikiLanguageNames?: string[]
  shikiThemeNames?: string[]
  shikiBundledLangs?: Array<(options: ResolvedSlidevOptions) => Iterable<string>>
  slidesRaw?: string[]
} = {}): ResolvedSlidevOptions {
  return {
    data: {
      slides: (overrides.slidesRaw ?? []).map(raw => ({
        source: { raw },
      })),
    },
    utils: {
      shikiLanguageNames: overrides.shikiLanguageNames,
      shikiThemeNames: overrides.shikiThemeNames,
      shikiBundledLangs: overrides.shikiBundledLangs,
    },
  } as unknown as ResolvedSlidevOptions
}

describe('templateShikiBundled', () => {
  it('emits only default languages, aliases, and themes when none are explicitly configured', async () => {
    const code = await templateShikiBundled.getContent.call({} as any, makeOptions())

    expect(code).toContain('"typescript":')
    expect(code).toContain('"ts":')
    expect(code).toContain('"javascript":')
    expect(code).toContain('"js":')
    expect(code).toContain('"vue":')
    expect(code).toContain('"markdown":')
    expect(code).toContain('"vitesse-dark":')
    expect(code).toContain('"vitesse-light":')

    // Unconfigured bundled languages and themes should not be emitted
    expect(code).not.toContain('"cobol":')
    expect(code).not.toContain('"haskell":')
    expect(code).not.toContain('"dracula":')
  })

  it('includes configured languages, themes, and addon-registered browser languages', async () => {
    const code = await templateShikiBundled.getContent.call({} as any, makeOptions({
      shikiLanguageNames: ['ts', 'rust', 'custom-non-builtin'],
      shikiThemeNames: ['nord', 'custom-theme'],
      shikiBundledLangs: [extractMonacoBlockLanguages],
      slidesRaw: [
        '```python {monaco}\nprint("hi")\n```',
        '```go {monaco-run}\npackage main\n```',
        '```ruby\nputs "not monaco"\n```',
      ],
    }))

    expect(code).toContain('"typescript":')
    expect(code).toContain('"rust":')
    expect(code).toContain('"python":')
    expect(code).toContain('"py":')
    expect(code).toContain('"go":')
    expect(code).toContain('"nord":')
    // Non-monaco slide language is highlighted in Node, not needed in browser bundle
    expect(code).not.toContain('"ruby":')
    expect(code).not.toContain('"custom-non-builtin":')
    expect(code).not.toContain('"custom-theme":')
  })
})
