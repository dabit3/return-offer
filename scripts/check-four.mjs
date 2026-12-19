import { openBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const out = 'shots/' + (process.argv[2] ?? 'test-four')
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
  if (m.type() === 'log') console.log(m.text())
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
  await p.evaluate(async () => {
    const { controls, runner, sound, driving } = game
    window.mission = game.assignments.find((a) => a.job.id === 'routine')
    window.rate = 30
    window.speech = []
    const draw = view.render.bind(view)
    const inside = driving.cockpit.render.bind(driving.cockpit)
    window.run = (until = '', limit = 40) => {
      const m = mission
      let ticks = 0
      const state = () => {
        const objective = m.objective
        const bar = objective?.timing
        if (until === 'green') return bar && Math.abs(bar.cursor - bar.center) < 0.034
        if (until === 'orange') return bar && bar.cursor < 0.16
        if (until === 'roam') return !game.active
        if (until === 'mounted') return m.phase === 'ride' && m.clock > 2.1
        if (until === 'rider') return m.phase === 'arrival' && m.clock > 4.39
        if (until === 'scanned') return m.phase === 'scan' && m.clock > 2
        return [m.phase, m.status, objective?.prompt].includes(until)
      }
      view.render = () => {}
      driving.cockpit.render = () => {}
      try {
        while (ticks < limit * rate && !game.busy) {
          game.simulate(1 / rate)
          controls.endFrame()
          if (sound.line && speech.at(-1) !== sound.line.audio) speech.push(sound.line.audio)
          ++ticks
          if (!until || state()) break
        }
      } finally {
        view.render = draw
        driving.cockpit.render = inside
      }
      if (until && !state())
        throw Error(
          'waiting for ' +
            until +
            ' got ' +
            [
              m.phase,
              m.status,
              m.objective?.prompt,
              m.failure,
              m.clock,
              controls.forward,
              runner.position.toArray(),
            ],
        )
      if (!game.busy) {
        if (m.ride && runner.firstPerson) inside(view, m.ride, game.time)
        else draw()
      }
      return {
        phase: m.phase,
        status: m.status,
        selected: m.selected,
        view: runner.firstPerson,
        passenger: controls.passenger,
        hands: driving.cockpit.hands.visible,
        seat: driving.cockpit.empty.visible,
        step: m.climb.step,
        passing: m.cyclist.passing,
        buttons: [...controls.touchLayout().keys()],
        clock: m.clock,
        err: view.gl.getContext().getError(),
      }
    }
    game.pause('map')
  })
  const run = async (stop = '') => {
    const result = await p.evaluate((stop) => window.run(stop), stop)
    assert.equal(result.err, 0)
    return result
  }
  const key = async (k, until = '') => {
    await p.keyboard.press(k)
    return run(until)
  }
  const tap = async (code = 'KeyE', stop = '') => {
    const { x, y } = await p.evaluate((code) => game.controls.touchLayout().get(code), code)
    await p.touchscreen.tap(x, y)
    return run(stop)
  }
  const size = async (width, height) => {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(
      ([w, h]) => innerWidth === w && innerHeight === h && game.hud.canvas.width === w * 2,
      [width, height],
    )
    await run()
  }
  const walk = async (until, keyboard = false) => {
    const point = { x: 85, y: p.viewportSize().height - 54 }
    if (keyboard) await p.keyboard.down('w')
    else {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: point.x, y: point.y - 35 }],
      })
    }
    await run(until)
    if (keyboard) await p.keyboard.up('w')
    else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    console.log('reached', until, keyboard ? 'keyboard' : 'touch')
  }
  await p.fill('#search', 'four blocks')
  assert.equal(await p.locator('#stops [data-id="routine"].selected').count(), 1)
  await shot('map')
  await p.locator('[data-action=travel]').tap()
  await p.waitForFunction(() => !game.busy && game.active === mission)
  assert.deepEqual(
    await p.evaluate(() =>
      [...mission.lines.map((l) => l.audio), ...mission.sounds].filter(
        (name) => !game.sound.buffers.has(name),
      ),
    ),
    [],
  )
  await run('plunge')
  await walk('Start chiller')
  await tap('KeyE', 'kitchen')
  await walk('Blend breakfast', true)
  await key('e', 'rack')
  await walk('Open wardrobe')
  await tap('KeyE', 'wardrobe')
  await shot('vestwide')
  await size(390, 844)
  await shot('vest')
  assert.equal((await tap('Space')).selected, 1)
  assert.equal((await key('a')).selected, 0)
  await tap('KeyE', 'pickup')
  await shot('pickup')
  await walk('Get in')
  const board = await tap('KeyE', 'mounted')
  assert(board.passenger)
  assert.deepEqual(board.buttons, ['KeyE', 'KeyM', 'KeyB'])
  await shot('taxi')
  const seat = await tap('KeyB')
  assert(seat.view && seat.seat && !seat.hands)
  await shot('passenger')
  assert(!(await key('b')).view)
  await size(740, 360)
  assert((await key('b')).view)
  await run('Skip ride')
  await shot('passengerwide')
  await tap('KeyE', 'arrival')
  assert((await tap()).passing)
  await run('rider')
  assert.equal((await key('e')).phase, 'arrival')
  await shot('ridewide')
  await size(390, 844)
  assert.equal((await tap()).phase, 'arrival')
  await shot('bike')
  await run('Exit on the curb side')
  await shot('door')
  const exit = await tap()
  assert(!exit.view && !exit.passenger && exit.phase === 'gym')
  await shot('gym')
  await walk('Give Joy her shoes')
  await tap()
  await shot('give')
  await run('desk')
  await walk('Scan membership', true)
  await key('e', 'scanned')
  await shot('checkin')
  await run('wall')
  await walk('Start climbing')
  await tap('KeyE', 'orange')
  await shot('start')
  await tap('KeyE', 'wall')
  assert.equal((await run()).phase, 'wall')
  await run('Start climbing')
  await tap('KeyE', 'green')
  await shot('green')
  for (let i = 1; i < 8; i++) {
    if (i === 4) {
      await size(740, 360)
      await shot('reachwide')
    }
    if (i === 6) {
      await size(844, 390)
      await shot('reachwide2')
    }
    await run('green')
    const result = i % 2 ? await tap() : await key('e')
    assert.equal(result.step, i)
  }
  await run('done')
  await shot('done')
  await run('roam')
  const result = await p.evaluate(() => ({
    speech,
    saved: JSON.parse(localStorage.getItem('return-offer.progress.v1')),
    clean:
      !mission.ride &&
      !mission.cyclist.root.visible &&
      !game.traffic.dropoff &&
      !game.collision.objects.has(mission.taxi.car) &&
      !game.gym.member.visible &&
      !game.runner.leftGrip &&
      !game.runner.rightGrip &&
      !mission.obstacles.length &&
      game.runner.root.visible,
  }))
  console.log('after', JSON.stringify(result))
  assert(result.clean)
  assert(result.saved.completed.includes('routine'))
  assert.equal(result.saved.outfit, 'chicago')
  assert.equal(result.speech.length, 28)
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally {
  console.log('errors', JSON.stringify(errors))
  await ctx.close()
  await b.close()
}
