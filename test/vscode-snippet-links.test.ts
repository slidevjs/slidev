import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { slash } from '@antfu/utils'
import { createLanguage, createLanguageService, createUriMap } from '@volar/language-service'
import { join } from 'pathe'
import { describe, expect, it, onTestFinished } from 'vitest'
import { URI } from 'vscode-uri'
import { slidevLanguagePlugin } from '../packages/vscode/language-server/languagePlugin'
import { createSnippetService } from '../packages/vscode/language-server/snippetService'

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

  const language = createLanguage([slidevLanguagePlugin], createUriMap(), () => {})
  const service = createLanguageService(language, [
    createSnippetService({ [slash(source.fsPath)]: root }),
  ], { workspaceFolders: [] }, {})
  onTestFinished(() => service.dispose())

  return {
    root,
    temp,
    aliased,
    relative,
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
