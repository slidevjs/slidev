import { realpathSync } from 'node:fs'

const windowsAbsolutePathRE = /^[A-Z]:[\\/]/i

function normalizePath(path: string) {
  if (!windowsAbsolutePathRE.test(path))
    return path

  return path.replaceAll('\\', '/').toLowerCase()
}

function tryRealpath(path: string) {
  try {
    return realpathSync.native(path)
  }
  catch {
    return path
  }
}

export function isSamePath(a: string, b: string) {
  if (normalizePath(a) === normalizePath(b))
    return true

  const realA = tryRealpath(a)
  const realB = tryRealpath(b)
  if (realA === a && realB === b)
    return false

  return normalizePath(realA) === normalizePath(realB)
}
