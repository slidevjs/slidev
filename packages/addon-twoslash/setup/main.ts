import TwoSlashFloatingVue from '@shikijs/vitepress-twoslash/client'
import { defineAppSetup } from '@slidev/types'

export default defineAppSetup(({ app }) => {
  app.use(TwoSlashFloatingVue as any, { container: '#twoslash-container' })
})
