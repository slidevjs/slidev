import { defineAppSetup } from '@slidev/types'
import { createVAnimeDirective } from '../client/directive'

export default defineAppSetup(({ app }) => {
  app.use(createVAnimeDirective())
})
