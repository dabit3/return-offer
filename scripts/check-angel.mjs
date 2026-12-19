import { openBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const out = 'shots/' + (process.argv[2] ?? 'test-angel')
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
    window.mission = game.assignments.find((a) => a.job.id === 'exit')
    window.rate = Number(sessionStorage.framerate || 30)
    window.speech = []
    const draw = view.render.bind(view)
    const inside = driving.cockpit.render.bind(driving.cockpit)
    window.run = (until = '', limit = 40) => {
      const m = mission
      let ticks = 0
      const state = () => {
        const objective = m.objective
        const bar = objective?.timing
        if (until.startsWith('exit')) return sound.line?.audio === until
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
  const choose = async (index, until = '') => {
    const pt = await p.evaluate((i) => {
      const q = game.controls.panel
      if (
        !q ||
        q.x < 0 ||
        q.x + q.width > innerWidth ||
        q.y + q.step * (q.count + 1) > innerHeight ||
        q.y < 0
      )
        throw Error('misaligned touch panel ' + JSON.stringify(q))
      return [q.x + q.width * 0.5, q.y + q.step * ((i ?? q.count) + 0.5)]
    }, index)
    await p.touchscreen.tap(...pt)
    const r = await run(until)
    if (index != null) assert.equal(r.selected, index)
    return r
  }
  const confirm = async (until) => choose(null, until)

  const enter = async () => {
    await p.fill('#search', 'First Check')
    assert.equal(await p.locator('#stops [data-id="exit"].selected').count(), 1)
    await p.locator('[data-action=travel]').tap()
    await p.waitForFunction(() => !game.busy && game.active === mission)
    assert.deepEqual(
      await p.evaluate(() =>
        [mission.music, ...mission.lines.map((l) => l.audio), ...mission.sounds].filter(
          (name) => !game.sound.buffers.has(name),
        ),
      ),
      [],
    )
    await run('exit01')
    await shot('both')
    await run('exit03')
    await shot('isaac')
    await run('exit04')
    await shot('miles')
    await run('exit08')
    await shot('stacks')
  }
  const replay = async () => {
    await key('e')
    await p.waitForFunction(() => !game.busy && game.active === mission)
    await run('Check bookmark')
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
      ]),
      Array(10).fill(true),
    )
  const save = async (count) => {
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('return-offer.progress.v1')))
    console.log('save', JSON.stringify(saved))
    assert.deepEqual(saved.completed, ['exit'])
    assert.equal(saved.angel, count)
    assert.equal(saved.raised, undefined)
    assert.equal(await p.evaluate(() => game.career.earnings), 2000)
  }
  await enter()
  if (process.argv[3] === 'handoff') {
    await run('Check bookmark')
    await p.evaluate(() => mission.signOver())
    for (const t of [0.14, 0.55, 0.73, 0.88, 1.08, 1.4, 1.61, 1.83, 2.1, 2.43]) {
      await run('at:' + t)
      await shot('grip' + t)
      console.log(
        t,
        await p.evaluate(() => {
          const g = mission.packet
          return [game.runner, mission.contact].map((actor, i) => {
            const hand = actor.model.getObjectByName('RightHand')
            const { size, origin } = hand.userData.palm
            const v = hand.localToWorld(
              g.position
                .clone()
                .set(-3.1 * size, 8.37 * size, 0)
                .add(g.position.clone().fromArray(origin)),
            )
            const expected = (i ? mission.opposite : g).localToWorld(g.position.clone().set(0.069, 0, 0.128))
            return Math.round(1000 * v.distanceTo(expected))
          })
        }),
      )
    }
    await p.evaluate(() => mission.leave())
    assert(
      await p.evaluate(() => !game.runner.rightGrip && !mission.contact.rightGrip && !mission.set.visible),
    )
    console.log('PASS')
    process.exitCode = 0
  } else {
    const park = await p.evaluate(
      () => game.world.landmarks.districts.find((d) => d.site.name === 'South Park').built,
    )
    const audit = await p.evaluate(async () => {
      const gameSound = game.sound
      await gameSound.prepare(mission.lines)
      const { parkModels } = await import('/src/south-park.ts')
      const unloaded = parkModels.filter((n) => !mission.crew.assets.models[n]?.scene)
      const absent = mission.lines.filter((l) => !gameSound.buffers.has(l.audio))
      const { Sound } = await import('/src/sound.ts')
      const session = new Sound()
      const line = mission.lines.find((l) => l.audio === 'exit26')
      session.say(line)
      const shapes = new Set()
      const jaw = []
      for (let i = 0; i < 145; i++) {
        session.update(1 / 60, game.runner.position)
        mission.contact.animate(1 / 60, session, game.runner)
        shapes.add(session.mouthShape)
        jaw.push(mission.contact.expression.lips.x)
      }
      await session.context?.close()
      return { unloaded, absent, shapes: [...shapes], jaw: [Math.min(...jaw), Math.max(...jaw)] }
    })
    console.log('audit', audit)
    assert.equal(audit.unloaded.length + audit.absent.length, 0)
    assert(audit.shapes.length > 3 && audit.jaw[1] > 0.45)
    console.log('South Park built', park)
    await run('Check bookmark')
    await shot('choice1')
    await size(390, 844)
    await shot('portraitbooks')
    await choose(0)
    await confirm('exit40')
    await shot('first')
    await run('Check bookmark')
    await choose(1)
    await confirm('exit14')
    await shot('receipt')
    await size(852, 393)
    await run('exit16')
    await shot('receipt2')
    await run('Check bookmark')
    await choose(2)
    await shot('choice3')
    await confirm('gust')
    await run('at:0.83')
    await shot('gust')
    await run('chase')
    await run('lost')
    await shot('miss')
    await tap('KeyE', 'chase')
    await shot('chase')
    await walk('page1')
    await shot('chase1')
    await walk('page2')
    await shot('chase2')
    await walk('return')
    await shot('turn')
    await walk('Hand over agreement')
    await shot('hand')
    await tap('KeyE', 'exit22')
    for (const t of [0.16, 0.87, 1.37, 1.91, 2.3, 3.15]) {
      await run('at:' + t)
      await shot('exchange' + t)
    }
    await run('exit24')
    await shot('sale')
    await run('Commit')
    await shot('angel')
    await choose(1)
    await size(390, 844)
    await shot('angel2')
    await confirm('exit32')
    await shot('kept')
    await run('Post')
    await shot('post')
    await size(740, 360)
    await shot('post2')
    await confirm('exit37')
    await shot('feed')
    await run('done')
    await shot('end')
    await run('roam')
    await clean()
    await save(2000)
    await p.evaluate(() => (window.rate = 60))
    await replay()
    await key('ArrowRight')
    await key('Enter', 'chase')
    await p.keyboard.down('Shift')
    await walk('return', true)
    await walk('Hand over agreement', true)
    await p.keyboard.up('Shift')
    await key('e', 'Commit')
    await key('e', 'exit29')
    await run('Post')
    await key('Enter', 'done')
    await run('roam')
    await clean()
    await save(500)
    await replay()
    await choose(2)
    await confirm('chase')
    await walk('page1')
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
    await save(500)
    const lines = await p.evaluate(() => mission.lines.map((l) => l.audio).filter((x) => !speech.includes(x)))
    console.log('missing', lines)
    assert.deepEqual(lines, [])
    assert.deepEqual(errors, [])
    assert(park)
    console.log('PASS')
  }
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
