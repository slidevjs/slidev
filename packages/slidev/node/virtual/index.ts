import { templateConditionalStyles } from './conditional-styles'
import { templateConfigs } from './configs'
import { templateLegacyRoutes, templateLegacyTitles } from './deprecated'
import { templateGlobalLayers } from './global-layers'
import { templateLayouts } from './layouts'
import { templateNavControls } from './nav-controls'
import { templateShikiBundled } from './shiki-bundled'
import { templateSlides } from './slides'
import { templateTitleRenderer, templateTitleRendererMd } from './titles'

export const templates = [
  templateShikiBundled,
  templateConfigs,
  templateConditionalStyles,
  templateGlobalLayers,
  templateNavControls,
  templateSlides,
  templateLayouts,
  templateTitleRenderer,
  templateTitleRendererMd,

  // Deprecated
  templateLegacyRoutes,
  templateLegacyTitles,
]
