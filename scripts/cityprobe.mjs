import { openBrowser } from './browser.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
const [script, list = 'all', width = '1440', level = '1', port = '5181'] = process.argv.slice(2)
if (!script || !/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(script)) {
  throw Error('Use npm run probe -- NAME [CASES] [WIDTH] [QUALITY] [PORT]')
}
const out = 'shots/' + script
await mkdir(out, { recursive: true })
const browser = await openBrowser()
const touch = !!process.env.TOUCH
const ctx = await browser.newContext({
  viewport: { width: +width, height: +process.env.HEIGHT || Math.round((width * 9) / 16) },
  deviceScaleFactor: touch ? 2 : 1,
  hasTouch: touch,
  isMobile: touch,
})
const p = await ctx.newPage()
await p.addInitScript(() => performance.setResourceTimingBufferSize(1500))
if (script === 'resident') await p.addInitScript({ path: 'scripts/allocations.js' })
await p.exposeFunction('saveFrame', (name, data) =>
  writeFile(out + '/' + name + '.png', Buffer.from(data, 'base64')),
)
let errors = 0
p.on('console', (m) => {
  if (['error', 'log', 'warn', 'warning'].includes(m.type())) console.log(m.text().slice(-1000))
  if (m.type() === 'error') errors++
})
p.on('pageerror', (err) => {
  console.log(err.message, err.stack)
  errors++
})
p.on('response', (r) => {
  if (!r.ok() && r.status() !== 304) {
    console.log('HTTP error', r.status(), r.url())
    errors++
  }
})
try {
  // Keep an in-progress deterministic replay on the revision it loaded.
  await p.routeWebSocket(
    (url) => url.port === port && url.searchParams.has('token'),
    (socket) => socket.onMessage(() => {}),
  )
  await p.route('**/src/main.ts*', async (route) => {
    const response = await route.fetch()
    const body = (await response.text()).replace(
      'requestAnimationFrame(game.frame);',
      'window.game = game; window.assets = assets; window.view = view;',
    )
    await route.fulfill({ response, body })
  })
  await p.goto('http://localhost:' + port + '/')
  await p.waitForFunction(() => window.game, undefined, { timeout: 80000 })
  await p.evaluate(
    async ({ script, list, level }) => {
      const { default: run } = await import('/scripts/probes/' + script + '.js')
      const { city, collision, railway, runner, traffic, sound, career, controls, world } = game
      const { distance, bearing, offset, turn, angleDelta, clamp } = await import('/src/math.ts')
      const { roadPose } = await import('/src/streets.ts')
      const { Actor } = await import('/src/actors.ts')
      const coords = (p) => [+p.x.toFixed(2), +p.z.toFixed(2)]
      const log = (...args) =>
        console.log(...args.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x)))
      await run({
        game,
        view,
        assets,
        city,
        collision,
        railway,
        runner,
        traffic,
        sound,
        career,
        controls,
        world,
        distance,
        bearing,
        offset,
        turn,
        angleDelta,
        clamp,
        roadPose,
        Actor,
        coords,
        log,
        list,
        level,
        saveFrame,
      })
    },
    { script, list, level },
  )
  console.log(errors + ' errors')
  if (errors) process.exitCode = 1
} finally {
  await ctx.close()
  await browser.close()
}
