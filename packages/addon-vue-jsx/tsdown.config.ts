import { defineConfig } from 'tsdown'
import baseConfig from '../../tsdown.config.ts'

export default defineConfig({
  ...baseConfig,
  entry: {
    index: 'node/index.ts',
  },
  deps: {
    neverBundle: [
      /@slidev/,
      '@vitejs/plugin-vue-jsx',
      'vite',
    ],
  },
})
