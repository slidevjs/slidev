export {
  useAnime,
  useAnimeTimeline,
} from './composables'
export type {
  AnimeControls,
  AnimeParamsSource,
  AnimeTargetSource,
  UseAnimeOptions,
  UseAnimeReturn,
  UseAnimeTimelineOptions,
  UseAnimeTimelineReturn,
} from './composables'

export {
  createVAnimeDirective,
} from './directive'
export type {
  AnimeDirectiveProps,
  AnimeVariant,
} from './directive'

export {
  animate,
  createSpring,
  createTimeline,
  eases,
  splitText,
  spring,
  stagger,
  svg,
  utils,
} from 'animejs'
export type {
  AnimationParams,
  JSAnimation,
  Spring,
  SpringParams,
  StaggerParams,
  TargetsParam,
  Timeline,
  TimelineParams,
} from 'animejs'
