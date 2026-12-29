import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { load } from './fs'

const tempDirs: string[] = []

function createDeck(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'slidev-parser-fs-'))
  tempDirs.push(dir)
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = join(dir, relPath)
    mkdirSync(join(fullPath, '..'), { recursive: true })
    writeFileSync(fullPath, content, 'utf-8')
  }
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('load 2D nested src imports', () => {
  it('starts a new stack for each subsequent nested src import', async () => {
    const dir = createDeck({
      'slides.md': [
        '# Architecture Overview',
        '',
        '---',
        'src: ./deep-dive.md',
        'nested: true',
        '---',
        '',
        '---',
        'src: ./second-dive.md',
        'nested: true',
        '---',
        '',
      ].join('\n'),
      'deep-dive.md': [
        '# Deep 1',
        '',
        '---',
        '',
        '# Deep 2',
        '',
      ].join('\n'),
      'second-dive.md': [
        '# Second 1',
        '',
        '---',
        '',
        '# Second 2',
        '',
      ].join('\n'),
    })

    const { slides } = await load({
      userRoot: dir,
      roots: [dir],
    }, join(dir, 'slides.md'))
    expect(slides.map(s => [s.title, s.gridCol, s.gridRow])).toEqual([
      ['Architecture Overview', 0, 0],
      ['Deep 1', 0, 1],
      ['Deep 2', 0, 2],
      ['Second 1', 1, 0],
      ['Second 2', 1, 1],
    ])
  })

  it('nests a subsequent nested src import under a new parent slide', async () => {
    const dir = createDeck({
      'slides.md': [
        '# Topic 1',
        '',
        '---',
        'src: ./deep-dive.md',
        'nested: true',
        '---',
        '',
        '---',
        '',
        '# Topic 2',
        '',
        '---',
        'src: ./second-dive.md',
        'nested: true',
        '---',
        '',
      ].join('\n'),
      'deep-dive.md': ['# Deep 1', ''].join('\n'),
      'second-dive.md': ['# Second 1', ''].join('\n'),
    })

    const { slides } = await load({
      userRoot: dir,
      roots: [dir],
    }, join(dir, 'slides.md'))
    expect(slides.map(s => [s.title, s.gridCol, s.gridRow])).toEqual([
      ['Topic 1', 0, 0],
      ['Deep 1', 0, 1],
      ['Topic 2', 1, 0],
      ['Second 1', 1, 1],
    ])
  })

  it('keeps slides from a single nested glob import in the same stack', async () => {
    const dir = createDeck({
      'slides.md': [
        '# Overview',
        '',
        '---',
        'src: ./parts/*.md',
        'nested: true',
        '---',
        '',
      ].join('\n'),
      'parts/1-first.md': '# Part 1\n',
      'parts/2-second.md': '# Part 2\n',
    })

    const { slides } = await load({
      userRoot: dir,
      roots: [dir],
    }, join(dir, 'slides.md'))
    expect(slides.map(s => [s.title, s.gridCol, s.gridRow])).toEqual([
      ['Overview', 0, 0],
      ['Part 1', 0, 1],
      ['Part 2', 0, 2],
    ])
  })
})

describe('load detected features', () => {
  it('detects code blocks at the start of an imported file', async () => {
    const dir = createDeck({
      'slides.md': [
        '# Overview',
        '---',
        'src: ./diagram.md',
        '---',
        '',
        '---',
        'src: ./runner.md',
        '---',
        '',
      ].join('\n'),
      // no trailing newline
      'diagram.md': [
        '```mermaid',
        'graph TD',
        '  A --> B',
        '```',
      ].join('\n'),
      'runner.md': [
        '```ts {monaco-run}',
        'import { ref } from \'vue\'',
        '```',
      ].join('\n'),
    })

    const { slides, features } = await load({
      userRoot: dir,
      roots: [dir],
    }, join(dir, 'slides.md'))
    expect(slides).toHaveLength(3)
    expect(features.mermaid).toBe(true)
    expect(features.monaco).toEqual({
      types: ['vue'],
      deps: ['vue'],
    })
  })
})
