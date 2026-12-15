import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleBackground, resolveAssetUrl, resolveImageOptions } from './layoutHelper'

describe('resolveAssetUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('resolves root-relative paths with the default / base', () => {
    expect(resolveAssetUrl('/photo.png')).toBe('/photo.png')
    expect(resolveAssetUrl('https://example.com/photo.png')).toBe('https://example.com/photo.png')
    expect(resolveAssetUrl('//cdn.example.com/photo.png')).toBe('//cdn.example.com/photo.png')
    expect(resolveAssetUrl('./photo.png')).toBe('./photo.png')
  })

  it('prefixes root-relative paths with a custom BASE_URL without double-prefixing', () => {
    vi.stubEnv('BASE_URL', '/talk/')
    expect(resolveAssetUrl('/photo.png')).toBe('/talk/photo.png')
    expect(resolveAssetUrl('/talk/photo.png')).toBe('/talk/photo.png')
    expect(resolveAssetUrl('/talks/photo.png')).toBe('/talk/talks/photo.png')
    expect(resolveAssetUrl('https://example.com/photo.png')).toBe('https://example.com/photo.png')
    expect(resolveAssetUrl('//cdn.example.com/photo.png')).toBe('//cdn.example.com/photo.png')
  })
})

describe('handleBackground', () => {
  it('forces white text over an image by default', () => {
    expect(handleBackground('/photo.png').color).toBe('white')
    expect(handleBackground('/photo.png', false, 'cover', 'light').color).toBe('white')
  })

  it('keeps the theme text color over an image with imageForeground: dark', () => {
    const style = handleBackground('/photo.png', false, 'cover', 'dark')
    expect(style.color).toBeUndefined()
    expect(style.backgroundImage).toContain('photo.png')
  })

  it('never sets a text color for a color background', () => {
    expect(handleBackground('#123456').color).toBeUndefined()
    expect(handleBackground('rgb(0, 0, 0)', false, 'cover', 'light').color).toBeUndefined()
  })
})

describe('resolveImageOptions', () => {
  it('returns undefined fields for undefined or empty string', () => {
    expect(resolveImageOptions()).toEqual({
      src: undefined,
      width: undefined,
      height: undefined,
      style: undefined,
      class: undefined,
    })
    expect(resolveImageOptions('')).toEqual({
      src: undefined,
      width: undefined,
      height: undefined,
      style: undefined,
      class: undefined,
    })
  })

  it('normalizes string image prop to src', () => {
    expect(resolveImageOptions('/photo.png')).toEqual({
      src: '/photo.png',
      width: undefined,
      height: undefined,
      style: undefined,
      class: undefined,
    })
  })

  it('preserves object options and normalizes numeric sizes to px', () => {
    expect(resolveImageOptions({
      src: '/photo.png',
      width: '30%',
      height: 240,
      style: { opacity: 0.5 },
      class: 'rounded-lg',
    })).toEqual({
      src: '/photo.png',
      width: '30%',
      height: '240px',
      style: { opacity: 0.5 },
      class: 'rounded-lg',
    })
  })

  it('supports zero numeric size and ignores empty size strings', () => {
    expect(resolveImageOptions({
      src: '/photo.png',
      width: 0,
      height: '',
      style: 'border-radius: 8px',
    })).toEqual({
      src: '/photo.png',
      width: '0px',
      height: undefined,
      style: 'border-radius: 8px',
      class: undefined,
    })
  })
})
