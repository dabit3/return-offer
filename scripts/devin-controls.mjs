import { openBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const out = 'shots/' + (process.argv[2] ?? 'devin-control')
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
  await p.waitForFunction(() => window.game, undefined, { timeout: 80000 })
  const tick = async (until = '', n = 500) => p.evaluate(([until, n]) => advance(until, n), [until, n])
  const tap = async (row) => {
    const pos = await p.evaluate((row) => {
      const b = game.controls.panel
      return [b.x + b.width * 0.5, b.y + (row + 0.43) * b.step]
    }, row)
    assert(pos[1] > 0 && pos[1] < p.viewportSize().height)
    await p.touchscreen.tap(...pos)
    return tick()
  }
  const size = async (width, height) => {
    await p.setViewportSize({ width, height })
    await p.waitForFunction(
      ([w, h]) => innerWidth === w && innerHeight === h && game.hud.canvas.width === w * 2,
      [width, height],
    )
    await tick()
  }
  await p.evaluate(async () => {
    window.advance = (until, n) => {
      let ticks = 0
      const g = game,
        m = g.active,
        dt = 1 / 30
      while (ticks < n) {
        g.updateAssignment(dt, m)
        g.sound.update(dt, g.runner.position)
        g.runner.animate(dt)
        m.show(true, dt)
        g.controls.endFrame()
        ++ticks
        if (
          !until ||
          until === m.phase ||
          until === m.status ||
          until === m.objective?.prompt ||
          m.status === 'failed'
        )
          break
      }
      if (until && until !== m.phase && until !== m.status && until !== m.objective?.prompt)
        throw Error(
          'waiting for ' +
            until +
            ' got ' +
            [m.phase, m.status, m.objective?.prompt, m.failure, g.runner.position.x, g.runner.position.z],
        )
      if (m.camera(view.camera)) view.uniforms.focus.value = view.camera.focus
      g.world.update(g.runner.position, g.time)
      view.render()
      g.display(dt, false)
      return [
        m.phase,
        m.objective?.choices?.selected,
        m.objective?.choices?.devin?.patch?.[0],
        g.controls.panel?.step,
      ]
    }
    window.lines = []
    const say = game.sound.say.bind(game.sound)
    game.sound.say = (...lines) => {
      window.lines.push(...lines.map((x) => x.audio))
      say(...lines)
    }
    const job = game.assignments.find((a) => a.job.id === 'found').job
    await game.travel(job)
  })
  const start = async () => {
    await p.keyboard.press('e')
    await tick('name', 1600)
    await p.keyboard.press('e')
    await tick('collect')
    await p.keyboard.down('w')
    await tick('Take laptop')
    await p.keyboard.press('e')
    await tick('Connect to robot')
    await p.keyboard.up('w')
    await p.keyboard.press('e')
    const state = await tick('code')
    assert.equal(state[1], 0)
    await p.evaluate(() => {
      for (let j = 0; j < 26; j++) {
        game.runner.animate(1 / 30)
      }
      advance('', 1)
    })
    console.log('code entered', state)
  }
  const drive = async () => {
    await p.keyboard.press('e')
    await tick('pilot')
    await p.evaluate(() => {
      const m = game.active,
        controls = game.controls
      controls.held.add('KeyW')
      for (let i = 0; i < 400 && m.phase === 'pilot'; i++) {
        const t = i / 30
        for (const [key, down] of [
          ['KeyA', (t > 0.4 && t < 1.05) || (t > 4.37 && t < 5.06)],
          ['KeyD', (t > 2.22 && t < 2.91) || (t > 6.21 && t < 6.56)],
        ]) {
          if (down) controls.held.add(key)
          else controls.held.delete(key)
        }
        m.step(1 / 30)
        game.sound.update(1 / 30, game.runner.position)
      }
      controls.held.clear()
      if (m.phase !== 'call') throw Error('drive ' + m.phase)
    })
    await tick('unmute')
  }
  await start()
  await shot('wide-request')
  assert.equal((await tap(1))[1], 1)
  assert.match((await tap(2))[2], /oldestPending/)
  await shot('wide-review')
  await size(390, 844)
  await shot('portrait-review')
  assert.equal((await tap(1))[1], 1)
  const revised = await tap(2)
  assert.equal(revised[1], 1)
  assert.equal(revised[2], undefined)
  await shot('portrait-revised')
  assert.equal((await tap(0))[1], 0)
  assert.match((await tap(2))[2], /standups.recent/)
  assert.equal((await tap(2))[0], 'ready')
  await drive()
  await tick('failed')
  console.log(
    'timeout',
    await p.evaluate(() => [game.active.failure, game.active.obstacles.length, game.active.usePullRequests]),
  )
  const count = await p.evaluate(() => game.active.obstacles.length)
  await p.evaluate(() => game.restart())
  assert.equal(await p.evaluate(() => game.active.obstacles.length), count)
  await start()
  await p.keyboard.press('ArrowDown')
  assert.equal((await tick())[1], 1)
  await p.keyboard.press('Enter')
  assert.match((await tick())[2], /oldestPending/)
  await p.keyboard.press('ArrowDown')
  await tick()
  await p.keyboard.press('e')
  assert.equal((await tick())[1], 1)
  await p.keyboard.press('a')
  await tick()
  await p.keyboard.press('e')
  assert.match((await tick())[2], /standups.recent/)
  await p.keyboard.press('Enter')
  assert.equal((await tick())[0], 'ready')
  await drive()
  await p.keyboard.press('e')
  await tick('done', 800)
  const result = await p.evaluate(() => [
    lines,
    game.career.state.completed,
    view.gl.getContext().getError(),
    game.active.usePullRequests,
  ])
  assert(
    result[0].includes('found11') &&
      result[0].includes('found12') &&
      !result[0].includes('standup02') &&
      result[0].includes('found16'),
  )
  assert(result[1].includes('found') && result[2] === 0 && !result[3])
  console.log('passed', JSON.stringify(result))
  assert.deepEqual(errors, [])
} finally {
  console.log('errors', JSON.stringify(errors))
  await ctx.close()
  await b.close()
}
