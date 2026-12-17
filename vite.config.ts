import process from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const host = process.env.VITUL_DEV_HOST

export default defineConfig({
  base: './',
  clearScreen: false,
  plugins: [react()],
  server: {
    host: host || false,
    port: 1420,
    strictPort: true,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-vitul/**', '**/backend/**', '**/vendor/**'] },
  },
})
