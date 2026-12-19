import { openBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const out = 'shots/' + (process.argv[2] ?? 'test-theft')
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
    window.mission = game.assignments.find((a) => a.job.id === 'theft')
    window.rate = Number(sessionStorage.framerate || 30)
    window.speech = []
    const draw = view.render.bind(view)
    const inside = driving.cockpit.render.bind(driving.cockpit)
    window.run = (until = '', limit = 50) => {
      const m = mission
      let ticks = 0
      const state = () => {
        const objective = m.objective
        const bar = objective?.timing
        if (until.startsWith('theft') && until.length > 5) return sound.line?.audio === until
        if (until === 'panel') return !!controls.panel
        if (until.startsWith('page')) return m.caught === Number(until.slice(4))
        if (until.startsWith('at:')) return m.clock >= Number(until.slice(3))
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

  const clean = async () =>
    assert.deepEqual(
      await p.evaluate(() => [
        !game.runner.phone?.visible,
        !game.collision.blocked(game.runner.position, 0.306),
        !game.controls.panel,
        !game.sound.line,
        !game.active,
        !mission.set.visible,
        mission.obstacles.length === 0,
        game.sound.music === 'cruise',
        !game.runner.rightGrip,
        !mission.contact.rightGrip,
        !game.collision.objects.has(mission.crime.car),
        game.world.terrain.lawn.contacts.size === 2,
      ]),
      Array(12).fill(true),
    )
  const verify = async () => {
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('return-offer.progress.v1')))
    console.log('save', JSON.stringify(saved))
    assert.deepEqual(saved.completed, ['theft'])
    assert.equal(saved.raised, undefined)
    assert.equal(await p.evaluate(() => game.career.earnings), 0)
  }
  const enter = async (replay = false) => {
    if (replay) {
      await p.keyboard.press('m')
      await p.evaluate(() => {
        const sched = window.requestAnimationFrame
        window.requestAnimationFrame = () => 0
        game.frame(performance.now())
        window.requestAnimationFrame = sched
      })
    }
    await p.fill('#search', 'Local Changes')
    assert.equal(await p.locator('#stops [data-id="theft"].selected').count(), 1)
    await p.locator('[data-action=travel]').tap()
    await p.waitForFunction(() => !game.busy && game.active === mission, undefined, { timeout: 30000 })
    assert.deepEqual(
      await p.evaluate(() =>
        [mission.music, ...mission.lines.map((l) => l.audio), ...mission.sounds].filter(
          (name) => !game.sound.buffers.has(name),
        ),
      ),
      [],
    )
    assert(
      await p.evaluate(
        () =>
          mission.crime.pane.visible &&
          !mission.crime.thief.root.visible &&
          game.collision.objects.has(mission.crime.car),
      ),
    )
  }
  await enter()
  for (const i of [1, 2, 3, 4]) {
    await run('theft0' + i)
    await run()
    await shot('line' + i)
  }
  await run('photo')
  await shot('photo')
  await tap('KeyE', 'theft')
  for (const time of [1.06, 1.91, 2.42, 2.86, 3.27, 4.13, 5.15]) {
    await run('at:' + time)
    await shot('chase' + time)
  }
  await run('return')
  assert.equal(await p.evaluate(() => mission.crime.pane.visible), false)
  await shot('return')
  await walk('Check the car')
  await shot('window')
  await tap('KeyE', 'theft07')
  for (const i of [7, 8, 9, 10, 11]) {
    await run('theft' + String(i).padStart(2, '0'))
    await shot('line' + i)
  }
  await run('lock')
  await shot('lock')
  console.log(
    'post-break-in',
    await p.evaluate(() => [
      mission.crime.thrown,
      mission.crime.pack.position.toArray(),
      mission.drop,
      game.collision.blocked(mission.drop, 0.4),
    ]),
  )
  await tap('KeyE', 'locate')
  await shot('locator')
  await run('offline')
  await run('Reconnect')
  await shot('retry')
  await tap('KeyE', 'locate')
  await walk('Open backpack')
  await shot('bag')
  await tap('KeyE', 'search')
  await run('at:1.01')
  await shot('unpack')
  await run('identify')
  await shot('identify')
  await tap('KeyE', 'theft23')
  await shot('wrong')
  await run('at:2.25')
  await tap('Space')
  await tap('KeyE', 'theft13')
  for (const time of [0.32, 0.84, 1.37]) {
    await run('at:' + time)
    await shot('picked' + time)
  }
  for (const i of [14, 15, 16, 17, 18, 19, 20]) {
    await run('theft' + i)
    await shot('line' + i)
  }
  await run('done')
  await shot('done')
  await run('roam')
  await clean()
  await verify()
  await p.evaluate(() => (window.rate = 60))
  await enter(true)
  await size(390, 844)
  await run('photo')
  await shot('portphoto')
  await key('e', 'at:1.95')
  await shot('porttheft')
  await run('return')
  await walk('Check the car', true)
  await key('Enter', 'lock')
  await shot('portlock')
  await key('e', 'locate')
  await shot('portlocate')
  await p.keyboard.down('Shift')
  await walk('Open backpack', true)
  await p.keyboard.up('Shift')
  await key('e', 'identify')
  await shot('portchoice')
  await key('ArrowLeft')
  await key('e', 'theft16')
  await shot('portsecond')
  await run('done')
  await run('roam')
  await clean()
  await verify()
  await enter(true)
  await run('photo')
  await key('e', 'at:2.32')
  const btn = await p.evaluate(() => game.controls.touchLayout().get('KeyM'))
  await p.touchscreen.tap(btn.x, btn.y)
  await p.evaluate(() => {
    const sched = window.requestAnimationFrame
    window.requestAnimationFrame = () => 0
    game.frame(performance.now())
    window.requestAnimationFrame = sched
  })
  assert(await p.evaluate(() => game.atlas.visible))
  await p.locator('[data-action=roam]').tap({ timeout: 3000 })
  await run()
  await clean()
  await verify()
  const lines = await p.evaluate(() => mission.lines.map((l) => l.audio).filter((x) => !speech.includes(x)))
  console.log('missing', lines)
  assert.deepEqual(lines, [])
  assert.deepEqual(errors, [])
  console.log('PASS')
} catch (e) {
  console.log(
    'details',
    await p.evaluate(() => {
      const r = game.runner
      const m = mission
      return [
        m.phase,
        m.caught,
        m.waypoint,
        m.objective,
        r.yawView,
        r.yaw,
        r.position.toArray(),
        r.speed,
        r.lastLook,
        game.sound?.line,
      ]
    }),
  )
  await shot('caughtissue')
  throw e
} finally {
  console.log('errors', JSON.stringify(errors))
  await ctx.close()
  await b.close()
}
