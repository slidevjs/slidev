import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { describe, expect, it } from 'vitest'
import { launchEditor, windowsEditorLaunch } from './editor'

describe('windowsEditorLaunch', () => {
  it('runs the editor through cmd so .cmd and .bat shims can start', () => {
    const spec = windowsEditorLaunch('code.cmd', 'slides.md', 'cmd.exe')
    expect(spec.command).toBe('cmd.exe')
    expect(spec.args.slice(0, 3)).toEqual(['/d', '/s', '/c'])
    expect(spec.args[3]).toBe('"^"code.cmd^" ^"slides.md^""')
  })

  it('quotes editor and file paths that contain spaces', () => {
    const spec = windowsEditorLaunch('C:\\Program Files\\VS Code\\code.cmd', 'C:\\My Slides\\slides.md', 'cmd.exe')
    expect(spec.args[3]).toContain('Program^ Files')
    expect(spec.args[3]).toContain('My^ Slides')
    expect(spec.args[3]?.startsWith('"')).toBe(true)
    expect(spec.args[3]?.endsWith('"')).toBe(true)
  })
})

describe('launchEditor', () => {
  it('reports a missing editor instead of failing silently', async () => {
    const error = await new Promise<Error>((resolve, reject) => {
      launchEditor('slidev-editor-does-not-exist', 'slides.md', resolve, 'linux')
      setTimeout(() => reject(new Error('no error reported')), 4000)
    })
    expect((error as NodeJS.ErrnoException).code).toBe('ENOENT')
  })

  it.skipIf(process.platform === 'win32')('reports a non-zero exit on Windows when the editor is missing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-editor-'))
    const prevComSpec = process.env.ComSpec
    try {
      const fakeCmd = join(dir, 'cmd.sh')
      await writeFile(fakeCmd, '#!/bin/sh\nexit 1\n')
      await chmod(fakeCmd, 0o755)
      process.env.ComSpec = fakeCmd

      const error = await new Promise<Error>((resolve, reject) => {
        launchEditor('missing-editor', 'slides.md', resolve, 'win32')
        setTimeout(() => reject(new Error('no error reported')), 4000)
      })
      expect(error.message).toContain('missing-editor')
      expect(error.message).toContain('1')
    }
    finally {
      if (prevComSpec === undefined)
        delete process.env.ComSpec
      else
        process.env.ComSpec = prevComSpec
      await rm(dir, { recursive: true, force: true })
    }
  })

  it.skipIf(process.platform === 'win32')('passes the slides path to an executable editor', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-editor-'))
    try {
      const marker = join(dir, 'opened.txt')
      const editor = join(dir, 'editor.sh')
      await writeFile(editor, `#!/bin/sh\nprintf '%s' "$1" > "${marker}"\n`)
      await chmod(editor, 0o755)
      const file = join(dir, 'slides.md')
      await writeFile(file, '# hi\n')

      launchEditor(editor, file, (error) => {
        throw error
      }, 'linux')

      const started = Date.now()
      let text = ''
      while (Date.now() - started < 4000) {
        try {
          text = await readFile(marker, 'utf8')
          break
        }
        catch {
          await new Promise(resolve => setTimeout(resolve, 50))
        }
      }
      expect(text).toBe(file)
    }
    finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
