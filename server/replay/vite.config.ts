import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

// Bundle the same story modules for Node, omitting only rendering and external I/O.
export default defineConfig({
  publicDir: false,
  resolve: {
    alias: [{
      find: /^\.\/(actors|cockpit|motorist|reach|fundraiser)$/,
      replacement: fileURLToPath(new URL('./headless.ts', import.meta.url)),
    }],
  },
  build: {
    ssr: 'server/replay/worker.ts',
    outDir: '.replay',
    sourcemap: true,
  },
})
