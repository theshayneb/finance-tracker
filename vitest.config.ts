import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The obsidian package has no code to import, only types.
  resolve: {
    alias: { obsidian: fileURLToPath(new URL('./tests/obsidian-settings.ts', import.meta.url)) },
  },
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/main.ts',
        'src/view/**',
        'src/modal/**',
        'src/settings/**',
      ],
    },
  },
})
