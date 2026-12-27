import { defineCodeblockTransformer, defineTransformersSetup } from '@slidev/types'
import { encode as encodePlantUml } from 'plantuml-encoder'

const RE_PLANT_UML = /^plantuml\s*(\{[^\n]*\})?/

export const plantUmlTransformer = defineCodeblockTransformer(async ({ info, code, options: { data: { config: { plantUmlServer } } } }) => {
  const match = info.match(RE_PLANT_UML)
  if (!match)
    return
  const [, options] = match
  const optionsProp = options
    ? `v-bind="${options.replaceAll('"', '&quot;')}"`
    : ''
  const encoded = encodePlantUml(code.trim())
  const serverProp = plantUmlServer === undefined
    ? ''
    : ` server=${JSON.stringify(plantUmlServer)}`
  return `<PlantUml ${optionsProp} code="${encoded}"${serverProp} />`
})

export const setupTransformers = defineTransformersSetup(() => ({
  codeblocks: [plantUmlTransformer],
}))
