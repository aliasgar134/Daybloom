// Builds the app, mounted by client-entry.tsx, as one IIFE for the jsdom harness.
// Output goes to a temp directory, outside the repository.
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const here = path.dirname(fileURLToPath(import.meta.url))
export default defineConfig({
  root: path.resolve(here, '../..'),
  logLevel: 'warn',
  plugins: [react()],
  build: {
    lib: { entry: path.join(here, 'client-entry.tsx'), name: 'DaybloomClient', formats: ['iife'], fileName: () => 'client.js' },
    outDir: process.env.DAYBLOOM_FLOW_OUT || path.join(process.env.TMPDIR || '/tmp', 'daybloom-flow'),
    emptyOutDir: true,
    cssCodeSplit: false,
  },
})
