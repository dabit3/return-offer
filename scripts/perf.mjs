// Measures cold load, frame pacing along a fixed route, and memory for the
// production build served on PORT. Usage: node scripts/perf.mjs PORT [desktop|phone] [Mbps]
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

const [port = '3000', device = 'desktop', mbps = '0'] = process.argv.slice(2)
const phone = device === 'phone'
const browser = await chromium.launch({
  executablePath: process.env.CHROME, channel: process.env.CHROME ? undefined : 'chrome',
  headless: process.env.HEADED !== '1',
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl', '--enable-precise-memory-info', '--js-flags=--expose-gc'],
})
const round = (n, d = 1) => +n.toFixed(d)
const percentile = (list, p) => list.length ? list[Math.min(list.length - 1, Math.floor(list.length * p))] : 0
// Paths are [x, z] waypoints, walked at the given speed in metres per second.
const routes = {
  presidio: [[-2100, -5440], [-1500, -5300], [-900, -5200]],
  downtown: [[3500, -4300], [3100, -3900], [2600, -3400], [2200, -3000]],
  mission: [[1900, -900], [1900, -300], [1900, 300]],
}

try {
  const context = await browser.newContext(phone
    ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }
    : { viewport: { width: 1600, height: 900 } })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  const system = await browser.newBrowserCDPSession()
  let bytes = 0, requests = 0, errors = 0
  await cdp.send('Network.enable')
  cdp.on('Network.loadingFinished', e => { if (e.encodedDataLength) { bytes += e.encodedDataLength; requests++ } })
  page.on('pageerror', e => { errors++; console.error(e) })
  page.on('crash', () => { errors++; console.error('Renderer crashed') })
  page.on('console', m => { if (m.type() === 'error') { errors++; console.error(m.text().slice(0, 500)) } })
  if (+mbps) await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 40, downloadThroughput: +mbps * 125000, uploadThroughput: 1e6,
  })
  if (phone) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.CPU_RATE || 4) })
  await page.addInitScript(() => {
    localStorage.setItem('return-offer.progress.v1', JSON.stringify({ completed: ['localhost'], position: { x: -2100, z: -5440, yaw: 1 } }))
    window.addEventListener('blur', e => { if (e.target === window) e.stopImmediatePropagation() }, true)
    window.longTasks = []
    new PerformanceObserver(list => { for (const e of list.getEntries()) window.longTasks.push(e.duration) })
      .observe({ type: 'longtask', buffered: true })
    const intro = () => {
      const el = document.querySelector('#intro')
      if (el?.classList.contains('ready')) window.readyAt = performance.now()
      else setTimeout(intro, 10)
    }
    addEventListener('DOMContentLoaded', intro)
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = fn => raf(now => {
      window.beforeFrame?.(now)
      const start = performance.now()
      fn(now)
      window.afterFrame?.(now, performance.now() - start)
    })
  })
  const memory = async label => {
    await cdp.send('HeapProfiler.collectGarbage')
    const heap = await cdp.send('Runtime.getHeapUsage')
    const { processInfo } = await system.send('SystemInfo.getProcessInfo')
    const pss = {}
    for (const { id, type } of processInfo) {
      const text = await readFile('/proc/' + id + '/smaps_rollup', 'utf8').catch(() => '')
      pss[type] = Math.max(pss[type] ?? 0, Math.round(+(text.match(/^Pss:\s+(\d+)/m)?.[1] ?? 0) / 1024))
    }
    const gl = await page.evaluate(() => {
      const { memory, programs } = game.view.gl.info
      return { geometries: memory.geometries, textures: memory.textures, programs: programs.length }
    })
    let vram
    try { vram = +execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits']) } catch { /* no NVIDIA GPU */ }
    console.log(label, JSON.stringify({ heapMiB: Math.round(heap.usedSize / 1048576),
      buffersMiB: Math.round((heap.backingStorageSize ?? 0) / 1048576), rendererMiB: pss.renderer, gpuMiB: pss.GPU, browserMiB: pss.browser, vram, ...gl }))
  }

  await page.goto('http://localhost:' + port + '/?profile-campaign')
  await page.waitForFunction(() => window.readyAt && window.game, undefined, { timeout: 280000 })
  const load = await page.evaluate(() => ({ ready: readyAt, network: Math.max(...performance.getEntriesByType('resource').map(e => e.responseEnd)), tasks: longTasks,
    renderer: (() => { const gl = game.view.gl.getContext(); const x = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(x.UNMASKED_RENDERER_WEBGL) })() }))
  console.log('load', JSON.stringify({ seconds: round(load.ready / 1000, 2), network: round(load.network / 1000, 2), MiB: round(bytes / 1048576), requests,
    longTaskMs: Math.round(load.tasks.reduce((a, b) => a + b, 0)), longestMs: Math.round(Math.max(0, ...load.tasks)), renderer: load.renderer }))
  await memory('loaded')

  for (const [name, path] of Object.entries(routes)) {
    if (process.env.ROUTES && !process.env.ROUTES.split(',').includes(name)) continue
    await page.evaluate(async ([x, z]) => {
      const { game } = window
      await game.travel({ id: 'perf', name: 'perf', area: '', type: 'pin', x, z })
      await new Promise(done => setTimeout(done, 2500))
    }, path[0])
    const result = await page.evaluate(({ path, speed }) => new Promise(done => {
      const { game } = window, frames = [], costs = []
      let leg = 0, x = path[0][0], z = path[0][1], last = 0, calls = 0, triangles = 0
      window.beforeFrame = now => {
        const dt = last ? Math.min(.1, (now - last) / 1000) : 0
        if (last) frames.push(now - last)
        last = now
        let step = dt * speed
        while (step > 0 && leg < path.length - 1) {
          const [tx, tz] = path[leg + 1], gap = Math.hypot(tx - x, tz - z)
          if (gap <= step) { x = tx; z = tz; step -= gap; leg++ } else { x += (tx - x) / gap * step; z += (tz - z) / gap * step; step = 0 }
        }
        const target = path[Math.min(leg + 1, path.length - 1)]
        game.runner.travel({ x, z }, leg < path.length - 1 ? Math.atan2(target[0] - x, target[1] - z) : game.runner.yawView)
      }
      window.afterFrame = (_, cost) => {
        costs.push(cost)
        const { render } = game.view.gl.info
        calls += render.calls; triangles += render.triangles
        if (leg < path.length - 1) return
        window.beforeFrame = window.afterFrame = undefined
        done({ frames, costs, calls: calls / costs.length, triangles: triangles / costs.length })
      }
    }), { path, speed: 25 })
    const frames = result.frames.sort((a, b) => a - b), costs = result.costs.sort((a, b) => a - b)
    const total = frames.reduce((a, b) => a + b, 0)
    console.log(name, JSON.stringify({ fps: round(frames.length * 1000 / total), p95: round(percentile(frames, .95)), p99: round(percentile(frames, .99)),
      worst: round(frames.at(-1)), over50: frames.filter(ms => ms > 50).length, cpuMedian: round(percentile(costs, .5)), cpuP99: round(percentile(costs, .99)),
      calls: Math.round(result.calls), triangles: Math.round(result.triangles) }))
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + device + '-' + name + '.png' }).catch(() => {})
  }
  await memory('after routes')
  console.log('errors', errors)
  if (errors) process.exitCode = 1
} finally {
  await browser.close()
}
