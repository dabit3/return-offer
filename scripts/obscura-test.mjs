import { openBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const out = 'shots/' + (process.argv[2] ?? 'obscura-touch')
await mkdir(out, { recursive: true })
const b = await openBrowser()
const ctx = await b.newContext({
  viewport: { width: 852, height: 393 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
})
const p = await ctx.newPage(),
  errors = []
const cdp = await ctx.newCDPSession(p)
p.on('console', (m) => {
  if (m.type() === 'error' || m.text().includes('GL_INVALID')) errors.push(m.text())
})
p.on('pageerror', (err) => errors.push(err.message))
p.on('response', (r) => {
  if (!r.ok() && r.status() !== 304) errors.push(r.url())
})
const shot = async (n) => p.screenshot({ path: out + '/' + n + '.png', timeout: 30000 })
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
  await p.goto('http://localhost:5181/')
  await p.waitForFunction(() => window.game, undefined, { timeout: 120000 })
  await p.evaluate(() => {
    const { controls, runner, obscura: scope, collision } = game
    const draw = view.render.bind(view),
      project = scope.render.bind(scope)
    window.run = (steps = 1, untilNear = false) => {
      view.render = scope.render = () => {}
      try {
        for (let i = 0; i < steps && !game.busy; i++) {
          game.simulate(1 / 30)
          controls.endFrame()
          if (untilNear && scope.near(runner.position)) break
        }
      } finally {
        view.render = draw
        scope.render = project
      }
      if (!game.busy) {
        if (game.viewer === scope) project(view)
        else draw()
      }
      return {
        position: runner.position.toArray(),
        fov: view.camera.fov,
        busy: game.busy,
        car: !!game.driving.active,
        near: scope.near(runner.position),
        scope: game.viewer === scope,
        bearing: (scope.yaw * 180) / Math.PI,
        power: scope.lean,
        clear: !collision.blocked(runner.position, 0.299),
        buttons: [...controls.touchLayout().keys()],
        first: runner.firstPerson,
        prompt: game.objective?.prompt,
        shortcut: !game.shortcut.hidden,
        err: view.gl.getContext().getError(),
      }
    }
    game.pause('map')
  })
  const run = async (steps = 1, near = false) => {
    const result = await p.evaluate(([steps, near]) => run(steps, near), [steps, near])
    assert.equal(result.err, 0)
    return result
  }
  const tap = async (code = 'KeyE') => {
    const { x, y } = await p.evaluate((code) => game.controls.touchLayout().get(code), code)
    await p.touchscreen.tap(x, y)
    return run()
  }
  const move = async (x, y, dx, dy, ticks, near = false) => {
    const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    await send('touchStart', [{ x, y }])
    await send('touchMove', [{ x: x + dx, y: y + dy }])
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    console.log(
      'stick',
      await p.evaluate(() => [
        game.controls.forward,
        game.controls.lookX,
        game.controls.stick,
        game.controls.touch,
      ]),
    )
    await run(ticks, near)
    await send('touchEnd', [])
    return run()
  }
  const travel = async (id, title) => {
    await p.fill('#search', title)
    assert.equal(await p.locator('#stops [data-id="' + id + '"].selected').count(), 1)
    await p.locator('[data-action=travel]').tap()
    await p.waitForFunction(() => !game.busy && !game.atlas.visible, undefined, { timeout: 30000 })
    return run(5)
  }
  const enter = await travel('obscura', 'Giant Camera')
  console.log('approach', enter)
  assert(enter.clear && !enter.near)
  const walk = await move(85, 332, 0, -31, 210, true)
  console.log('arrival', walk)
  assert(walk.clear && walk.near)
  await shot('near')
  for (const [width, height, factor] of [
    [852, 393, 0.7],
    [393, 852, 1],
    [1024, 768, 1.26],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(
      ([w, h]) => innerWidth === w && innerHeight === h && game.hud.canvas.width === w * 2,
      [width, height],
    )
    await p.evaluate((factor) => view.resize(factor), factor)
    await run()
    await shot(width + '-touch')
    const active = await tap()
    console.log(width, 'scope', active)
    assert(active.scope && !active.shortcut)
    assert.deepEqual(active.buttons, ['KeyE', 'KeyM'])
    assert.equal(active.power, 0)
    await run(30)
    await shot(width + '-normal')
    const zoom = await move(73, height - 74, 0, -64, 100)
    console.log('zoom', zoom.power)
    assert(zoom.power > 0.99)
    await shot(width + '-lean')
    const pan = await move(width * 0.76, height * 0.48, -100, 7, 5)
    assert(pan.bearing < zoom.bearing - 1)
    await shot(width + '-pan')
    const out = await move(73, height - 124, 0, 61, 100)
    console.log('out', out.power)
    assert(out.power < 0.01)
    await p.keyboard.press('f')
    await p.keyboard.press('b')
    await p.keyboard.press('Enter')
    const locked = await run()
    assert(!locked.car && !locked.first && !locked.busy && locked.scope)
    const exit = await tap()
    assert(exit.fov >= 51.45 && exit.fov < 52)
    assert(!exit.scope && exit.near && exit.clear)
    assert.deepEqual(exit.position, active.position)
    await shot(width + '-exit')
  }
  await p.keyboard.press('b')
  await run()
  await p.keyboard.press('e')
  await run()
  await p.keyboard.down('w')
  const z = await run(100)
  await p.keyboard.up('w')
  assert(z.first && z.scope && z.power > 0.99)
  await p.keyboard.press('e')
  const exited = await run(5)
  assert(exited.first && !exited.scope && exited.fov >= 66)
  console.log('first person', exited)
  await p.keyboard.press('e')
  await run()
  await p.keyboard.press('m')
  await p.evaluate(() => {
    const old = requestAnimationFrame
    window.requestAnimationFrame = () => 0
    game.frame(performance.now())
    window.requestAnimationFrame = old
  })
  assert(await p.evaluate(() => game.atlas.visible))
  const elsewhere = await travel('tower', 'Salesforce Tower')
  console.log('elsewhere', elsewhere)
  assert(!elsewhere.scope && !elsewhere.near)
  console.log('errors', errors)
  assert.deepEqual(errors, [])
} finally {
  await ctx.close()
  await b.close()
}
