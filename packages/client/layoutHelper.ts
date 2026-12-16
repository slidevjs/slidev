import type { CSSProperties, StyleValue } from 'vue'

/**
 * Resolve urls from frontmatter and append with the base url
 */
export function resolveAssetUrl(url: string) {
  if (url.startsWith('/') && !url.startsWith('//')) {
    const base = import.meta.env.BASE_URL
    if (base && base !== '/' && url.startsWith(base))
      return url
    return base + url.slice(1)
  }
  return url
}

/**
 * Text color to use over a background image.
 *
 * `light` forces white text, `dark` leaves the theme's text color in place.
 */
export type ImageForeground = 'light' | 'dark'

export interface ImageLayoutOptions {
  src: string
  width?: string | number
  height?: string | number
  style?: StyleValue
  class?: any
}

function normalizeCssSize(value?: string | number) {
  if (value == null || value === '')
    return undefined
  return typeof value === 'number'
    ? `${value}px`
    : value
}

export function resolveImageOptions(image?: string | ImageLayoutOptions) {
  const options: Partial<ImageLayoutOptions> = typeof image === 'string'
    ? { src: image || undefined }
    : (image ?? {})
  return {
    src: options.src,
    width: normalizeCssSize(options.width),
    height: normalizeCssSize(options.height),
    style: options.style,
    class: options.class,
  }
}

export function handleBackground(background?: string, dim = false, backgroundSize = 'cover', imageForeground: ImageForeground = 'light'): CSSProperties {
  const isColor = background && (background[0] === '#' || background.startsWith('rgb'))

  const style = {
    background: isColor
      ? background
      : undefined,
    color: (background && !isColor && imageForeground !== 'dark')
      ? 'white'
      : undefined,
    backgroundImage: isColor
      ? undefined
      : background
        ? dim
          ? `linear-gradient(#0005, #0008), url(${resolveAssetUrl(background)})`
          : `url("${resolveAssetUrl(background)}")`
        : undefined,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'center',
    backgroundSize,
  }

  if (!style.background)
    delete style.background

  return style
}
