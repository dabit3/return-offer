import { defineConfig } from 'vite'
import { readFile } from 'node:fs/promises'
import { fundraises } from './server/http.ts'
import { mobileAssets } from './tools/mobile.ts'

export default defineConfig({
  base: './',
  plugins: [{
    name: 'return-offer-mobile-textures',
    async config(_config, { isPreview, mode }) {
      if (!isPreview && mode !== 'test') await mobileAssets()
    },
  }, {
    name: 'return-offer-fundraises',
    configureServer(server) {
      const scores = fundraises(async () => server.transformIndexHtml('/receipt.html', await readFile('receipt.html', 'utf8')))
      server.middlewares.use(scores.handle)
      server.httpServer?.once('close', scores.close)
    },
    configurePreviewServer(server) {
      const scores = fundraises()
      server.middlewares.use(scores.handle)
      server.httpServer.once('close', scores.close)
    },
  }],
  build: { rolldownOptions: { input: ['index.html', 'receipt.html'] } },
  server: { allowedHosts: ['.devinapps.com'] },
})
