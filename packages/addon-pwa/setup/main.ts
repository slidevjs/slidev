import { defineAppSetup } from '@slidev/types'
import { createApp } from 'vue'
import { setupPWA } from '../client/pwa'
import PwaIndicator from '../client/PwaIndicator.vue'

export default defineAppSetup(() => {
  if (typeof document !== 'undefined') {
    const container = document.createElement('div')
    container.dataset.slidevPwaIndicator = ''
    document.body.appendChild(container)
    createApp(PwaIndicator).mount(container)
  }
  setupPWA()
})
