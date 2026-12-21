import { Group, PerspectiveCamera } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { SprintFleet } from '../src/sprint-fleet'
import { launch, SprintFlight } from '../src/sprint-flight'
import { ClosingWires, wireCols, wireRows } from '../src/closing-wires'
import { Controls } from '../src/controls'
import { Hud, type Display } from '../src/hud'
import { MeetingDemo } from '../src/meeting-demo'
import { plans, RunwayForecast } from '../src/runway-forecast'
import { wrap } from '../src/hud-layout'

afterEach(() => vi.unstubAllGlobals())

it('breaks long words and compound names without dropping characters or overflowing', () => {
  const measure = (line: string) => line.length * 10
  expect(wrap('Pre-seed AAAAAAAAAA', 50, measure)).toEqual(['Pre-', 'seed', 'AAAAA', 'AAAAA'])
  expect(wrap('', 50, measure)).toEqual([])
})

it.each([320, 390, 1280])('keeps the projector cue clear of the countdown at %ipx', width => {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', 720)
  vi.stubGlobal('devicePixelRatio', 1)
  const box = vi.fn<Hud['box']>()
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    c: {
      setTransform: vi.fn(), fillRect: vi.fn(), createLinearGradient: () => ({ addColorStop: vi.fn() }),
      measureText: (text: string) => ({ width: text.length * 11 }),
    },
    canvas: { parentElement: { style: { setProperty: vi.fn() } } },
    controls: { touch: false }, box, text: vi.fn(),
  })
  hud['resize']()
  const task = { title: 'Series A Room', goal: '', seconds: 30, cue: { text: 'BOTH PADDLES UP AT ONCE' } }
  hud['mission']({ title: task.title } as Display, task)
  hud['challenge'](task, hud['height'] - 94)
  const { x, y, w, h } = hud['missionBounds']!
  const [left, top, span, height] = box.mock.lastCall!
  expect(left >= x + w || top >= y + h || top + height <= y).toBe(true)
  expect(left + span).toBeLessThan(hud['width'])
  if (width === 1280) expect(left + span / 2).toBeCloseTo(hud['width'] / 2)
})

it('keeps the portrait briefing above the on-foot buttons until dialogue hides them', () => {
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('innerHeight', 640)
  vi.stubGlobal('devicePixelRatio', 1)
  const controls: Controls = Object.assign(Object.create(Controls.prototype), { touch: true, onFootMission: true })
  const box = vi.fn<Hud['box']>()
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    controls, box, canvas: { parentElement: { style: { setProperty: vi.fn() } } },
    c: { setTransform: vi.fn(), measureText: (s: string) => ({ width: s.length * 12 }), fillText: vi.fn() },
  })
  hud['resize']()
  const draw = () => {
    box.mockClear()
    hud['subtitle']({ speaker: 'Mei', text: 'One extension, Miles. A bigger cut for you, or cash for the team today.' })
    const [, top, , height] = box.mock.calls[0]
    return (top + height) * hud['scale']
  }
  const bottom = draw()
  for (const key of ['KeyE', 'Space']) {
    const button = controls.touchLayout().get(key)!
    expect(bottom).toBeLessThan(button.y - button.radius)
  }
  controls.dialogue = true
  expect(draw()).toBeGreaterThan(bottom)
})

it.each([[390, 844], [568, 320]])('previews both offers above tappable controls at %i×%i', (width, height) => {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  const controls: Controls = Object.assign(Object.create(Controls.prototype), { touch: true, choosing: true })
  const fillText = vi.fn<CanvasRenderingContext2D['fillText']>()
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    controls, box: vi.fn(), canvas: { parentElement: { style: { setProperty: vi.fn() } } },
    c: { setTransform: vi.fn(), save: vi.fn(), translate: vi.fn(), scale: vi.fn(), restore: vi.fn(), fillText,
      measureText: (text: string) => ({ width: text.length * 8 }) },
  })
  hud['resize']()
  const preview = (terms: 'founder' | 'team') => {
    fillText.mockClear()
    hud['deal']({
      items: ['Increase my cut', 'Pay the team today'], selected: terms === 'founder' ? 0 : 1,
      deal: { terms, locked: false },
    }, 'Spend extension')
    return fillText.mock.calls.map(([label]) => label)
  }
  expect(preview('founder')).toEqual(expect.arrayContaining([
    'You  $800,000', 'Team  $1,200,000  ·  Day 90', 'You  $3,000,000', 'Team  $7,000,000  ·  Day 90',
  ]))
  expect(preview('team')).toEqual(expect.arrayContaining([
    'You  $500,000', 'Team  $1,500,000  ·  Today', 'You  $2,000,000', 'Team  $8,000,000  ·  Today',
  ]))
  const panel = controls.panel!
  expect(panel.count).toBe(2)
  expect(panel.x).toBeGreaterThan(0)
  expect(panel.x + panel.width).toBeLessThan(width)
  expect(panel.y + (panel.count + 1) * panel.step).toBeLessThan(height)
  expect([...controls.touchLayout().keys()]).toEqual(['KeyM'])
})

function touchHud(width: number, height: number) {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const canvas = Object.assign(new EventTarget(), {
    setPointerCapture: vi.fn(), parentElement: { style: { setProperty: vi.fn() } },
  })
  const controls = new Controls(canvas as unknown as HTMLCanvasElement)
  const fillText = vi.fn<CanvasRenderingContext2D['fillText']>()
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    controls, canvas, box: vi.fn(),
    c: { setTransform: vi.fn(), save: vi.fn(), translate: vi.fn(), scale: vi.fn(), restore: vi.fn(), fillText,
      measureText: (text: string) => ({ width: text.length * 8 }) },
  })
  hud['resize']()
  return { controls, canvas, fillText, hud }
}

it.each([[240, 135], [320, 176], [384, 140], [480, 176], [568, 215], [640, 320], [235, 235], [390, 844], [1280, 720]])(
  'keeps the finale score and its touch action in view at %i×%i', (width, height) => {
    const { hud, controls, canvas, fillText } = touchHud(width, height)
    Object.assign(hud, { soundButton: { dataset: { state: 'on' } }, radar: vi.fn() })
    Object.assign(hud.c, { clearRect: vi.fn() })
    controls.dialogue = true
    hud.draw({
      completion: 'Return offer delivered', sound: 'on', actComplete: 'Act V complete',
      campaignComplete: '25/25 campaign complete',
      scorecard: { heading: 'Final score   1,416,195 pts   /   $944,349 earned',
        detail: '8m 47.00s active   ·   18 errors   ·   Includes $354,049 bonus' },
    } as Display)
    const style = Object.fromEntries(canvas.parentElement.style.setProperty.mock.calls)
    const top = parseFloat(style['--mission-actions-top'])
    expect(top + (hud['layout'].thumb || 44)).toBeLessThanOrEqual(height)
    const side = style['--mission-actions-left']?.includes('calc')
    const last = fillText.mock.calls.find(([text]) => text === '25/25 CAMPAIGN COMPLETE')!
    const [left, y, w, h] = vi.mocked(hud['box']).mock.calls[0]
    expect((y + h) * hud['scale']).toBeLessThanOrEqual(height)
    expect(fillText.mock.calls.map(([text]) => text).join(' ').replace(/ +/g, ' '))
      .toContain('1,416,195 PTS / $944,349 EARNED 8m 47.00s active · 18 errors · Includes $354,049 bonus')
    if (side) {
      expect(top).toBeGreaterThan(62)
      expect(hud['soundButton'].dataset.stacked).not.toBe('true')
      expect((left + w) * hud['scale']).toBeLessThan(width - 130)
      expect((last[1] + hud.c.measureText(last[0]).width / 2) * hud['scale']).toBeLessThan(width - 130)
    } else {
      expect((y + h) * hud['scale']).toBeLessThan(top)
      expect(last[2] * hud['scale'] + 6).toBeLessThan(top)
    }
  },
)

it.each([320, 1280])('switches the boom prompt by input without hiding the line-six retake at %ipx', width => {
  const { controls, hud, fillText } = touchHud(width, 720)
  const cue = {
    target: 'Miles', direction: -1, caption: '', next: '', live: false, progress: 0, number: 6, total: 7,
    waveform: { peaks: new Float32Array(2), start: .4, end: .8 },
  } as const
  const draw = (hint = '') => {
    fillText.mockClear()
    hud['podcast']({ ...cue, hint })
    return fillText.mock.calls.map(([text]) => text)
  }
  expect(draw()).toContain('Stick or drag on the right to aim')
  vi.stubGlobal('HTMLButtonElement', class {})
  window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowLeft' }))
  expect(draw()).toContain(width === 320 ? 'Hold ←/→ or A/D · Drag to aim' : 'Hold ←/→ or A/D to swing · Drag to aim')
  window.dispatchEvent(Object.assign(new Event('keyup'), { code: 'ArrowLeft' }))
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes: [-1, 0], buttons: [] }] })
  controls.pollGamepad(.016)
  expect(draw()).toContain('Left stick to swing the mic')
  const retry = draw('Missed Miles. Aim at him first.')
  expect(retry).toContain('Missed Miles. Aim at him first.')
  expect(retry).not.toContain('Left stick to swing the mic')
  expect(retry).toContain('← SWING LEFT')
  expect(retry).toContain('Parallax Research')
  expect(controls.panel).toBeUndefined()
})

it.each([
  ['keyboard', 'WASD / Arrows   ·   Slide both bots', 'E   Undo', 'A/D or ←/→   Switch choice'],
  ['gamepad', 'Left stick   ·   Slide both bots', 'A   Undo', 'X    Switch choice'],
  ['touch', 'Swipe to slide both bots', 'Undo', ''],
])('keeps the pitch board and bidding hints on the active %s controls', (device, slide, undo, hint) => {
  const { controls, hud, fillText } = touchHud(390, 600)
  Object.assign(controls, { gamepad: device === 'gamepad', touch: device === 'touch', actionOnly: true })
  Object.assign(hud.c, {
    clearRect: vi.fn(), beginPath: vi.fn(), roundRect: vi.fn(), fill: vi.fn(), rotate: vi.fn(), moveTo: vi.fn(),
    lineTo: vi.fn(), measureText: (text: string) => ({ width: text.length * 10 }),
  })
  const dataset = { state: 'on' }
  Object.assign(hud, { soundButton: { dataset } })
  const meeting = new MeetingDemo()
  hud.draw({ sound: 'on', objective: { title: '', goal: 'Seat both bots', meeting, seconds: 60 } } as Display)
  expect(dataset).toMatchObject({ meeting: 'true', layout: controls.touch ? 'touch' : 'desktop' })
  expect(fillText.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining([
    slide, undo, '1:00', '0 / 2 seats', 'Walls & bots stop slides.',
  ]))
  expect(controls.dragArea).toBeDefined()
  hud.draw({ sound: 'on', objective: { title: '', goal: '', dialogue: true } } as Display)
  expect(dataset).not.toHaveProperty('meeting')
  expect(controls.dragArea).toBeUndefined()
  fillText.mockClear()
  controls.choosing = true
  hud['choiceRow']({ items: ['10%', '20%'], selected: 0, keyboardHint: 'A/D or ←/→   Switch choice' }, 'Sign term sheet', 500)
  const labels = fillText.mock.calls.map(([text]) => text)
  expect(labels).toContain('Sign term sheet')
  if (controls.touch) {
    expect(labels).toEqual(['10%', '20%', 'Sign term sheet'])
    expect([...controls.touchLayout().keys()]).toEqual(['KeyM'])
  } else {
    expect(labels).toContain(hint)
    expect(labels).toContain(controls.actionLabel)
  }
})

it.each([[240, 135], [320, 176], [480, 176], [568, 320]])('keeps driving directions inside the card without radar at %i×%i', (w, h) => {
  const { hud, controls, fillText } = touchHud(w, h)
  controls.driving = true
  const arrow = vi.fn<Hud['arrow']>()
  hud['arrow'] = arrow
  const task = { title: 'The Second Shift', goal: 'Follow the route to Torpedo Wharf.', destination: { x: 0, z: -93 } }
  const data = { title: task.title, person: { x: 0, z: 0 }, yaw: 0, drive: {}, remaining: 162 } as Display
  expect(hud['radarRadius']).toBe(0)
  hud['mission']({ ...data, turn: { angle: 1.3, at: 67, name: 'Marine Dr' } }, task)
  hud['mission'](data, task)
  hud['mission']({ ...data, remaining: 0 }, { ...task, direct: true, seconds: 13 })
  const { x, y, w: width, h: height } = hud['missionBounds']!
  expect(arrow.mock.calls.map(call => call[2])).toEqual([1.3, 0, 0])
  for (const [ax, ay, , radius] of arrow.mock.calls) {
    expect(ax - radius).toBeGreaterThanOrEqual(x)
    expect(ax + radius).toBeLessThanOrEqual(x + width)
    expect(ay - radius).toBeGreaterThanOrEqual(y)
    expect(ay + radius).toBeLessThan(y + height)
  }
  expect(fillText.mock.calls.map(([s]) => s)).toEqual(expect.arrayContaining(['67 m', '162 m', '0:13.0']))
})

it.each([[240, 135], [480, 176], [320, 640]])('keeps the live grinder waveform separate from its labels at %i×%i', (w, h) => {
  const { controls, fillText, hud } = touchHud(w, h)
  hud['podcast']({
    target: 'Grinder', direction: 0, caption: '', next: '', live: true, hint: '', progress: .6, number: 6, total: 7,
    waveform: { peaks: Float32Array.of(.2, .8, .3), start: .4, end: .8 },
  })
  const draws = fillText.mock.calls
  expect(draws.map(([label]) => label)).toEqual(expect.arrayContaining([
    'ON AIR', 'MASKING NAME', 'Parallax Research', 'Grinder → Toni',
  ]))
  const [, top, , height] = vi.mocked(hud['box']).mock.calls.find(([, , , , color]) => color === '#75432e')!
  expect(draws.find(([text]) => text === 'MASKING NAME')![2]).toBeLessThan(top)
  expect(draws.find(([text]) => text === 'Parallax Research')![2]).toBeGreaterThan(top + height)
  expect(controls.panel).toBeUndefined()
})

it.each([[240, 135], [320, 176], [390, 640], [480, 176], [568, 320]])('traces both wires on touch and rejects jumps through blocks at %i×%i', (width, height) => {
  const { controls, canvas, fillText, hud } = touchHud(width, height)
  const wires = new ClosingWires('independent', 'founder')
  hud['closingWires'](wires)
  const area = controls.dragArea!, undo = controls.panel!
  expect(area.width / wireCols).toBeGreaterThanOrEqual(30)
  expect(area.height / wireRows).toBeGreaterThanOrEqual(13)
  expect(undo.step).toBeGreaterThanOrEqual(25)
  expect(fillText.mock.calls.filter(([label]) => label === 'Redwood')).toHaveLength(width < 390 ? 0 : 1)
  expect(area.y + area.height).toBeLessThan(undo.y)
  expect(undo.y + undo.step).toBeLessThan(height)
  expect([...controls.touchLayout().keys()]).toEqual(['KeyM'])
  function tap(x: number, y: number) {
    for (const type of ['pointerdown', 'pointerup']) {
      canvas.dispatchEvent(Object.assign(new Event(type), {
        pointerType: 'touch', pointerId: 1, clientX: x, clientY: y,
      }))
    }
    const result = wires.trace(.016, controls)
    controls.endFrame()
    return result
  }
  const tile = (x: number, y: number) => tap(area.x + (x + .5) * area.width / wireCols, area.y + (y + .5) * area.height / wireRows)
  expect(tile(5, 0)).toMatch(/Blocked/)
  expect(wires.active?.path).toEqual([0, 1])
  tap(undo.x + undo.width / 2, undo.y + undo.step / 2)
  expect(wires.active?.path).toEqual([0])
  for (const [x, y] of [[0, 1], [3, 1], [3, 0], [5, 0]]) expect(tile(x, y)).toBe('')
  hud['closingWires'](wires)
  expect(fillText.mock.calls.map(([text]) => text)).toContain('Harbor → Escrow → Team')
  for (const [x, y] of [[0, 2], [2, 2], [2, 3], [3, 3], [3, 2], [5, 2], [5, 3]]) expect(tile(x, y)).toBe('')
  expect(wires.active).toBeUndefined()
})

it('moves on standard pad stick input, respects repeat delay and undoes with A', () => {
  const { controls } = touchHud(1280, 720)
  const wires = new ClosingWires('acquired', 'founder')
  const pad = { mapping: 'standard', connected: true, axes: [1, 0, 0, 0], buttons: [{ pressed: false }] }
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  const frame = () => {
    controls.pollGamepad(.016)
    wires.trace(.016, controls)
    controls.endFrame()
  }
  frame()
  frame()
  expect(wires.active?.path).toEqual([6, 7])
  pad.buttons[0].pressed = true
  frame()
  expect(wires.active?.path).toEqual([6])
})

it.each([[390, 844], [844, 390], [568, 320], [320, 350], [480, 176], [320, 176]])('keeps the flight stick and action live at %i×%i', (width, height) => {
  const { controls, canvas, fillText, hud } = touchHud(width, height)
  controls.actionOnly = true
  Object.assign(hud, { soundButton: { dataset: { state: 'on' } } })
  Object.assign(hud.c, { clearRect() {}, beginPath() {}, ellipse() {}, moveTo() {}, lineTo() {}, stroke() {} })
  const cam = new PerspectiveCamera(54, width / height)
  const run = new SprintFlight({ days: 30, first: 'dispatch' })
  const fleet = new SprintFleet({ object: () => new Group() } as unknown as Assets)
  fleet.camera(cam, run, controls)
  cam.updateMatrixWorld()
  const objective = { title: 'Not a Feature', goal: run.hint, flight: run, actionOnly: true }
  hud.draw({ objective, camera: cam, missionLabel: '17/25', sound: 'on' } as Display)
  expect(hud['missionBounds']).toBeUndefined()
  expect(fillText.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining([
    '8 crews', '28 crews', '+$120k', controls.compactTouchLayout && width < 380 ? '0/2' : '0 / 2 SLOTS', run.hint, 'ACT',
  ]))
  expect(controls.panel).toBeUndefined()
  const pointer = (type: string, id: number, x: number, y: number) =>
    canvas.dispatchEvent(Object.assign(new Event(type), {
      pointerType: 'touch', pointerId: id, clientX: x, clientY: y,
    }))
  pointer('pointerdown', 1, 64, height - 68)
  pointer('pointermove', 1, 64, height - 125)
  const act = controls.touchLayout().get('KeyE')!
  pointer('pointerdown', 2, act.x, act.y)
  expect(controls.forward).toBe(1)
  expect(controls.down('KeyE')).toBe(true)
  const touchHints = controls.compactTouchLayout ? ['STICK Fly', 'ACT Test'] : ['LEFT STICK   Fly     ·     ACT   Test']
  expect(fillText.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining(touchHints))
  if (controls.compactTouchLayout) {
    const actColor = () => {
      const box = vi.mocked(hud['box'])
      box.mockClear()
      hud.draw({ objective, camera: cam, missionLabel: '17/25', sound: 'on' } as Display)
      return box.mock.calls.find(([x, y]) => x === act.x - act.radius && y === act.y - act.radius)?.[4]
    }
    expect(actColor()).toBe('#89f5c7')
    pointer('pointerup', 2, act.x, act.y)
    expect(actColor()).toBe('#ffc34f')
    expect(controls.forward).toBe(1)
  }
  for (const [gamepad, fly, key] of [
    [true, 'LEFT STICK', 'A'],
    [false, 'WASD / Arrows', 'E'],
  ] as const) {
    controls.reset()
    Object.assign(controls, { touch: false, gamepad })
    fillText.mockClear()
    vi.mocked(hud['box']).mockClear()
    fleet.camera(cam, run, controls)
    cam.updateMatrixWorld()
    hud['sprintFlight'](run, cam, '17/25')
    const labels = fillText.mock.calls.map(([text]) => text)
    if (!controls.compactTouchLayout) {
      expect(labels).toContain(fly + '   Fly     ·     ' + key + '   Test')
      continue
    }
    expect(labels).toEqual(expect.arrayContaining(['BUYER DEMO', fly, key + ' Test']))
    expect(labels).not.toContain('ACT Test')
    const boxes = vi.mocked(hud['box']).mock.calls
    const [header, footer] = boxes.slice(-2)
    const [dispatch, shift, buyer] = boxes
    expect(header[1] + header[3]).toBeLessThan(buyer[1])
    expect(dispatch[0] + dispatch[2]).toBeLessThan(buyer[0])
    expect(buyer[0] + buyer[2]).toBeLessThan(shift[0])
    expect((shift[0] + shift[2]) * hud['scale']).toBeLessThan(width - 116)
    expect(buyer[1] + buyer[3]).toBeLessThan(footer[1])
    run.slots.add('shift').add('buyer')
    controls.held.add(gamepad ? 'KeyE' : 'Enter')
    fillText.mockClear()
    hud['sprintFlight'](run, cam, '17/25')
    expect(fillText.mock.calls.map(([text]) => text)).toContain('Release, then tap ' + key + ' to ship')
    run.slots.clear()
  }
})

it.each([320, 480])('keeps the escort and return readable with both thumbs down at %i×176', width => {
  const height = 176
  const { controls, hud } = touchHud(width, height)
  const box = vi.fn<Hud['box']>(), text = vi.fn<Hud['text']>()
  const ellipse = vi.fn<CanvasRenderingContext2D['ellipse']>()
  Object.assign(hud, { box, text, soundButton: { dataset: { state: 'on' } } })
  Object.assign(hud.c, { clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, ellipse })
  const camera = new PerspectiveCamera(54, width / height)
  const fleet = new SprintFleet({ object: () => new Group() } as unknown as Assets)
  const flight = new SprintFlight()
  const scale = hud['scale']
  controls.actionOnly = true
  controls.held.add('KeyE')

  function draw(dy: number) {
    box.mockClear()
    text.mockClear()
    ellipse.mockClear()
    controls.stick = { id: 1, x: width * .19, y: height - 50, dx: 0, dy }
    fleet.camera(camera, flight, controls)
    camera.updateMatrixWorld()
    hud.draw({ camera, objective: { flight }, sound: 'on' } as Display)
    // Touch controls are drawn last, in CSS pixels rather than scaled HUD units.
    const [, , act, , , base, thumb] = box.mock.calls.slice(-7)
    const [[dispatchX, , dispatchRadius], [shiftX, , shiftRadius]] = ellipse.mock.calls
    expect((shiftX + shiftRadius) * scale + 2).toBeLessThan(act[0])
    expect((dispatchX - dispatchRadius) * scale - 2).toBeGreaterThan(Math.max(base[0] + base[2], thumb[0] + thumb[2]))
  }

  function checkLayout(hint: string) {
    const [header, footer, act, map, , base, thumb] = box.mock.calls.slice(-7)
    const cards = box.mock.calls.slice(0, -7).filter(([, , w, h]) => w > 50 && h > 10).sort(([a], [b]) => a - b)
    expect(cards).toHaveLength(3)
    expect((header[1] + header[3]) * scale).toBeLessThan(map[1])
    let edge = 0
    for (const [x, y, w, h] of cards) {
      expect(x).toBeGreaterThanOrEqual(edge)
      edge = x + w
      expect(y).toBeGreaterThan(header[1] + header[3])
      expect((y + h) * scale).toBeLessThan(Math.min(base[1], thumb[1]))
    }
    expect(edge * scale).toBeLessThan(width - 116) // Sound button
    for (const [, y, , h] of [act, base, thumb]) expect(y + h).toBeLessThan(footer[1] * scale)
    const [, x, y, font, , , room] = text.mock.calls.find(([line]) => line === hint)!
    expect(parseFloat(font.split(' ')[1]) * scale).toBeGreaterThanOrEqual(12)
    expect(room).toBeGreaterThanOrEqual(hint.length * 8)
    expect((x + room!) * scale).toBeLessThanOrEqual(width)
    expect(y).toBeGreaterThan(footer[1])
  }

  draw(0)
  Object.assign(flight.drone, flight.dispatch)
  expect(flight.advance(1 / 15, 0, 0, true, true)).toBe('scan')
  draw(0)
  Object.assign(flight.drone, { x: -12, z: 0 }) // Full pan away from Shift
  draw(-1)
  Object.assign(flight.drone, flight.shift)
  for (let i = 0; i < 40; i++) {
    flight.advance(1 / 15, 0, 1, true, false)
    draw(-1)
    if (i === 20) checkLayout('Hold Test and fly forward with the shift boat')
  }
  expect(flight.slots.has('shift')).toBe(true)
  flight.slots.add('buyer')
  Object.assign(flight.drone, launch)
  draw(1)
  checkLayout('Release, then tap ACT to ship')
  const [, y, , radius] = ellipse.mock.calls[3]
  expect(y + radius).toBeLessThan(box.mock.calls.at(-6)![1])
})

it('outlines the drone reticle and turns it green only over a boat', () => {
  const { controls, hud } = touchHud(844, 390)
  const strokes: string[] = []
  Object.assign(hud.c, { beginPath() {}, ellipse() {}, moveTo() {}, lineTo() {}, stroke: () => strokes.push(String(hud.c.strokeStyle)) })
  const camera = new PerspectiveCamera(54, 844 / 390)
  const fleet = new SprintFleet({ object: () => new Group() } as unknown as Assets)
  const flight = new SprintFlight()
  const reticle = () => {
    fleet.camera(camera, flight, controls)
    camera.updateMatrixWorld()
    hud['sprintFlight'](flight, camera, '17/25')
    return strokes.slice(-2)
  }
  const [outline, idle] = reticle()
  expect(idle).toBe('#fffdf3')
  Object.assign(flight.drone, flight.shift)
  expect(reticle()).toEqual([outline, '#4dff88'])
})

it.each([[240, 135], [320, 176]])('keeps both plans, their prices and a separate boost target at %i×%i', (width, height) => {
  const { controls, canvas, fillText, hud } = touchHud(width, height)
  const run = new RunwayForecast({ buyer: true, deferred: 'shift', crews: 28 })
  controls.choosing = true
  hud['runway'](run, 'Start quarter')
  const panel = controls.panel!
  expect([...controls.touchLayout().keys()]).toEqual(['KeyM'])
  expect(panel.x + panel.width).toBeLessThan(controls.touchLayout().get('KeyM')!.x)
  expect(panel.y + panel.step * 3).toBeLessThan(height)
  expect(fillText.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining([
    'Quarter hire', '$60k/mo locked', 'Flex cloud', '$40k/mo base',
  ]))
  const tap = (row: number) => {
    const { x, y, width, step } = controls.panel!
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), {
      pointerType: 'touch', pointerId: 1, clientX: x + width / 2, clientY: y + (row + .5) * step,
    }))
  }
  tap(1)
  expect(controls.choice).toBe(1)
  expect(controls.pressed('KeyE')).toBe(false)
  controls.endFrame()
  tap(2)
  expect(controls.pressed('KeyE')).toBe(true)
  controls.endFrame()
  controls.choosing = false
  controls.actionOnly = true
  run.plan = plans[1]
  hud['runway'](run, 'Hold to boost')
  tap(0)
  controls.endFrame()
  expect(controls.down('KeyE')).toBe(true)
})

it.each([
  [390, 844], [844, 390], [768, 432], [560, 380], [430, 380], [480, 320], [480, 176],
])('selects a plan and holds the boost on touch at %i×%i', (width, height) => {
  const { controls, canvas, fillText, hud } = touchHud(width, height)
  const run = new RunwayForecast({ buyer: true, deferred: 'shift', crews: 28 })
  const tap = (type: string, row: number) => {
    const { x, y, step, width } = controls.panel!
    canvas.dispatchEvent(Object.assign(new Event(type), {
      pointerType: 'touch', pointerId: 1, clientX: x + width / 2, clientY: y + (row + .5) * step,
    }))
  }
  controls.choosing = true
  hud['runway'](run, 'Start quarter')
  expect(fillText.mock.calls.map(([text]) => text).join(' ')).toContain('Buyer +$120k · 28 crews waiting on shift coverage')
  const { x, y, width: w, step } = controls.panel!
  expect(step).toBeGreaterThanOrEqual(32)
  expect(y + 3 * step).toBeLessThan(height)
  const buttons = controls.touchLayout()
  const next = buttons.get('Space')!
  canvas.dispatchEvent(Object.assign(new Event('pointerdown'), {
    pointerType: 'touch', pointerId: 1, clientX: next.x, clientY: next.y,
  }))
  expect(controls.pressed('KeyE')).toBe(false)
  expect(controls.choice).toBeUndefined()
  expect(controls.pressed('Space')).toBe(true)
  tap('pointerup', 0)
  controls.endFrame()
  for (const button of [next, buttons.get('KeyE')!]) {
    if (width < height) expect(y + step * 3).toBeLessThan(button.y - button.radius)
    else if (button.x < width / 2) expect(x).toBeGreaterThan(button.x + button.radius)
    else expect(x + w).toBeLessThan(button.x - button.radius)
  }
  tap('pointerdown', 1)
  expect(controls.choice).toBe(1)
  expect(controls.pressed('KeyE')).toBe(false)
  tap('pointerup', 1)
  tap('pointerdown', 2)
  expect(controls.pressed('KeyE')).toBe(true)
  expect(controls.down('KeyE')).toBe(false)
  tap('pointerup', 2)
  controls.endFrame()
  run.plan = plans[1]
  controls.choosing = false
  controls.actionOnly = true
  hud['runway'](run, 'Hold to boost')
  const boost = controls.panel!
  expect(boost.step).toBeGreaterThanOrEqual(32)
  expect(boost.y + boost.step).toBeLessThan(height)
  const act = controls.touchLayout().get('KeyE')!
  expect(boost.y + boost.step < act.y - act.radius || boost.x + boost.width < act.x - act.radius).toBe(true)
  for (const end of ['pointerup', 'pointercancel']) {
    tap('pointerdown', 0)
    controls.endFrame()
    expect(controls.down('KeyE')).toBe(true)
    tap(end, 2)
    expect(controls.down('KeyE')).toBe(false)
  }
})

it.each([
  [320, 176], [360, 176], [430, 260], [451, 273], [452, 260], [480, 176],
])('reserves space for the walkout warning without the mission header at %i×%i', (width, height) => {
  const { hud, fillText } = touchHud(width, height)
  hud['runway'](new RunwayForecast(), 'Start quarter')
  expect(fillText.mock.calls.map(([text]) => text)).toContain('QUARTER FORECAST')
  fillText.mockClear()
  const run = new RunwayForecast({ buyer: true, deferred: 'dispatch', crews: 8 })
  hud['runway'](run, 'Start quarter')
  const plan = fillText.mock.calls.map(([text]) => text)
  expect(plan).toEqual(expect.arrayContaining(['BOOST EARLY · WALKOUT AT 36', 'Start quarter']))
  expect(plan.join(' ')).toContain('Buyer +$120k · 8 crews waiting on dispatch')
  run.plan = plans[1]
  const widths = new Map<string, number>()
  fillText.mockImplementation(text => {
    const size = parseFloat(hud.c.font.match(/[\d.]+px/)![0])
    widths.set(text, hud.c.measureText(text).width)
    if (text !== 'Walkout at 36') return
    const [zoom] = vi.mocked(hud.c.scale).mock.lastCall!
    expect(size * zoom * hud['scale']).toBeGreaterThanOrEqual(12)
  })
  for (const boosting of [false, true]) {
    fillText.mockClear()
    run.advance(0, boosting)
    hud['runway'](run, boosting ? 'Release to save' : 'Hold to boost')
    const calls = fillText.mock.calls
    const warning = calls.find(([text]) => text === 'Walkout at 36')!
    expect(warning).toBeDefined()
    const [left, , right] = calls.filter(([, , y]) => y === warning[2])
    const space = Math.max(88, widths.get(warning[0])!)
    expect(left[1] + widths.get(left[0])!).toBeLessThan(warning[1] - space / 2)
    expect(right[1] - widths.get(right[0])!).toBeGreaterThan(warning[1] + space / 2)
  }
})

it.each([
  [480, 176], [480, 320], [667, 300], [844, 390], [390, 844], [1280, 720],
])('keeps the live queue and reserve readable above the boost button at %i×%i', (width, height) => {
  const { hud, controls, fillText } = touchHud(width, height)
  const run = new RunwayForecast({ buyer: true, deferred: 'shift', crews: 28 })
  run.plan = plans[1]
  run.advance(.5, true)
  controls.actionOnly = true
  const rows = new Map<string, number>()
  fillText.mockImplementation((text, x, y) => {
    if (text !== '20 / 36 waiting' && text !== '$480k reserve') return
    const [left, top] = vi.mocked(hud.c.translate).mock.lastCall!
    const [zoom] = vi.mocked(hud.c.scale).mock.lastCall!
    const size = parseFloat(hud.c.font.match(/[\d.]+px/)![0]) * zoom * hud['scale']
    const center = (top + y * zoom) * hud['scale']
    expect(size).toBeGreaterThanOrEqual(12)
    expect((left + x * zoom) * hud['scale']).toBeGreaterThan(0)
    expect((left + x * zoom) * hud['scale']).toBeLessThan(width)
    expect(center - size / 2).toBeGreaterThan(0)
    expect(center + size / 2).toBeLessThan(controls.panel!.y)
    rows.set(text, center)
  })
  hud['runway'](run, 'Release to save')
  expect(rows.get('$480k reserve')! - rows.get('20 / 36 waiting')!).toBeGreaterThan(16)
  expect(fillText.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining([
    '$712k', '15.5s boost left', 'BOOST ON  ·  $15k/s', 'Release to save',
  ]))
})

function layout(width: number, height: number, touch: boolean) {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  const controls: Controls = Object.assign(Object.create(Controls.prototype), { touch })
  const box = vi.fn<Hud['box']>()
  const fillText = vi.fn<CanvasRenderingContext2D['fillText']>()
  const measureText = (text: string) => ({ width: text.length * 10 })
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    controls, box, c: { setTransform: vi.fn(), measureText, fillText },
    canvas: { parentElement: { style: { setProperty: vi.fn() } } },
  })
  hud['resize']()
  return { hud, controls, box, fillText, measureText }
}

it.each([
  ['keyboard', 'E'], ['gamepad', 'A'], ['touch', 'ACT'],
] as const)('draws a single mission prompt for %s input', (device, label) => {
  const { hud, controls, fillText } = layout(960, 540, device === 'touch')
  controls.gamepad = device === 'gamepad'
  hud['challenge']({ title: 'Controlled Launch', goal: '', prompt: 'Release batch' }, 400)
  expect(fillText.mock.calls.map(([text]) => text)).toEqual([label, 'Release batch'])
})

it.each([
  [240, 135], [320, 180], [320, 350], [384, 216], [480, 176], [480, 288], [667, 300],
])('keeps pan and tape cues clear of touch controls at %i×%i', (width, height) => {
  const { hud, controls, box } = layout(width, height, true)
  controls.actionOnly = true
  const scale = hud['scale']
  for (const tape of ['ready', 'playing', 'spent'] as const) {
    controls.tape = tape
    box.mockClear()
    hud['challenge']({
      title: 'The Keynote', goal: 'Follow gold.', monitor: true, tape,
      cue: { text: tape === 'playing' ? 'YESTERDAY · DEC 19, 2026' : 'SHOT 4/4 · TWO ROBOTS · PAN LEFT', footer: true },
    }, 0)
    const [[x, y, w, h]] = box.mock.calls
    expect(y * scale).toBeGreaterThan(height * .77)
    expect((y + h) * scale).toBeLessThan(height)
    const button = controls.touchLayout().get('Space')
    if (button) expect((x + w) * scale).toBeLessThan(button.x - button.radius)
    else expect(tape).not.toBe('ready')
  }
})

it.each([[240, 135, 107], [240, 135, 90], [240, 350, 70], [320, 180, 143], [390, 360, 174]])(
  'keeps a readable pan direction clear of the stick and tape at %i×%i from x=%i', (width, height, x) => {
    const { hud, controls, box, fillText, measureText } = layout(width, height, true)
    controls.actionOnly = true
    controls.tape = 'ready'
    controls.stick = { id: 1, x, y: height - 36, dx: 1, dy: 1 }
    const scale = hud['scale']
    const button = controls.touchLayout().get('Space')!
    hud['challenge']({
      title: 'The Keynote', goal: 'Follow gold.', monitor: true, tape: 'ready',
      cue: { text: 'SHOT 4/4 · GOLD CUT OFF · PAN RIGHT', compact: 'RIGHT', footer: true },
    }, 0)
    const [[label]] = fillText.mock.calls
    const [[left, top, w]] = box.mock.calls
    expect(label).toBe('RIGHT')
    expect(fillText.mock.calls[0]).toHaveLength(3)
    expect(w - 10).toBeGreaterThanOrEqual(measureText(label).width * .8)
    expect(left).toBeGreaterThanOrEqual(0)
    expect(top * scale > button.y + button.radius || (left + w) * scale < button.x - button.radius).toBe(true)
    expect((left + w) * scale <= x - 57 || left * scale >= x + 57).toBe(true)
  },
)

it.each([
  [1280, 720, 'keyboard'],
  [960, 540, 'gamepad'],
  [768, 432, 'gamepad'],
  [960, 540, 'touch'],
  [768, 432, 'touch'],
  [560, 380, 'keyboard'],
  [560, 380, 'touch'],
  [390, 844, 'touch'],
  [320, 640, 'touch'],
  [480, 176, 'touch'],
  [430, 260, 'touch'],
] as const)('wraps full choices without shifting the row at %i×%i (%s)', (width, height, device) => {
  const touch = device === 'touch'
  const { hud, controls, box, fillText, measureText } = layout(width, height, touch)
  controls.choosing = true
  controls.gamepad = device === 'gamepad'
  const items = ['Full-time with “flexibility”', 'Trial week, unpaid', 'Four days, paid']
  const scale = hud['scale']
  const action = 'Confirm choice'
  const draw = (selected: number) => {
    box.mockClear()
    fillText.mockClear()
    const fonts: string[] = []
    fillText.mockImplementation(() => { fonts.push(hud.c.font) })
    hud['challenge']({ title: '', goal: '', choices: { items, selected }, prompt: action },
      hud['height'] - hud['layout'].unit * 34)
    const [panel, ...blocks] = box.mock.calls
    const cards = blocks.filter(([, , w, , color]) => w > 48 && (color === '#89f5c7' || color === '#20323e'))
    const confirm = controls.panel!.confirm!
    const labels = fillText.mock.calls.filter(([, , y]) => y * scale < confirm.y)
    const footer = fillText.mock.calls.slice(labels.length)
    const shortcut = device === 'gamepad' ? 'A' : 'E'
    const hint = device === 'gamepad' ? 'X   Select' : 'A / D   Select'
    expect(footer.map(([text]) => text)).toEqual(touch ? [action] : [hint, shortcut, action])
    if (!touch) {
      const [, left, y] = footer[0]
      expect(left).toBeGreaterThan(panel[0])
      expect(left + measureText(hint).width).toBeLessThan(footer[1][1])
      expect(y * scale).toBeGreaterThan(confirm.y)
      expect(y * scale).toBeLessThan(confirm.y + confirm.h)
    }
    return { panel, cards, labels, fonts: fonts.slice(0, labels.length), hits: controls.panel! }
  }
  if (width === 960 || width === 768) {
    const original = draw(0)
    expect(original.hits.horizontal).toBe(true)
    expect(original.labels.map(([line]) => line)).toEqual(items)
    for (const [i, [line, , , max]] of original.labels.entries()) {
      expect(max).toBeUndefined()
      expect(measureText(line).width).toBeLessThan(original.cards[i][2])
    }
    const switched = draw(2)
    expect(switched.labels).toEqual(original.labels)
    expect(switched.hits).toEqual(original.hits)
    expect(switched.panel).toEqual(original.panel)
    items[0] += ' and weekend shifts'
  }
  const first = draw(0)
  const { panel, cards, labels, fonts, hits } = first
  expect(cards).toHaveLength(items.length)
  expect(new Set(fonts).size).toBe(1)
  expect(parseFloat(fonts[0].split(' ')[1]) * scale).toBeGreaterThanOrEqual(12)
  expect(panel[1]).toBeGreaterThan(0)
  expect((panel[1] + panel[3]) * scale).toBeLessThan(height)
  if (hits.horizontal) expect(labels.length).toBeGreaterThan(items.length)
  for (const [i, item] of items.entries()) {
    const [left, top, w, h] = cards[i]
    const lines = labels.filter(([, x, y]) => x > left && x < left + w && y > top && y < top + h)
    expect(lines.map(([line]) => line).join(' ')).toBe(item)
    for (const [line, , y, max] of lines) {
      expect(max).toBeUndefined()
      expect(measureText(line).width).toBeLessThan(w)
      expect(y).toBeGreaterThan(top + 9)
      expect(y).toBeLessThan(top + h - 9)
    }
    if (touch) expect(h * scale).toBeGreaterThanOrEqual(44)
  }
  const switched = draw(2)
  expect(switched.labels).toEqual(labels)
  expect(switched.fonts).toEqual(fonts)
  expect(switched.panel).toEqual(panel)
  expect(switched.hits).toEqual(hits)
  expect(switched.cards[2][4]).toBe(cards[0][4])
  expect(switched.cards[0][4]).toBe(cards[2][4])
})

it.each([[390, 844], [480, 176], [844, 390]])('selects without confirming until the separate action at %i×%i', (w, h) => {
  const { hud, canvas, controls } = touchHud(w, h)
  controls.choosing = true
  hud['challenge']({ title: '', goal: '', choices: { items: ['OOO Labs', 'SyncHole', 'Per My Last'], selected: 0 },
    prompt: 'File incorporation papers' }, hud['height'] - 44)
  const { x, y, width, step, horizontal, confirm } = controls.panel!
  const tap = (clientX: number, clientY: number) => {
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'touch', pointerId: 1, clientX, clientY }))
  }
  expect([...controls.touchLayout().keys()]).toEqual(['KeyM'])
  for (const i of [2, 1, 0]) {
    tap(x + width * (horizontal ? (i + .5) / 3 : .5), y + step * (horizontal ? .5 : i + .5))
    expect(controls.choice).toBe(i)
    expect(controls.pressed('KeyE')).toBe(false)
    controls.endFrame()
  }
  expect(confirm!.h).toBeGreaterThanOrEqual(44)
  tap(x + width / 2, confirm!.y + confirm!.h / 2)
  expect(controls.choice).toBeUndefined()
  expect(controls.pressed('KeyE')).toBe(true)
})

it('keeps the Second Shift feedback card left of ACT and above the patch prompt at 320×176', () => {
  const { hud, controls, box, fillText } = layout(320, 176, true)
  controls.actionOnly = true
  const task = {
    title: 'The Second Shift', goal: 'Run Jobs to another post.', seconds: 43.3,
    cue: { text: 'ONE SPARE SOCKET PER POST' }, prompt: 'Patch Jobs to Toni',
  }
  hud['mission']({ title: task.title } as Display, task)
  hud['challenge'](task, hud['height'] - 34 * hud['layout'].unit)
  const act = controls.touchLayout().get('KeyE')!
  const [x, y, w, h] = box.mock.calls.find(([, , , , color]) => color === '#89f5c7')!
  expect((x + w) * hud['scale']).toBeLessThan(act.x - act.radius)
  expect(y).toBeGreaterThan(hud['missionBottom'])
  expect(y + h).toBeLessThan(fillText.mock.calls.find(([text]) => text === task.prompt)![2])
})


it.each([[480, 176], [390, 844], [380, 176], [320, 176], [240, 135]])('keeps the signed slip above Kim’s subtitle at %i×%i', (w, h) => {
  const { hud, controls, fillText } = touchHud(w, h)
  controls.onFootMission = true
  Object.assign(hud, { soundButton: { dataset: { state: 'on' } } })
  Object.assign(hud.c, { clearRect: vi.fn(), measureText: (s: string) => ({ width: s.length * 10.5 }) })
  const text = 'Signed! Beat that robot back to Carmen!'
  const cue = 'SIGNED  /  #204'
  hud.draw({
    title: '', sound: 'on', line: { speaker: 'Kim', text },
    objective: {
      title: 'Paid Pilot', goal: 'Beat the second dispatch to Carmen.',
      detail: 'Time the gap or go left. Spill costs 2 seconds.', cue: { text: cue },
    },
  } as Display)
  const boxes = vi.mocked(hud['box']).mock.calls
  const [, top, , height] = boxes.find(([, , , , color]) => color === '#89f5c7')!
  const [, subtitle] = boxes.findLast(([, , , , color]) => color === 'rgba(10,21,29,0.92)')!
  expect(top).toBeGreaterThan(hud['missionBottom'])
  expect(top + height).toBeLessThan(subtitle)
  const labels = fillText.mock.calls.map(([s]) => s).join(' ')
  if (w >= 380) expect(labels).toContain('Beat the second dispatch to Carmen.')
  expect(labels).toContain('KIM ' + text + ' ' + cue)
})

it.each(['SIGNING  /  KEEP WALKING', 'PAUSED  /  MOVE FORWARD'])('shows %s alongside the held action and dialogue', text => {
  const { hud, controls, fillText } = touchHud(480, 176)
  controls.onFootMission = true
  Object.assign(hud, { soundButton: { dataset: { state: 'on' } } })
  Object.assign(hud.c, { clearRect: vi.fn() })
  hud.draw({
    title: '', sound: 'on', line: { speaker: 'Kim', text: 'Walk with me. I’ll sign.' },
    objective: {
      title: 'Paid Pilot', goal: 'Walk forward alongside Kim.', detail: 'Signature  ·  15%',
      progress: .15, prompt: 'Keep holding', cue: { text, warning: text.startsWith('PAUSED') },
    },
  } as Display)
  expect(fillText.mock.calls.map(([s]) => s)).toEqual(expect.arrayContaining(['KIM', 'Keep holding', text]))
  expect(controls.panel!.hold).toBe(true)
  const boxes = vi.mocked(hud['box']).mock.calls
  const [, top, , height] = boxes.find(([, , , h]) => h === hud['cueHeight'])!
  const [, subtitle] = boxes.findLast(([, , , , color]) => color === 'rgba(10,21,29,0.92)')!
  expect(top).toBeGreaterThan(hud['missionBottom'])
  expect(top + height).toBeLessThan(subtitle)
})

it.each(['pointerup', 'pointercancel'])('holds the inline action alongside movement until %s while Kim speaks', end => {
  const { hud, controls, canvas } = touchHud(480, 176)
  controls.onFootMission = true
  Object.assign(hud, { soundButton: { dataset: { state: 'on' } } })
  Object.assign(hud.c, { clearRect: vi.fn() })
  hud.draw({
    title: '', sound: 'on', line: { speaker: 'Kim', text: 'Walk with me.' },
    objective: { title: 'Paid Pilot', goal: 'Move forward with Kim while she signs.', prompt: 'Hold to match stride' },
  } as Display)
  const { x, y, width, step } = controls.panel!
  const point = (type: string, pointerId: number, clientX: number, clientY: number) =>
    canvas.dispatchEvent(Object.assign(new Event(type), { pointerType: 'touch', pointerId, clientX, clientY }))
  point('pointerdown', 1, 50, 130)
  point('pointermove', 1, 50, 80)
  point('pointerdown', 2, x + width / 2, y + step / 2)
  expect(controls.pressed('KeyE')).toBe(true)
  controls.endFrame()
  expect(controls.pressed('KeyE')).toBe(false)
  expect(controls.down('KeyE')).toBe(true)
  expect(controls.forward).toBeGreaterThan(0)
  point(end, 2, x, y)
  expect(controls.down('KeyE')).toBe(false)
  expect(controls.forward).toBeGreaterThan(0)
})

it('keeps the locator, arrival subtitle and backpack action in separate rows at 240×135', () => {
  const { hud, controls, fillText } = touchHud(240, 135)
  controls.onFootMission = true
  Object.assign(hud, { soundButton: { dataset: { state: 'on' } }, arrow: vi.fn() })
  Object.assign(hud.c, { clearRect: vi.fn() })
  hud.draw({
    title: '', sound: 'on', person: { x: 0, z: 0 }, yaw: 0,
    line: { speaker: 'Miles', text: 'That’s it! I can hear the alarm.' },
    objective: {
      title: 'Local Changes', goal: 'Follow the signal to your backpack.', seconds: 32.8,
      prompt: 'Open backpack', locator: { point: { x: 0, z: 1.9 }, pulse: .2 },
    },
  } as Display)
  const center = (label: string) => fillText.mock.calls.find(([text]) => text.includes(label))![2] * hud['scale']
  expect(center('HERE')).toBeLessThan(center('MILES') - 12)
  expect(center('MILES')).toBeGreaterThan(hud['missionBottom'] * hud['scale'])
  expect(center('That’s it!')).toBeLessThan(controls.panel!.y - 5)
  expect(center('Open backpack')).toBeCloseTo(controls.panel!.y + controls.panel!.step / 2)
  expect(controls.panel!.y + controls.panel!.step).toBeLessThan(135)
})
