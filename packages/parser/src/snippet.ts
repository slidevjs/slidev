import { dirname, resolve } from 'pathe'

// eslint-disable-next-line regexp/no-super-linear-backtracking
export const RE_SNIPPET_IMPORT = /^<<<[ \t]*(\S.*?)(#[\w-]+)?[ \t]*(?:[ \t](\S+?))?[ \t]*(\{.*)?$/

export function resolveSnippetPath(filepath: string, userRoot: string, sourceFile: string) {
  return filepath.startsWith('@/')
    ? resolve(userRoot, filepath.slice(2))
    : resolve(dirname(sourceFile), filepath)
}
