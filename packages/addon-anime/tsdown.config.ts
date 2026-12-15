import { defineConfig } from 'tsdown'
import baseConfig from '../../tsdown.config.ts'

export default defineConfig({
  ...baseConfig,
  entry: {
    index: 'client/index.ts',
    node: 'node/index.ts',
  },
  deps: {
    neverBundle: [
      /@slidev/,
      'animejs',
      'vite',
      'vue',
    ],
  },
})
