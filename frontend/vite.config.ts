/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// A second worktree's app needs ports of its own. backend/run.py reads ACCOUNTABLE_API_PORT too.
const webPort = Number(process.env.ACCOUNTABLE_WEB_PORT || 5173)
const apiPort = process.env.ACCOUNTABLE_API_PORT || '8000'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    port: webPort,
    // Stop if the port is taken. Vite would otherwise move to the next one without being asked.
    strictPort: true,
    proxy: {
      '/api': `http://127.0.0.1:${apiPort}`,
      '/config.json': `http://127.0.0.1:${apiPort}`,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // A stray test.only fails the run instead of quietly skipping every other test.
    allowOnly: false,
    // CSS imports are empty in tests, except index.css, which the contrast test reads raw.
    css: { include: [/index\.css/] },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**'],
      // npm test fails if the unit tests cover less than this.
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
})
