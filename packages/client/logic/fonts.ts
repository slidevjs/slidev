import type { ResolvedFontOptions } from '@slidev/types'

const RE_QUOTED_STRING = /^(['"])(.*)\1$/

function normalizeFontFamily(family: string): string {
  return family.trim().replace(RE_QUOTED_STRING, '$2').trim().toLowerCase()
}

export function preloadDeclaredFonts(fonts?: Partial<ResolvedFontOptions>): void {
  if (!fonts || fonts.preload === false || typeof document === 'undefined' || !document.fonts)
    return

  const families = new Set<string>()
  for (const list of [
    fonts.sans,
    fonts.serif,
    fonts.mono,
    fonts.webfonts,
    fonts.local,
  ]) {
    for (const entry of list ?? []) {
      const normalized = normalizeFontFamily(entry)
      if (normalized)
        families.add(normalized)
    }
  }
  if (!families.size)
    return

  const load = () => {
    for (const face of document.fonts) {
      if (face.status === 'unloaded' && families.has(normalizeFontFamily(face.family)))
        void face.load().catch(() => {})
    }
  }

  if (document.readyState === 'complete' || typeof window === 'undefined')
    load()
  else
    window.addEventListener('load', load, { once: true })
}
