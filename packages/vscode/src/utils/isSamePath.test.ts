import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slash } from '@antfu/utils'
import { describe, expect, it } from 'vitest'
import { isSamePath } from './isSamePath'

describe('isSamePath', () => {
  it('compares Windows absolute paths case-insensitively', () => {
    expect(isSamePath('c:\\work\\deck\\slides.md', 'C:/Work/Deck/slides.md')).toBe(true)
  })

  it('normalizes Windows path separators', () => {
    expect(isSamePath('C:\\Work/Deck\\slides.md', 'c:/work\\deck/slides.md')).toBe(true)
  })

  it('keeps distinct Windows paths separate', () => {
    expect(isSamePath('C:/Work/Deck/slides.md', 'C:/Work/Other/slides.md')).toBe(false)
  })

  it('compares POSIX paths case-sensitively', () => {
    expect(isSamePath('/work/deck/slides.md', '/Work/Deck/slides.md')).toBe(false)
  })

  it('matches paths pointing to the same file through a symlinked directory', () => {
    const base = mkdtempSync(join(tmpdir(), 'slidev-same-path-'))
    try {
      const realDir = join(base, 'real')
      const linkDir = join(base, 'link')
      mkdirSync(realDir)
      const realFile = join(realDir, 'slides.md')
      writeFileSync(realFile, '# Slidev\n')
      symlinkSync(realDir, linkDir, process.platform === 'win32'
        ? 'junction'
        : 'dir')

      expect(isSamePath(slash(join(linkDir, 'slides.md')), slash(realFile))).toBe(true)
    }
    finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it.skipIf(process.platform === 'win32')('matches a symlinked entry file with its target', () => {
    const base = mkdtempSync(join(tmpdir(), 'slidev-same-file-'))
    try {
      const realFile = join(base, 'real-slides.md')
      const linkFile = join(base, 'slides.md')
      writeFileSync(realFile, '# Slidev\n')
      symlinkSync(realFile, linkFile, 'file')

      expect(isSamePath(slash(linkFile), slash(realFile))).toBe(true)
    }
    finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})
