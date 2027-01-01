import { describe, expect, it } from 'vitest'
import { isPresentShortcut, wordCount } from './utils'

describe('isPresentShortcut', () => {
  const key = (key: string, mods: { metaKey?: boolean, ctrlKey?: boolean } = {}) =>
    ({
      key,
      metaKey: false,
      ctrlKey: false,
      ...mods,
    })

  it('matches Google Slides present keys', () => {
    expect(isPresentShortcut(key('Enter', { metaKey: true }))).toBe(true)
    expect(isPresentShortcut(key('F5', { ctrlKey: true }))).toBe(true)
  })

  it('ignores other keys', () => {
    expect(isPresentShortcut(key('Enter'))).toBe(false)
    expect(isPresentShortcut(key('Enter', { ctrlKey: true }))).toBe(false)
    expect(isPresentShortcut(key('F5'))).toBe(false)
    expect(isPresentShortcut(key('F5', { metaKey: true }))).toBe(false)
  })
})

describe('wordCount', () => {
  it.each([
    ['', 0],
    ['--- … !', 0],
    ['It\'s a well-known `v-click` example', 5],
    ['Café très agréable', 3],
    ['Łódź leży w Polsce', 4],
    ['Xin chào các bạn, đây là slide đầu tiên', 9],
    ['Привет, большой мир', 3],
    ['مرحبًا بالعالم الكبير', 3],
    ['שלום עולם', 2],
    ['नमस्ते दुनिया', 2],
    ['สวัสดีชาวโลก', 3],
    ['你好，世界', 4],
    ['スライド 1 です', 7],
    ['안녕하세요', 5],
    ['Slidev 是一个幻灯片工具', 9],
  ])('%j', (text, count) => {
    expect(wordCount(text)).toBe(count)
  })
})
