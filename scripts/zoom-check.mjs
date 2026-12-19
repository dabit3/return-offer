import { openBrowser } from './browser.mjs'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir = 'shots/' + (process.argv[2] || 'touch-zoom')
await mkdir(dir, { recursive: true })
const browser = await openBrowser()
const ctx = await browser.newContext({
  viewport: { width: 852, height: 393 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
})
const p = await ctx.newPage()
const cdp = await ctx.newCDPSession(p)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
try {
  await p.routeWebSocket(
    (url) => url.port === '5181' && url.searchParams.has('token'),
    (s) => s.onMessage(() => {}),
  )
  await p.route('**/src/main.ts*', async (route) => {
    const res = await route.fetch()
    const body = (await res.text()).replace(
      'requestAnimationFrame(game.frame);',
      'window.game=game;window.view=view;',
    )
    await route.fulfill({ response: res, body })
  })
  await p.addInitScript(() =>
    localStorage.setItem(
      'return-offer.progress.v1',
      JSON.stringify({
        completed: [
          'localhost',
          'whiteboard',
          'thermal',
          'labels',
          'driver',
          'alignment',
          'found',
          'podcast',
          'pitch',
        ],
        discovered: [],
        position: { x: -1956.23, z: -5427.61, yaw: -1.747 },
        company: 'SyncHole',
        round: 1,
      }),
    ),
  )
  await p.goto('http://localhost:5181/')
  await p.waitForFunction(() => window.game, undefined, { timeout: 100000 })
  await p.evaluate(() => {
    window.events = []
    for (const key of ['pointerdown', 'pointerup', 'pointercancel', 'pointermove'])
      window.addEventListener(key, (e) =>
        events.push([key, e.pointerId, e.clientX, e.clientY, game.controls.eye?.id, game.controls.lookX]),
      )
  })
  const tick = async (n = 1) =>
    p.evaluate((n) => {
      for (let i = 0; i < n; i++) {
        game.simulate(1 / 60)
        game.controls.endFrame()
      }
      const { runner, controls, driving } = game
      return {
        zoom: runner.zoom,
        pan: runner.yawView,
        stick: !!controls.stick,
        eye: !!controls.eye,
        pinch: !!controls.pinch,
        driving: controls.driving,
        cockpit: runner.firstPerson,
        err: view.gl.getContext().getError(),
        occupant: driving.rider.person.root.parent === driving.active?.body,
      }
    }, n)
  const tap = async (key) => {
    const { x, y } = await p.evaluate((k) => game.controls.touchLayout().get(k), key)
    await p.touchscreen.tap(x, y)
    return tick()
  }
  const send = async (type, ...touchPoints) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints })
    await p.evaluate(
      () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
    )
  }
  const shot = (key) => p.screenshot({ path: dir + '/' + key + '.png' })
  await tick()
  const board = await tap('KeyF')
  console.log('board', board)
  assert(board.driving && board.occupant)
  for (const [width, height] of [
    [852, 393],
    [390, 844],
    [968, 687],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForFunction((w) => innerWidth === w, width)
    const base = await tick()
    const thumb = { id: 1, x: 71, y: height - 74 }
    const left = { id: 2, x: Math.round(width * 0.665) - 16, y: Math.round(height * 0.46) }
    const right = { id: 3, x: left.x + 32, y: left.y }
    await send('Start', thumb)
    await send('Start', thumb, left)
    await send('Start', thumb, left, right)
    const pressed = await tick()
    assert(pressed.stick && pressed.eye && pressed.pinch)
    const reach = Math.round(0.24 * Math.min(width, height))
    const l2 = { ...left, y: left.y - reach }
    const r2 = { ...right, y: right.y + reach }
    await send('Move', thumb, l2, r2)
    const enlarged = await tick(4)
    console.log(width, 'enlarged', enlarged)
    assert.equal(enlarged.zoom, -3.56)
    assert.equal(enlarged.pan, base.pan)
    assert.equal(enlarged.err, 0)
    const remaining = width === 390 ? l2 : r2
    await send('End', width === 390 ? r2 : l2)
    const slide = { ...remaining, x: remaining.x + 52, y: remaining.y - 17 }
    await send('Move', thumb, slide)
    const moved = await tick()
    console.log(moved, await p.evaluate(() => events.splice(0)))
    assert(moved.eye && !moved.pinch && moved.stick)
    assert(Math.abs(moved.pan - enlarged.pan) > 0.14)
    await send('End')
    const reset = await tick(48)
    assert(!reset.pinch && !reset.stick && !reset.eye)
    await p.evaluate(() => {
      view.render()
      view.render()
    })
    await shot('inspection-' + width)
    await send('Start', l2, r2)
    await send('Move', left, right)
    await send('End')
    const wide = await tick()
    assert(wide.zoom > 0)
    const first = await tap('KeyB')
    assert(first.cockpit && first.zoom === 0)
    assert(!(await tap('KeyB')).cockpit)
  }
  const leave = await tap('KeyF')
  console.log('leave', leave)
  assert(!leave.driving)
  assert(await p.evaluate(() => !game.driving.rider.person.root.parent && game.runner.root.visible))
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally {
  console.log(errors)
  await ctx.close()
  await browser.close()
}
