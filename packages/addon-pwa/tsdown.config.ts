import { defineConfig } from 'tsdown'
import baseConfig from '../../tsdown.config.ts'

export default defineConfig({
  ...baseConfig,
  entry: ['node/index.ts'],
  deps: {
    neverBundle: ['vite'],
  },
})
