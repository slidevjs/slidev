import type { VirtualModuleTemplate } from './types'
import { join } from 'pathe'

const RE_SETUP_VIRTUAL_ID = /^\/@slidev\/setups\/([\w-]+)$/

export function createSetupTemplate(name: string): VirtualModuleTemplate {
  const id = `/@slidev/setups/${name}`
  return {
    id,
    getContent({ roots, setupRoots = roots }) {
      const imports: string[] = []
      const globs = setupRoots.map((root) => {
        const glob = join(root, `setup/${name}.{ts,js,mts,mjs}`)
        const importName = `__slidev_setup_${imports.length}`
        imports.push(`import ${importName} from ${JSON.stringify(this.makeAbsoluteImportGlob([glob], { import: 'default' }))}`)
        return `Object.values(${importName})[0]`
      })
      return `${imports.join('\n')}\n\nexport default [${globs.join(', ')}].filter(Boolean)`
    },
  }
}

export function resolveSetupTemplate(id: string): VirtualModuleTemplate | undefined {
  const match = id.match(RE_SETUP_VIRTUAL_ID)
  if (!match)
    return undefined
  return createSetupTemplate(match[1])
}
