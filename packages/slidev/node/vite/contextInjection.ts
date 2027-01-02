import type { Plugin } from 'vite'
import { parse, rewriteDefault } from 'vue/compiler-sfc'
import { templateImportContextUtils, templateInitContext, templateInjectionMarker } from './common'

const RE_EXPORT_DEFAULT_OBJECT = /export\s+default\s+\{/
const RE_INJECT_OPTION = /.*inject\s*:\s*([[{])/
const RE_VUE_FILE = /\.vue$/
const RE_CLIENT_FILE = /\/(?:@slidev\/client|packages\/client)\//

/**
 * Inject `$slidev` into the script block of a Vue component
 */
export function createContextInjectionPlugin(): Plugin {
  return {
    name: 'slidev:context-injection',
    transform: {
      filter: {
        id: { include: RE_VUE_FILE, exclude: RE_CLIENT_FILE },
      },
      async handler(code, id) {
        if (!RE_VUE_FILE.test(id) || RE_CLIENT_FILE.test(id))
          return
        if (code.includes(templateInjectionMarker) || code.includes('useSlideContext()'))
          return code // Assume that the context is already imported and used
        const imports = [
          templateImportContextUtils,
          templateInitContext,
          templateInjectionMarker,
        ]

        // Find all <script> blocks
        const matchScripts = [
          ...code.matchAll(/<script([^>]*)>/g),
        ]
        // Find the <script ... setup> block
        const setupScriptMatch = [
          ...code.matchAll(/<script([^>]*)setup([^>]*)>/g),
        ].at(0)
        if (setupScriptMatch) {
        // Only inject into the <script setup> block
          const setupTag = setupScriptMatch[0]
          const setupTagIndex = setupScriptMatch.index || 0
          const setupTagEnd = setupTagIndex + setupTag.length
          // Insert imports right after the <script setup ...> tag
          return `${code.slice(0, setupTagEnd)}\n${imports.join('\n')}\n${code.slice(setupTagEnd)}`
        }
        else if (!setupScriptMatch && matchScripts.length === 1) {
        // not a setup script
          const matchExport = code.match(RE_EXPORT_DEFAULT_OBJECT)
          if (matchExport) {
          // script exports a component
            const exportIndex = (matchExport.index || 0) + matchExport[0].length
            let component = code.slice(exportIndex)
            component = component.slice(0, component.indexOf('</script>'))

            const scriptIndex = (matchScripts[0].index || 0) + matchScripts[0][0].length
            const provideImport = '\nimport { injectionSlidevContext } from "@slidev/client/constants.ts"\n'
            code = `${code.slice(0, scriptIndex)}${provideImport}${code.slice(scriptIndex)}`

            let injectIndex = exportIndex + provideImport.length
            let injectObject = '$slidev: { from: injectionSlidevContext },'
            const matchInject = component.match(RE_INJECT_OPTION)
            if (matchInject) {
            // component has a inject option
              injectIndex += (matchInject.index || 0) + matchInject[0].length
              if (matchInject[1] === '[') {
              // inject option in array
                let injects = component.slice((matchInject.index || 0) + matchInject[0].length)
                const injectEndIndex = injects.indexOf(']')
                injects = injects.slice(0, injectEndIndex)
                injectObject += injects.split(',').map(inject => `${inject}: {from: ${inject}}`).join(',')
                return `${code.slice(0, injectIndex - 1)}{\n${injectObject}\n}${code.slice(injectIndex + injectEndIndex + 1)}`
              }
              else {
              // inject option in object
                return `${code.slice(0, injectIndex)}\n${injectObject}\n${code.slice(injectIndex)}`
              }
            }
            // add inject option
            return `${code.slice(0, injectIndex)}\ninject: { ${injectObject} },\n${code.slice(injectIndex)}`
          }

          const { script } = parse(code, { sourceMap: false }).descriptor
          if (script?.lang && !script.src) {
            const { content, lang, loc } = script
            try {
              // a `<script setup>` needs the same `lang` and would replace the `setup()` of the component
              return [
                code.slice(0, loc.start.offset),
                '\nimport { withSlideContext as _withSlideContext } from "@slidev/client/context.ts"\n',
                rewriteDefault(content, '_slidevComponent', lang.startsWith('ts')
                  ? ['typescript', 'decorators-legacy']
                  : []),
                '\nexport default _withSlideContext(_slidevComponent)\n',
                code.slice(loc.end.offset),
              ].join('')
            }
            catch {
              return // syntax errors are reported by the Vue plugin
            }
          }
        }
        // no setup script and not a vue component
        return `<script setup>\n${imports.join('\n')}\n</script>\n${code}`
      },
    },
  }
}
