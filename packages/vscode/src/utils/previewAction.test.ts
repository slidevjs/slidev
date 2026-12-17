import { describe, expect, it } from 'vitest'
import { parsePreviewAction } from './previewAction'

describe('preview actions', () => {
  it.each([
    'start-dev',
    'add-entry',
    'choose-entry',
    'config-port',
  ])('allows %s only without arguments', (command) => {
    const action = { type: 'command', command }
    expect(parsePreviewAction(action)).toEqual({ ...action, args: [] })
    expect(parsePreviewAction({ ...action, args: [] })).toEqual({ ...action, args: [] })
    expect(parsePreviewAction({
      ...action,
      args: [1],
    })).toBeUndefined()
    expect(parsePreviewAction({ ...action, args: null })).toBeUndefined()
  })

  it('requires a filepath and zero-based source index for goto', () => {
    const action = {
      type: 'command',
      command: 'goto',
      args: ['slides.md', 0],
    }
    expect(parsePreviewAction(action)).toEqual(action)
    for (const args of [
      undefined,
      'slides.md',
      [],
      [' ', 1],
      [1, 2],
      ['slides.md', -1],
      ['slides.md', 1.5],
      ['slides.md', '1'],
      ['slides.md', 0, 1],
    ])
      expect(parsePreviewAction({ ...action, args })).toBeUndefined()
    expect(parsePreviewAction({ type: 'command', command: 'next' })).toBeUndefined()
  })

  it('allows only absolute HTTP(S) links', () => {
    for (const url of ['http://localhost:3030/2', 'https://slides.example/#/3'])
      expect(parsePreviewAction({ type: 'open-external', url })).toEqual({ type: 'open-external', url })
    for (const url of [
      null,
      1,
      '/2',
      'https://',
      'file:///slides.md',
      'mailto:example@example.org',
    ])
      expect(parsePreviewAction({ type: 'open-external', url })).toBeUndefined()
  })
})
