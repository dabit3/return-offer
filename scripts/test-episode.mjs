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
      if (m.phase === 'approach') return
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
        if (until === 'too late' || until === 'time') {
          const { start, end } = m.objective.choices.recording.waveform
          return m.cursor > (until === 'too late' ? end : (start + end) / 2)
        }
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
        hint: m?.editHint,
        clip: m?.clip,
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
    assert.deepEqual(
      await p.evaluate(() => mission.lines.filter((l) => !game.sound.buffers.has(l.audio))),
      [],
    )
    await run()
    await p.keyboard.down('w')
    await run('near')
    await p.keyboard.up('w')
    await run('Sit down and record')
    await act()
    const state = await run('product')
    assert.equal(state.selected, 0)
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
  assert.equal((await tap(1)).selected, 1)
  await tap(2)
  await run('story')
  await size(390, 844)
  await shot('portrait')
  assert.equal((await tap(1)).selected, 1)
  await tap(2)
  await run('edit')
  await shot('early')
  assert.match((await tap(0)).hint, /early/)
  await run('too late')
  assert.match((await tap(0)).hint, /late/)
  await run('time')
  await shot('edit')
  assert.equal((await tap(0)).phase, 'playback')
  const pub = await run('publish')
  assert.match(pub.clip, /disrupt/)
  await size(740, 360)
  await shot('confirm')
  assert.equal((await tap(1)).selected, 1)
  assert.equal((await tap(2)).phase, 'playback')
  await run('publish')
  assert.equal((await tap(2)).phase, 'reply')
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
    result.speech.includes('podcast09') &&
      result.speech.includes('podcast18') &&
      result.speech.includes('podcast-cut'),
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
  assert.equal((await key('ArrowDown')).selected, 1)
  assert.equal((await key('a')).selected, 0)
  assert.equal((await key('Enter')).phase, 'followup')
  const story = await run('story')
  assert.match(story.clip, /stealth/)
  assert.equal((await key('Space')).selected, 1)
  await key('e')
  await run('edit')
  await size(852, 393)
  await run('time')
  await shot('edit-horizontal')
  assert.equal((await key('Enter')).phase, 'playback')
  await run('publish')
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
