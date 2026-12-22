import { openBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const out = 'shots/' + (process.argv[2] ?? 'podcast-controls')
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
  await p.addInitScript(() => {
    window.simSeconds = 0
    Object.defineProperty(AudioContext.prototype, 'currentTime', { get: () => simSeconds })
    window.stick = 0
    navigator.getGamepads = () => [{ connected: true, mapping: 'standard', axes: [stick, 0], buttons: [] }]
    localStorage.setItem(
      'return-offer.progress.v1',
      JSON.stringify({
        completed: ['localhost', 'whiteboard', 'thermal', 'labels', 'driver', 'alignment', 'found'],
        assignment: 'pitch',
        position: { x: 2962.31, z: -687.97, yaw: 1.4 },
        company: 'SyncHole',
      }),
    )
  })
  await p.goto('http://localhost:5181/')
  await p.waitForFunction(() => window.game, undefined, { timeout: 90000 })
  await p.evaluate(async () => {
    window.mission = game.assignments.find((a) => a.job.id === 'podcast')
    window.rate = 30
    window.speech = []
    window.maxWrist = 0
    window.check = () => {
      const m = game.active
      if (m?.status !== 'running') return
      const { sound, runner } = game
      if (sound.line && speech.at(-1) !== sound.line.audio) speech.push(sound.line.audio)
      if (m.onFoot) return
      for (const a of [runner, m.contact]) {
        if (a.action !== 'table') throw Error('wrong pose ' + a.action)
        for (const side of ['Left', 'Right']) {
          const height =
            a.model.getObjectByName(side + 'Hand').getWorldPosition(view.camera.position.clone()).y -
            m.house.floor
          maxWrist = Math.max(maxWrist, height)
          if (height < 0.54 || height > 1.05) throw Error('outlying pose ' + height)
        }
      }
    }
    const draw = view.render.bind(view)
    window.run = (until = '', limit = 52) => {
      let ticks = 0
      const { controls } = game
      const state = () => {
        const m = game.active
        if (until === 'near') return m?.near
        const cue = m?.objective?.boom
        if (until === 'turn') return !!cue?.direction
        if (until === 'aimed') return cue?.direction === 0
        if (until === 'miss') return !!cue?.hint
        if (until === 'mask') return cue?.target === 'Grinder' && cue.progress > .61
        return (
          [m?.phase, m?.status, m?.objective?.cue?.text, m?.objective?.prompt].includes(until) ||
          (until === 'roam' && !m)
        )
      }
      view.render = () => {}
      try {
        while (ticks < limit * rate && !game.busy) {
          window.simSeconds += 1 / rate
          controls.pollGamepad(1 / rate)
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
        cue: m?.objective?.boom,
        next: game.career.next?.id,
        save: game.career.state.completed,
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
  const screen = await ctx.newCDPSession(p)
  const steer = async (direction, input = 'touch') => {
    assert.ok(direction)
    const code = direction < 0 ? (input === 'arrows' ? 'ArrowLeft' : 'a') : input === 'arrows' ? 'ArrowRight' : 'd'
    if (input === 'keyboard' || input === 'arrows') await p.keyboard.down(code)
    else if (input === 'pad') await p.evaluate(x => window.stick = x, direction)
    else {
      const y = Math.floor(p.viewportSize().height * .68)
      await screen.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 74, y }] })
      await screen.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 74 + 60 * direction, y }] })
    }
    const state = await run('aimed')
    if (input === 'keyboard' || input === 'arrows') await p.keyboard.up(code)
    else if (input === 'pad') await p.evaluate(() => window.stick = 0)
    else await screen.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    return state.cue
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
    assert.deepEqual(
      await p.evaluate(() => mission.lines.filter((l) => !game.sound.buffers.has(l.audio))),
      [],
    )
    await run()
    await p.keyboard.down('w')
    await run('near')
    await p.keyboard.up('w')
    await run('Sit down and record')
    // The first touch after keyboard movement reveals ACT without pressing it.
    assert.equal((await act()).phase, 'approach')
    assert.equal(await p.evaluate(() => game.controls.touch), true)
    await act()
    const state = await run('cue')
    assert.equal(state.cue.number, 1)
    assert.equal(state.cue.target, 'Toni')
    assert.equal(state.next, state.save.includes('podcast') ? 'pitch' : 'podcast')
  }
  assert.deepEqual(
    await p.evaluate(() => [game.career.next.id, game.target.id, game.career.state.assignment ?? null]),
    ['podcast', 'podcast', null],
  )
  assert.equal(await p.locator('#stops [data-id="pitch"]').count(), 0)
  await p.fill('#search', 'podcast')
  assert.equal(await p.locator('#stops [data-id="podcast"].selected').count(), 1)
  await shot('map')
  await p.locator('[data-action=travel]').tap()
  await enter()
  await shot('landscape')
  assert.equal((await key('Enter')).cue.number, 1)
  await shot('keyboard')
  await steer(1)
  const missed = (await run('turn')).cue
  assert.equal(missed.target, 'Miles')
  await steer(missed.direction)
  await run('live')
  await p.keyboard.down('ArrowRight')
  const retry = (await run('miss')).cue
  await p.keyboard.up('ArrowRight')
  assert.match(retry.hint, /Missed Miles/)
  assert.equal(retry.caption, missed.caption)
  assert.equal(retry.number, 2)
  await size(390, 844)
  await shot('portrait')
  await steer(retry.direction)
  for (const number of [3, 4, 5]) {
    const cue = (await run('turn')).cue
    assert.equal(cue.number, number)
    await steer(cue.direction)
  }
  const attempt = () => p.evaluate(() => [mission.attempt.activeMs, mission.attempt.errors])
  await run('rehearsal')
  const before = await attempt()
  const practice = [['Miles', 'touch'], ['Grinder', 'arrows'], ['Toni', 'pad']]
  for (const [target, input] of practice) {
    const { cue } = await run('turn')
    assert.equal(cue.rehearsal, true)
    assert.equal(cue.target, target)
    await shot('practice-' + target.toLowerCase())
    await steer(cue.direction, input)
  }
  const take = (await run('cue')).cue
  assert.deepEqual(await attempt(), before)
  assert.equal(take.number, 6)
  assert.equal(take.target, 'Miles')
  await steer(take.direction)
  await run('live')
  const leak = (await run('miss')).cue
  assert.match(leak.hint, /Name leaked/)
  assert.equal(leak.number, 6)
  await shot('leak')
  await key('u')
  assert.equal(await p.evaluate(() => game.sound.state), 'muted')
  await run('live')
  await p.keyboard.down('ArrowLeft')
  const early = (await run('miss')).cue
  await p.keyboard.up('ArrowLeft')
  assert.equal(early.number, 6)
  assert.match(early.hint, /Too early/)
  await shot('early-grinder')
  await steer(early.direction, 'pad')
  const cut = (await run('turn')).cue
  assert.equal(cut.target, 'Grinder')
  await steer(cut.direction, 'pad')
  assert.equal((await run('mask')).cue.direction, 0)
  await shot('grinder')
  await size(740, 360)
  await shot('grinder-horizontal')
  const reply = (await run('turn')).cue
  assert.equal(reply.target, 'Toni')
  await steer(reply.direction, 'pad')
  await run('playback')
  assert.equal(await p.evaluate(() => game.sound.line.audio), 'podcast-cut')
  await shot('playback')
  const win = await run('done')
  assert.equal(win.next, 'pitch')
  assert(win.save.includes('podcast'))
  console.log('win', JSON.stringify(win))
  await shot('win')
  await run('roam')
  const result = await p.evaluate(() => ({
    speech,
    maxWrist,
    colliders: mission.obstacles.length,
    select: game.controls.panel ?? null,
    saved: JSON.parse(localStorage.getItem('return-offer.progress.v1')).completed,
    err: view.gl.getContext().getError(),
  }))
  console.log('post', JSON.stringify(result))
  assert(
    result.speech.includes('podcast09') && result.speech.includes('podcast20') &&
      result.speech.includes('podcast21') && result.speech.includes('podcast-cut'),
  )
  assert(result.saved.includes('podcast'))
  assert.equal(result.err, 0)
  assert.equal(result.colliders, 0)
  assert.equal(result.select, null)
  assert(await p.evaluate(() => game.career.available.some((j) => j.id === 'pitch')))
  await p.evaluate(() => game.pause('map'))
  await p.fill('#search', 'podcast')
  await p.locator('[data-action=travel]').tap()
  await p.evaluate(() => (window.rate = 60))
  await enter()
  await steer(1, 'keyboard')
  const second = await steer((await run('turn')).cue.direction, 'arrows')
  assert.notEqual(second.caption, missed.caption)
  await run('live')
  await p.evaluate(() => game.pause('map'))
  await p.locator('[data-action=roam]').tap()
  await run()
  const clean = await p.evaluate(() => [
    game.active ?? null,
    mission.status,
    mission.obstacles.length,
    game.runner.action,
    game.sound.speaking,
    game.controls.panel ?? null,
    game.collision.blocked(game.runner.position),
    view.gl.getContext().getError(),
  ])
  console.log('abandon', JSON.stringify(clean))
  assert.deepEqual(clean, [null, 'ready', 0, 'idle', false, null, false, 0])
  assert.deepEqual(errors, [])
} finally {
  console.log('errors', JSON.stringify(errors))
  await ctx.close()
  await b.close()
}
