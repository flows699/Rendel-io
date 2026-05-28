import path from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/integration/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    alias: {
      '@shared/': path.resolve(__dirname, './shared/'),
      '@/': path.resolve(__dirname, './src/'),
    },
  },
})
