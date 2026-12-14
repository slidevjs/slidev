import { afterEach, describe, expect, it, vi } from 'vitest'
import { preloadDeclaredFonts } from './fonts'

interface MockFontFace {
  family: string
  status: FontFaceLoadStatus
  load: ReturnType<typeof vi.fn>
}

function createFace(
  family: string,
  status: FontFaceLoadStatus = 'unloaded',
  loadImpl?: () => Promise<unknown>,
): MockFontFace {
  return {
    family,
    status,
    load: vi.fn(loadImpl ?? (() => Promise.resolve())),
  }
}

function stubBrowser(faces: MockFontFace[], readyState: DocumentReadyState = 'complete') {
  const listeners = new Map<string, Array<() => void>>()
  const addEventListener = vi.fn((event: string, listener: () => void) => {
    const list = listeners.get(event) ?? []
    list.push(listener)
    listeners.set(event, list)
  })

  vi.stubGlobal('document', {
    readyState,
    fonts: new Set(faces),
  })
  vi.stubGlobal('window', {
    addEventListener,
  })

  return {
    addEventListener,
    dispatchLoad() {
      for (const listener of listeners.get('load') ?? [])
        listener()
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('preloadDeclaredFonts', () => {
  it('loads only unloaded faces matching declared families case-insensitively and across quote styles', () => {
    const interLoaded = createFace('Inter', 'loaded')
    const interBold = createFace('inter', 'unloaded')
    const serifFace = createFace('\'PT Serif\'', 'unloaded')
    const firaCode = createFace('"Fira Code"', 'unloaded')
    const localFace = createFace('"O\'Reilly Local"', 'unloaded')
    const customWebfont = createFace('ANTON', 'unloaded')
    const loadingFace = createFace('Inter', 'loading')
    const unrelatedFace = createFace('KaTeX_Main', 'unloaded')

    stubBrowser([
      interLoaded,
      interBold,
      serifFace,
      firaCode,
      localFace,
      customWebfont,
      loadingFace,
      unrelatedFace,
    ])

    preloadDeclaredFonts({
      sans: ['  "Inter"  ', '""', ''],
      serif: ['PT Serif'],
      mono: ['Fira Code'],
      local: ['O\'Reilly Local'],
      webfonts: ['Anton'],
      preload: true,
    })

    expect(interLoaded.load).not.toHaveBeenCalled()
    expect(loadingFace.load).not.toHaveBeenCalled()
    expect(unrelatedFace.load).not.toHaveBeenCalled()
    expect(interBold.load).toHaveBeenCalledTimes(1)
    expect(serifFace.load).toHaveBeenCalledTimes(1)
    expect(firaCode.load).toHaveBeenCalledTimes(1)
    expect(localFace.load).toHaveBeenCalledTimes(1)
    expect(customWebfont.load).toHaveBeenCalledTimes(1)
  })

  it('waits for window load event when document is not yet complete', () => {
    const face = createFace('"Fira Code"', 'unloaded')
    const browser = stubBrowser([face], 'interactive')

    preloadDeclaredFonts({
      mono: ['"Fira Code"'],
      preload: true,
    })

    expect(face.load).not.toHaveBeenCalled()
    expect(browser.addEventListener).toHaveBeenCalledWith('load', expect.any(Function), { once: true })

    browser.dispatchLoad()
    expect(face.load).toHaveBeenCalledTimes(1)
  })

  it('swallows face.load() rejections safely', async () => {
    const failingFace = createFace('Inter', 'unloaded', () => Promise.reject(new Error('network error')))
    const healthyFace = createFace('"Fira Code"', 'unloaded')
    stubBrowser([failingFace, healthyFace])

    preloadDeclaredFonts({
      sans: ['Inter'],
      mono: ['Fira Code'],
      preload: true,
    })

    await Promise.resolve()
    await Promise.resolve()

    expect(failingFace.load).toHaveBeenCalledTimes(1)
    expect(healthyFace.load).toHaveBeenCalledTimes(1)
  })

  it('skips preloading when fonts.preload is false', () => {
    const face = createFace('Inter', 'unloaded')
    const browser = stubBrowser([face], 'interactive')

    preloadDeclaredFonts({
      sans: ['Inter'],
      preload: false,
    })

    expect(face.load).not.toHaveBeenCalled()
    expect(browser.addEventListener).not.toHaveBeenCalled()
  })
})
