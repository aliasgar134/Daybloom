import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const hostname = process.env.CODEX_PREVIEW_HOST
export default defineConfig({
  plugins: [react()],
  build: { target: 'chrome74', cssTarget: 'chrome74', assetsInlineLimit: 0 },
  server: { allowedHosts: hostname ? [hostname] : [] },
  preview: { allowedHosts: hostname ? [hostname] : [] },
})
