import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import process from 'node:process'
import { describe, expect, it } from 'vitest'
import { launchEditor, windowsEditorLaunch } from './editor'

async function waitForFile(file: string, timeoutMs = 4000): Promise<string> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const content = await readFile(file, 'utf8')
      if (content)
        return content
    }
    catch {}
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  throw new Error(`Timed out waiting for ${file}`)
}

describe('windowsEditorLaunch', () => {
  it('runs bare editor commands unquoted through cmd so .cmd shims resolve with %~dp0 intact', () => {
    const spec = windowsEditorLaunch('code.cmd', 'slides.md', 'cmd.exe')
    expect(spec.command).toBe('cmd.exe')
    expect(spec.args.slice(0, 5)).toEqual(['/d', '/e:on', '/v:off', '/s', '/c'])
    expect(spec.args[5]).toBe('"code.cmd "slides.md""')
  })

  it('quotes editor and file paths that contain spaces or cmd metacharacters', () => {
    const spec = windowsEditorLaunch(
      'C:\\Program Files\\VS Code\\code.cmd',
      'C:\\My Slides & Notes (1)\\slides.md',
      'cmd.exe',
    )
    expect(spec.args[5]).toBe('""C:\\Program Files\\VS Code\\code.cmd" "C:\\My Slides & Notes (1)\\slides.md""')
  })

  it('neutralizes percent signs and normalizes forward slashes in editor paths', () => {
    const spec = windowsEditorLaunch(
      'C:/Program Files/VS Code/code.cmd',
      'C:\\100% Slides\\slides.md',
      'cmd.exe',
    )
    expect(spec.args[5]).toBe('""C:\\Program Files\\VS Code\\code.cmd" "C:\\100%%cd:~,% Slides\\slides.md""')
  })

  it('rejects line breaks in editor or file arguments', () => {
    expect(() => windowsEditorLaunch('code\necho pwned', 'slides.md', 'cmd.exe')).toThrow(TypeError)
    expect(() => windowsEditorLaunch('code', 'slides.md\r\necho pwned', 'cmd.exe')).toThrow(TypeError)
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

      expect(await waitForFile(marker)).toBe(file)
    }
    finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it.runIf(process.platform === 'win32')('reports a non-zero exit on real Windows when the editor is missing', async () => {
    const error = await new Promise<Error>((resolve, reject) => {
      launchEditor('slidev-editor-does-not-exist', 'slides.md', resolve, 'win32')
      setTimeout(() => reject(new Error('no error reported')), 4000)
    })
    expect(error.message).toContain('slidev-editor-does-not-exist')
  })

  it.runIf(process.platform === 'win32')('launches .cmd shims on Windows via PATH and full paths with spaces', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'slidev-editor-'))
    const binDir = join(dir, 'VS Code bin')
    const slidesDir = join(dir, 'My Slides & Notes (1)')
    const prevPath = process.env.PATH
    try {
      await mkdir(binDir, { recursive: true })
      await mkdir(slidesDir, { recursive: true })

      const slidesFile = join(slidesDir, 'slides.md')
      await writeFile(slidesFile, '# hi\n')

      const createShim = async (name: string, marker: string) => {
        const shimPath = join(binDir, name)
        await writeFile(
          shimPath,
          `@echo off\r\n"${process.execPath}" -e "require('node:fs').writeFileSync(process.argv[1], JSON.stringify([process.argv[2], process.argv[3]]))" "${marker}" "%~dp0." %*\r\n`,
        )
        return shimPath
      }

      // 1. Bare command name on PATH (e.g. default EDITOR=code)
      const markerBare = join(dir, 'bare.json')
      await createShim('slidev-test-editor.cmd', markerBare)
      process.env.PATH = `${binDir}${delimiter}${prevPath || ''}`

      launchEditor('slidev-test-editor', slidesFile, (error) => {
        throw error
      }, 'win32')
      const [dp0Bare, fileBare] = JSON.parse(await waitForFile(markerBare))
      expect(resolve(dp0Bare)).toBe(resolve(binDir))
      expect(fileBare).toBe(slidesFile)

      // 2. Explicit .cmd name on PATH (e.g. EDITOR=code.cmd)
      const markerCmd = join(dir, 'cmd.json')
      await createShim('slidev-test-editor-cmd.cmd', markerCmd)

      launchEditor('slidev-test-editor-cmd.cmd', slidesFile, (error) => {
        throw error
      }, 'win32')
      const [dp0Cmd, fileCmd] = JSON.parse(await waitForFile(markerCmd))
      expect(resolve(dp0Cmd)).toBe(resolve(binDir))
      expect(fileCmd).toBe(slidesFile)

      // 3. Full path containing spaces to a .cmd shim
      const markerFull = join(dir, 'full.json')
      const fullShim = await createShim('my editor.cmd', markerFull)

      launchEditor(fullShim, slidesFile, (error) => {
        throw error
      }, 'win32')
      const [dp0Full, fileFull] = JSON.parse(await waitForFile(markerFull))
      expect(resolve(dp0Full)).toBe(resolve(binDir))
      expect(fileFull).toBe(slidesFile)
    }
    finally {
      if (prevPath === undefined)
        delete process.env.PATH
      else
        process.env.PATH = prevPath
      await rm(dir, { recursive: true, force: true })
    }
  })
})
