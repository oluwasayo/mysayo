import { defineConfig } from 'vitest/config'
import { sharedTestConfig, sharedViteConfig } from '../../../vite.shared.js'

export default defineConfig({
  ...sharedViteConfig,
  test: {
    ...sharedTestConfig,
    environment: 'node',
    fileParallelism: false,
    hookTimeout: 120_000,
    include: ['src/**/*.test.ts'],
    name: 'server',
    testTimeout: 60_000,
  },
})
