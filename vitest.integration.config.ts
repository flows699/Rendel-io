import path from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    // One emulator instance is shared by every file, and each file clears the
    // collections it uses in beforeEach — running files in parallel would let
    // one suite wipe another's fixtures mid-test.
    fileParallelism: false,
    include: ['test/integration/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    alias: {
      '@shared/': path.resolve(__dirname, './shared/'),
      '@/': path.resolve(__dirname, './src/'),
    },
  },
})
