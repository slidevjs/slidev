import type { Awaitable } from '@antfu/utils'
import { pathToFileURL } from 'node:url'
import { join } from 'pathe'
import { resolveSourceFiles } from '../resolver'
import { loadModule } from '../utils'

const RE_JS_TS_EXT = /\.[cm]?[jt]s$/
const RE_JS_EXT = /\.[cm]?js$/

async function importSetupModule<T>(absolutePath: string): Promise<T> {
  if (RE_JS_EXT.test(absolutePath)) {
    try {
      return await import(pathToFileURL(absolutePath).href) as T
    }
    catch {
      return await loadModule<T>(absolutePath)
    }
  }
  return await loadModule<T>(absolutePath)
}

export async function loadSetups<F extends (...args: any) => any>(
  roots: string[],
  filename: string,
  args: Parameters<F>,
  extraLoader?: (root: string) => ReturnType<F>[],
) {
  const stem = filename.replace(RE_JS_TS_EXT, '')
  return await Promise.all(roots.flatMap((root) => {
    const tasks: Awaitable<ReturnType<F>>[] = []
    const [setupPath] = resolveSourceFiles([root], join('setup', stem))
    if (setupPath) {
      tasks.push(importSetupModule<{ default: F }>(setupPath).then(mod => mod.default(...args)))
    }
    if (extraLoader) {
      tasks.push(...extraLoader(root))
    }
    return tasks
  }))
}
