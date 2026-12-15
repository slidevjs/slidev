export { addonRoot, createMonacoTypesLoader } from './monacoTypes'
export { createMonacoWriterPlugin, monacoWriterWhitelist } from './monacoWrite'
export { createPatchMonacoSourceMapPlugin } from './patchMonacoSourceMap'
export { monacoTransformer, setupTransformers } from './transformer'
export {
  createMonacoVirtualPlugin,
  generateMonacoRunDepsModule,
  generateMonacoTypesModule,
  VIRTUAL_MONACO_RUN_DEPS_ID,
  VIRTUAL_MONACO_TYPES_ID,
} from './virtual'
export {
  createMonacoConfigPlugin,
  extractMonacoBlockLanguages,
  default as setupVitePlugins,
} from './vitePlugins'
