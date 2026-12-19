import { openBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const out = 'shots/' + (process.argv[2] ?? 'gate-controls')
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
p.on('console', (m) => {
  if (m.type() === 'error' || m.text().includes('GL_INVALID')) errors.push(m.text())
  if (m.type() === 'log') console.log(m.text())
})
p.on('pageerror', (err) => errors.push(err.message))
p.on('response', (r) => {
  if (!r.ok() && r.status() !== 304) errors.push(r.url())
})
const shot = async (n) => p.screenshot({ path: out + '/' + n + '.png', timeout: 12000 })
try {
  await p.route('**/src/main.ts*', async (route) => {
    const res = await route.fetch()
    const body = (await res.text()).replace(
      'requestAnimationFrame(game.frame);',
      'window.game=game;window.view=view;',
    )
    await route.fulfill({ response: res, body })
  })
  await p.goto('http://localhost:5181/')
  await p.waitForFunction(() => window.game, undefined, { timeout: 90000 })
  await p.evaluate(async () => {
    const { touches } = await import('/src/collision.ts')
    window.mission = game.assignments.find((a) => a.job.id === 'attendance')
    const { collision, pedestrians } = game
    const { booth, cars } = mission
    window.rate = 30
    window.contacts = {}
    window.baseline =
      booth.obstacles.every((o) => collision.objects.has(o)) && collision.objects.has(booth.barrier)
    window.check = () => {
      const m = game.active
      if (m?.status !== 'running') return
      if (collision.objects.has(booth.barrier)) throw Error('closed collider during mission')
      for (const [i, { at, vehicle: v }] of cars.entries()) {
        for (const w of pedestrians.walkers) {
          const actor = w.actor
          if (actor.root.visible && touches(actor.position, v, 0.29))
            contacts[actor.name + i] = [at, actor.position.x, actor.position.z]
        }
        if (i > 0 && cars[i - 1].at - at < cars[i - 1].vehicle.halfLength + v.halfLength)
          throw Error('car overlap')
        if (at > -v.halfLength - 0.32 && at < v.halfLength - 0.26 && booth.arm.rotation.z < 0.68)
          throw Error('gate hit car ' + i + ' ' + at + ' ' + booth.arm.rotation.z + ' time=' + m.clock)
      }
    }
    const draw = view.render.bind(view)
    window.run = (until = '', limit = 52) => {
      let ticks = 0
      const { controls } = game
      const state = () => {
        const m = game.active
        return (
          [m?.phase, m?.status, m?.objective?.cue?.text, m?.objective?.prompt].includes(until) ||
          (until === 'roam' && !m)
        )
      }
      view.render = () => {}
      try {
        while (ticks < limit * rate && !game.busy) {
          game.simulate(1 / rate)
          controls.endFrame()
          check()
          ++ticks
          if (!until || state()) break
        }
      } finally {
        view.render = draw
      }
      const m = game.active
      if (!game.busy) draw()
      if (until && !state())
        throw Error(
          'waiting for ' + until + ' got ' + [m?.phase, m?.status, m?.objective?.prompt, m?.failure],
        )
      return {
        phase: m?.phase,
        status: m?.status,
        selected: m?.objective?.choices?.selected,
        patch: m?.objective?.choices?.devin?.patch?.[0],
        admitted: mission.admitted,
        clock: m?.clock,
        reported: game.award,
        result: mission.result,
        failure: m?.failure,
      }
    }
    game.pause('map')
  })
  const run = (stop = '') => p.evaluate((stop) => window.run(stop), stop)
  const key = async (k, until = '') => {
    await p.keyboard.press(k)
    return run(until)
  }
  const tap = async (row) => {
    const pos = await p.evaluate((row) => {
      const b = game.controls.panel
      return [b.x + b.width * 0.5, b.y + (row + 0.43) * b.step]
    }, row)
    assert(pos[1] > 0 && pos[1] < p.viewportSize().height)
    await p.touchscreen.tap(...pos)
    return run()
  }
  const act = async () => {
    const { x, y } = await p.evaluate(() => game.controls.touchLayout().get('KeyE'))
    await p.touchscreen.tap(x, y)
    return run()
  }
  const size = async (width, height) => {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(
      ([w, h]) => innerWidth === w && innerHeight === h && game.hud.canvas.width === w * 2,
      [width, height],
    )
    await run()
  }
  const enter = async () => {
    await p.waitForFunction(() => !game.busy && game.active === mission)
    const state = await run('code')
    assert.equal(state.selected, 0)
    await p.evaluate(() => {
      for (let j = 0; j < 29; j++) game.runner.animate(1 / 30)
      run()
    })
    assert.equal(await p.evaluate(() => game.runner.action), 'text')
  }
  assert(await p.evaluate(() => baseline))
  for (const term of ['RTO', 'devin', 'vibe coding', 'return to office']) {
    await p.fill('#search', term)
    assert(await p.locator('button[data-id="attendance"].selected').count())
  }
  await shot('map')
  await p.locator('[data-action=travel]').tap()
  await enter()
  await shot('wide-prompt')
  assert.equal((await tap(1)).selected, 1)
  assert.match((await tap(2)).patch, /wifi/)
  await size(390, 844)
  await shot('portrait-review')
  assert.equal((await tap(1)).selected, 1)
  assert.equal((await tap(2)).selected, 1)
  await tap(0)
  assert.match((await tap(2)).patch, /entries/)
  assert.equal((await tap(2)).phase, 'read')
  assert.equal((await act()).admitted, 0)
  await run('VERIFIED')
  await shot('portrait-green')
  assert.equal((await act()).admitted, 1)
  const fail = await run('failed')
  console.log('missed', JSON.stringify(fail))
  assert.match(fail.failure, /1 of 4/)
  await shot('failure')
  await act()
  await enter()
  await size(852, 393)
  console.log('retry badge')
  await key('Enter')
  assert.equal((await key('e')).phase, 'read')
  await run('VERIFIED')
  await shot('wide-green')
  const win = async (touch, percent) => {
    for (let i = 1; i <= 4; i++) {
      if (i !== 1) await run('VERIFIED')
      assert.equal((touch ? await act() : await key('e')).admitted, i)
    }
    const done = await run('done')
    console.log('complete', JSON.stringify(done))
    assert.match(done.reported, new RegExp(percent + '%'))
    await shot('finished' + percent)
    await run('roam')
    const info = await p.evaluate(() => [
      mission.status,
      mission.booth.arm.rotation.z,
      game.collision.objects.has(mission.booth.barrier),
      mission.set.visible,
      game.traffic.closedStreet ?? null,
      game.career.state.completed,
      view.gl.getContext().getError(),
      mission.booth.root.visible,
      game.career.rank,
      game.controls.panel ?? null,
    ])
    console.log('exit', JSON.stringify(info))
    assert.deepEqual(info.slice(0, 8), ['ready', 0, true, false, null, ['attendance'], 0, true])
    assert.equal(info[9], null)
  }
  await win(true, 100)
  for (const [fps, pct] of [
    [15, 200],
    [60, 100],
    [120, 200],
  ]) {
    await p.evaluate((fps) => {
      window.rate = fps
      window.contacts = {}
    }, fps)
    await key('e')
    await enter()
    if (pct === 200) assert.equal((await key('ArrowDown')).selected, 1)
    await key('e')
    await key('Enter')
    await run('VERIFIED')
    await win(false, pct)
    console.log('fps', fps, 'contacts', JSON.stringify(await p.evaluate(() => contacts)))
  }
  assert.deepEqual(errors, [])
} finally {
  console.log('errors', JSON.stringify(errors))
  await ctx.close()
  await b.close()
}
