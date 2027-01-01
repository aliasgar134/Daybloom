import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    lib: { entry: '.tmp/client-entry.tsx', name: 'DaybloomTest', formats: ['iife'], fileName: () => 'client.js' },
    outDir: '.tmp/client',
    emptyOutDir: true,
    minify: false,
  },
})
