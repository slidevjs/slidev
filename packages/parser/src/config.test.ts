import { describe, expect, it } from 'vitest'
import { resolveConfig, resolveFonts, verifyConfig } from './config'

describe('resolveFonts preload', () => {
  it('defaults preload to true', () => {
    expect(resolveFonts().preload).toBe(true)
    expect(resolveConfig({}).fonts.preload).toBe(true)
  })

  it('respects explicit preload: false and overrides theme defaults', () => {
    const themeDefaults = {
      defaults: {
        fonts: resolveFonts({ preload: false }),
      },
    }
    expect(resolveFonts({ preload: false }).preload).toBe(false)
    expect(resolveConfig({
      fonts: { preload: false },
    }).fonts.preload).toBe(false)
    expect(resolveConfig({}, themeDefaults).fonts.preload).toBe(false)
    expect(resolveConfig({
      fonts: { preload: true },
    }, themeDefaults).fonts.preload).toBe(true)
  })
})

describe('resolveConfig title', () => {
  it('turns an unquoted numeric title into a string', () => {
    expect(resolveConfig({ title: 2024 }).title).toBe('2024')
    expect(resolveConfig({ title: 0 }).title).toBe('0')
  })

  it('falls back to the default for an empty title', () => {
    expect(resolveConfig({ title: null }).title).toBe('Slidev')
    expect(resolveConfig({ title: '' }).title).toBe('')
  })
})

describe('resolveConfig colorSchema', () => {
  it.each(['light dark', 'dark light'] as const)('accepts "%s"', (colorSchema) => {
    expect(resolveConfig({ colorSchema }).colorSchema).toBe(colorSchema)
  })

  it.each(['auto', 'light', 'dark'] as const)('preserves "%s"', (colorSchema) => {
    expect(resolveConfig({ colorSchema }).colorSchema).toBe(colorSchema)
  })

  it('defaults to auto', () => {
    expect(resolveConfig({}).colorSchema).toBe('auto')
  })

  it('continues to use a single-scheme theme default when the configured scheme is auto', () => {
    expect(resolveConfig({ colorSchema: 'auto' }, { colorSchema: 'dark' }).colorSchema).toBe('dark')
  })
})

describe('resolveConfig fonts', () => {
  it('ignores empty entries from trailing commas', () => {
    const { fonts } = resolveConfig({
      fonts: {
        sans: 'Roboto, ',
        serif: 'Merriweather, ',
        mono: 'Fira Code,',
        math: 'STIX Two Math, ',
        custom: 'Lato, ',
        local: 'Inter,',
        weights: '400,',
      },
    })
    expect(fonts.webfonts).toEqual([
      'Roboto',
      'Merriweather',
      'Fira Code',
      'Lato',
    ])
    expect(fonts.sans[0]).toBe('"Roboto"')
    expect(fonts.sans).not.toContain('""')
    expect(fonts.serif[0]).toBe('"Merriweather"')
    expect(fonts.serif).not.toContain('""')
    expect(fonts.mono[0]).toBe('"Fira Code"')
    expect(fonts.mono).not.toContain('""')
    expect(fonts.math).toEqual(['"STIX Two Math"', 'math'])
    expect(fonts.local).toEqual(['Inter'])
    expect(fonts.weights).toEqual(['400'])
  })

  it('ignores whitespace-only entries and repeated commas in string and array inputs', () => {
    const fromStrings = resolveFonts({
      sans: ' , Roboto , , Open Sans , ',
      serif: '  ,  ',
      math: '  , ',
      weights: ' , 400 , , 700 , ',
      fallbacks: false,
    })
    expect(fromStrings.sans).toEqual(['Roboto', 'Open Sans'])
    expect(fromStrings.serif).toEqual([])
    expect(fromStrings.math).toEqual([])
    expect(fromStrings.weights).toEqual(['400', '700'])

    const fromArrays = resolveFonts({
      sans: ['Roboto', '', '  ', 'Open Sans, '],
      serif: [' , ', 'Georgia'],
      mono: ['Fira Code, , JetBrains Mono'],
      local: ['', '  ', 'Inter, '],
      weights: ['400,', 600, '  ', ''],
      fallbacks: false,
    })
    expect(fromArrays.sans).toEqual(['Roboto', 'Open Sans'])
    expect(fromArrays.serif).toEqual(['Georgia'])
    expect(fromArrays.mono).toEqual(['Fira Code', 'JetBrains Mono'])
    expect(fromArrays.local).toEqual(['Inter'])
    expect(fromArrays.weights).toEqual(['400', '600'])
  })

  it.each([
    [
      'Inter',
      ['Inter'],
    ],
    [
      'Inter, Fira Code,',
      ['Inter', 'Fira Code'],
    ],
    [
      ['Inter', ''],
      ['Inter'],
    ],
  ])('parses %j as webfonts', (webfonts, expected) => {
    const { fonts } = resolveConfig({
      fonts: { sans: 'Roboto', webfonts },
    })
    expect(fonts.webfonts).toEqual(expected)
  })
})

describe('verifyConfig colorSchema', () => {
  it.each([
    ['light', 'dark'],
    ['dark', 'light'],
    ['light dark', 'dark'],
    ['dark light', 'light'],
  ] as const)('warns when "%s" is used with a %s-only theme', (colorSchema, themeColorSchema) => {
    const config = resolveConfig({ colorSchema })
    const warnings: string[] = []

    verifyConfig(config, { colorSchema: themeColorSchema }, warning => warnings.push(warning))

    expect(warnings).toEqual([
      `Color schema "${colorSchema}" is not supported by the theme`,
    ])
  })

  it.each([
    ['light', 'light'],
    ['dark', 'dark'],
    ['light dark', 'both'],
    ['dark light', 'both'],
  ] as const)('does not warn when "%s" is supported by a %s theme', (colorSchema, themeColorSchema) => {
    const config = resolveConfig({ colorSchema })
    const warnings: string[] = []

    verifyConfig(config, { colorSchema: themeColorSchema }, warning => warnings.push(warning))

    expect(warnings).toEqual([])
  })
})
