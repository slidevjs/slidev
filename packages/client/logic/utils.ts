import { parseRangeString } from '@slidev/parser/core'

export function makeId(length = 5) {
  const result = []
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
  const charactersLength = characters.length
  for (let i = 0; i < length; i++)
    result.push(characters.charAt(Math.floor(Math.random() * charactersLength)))
  return result.join('')
}

export function updateCodeHighlightRange(
  rangeStr: string,
  linesCount: number,
  startLine: number,
  getTokenOfLine: (line: number) => Element[],
) {
  const highlights: number[] = parseRangeString(linesCount + startLine - 1, rangeStr)
  for (let line = 0; line < linesCount; line++) {
    const tokens = getTokenOfLine(line)
    const isHighlighted = highlights.includes(line + startLine)
    for (const token of tokens) {
      // token.classList.toggle(CLASS_VCLICK_TARGET, true)
      token.classList.toggle('slidev-code-highlighted', isHighlighted)
      token.classList.toggle('slidev-code-dishonored', !isHighlighted)

      // for backward compatibility
      token.classList.toggle('highlighted', isHighlighted)
      token.classList.toggle('dishonored', !isHighlighted)
    }
  }
}

/**
 * Google Slides' "Present" keys: Cmd+Enter (macOS) and Ctrl+F5 (Windows/Linux).
 * Checks the modifier flag on the event itself, because clickers (e.g. Logitech Spotlight)
 * send it without a separate modifier keydown, which `useMagicKeys` combos miss.
 */
export function isPresentShortcut(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey'>) {
  return (e.key === 'Enter' && e.metaKey) || (e.key === 'F5' && e.ctrlKey)
}

const RE_CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

/**
 * Chinese, Japanese and Korean are counted by character, other languages by word.
 */
export function wordCount(str: string) {
  let count = 0
  // A hyphenated word is one word
  for (const { segment, isWordLike } of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(str.replaceAll('-', ''))) {
    if (isWordLike) {
      count += RE_CJK.test(segment)
        ? [...segment].length
        : 1
    }
  }
  return count
}
