import { describe, expect, it } from 'vitest'
import { getSlideTitle } from './shared'

function titleOf(title: string, titleTemplate = '%s - Slidev') {
  const config = { title, titleTemplate }
  return getSlideTitle({ config } as any)
}

describe('getSlideTitle', () => {
  it('fills the title into the template', () => {
    expect(titleOf('My **Talk**')).toBe('My Talk - Slidev')
    expect(titleOf('My Talk', 'Conf 2027: %s')).toBe('Conf 2027: My Talk')
    expect(titleOf('Slidev')).toBe('Slidev')
  })

  it.each([
    'How to save $$$',
    'R$& for data science',
    'The $\' and $` variables in Perl',
  ])('keeps the dollar signs of %j', (title) => {
    expect(titleOf(title, '%s | Conf')).toBe(`${title} | Conf`)
  })
})
