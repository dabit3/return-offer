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
