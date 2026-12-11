import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // The browser-test server (port 3201) uses its own cache so it can run next to the dev server.
  cacheDir: process.env.YIELD_VITE_CACHE ?? 'node_modules/.vite',
  server: { host: '127.0.0.1', port: 3200, strictPort: true },
  preview: { host: '127.0.0.1', port: 3200, strictPort: true },
  resolve: { tsconfigPaths: true },
  plugins: [tailwindcss(), tanstackStart(), viteReact()],
  ssr: {
    // PGlite ships its own WASM and data files; load it from node_modules instead of bundling.
    external: ['@electric-sql/pglite'],
  },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
})
