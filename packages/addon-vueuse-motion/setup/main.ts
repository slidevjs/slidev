import { defineAppSetup } from '@slidev/types'
import { createVMotionDirectives } from '../client/v-motion'

export default defineAppSetup(({ app }) => {
  app.use(createVMotionDirectives())
})
