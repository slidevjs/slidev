import type { VirtualModuleTemplate } from './types'
import { join } from 'pathe'

const id = '/@slidev/conditional-styles'

export const templateConditionalStyles: VirtualModuleTemplate = {
  id,
  async getContent({ roots }) {
    const imports: string[] = []

    for (const root of roots) {
      const importPath = this.makeAbsoluteImportGlob([
        join(root, 'styles/index.{ts,js,css}'),
        join(root, 'styles.{ts,js,css}'),
        join(root, 'style.{ts,js,css}'),
      ])
      imports.push(`import ${JSON.stringify(importPath)}`)
    }

    return imports.join('\n')
  },
}
