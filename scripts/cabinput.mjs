import { openBrowser } from './browser.mjs'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const [name = 'cab-input', port = '5181'] = process.argv.slice(2)
const root = 'shots/' + name
await mkdir(root, { recursive: true })
const b = await openBrowser()
const errors = []
async function check(touch) {
  const kind = touch ? 'touch' : 'keys'
  const ctx = await b.newContext({
    viewport: touch ? { width: 852, height: 393 } : { width: 1360, height: 765 },
    hasTouch: touch,
    isMobile: touch,
    deviceScaleFactor: touch ? 2 : 1,
  })
  try {
    const p = await ctx.newPage()
    p.on('pageerror', (err) => errors.push(err.stack))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
      else if (m.type() === 'log') console.log(m.text())
    })
    await p.addInitScript(() => localStorage.setItem('return-offer.flyover.v1', '1'))
    await p.addInitScript(() => {
      for (const ev of ['pointerdown', 'pointerup', 'click'])
        window.addEventListener(
          ev,
          (e) =>
            console.log(
              [
                ev,
                e.target.id,
                e.target.dataset?.action,
                e.clientX,
                e.clientY,
                window.game?.atlas.visible,
              ].join(' '),
            ),
          true,
        )
    })
    p.on('response', (r) => {
      if (!r.ok() && r.status() !== 304) errors.push([r.status(), r.url()])
    })
    await p.route('**/src/main.ts*', async (route) => {
      const response = await route.fetch()
      const body = (await response.text()).replace(
        'requestAnimationFrame(game.frame);',
        'window.game=game; window.view=view; requestAnimationFrame(game.frame);',
      )
      await route.fulfill({ response, body })
    })
    const shot = async (label) =>
      p.screenshot({ path: root + '/' + kind + '-' + label + '.jpg', type: 'jpeg', quality: 96 })
    const input = async (code) => {
      if (touch) {
        const loc = await p.evaluate((code) => game.controls.touchLayout().get(code), code)
        assert(loc, 'touch target ' + code)
        await p.touchscreen.tap(loc.x, loc.y)
      } else await p.keyboard.press(code)
    }
    const click = (selector) => (touch ? p.tap(selector) : p.click(selector))
    const wait = async (fn) => p.waitForFunction(fn, null, { timeout: 25000 })
    await p.goto('http://localhost:' + port + '/')
    await p.waitForSelector('#intro', { state: 'detached', timeout: 65000 })
    await wait(() => window.game)
    assert.equal(await p.evaluate(() => game.controls.touch), touch)
    if (touch) {
      await p.setViewportSize({ width: 390, height: 844 })
      await input('KeyB')
      await wait(() => game.runner.firstPerson)
      await shot('portrait')
      await input('KeyB')
      await wait(() => !game.runner.firstPerson)
      await p.setViewportSize({ width: 852, height: 393 })
    }
    await input('KeyB')
    await wait(() => game.runner.firstPerson)
    await shot('walk')
    await input('KeyF')
    await wait(() => game.driving.active && game.controls.driving)
    await shot('dash')
    await input('KeyB')
    await wait(() => !game.runner.firstPerson)
    await shot('drive')
    await input('KeyB')
    await wait(() => game.runner.firstPerson)
    if (!touch) {
      await p.keyboard.down('w')
      await wait(() => game.driving.active.speed > 6)
      await p.keyboard.down('d')
      await wait(() => Math.abs(game.driving.steer) > 0.15)
      await shot('steer')
      console.log(
        kind,
        'motion',
        await p.evaluate(() => [
          game.driving.active.speed,
          game.driving.steer,
          game.driving.rpm,
          game.driving.gear,
        ]),
      )
      await p.keyboard.up('d')
      await p.keyboard.up('w')
      await p.keyboard.down('Space')
      await wait(() => Math.abs(game.driving.active.speed) < 0.5)
      await p.keyboard.up('Space')
    }
    await input('KeyF')
    await wait(() => !game.driving.active && game.runner.firstPerson)
    for (const id of ['streetcar', 'hyde']) {
      await input('KeyM')
      await p.waitForTimeout(380)
      await shot(id + '-map')
      console.log(
        'map',
        id,
        await p.evaluate(() => [
          game.atlas.visible,
          game.busy,
          game.atlas.page,
          document.querySelector('#search').value,
        ]),
      )
      assert(await p.evaluate(() => game.atlas.visible))
      await p.locator('#stops button[data-id=' + id + ']').evaluate(button => { button.closest('details').open = true })
      await click('#stops button[data-id=' + id + ']')
      await click('button[data-action=travel]')
      await wait(() => !game.atlas.visible && !game.busy && game.objective?.prompt === 'Hop on')
      await input('KeyE')
      await wait(() => game.railway.aboard && game.controls.riding)
      assert(await p.evaluate(() => game.runner.firstPerson))
      await input('Space')
      await wait(() => game.railway.aboard.requested)
      await shot(id + '-stop')
      if (id === 'hyde') {
        await input('KeyF')
        await wait(() => game.railway.seated && game.controls.seat === 'RAIL')
        console.log(
          kind,
          id,
          'seat',
          await p.evaluate(() => [
            game.railway.seated,
            game.controls.seat,
            game.railway.aboard.requested,
            game.runner.firstPerson,
          ]),
        )
        await shot(id + '-seat')
        await input('KeyF')
        await wait(() => !game.railway.seated && game.controls.seat === 'SEAT')
        console.log(
          kind,
          id,
          'rail',
          await p.evaluate(() => [
            game.railway.seated,
            game.controls.seat,
            game.railway.aboard.requested,
            game.runner.firstPerson,
          ]),
        )
        assert(await p.evaluate(() => game.railway.aboard.requested && game.runner.firstPerson))
        await input('KeyF')
        await wait(() => game.railway.seated)
      } else assert(await p.evaluate(() => !game.controls.seat && !game.controls.touchLayout().has('KeyF')))
      await input('Space')
      await wait(() => !game.railway.aboard.requested)
      await input('KeyB')
      await wait(() => !game.runner.firstPerson)
      await shot(id + '-out')
      await input('KeyB')
      await wait(() => game.runner.firstPerson)
      await input('KeyE')
      await wait(() => !game.railway.aboard && !game.controls.riding && game.runner.firstPerson)
      assert(await p.evaluate(() => !game.railway.seated && !game.controls.seat))
      await shot(id + '-exit')
      console.log(
        kind,
        id,
        'exit',
        await p.evaluate(() => [
          game.runner.pitch,
          game.runner.zoom,
          game.runner.root.visible,
          view.gl.getContext().getError(),
        ]),
      )
    }
    await p.reload()
    await p.waitForSelector('#intro', { state: 'detached', timeout: 65000 })
    await wait(() => window.game)
    console.log(
      kind,
      'reloaded',
      await p.evaluate(() => [
        game.runner.firstPerson,
        game.runner.pitch,
        game.runner.zoom,
        game.runner.root.visible,
        view.gl.getContext().getError(),
      ]),
    )
    await shot('reload')
  } finally {
    await ctx.close()
  }
}
try {
  for (const touch of [true, false]) await check(touch)
} finally {
  console.log(errors)
  await b.close()
}
assert.deepEqual(errors, [])
