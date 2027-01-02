import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { slash } from '@antfu/utils'
import { createLanguage, createLanguageService, createUriMap } from '@volar/language-service'
import { join } from 'pathe'
import { describe, expect, it, onTestFinished } from 'vitest'
import { URI } from 'vscode-uri'
import { slidevLanguagePlugin } from '../packages/vscode/language-server/languagePlugin'
import {
  createSnippetService,
  findProjectRoot,
  findSnippetImports,
  resolveSnippetPath,
} from '../packages/vscode/language-server/snippetService'

async function setup() {
  const temp = await mkdtemp(join(tmpdir(), 'slidev-vscode-links-'))
  onTestFinished(() => rm(temp, { recursive: true, force: true }))
  const root = join(await realpath(temp), 'deck')
  const sourceDirectory = join(root, 'slides')
  await mkdir(sourceDirectory, { recursive: true })

  const source = URI.file(join(sourceDirectory, 'included slides.md'))
  const aliased = join(root, 'example % file.ts')
  const relative = join(sourceDirectory, 'local.ts')
  await Promise.all([
    writeFile(aliased, ''),
    writeFile(relative, ''),
  ])

  let projectRoots: Record<string, string> = { [slash(source.fsPath)]: root }
  const language = createLanguage([slidevLanguagePlugin], createUriMap(), () => {})
  const service = createLanguageService(language, [
    createSnippetService(() => projectRoots),
  ], { workspaceFolders: [] }, {})
  onTestFinished(() => service.dispose())

  return {
    root,
    temp,
    source,
    aliased,
    relative,
    setProjectRoots(next: Record<string, string>) {
      projectRoots = next
    },
    links(text: string) {
      language.scripts.set(source, {
        getText: (start, end) => text.slice(start, end),
        getLength: () => text.length,
        getChangeRange: () => undefined,
      }, 'markdown')
      return service.getDocumentLinks(source)
    },
  }
}

describe('snippet document links in VS Code', () => {
  it('parses snippet imports, strips region and meta suffixes, and skips fenced blocks and HTML comments', () => {
    const content = [
      '<<< @/snippets/a.ts#region-name{1,2} ts',
      '  <<< ./b.ts{3-5}',
      '```inline```',
      '<<< ./after-inline.ts {monaco}',
      '<!-- single line -->',
      '<<< ./after-comment.ts',
      '<!--',
      '<<< ./in-comment.ts',
      '-->',
      '```ts',
      '<<< ./in-backticks.ts',
      '```',
      '   ~~~~md',
      '<<< ./in-tildes.ts',
      '   ~~~~',
      '````md',
      '```',
      '<<< ./in-nested-fence.ts',
      '````',
      'Plain text with <<< ./inline.ts',
      '<<<',
      '<<< ./c.ts#곱셈 ts',
    ].join('\n')

    expect(findSnippetImports(content)).toEqual([
      {
        line: 0,
        column: 4,
        length: 27,
        filepath: '@/snippets/a.ts',
      },
      {
        line: 1,
        column: 6,
        length: 6,
        filepath: './b.ts',
      },
      {
        line: 3,
        column: 4,
        length: 17,
        filepath: './after-inline.ts',
      },
      {
        line: 5,
        column: 4,
        length: 18,
        filepath: './after-comment.ts',
      },
      {
        line: 21,
        column: 4,
        length: 9,
        filepath: './c.ts',
      },
    ])
  })

  it('resolves @/ and relative snippet paths on POSIX and Windows paths', () => {
    expect(resolveSnippetPath('@/snippets/demo.ts', '/work/deck', '/work/deck/slides/sub.md'))
      .toBe('/work/deck/snippets/demo.ts')
    expect(resolveSnippetPath('./local.ts', '/work/deck', '/work/deck/slides/sub.md'))
      .toBe('/work/deck/slides/local.ts')

    expect(resolveSnippetPath('@/snippets/demo.ts', 'C:\\Work\\Deck', 'C:\\Work\\Deck\\slides\\sub.md'))
      .toBe('C:/Work/Deck/snippets/demo.ts')
    expect(resolveSnippetPath('./local.ts', 'C:\\Work\\Deck', 'C:\\Work\\Deck\\slides\\sub.md'))
      .toBe('C:/Work/Deck/slides/local.ts')

    expect(findProjectRoot({ 'C:/Work/Deck/slides.md': 'C:/Work/Deck' }, 'c:/work/deck/slides.md'))
      .toBe('C:/Work/Deck')
    expect(findProjectRoot({ 'C:/Work/Deck/slides.md': 'C:/Work/Deck' }, 'C:\\Work\\Deck\\slides.md'))
      .toBe('C:/Work/Deck')
    expect(findProjectRoot({ '/Work/Deck/slides.md': '/Work/Deck' }, '/work/deck/slides.md'))
      .toBeUndefined()
  })

  it('maps links to the original Markdown positions and resolves against the deck or source directory', async () => {
    const { aliased, relative, links } = await setup()
    const text = [
      '\uFEFF---',
      'title: Example',
      '---',
      '',
      '  <<< @/example % file.ts#region-name ts {1,2}',
      '   <<< ./local.ts {monaco}',
      '',
      '---',
      '',
      '<<< ./local.ts',
      '',
    ].join('\r\n')

    expect(await links(text)).toEqual([
      {
        range: {
          start: { line: 4, character: 6 },
          end: { line: 4, character: 37 },
        },
        target: URI.file(aliased).toString(),
      },
      {
        range: {
          start: { line: 5, character: 7 },
          end: { line: 5, character: 17 },
        },
        target: URI.file(relative).toString(),
      },
      {
        range: {
          start: { line: 9, character: 4 },
          end: { line: 9, character: 14 },
        },
        target: URI.file(relative).toString(),
      },
    ])
  })

  it('updates @/ resolution when project roots change without recreating the service', async () => {
    const { temp, root, source, links, setProjectRoots } = await setup()
    const firstTarget = join(root, 'demo.ts')
    const otherRoot = join(await realpath(temp), 'other-deck')
    const otherTarget = join(otherRoot, 'demo.ts')
    await mkdir(otherRoot, { recursive: true })
    await Promise.all([
      writeFile(firstTarget, ''),
      writeFile(otherTarget, ''),
    ])

    const text = '<<< @/demo.ts\n'
    expect(await links(text)).toEqual([
      {
        range: {
          start: { line: 0, character: 4 },
          end: { line: 0, character: 13 },
        },
        target: URI.file(firstTarget).toString(),
      },
    ])

    setProjectRoots({ [slash(source.fsPath)]: otherRoot })
    expect(await links(text)).toEqual([
      {
        range: {
          start: { line: 0, character: 4 },
          end: { line: 0, character: 13 },
        },
        target: URI.file(otherTarget).toString(),
      },
    ])
  })

  it('ignores literal syntax, missing files, directories, and paths outside the deck', async () => {
    const { temp, root, relative, links } = await setup()
    await writeFile(join(temp, 'outside.ts'), '')
    if (process.platform !== 'win32')
      await symlink(join(temp, 'outside.ts'), join(root, 'escape.ts'))
    const text = [
      'Plain Markdown with <<< ./local.ts',
      '<!--',
      '<<< ./local.ts',
      '-->',
      '',
      '   ~~~~md',
      '<<< ./local.ts',
      '   ~~~~',
      '',
      '````md',
      '```',
      '<<< ./local.ts',
      '````',
      '',
      '<<<',
      '<<< ./missing.ts',
      '<<< @/slides',
      '<<< @/../outside.ts',
      '<<< @/escape.ts',
      `<<< ${join(temp, 'outside.ts')}`,
      '',
      '<<< ./local.ts',
    ].join('\n')

    expect(await links(text)).toEqual([
      {
        range: {
          start: { line: 21, character: 4 },
          end: { line: 21, character: 14 },
        },
        target: URI.file(relative).toString(),
      },
    ])
  })
})
