import { openBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const [
  folder = 'prod-smoke',
  port = '3000',
  mode = 'phone',
  ids = 'steiner,mission,steiner,obscura,steiner',
] = process.argv.slice(2)
const mobile = mode === 'phone'
const out = 'shots/' + folder
await mkdir(out, { recursive: true })
const browser = await openBrowser()
const ctx = await browser.newContext({
  viewport: mobile ? { width: 852, height: 393 } : { width: 1600, height: 900 },
  deviceScaleFactor: mobile ? 2 : 1,
  hasTouch: mobile,
  isMobile: mobile,
})
const page = await ctx.newPage()
const cdp = await ctx.newCDPSession(page)
const bad = []
page.on('console', (m) => {
  if (m.type() === 'error' || /GL_INVALID|source data has been detached|Could not load/.test(m.text()))
    bad.push(m.text())
})
page.on('pageerror', (e) => bad.push(e.message))
page.on('response', (r) => {
  if (!r.ok() && r.status() !== 304) bad.push(r.url())
})
const map = async () => {
  if (mobile) await page.touchscreen.tap(810, 39)
  else await page.keyboard.press('m')
}
const act = async (el) => {
  if (mobile) await el.tap()
  else await el.click()
}
const frame = async (tag) => await page.screenshot({ path: out + '/' + tag + '.png', timeout: 30000 })
const snapshot = async () => {
  const timing = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((e) => [new URL(e.name).pathname, e.encodedBodySize]),
  )
  const requests = {},
    groups = {}
  for (const [src, size] of timing) {
    requests[src] = (requests[src] || 0) + 1
    const group = src.split('/')[1]
    groups[group] = (groups[group] || 0) + size
  }
  console.log('transfers', Object.values(groups).reduce((a, b) => a + b, 0) / 1048576, groups)
  const match = Object.keys(requests).filter((path) => path.endsWith('.glb'))
  const repeated = match.filter((path) => requests[path] > 1)
  const wrong = match.filter((path) => mobile !== path.startsWith('/mobile/'))
  console.log('models', match.length, 'repeated', repeated, 'wrong path', wrong)
  assert.equal(repeated.length + wrong.length, 0)
  for (const key of ['baywindow', 'victoria', 'victorb', 'victorc', 'victord'])
    assert.ok(!match.some((path) => path.endsWith('/' + key + '.glb')))
  for (const name of ['trees', 'buildings', 'sites']) assert.equal(requests['/city/' + name + '.gz'], 1)
  assert.equal(match.filter((src) => src.endsWith('/ficus.glb')).length, 1)
  return match
}
try {
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await page.addInitScript(() => performance.setResourceTimingBufferSize(5000))
  // This harness starts from the opening mission, not the first-launch flyover.
  await page.addInitScript(() => localStorage.setItem('return-offer.flyover.v1', '1'))
  await page.goto('http://localhost:' + port + '/')
  await page.locator('#intro').waitFor({ state: 'detached', timeout: 90000 })
  await frame('intro')
  if (!mobile) {
    await page.locator('#world').evaluate(canvas => {
      const gl = canvas.getContext('webgl2')
      const extension = gl.getExtension('WEBGL_lose_context')
      if (!extension) throw Error('WEBGL_lose_context is unavailable')
      canvas.addEventListener('webglcontextlost', () => setTimeout(() => extension.restoreContext(), 250), { once: true })
      canvas.addEventListener('webglcontextrestored', () => {
        canvas.dataset.contextRestored = 'true'
      }, { once: true })
      extension.loseContext()
    })
    await page.locator('#world[data-context-restored="true"]').waitFor({ timeout: 30000 })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await frame('context-restored')
    console.log('Desktop WebGL context restored')
  }
  await snapshot()
  let i = 0
  for (const id of ids.split(',')) {
    await map()
    await page.evaluate(async () => {
      for (let j = 0; j < 8; j++) await new Promise(requestAnimationFrame)
    })
    await frame('post-map' + i)
    console.log(
      id,
      await page.evaluate(() => [
        innerWidth,
        innerHeight,
        document.querySelector('#menu').hidden,
        document.querySelector('#map').hidden,
      ]),
    )
    if (await page.locator('#menu').isHidden()) throw Error('map did not open')
    const dest = page.locator('#stops button[data-id="' + id + '"]')
    await dest.evaluate(button => { button.closest('details').open = true })
    await act(dest)
    if (!i) await frame('map')
    await act(page.locator('[data-action="travel"]'))
    await page.locator('#transit').waitFor({ state: 'hidden', timeout: 60000 })
    await page.evaluate(async () => {
      for (let j = 0; j < 28; j++) await new Promise(requestAnimationFrame)
    })
    await frame(id + i++)
  }
  const match = await snapshot()
  if (ids.includes('steiner')) assert.equal(match.filter((src) => src.endsWith('/postcard.glb')).length, 1)
  assert.deepEqual(bad, [])
  console.log('Clean production visit passed', mode)
} finally {
  console.log('errors', bad)
  await ctx.close()
  await browser.close()
}
