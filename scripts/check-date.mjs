import { openBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const out = 'shots/' + (process.argv[2] ?? 'test-date')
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
    window.mission = game.assignments.find((a) => a.job.id === 'dinner')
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
        if (until.startsWith('dinner')) return sound.line?.audio === until
        if (until === 'panel') return !!controls.panel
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
  const checkClean = async () =>
    assert(
      await p.evaluate(
        () =>
          !mission.contact.root.visible &&
          !game.runner.phone?.visible &&
          game.runner.action !== 'table' &&
          !game.collision.blocked(game.runner.position, 0.306) &&
          !game.controls.panel &&
          !game.sound.line &&
          !game.active,
      ),
    )
  const enter = async () => {
    await p.fill('#search', 'dinner')
    assert.equal(await p.locator('#stops [data-id="dinner"].selected').count(), 1)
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
    await run('reservation')
  }
  await enter()
  await shot('wide-book')
  await size(390, 844)
  await shot('book')
  await choose(2)
  await confirm('dinner37')
  await shot('wrong')
  await run('Tell Kim')
  await choose(0)
  await confirm('dinner03')
  await run('Tell Kim')
  await choose(1)
  await confirm('patio')
  await walk('Sit down')
  await shot('sit')
  await tap('KeyE', 'dinner06')
  await shot('dinner')
  await run('dinner13')
  await shot('doom')
  await run('Ask')
  await shot('ask')
  await size(740, 360)
  await shot('ask2')
  await confirm('dinner20')
  await run('Send link to cell')
  await shot('send')
  await confirm('Send link to cell')
  await shot('wrongcell')
  await choose(1)
  await confirm('dinner27')
  await run()
  await shot('reaction')
  await run('Save')
  await shot('access')
  await size(390, 844)
  await choose(1)
  await shot('access2')
  await confirm('dinner35')
  await shot('leah')
  await run('done')
  await shot('ending')
  await run('roam')
  await checkClean()
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('return-offer.progress.v1')))
  console.log('save', JSON.stringify(saved))
  assert(saved.completed.includes('dinner'))
  await key('e')
  await p.waitForFunction(() => !game.busy && game.active === mission)
  await run('Tell Kim')
  await key('ArrowDown')
  await key('e', 'patio')
  await walk('Sit down', true)
  await key('e', 'Ask')
  await key('ArrowUp')
  await key('Enter', 'Send link to cell')
  const btn = await p.evaluate(() => game.controls.touchLayout().get('KeyM'))
  console.log(
    'button',
    btn,
    await p.evaluate(
      ({ x, y }) => [
        document.elementFromPoint(x, y)?.id,
        game.controls.panel,
        game.atlas.visible,
        game.busy,
        game.locked,
      ],
      btn,
    ),
  )
  await shot('before-leave')
  await p.touchscreen.tap(btn.x, btn.y)
  console.log('tapped', await p.evaluate(() => [...game.controls.presses]))
  await p.evaluate(() => {
    const sched = window.requestAnimationFrame
    window.requestAnimationFrame = () => 0
    game.frame(performance.now())
    window.requestAnimationFrame = sched
  })
  await shot('leaving')
  assert(await p.evaluate(() => game.atlas.visible))
  await p.locator('[data-action=roam]').tap({ timeout: 3000 })
  await run()
  await checkClean()
  console.log('all lines', JSON.stringify(await p.evaluate(() => speech)))
  assert.deepEqual(errors, [])
  console.log('PASS')
} finally {
  console.log('errors', JSON.stringify(errors))
  await ctx.close()
  await b.close()
}
