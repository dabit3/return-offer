import { chromium } from 'playwright-core'

// Reuse the Devin browser when available. Each run creates a fresh context.
export async function openBrowser() {
  const endpoint = process.env.CDP_URL || 'http://127.0.0.1:29229'
  const running =
    process.env.CDP_URL ||
    (await fetch(endpoint + '/json/version', {
      signal: AbortSignal.timeout(1500),
    })
      .then((response) => response.ok)
      .catch(() => false))
  if (running) return chromium.connectOverCDP(endpoint, { timeout: 120000 })
  return chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] })
}

export async function useCompactAssets(page, port) {
  if (process.env.COMPACT_ASSETS !== '1') return
  await page.route(
    url => url.hostname === 'localhost' && url.port === port &&
      /^\/(?:models\/[^/]+\.glb|art\/(?!cover\.webp$)[^/]+\.webp|city\/(?:map\.png|peninsula\.webp))$/.test(url.pathname),
    (route) => {
      const url = new URL(route.request().url())
      url.pathname = '/mobile' + url.pathname
      return route.continue({ url: url.href })
    },
  )
}
