import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@': path.join(ROOT_DIR, 'src'),
      '@easy-rss/shared': path.join(ROOT_DIR, '../../packages/shared/src/index.ts'),
    },
  },
})
