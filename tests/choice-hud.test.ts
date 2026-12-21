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

afterEach(() => vi.unstubAllGlobals())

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
  const [, [x, y, w, h], [left, top, span, height]] = box.mock.calls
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
    c: { setTransform: vi.fn(), save: vi.fn(), translate: vi.fn(), scale: vi.fn(), restore: vi.fn(), fillText },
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
    c: { setTransform: vi.fn(), save: vi.fn(), translate: vi.fn(), scale: vi.fn(), restore: vi.fn(), fillText },
  })
  hud['resize']()
  return { controls, canvas, fillText, hud }
}

it.each([[384, 140], [480, 176], [568, 215], [640, 320], [390, 844]])(
  'keeps the finale score and its 44px touch action in view at %i×%i', (width, height) => {
    const { hud, controls, canvas, fillText } = touchHud(width, height)
    Object.assign(hud, { soundButton: { dataset: { state: 'on' } }, radar: vi.fn() })
    Object.assign(hud.c, { clearRect: vi.fn() })
    controls.dialogue = true
    hud.draw({
      completion: 'Return offer delivered', sound: 'on', actComplete: 'Act V complete',
      campaignComplete: '25/25 campaign complete',
      scorecard: { heading: 'Final score   1,416,195 pts   /   $944,349 earned', detail: '8m 47.00s   ·   18 errors' },
    } as Display)
    const style = Object.fromEntries(canvas.parentElement.style.setProperty.mock.calls)
    const top = parseFloat(style['--mission-actions-top'])
    expect(top + 44).toBeLessThanOrEqual(height)
    const side = style['--mission-actions-left']?.includes('calc')
    const last = fillText.mock.calls.find(([text]) => text === '25/25 CAMPAIGN COMPLETE')!
    if (side) {
      expect(top).toBeGreaterThan(62)
      expect((last[1] + last[3]! / 2) * hud['scale']).toBeLessThan(width - 130)
    } else expect(last[2] * hud['scale'] + 6).toBeLessThan(top)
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
  ['touch', 'Swipe to slide both bots', 'Undo', 'NEXT    Switch choice'],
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
  hud['choiceRow']({ items: ['10%', '20%'], selected: 0, keyboardHint: 'A/D or ←/→   Switch choice' }, 500)
  expect(fillText.mock.calls[0][0]).toBe(hint)
})

it.each([[390, 640], [568, 320]])('traces both wires on touch and rejects jumps through blocks at %i×%i', (width, height) => {
  const { controls, canvas, fillText, hud } = touchHud(width, height)
  const wires = new ClosingWires('independent', 'founder')
  hud['closingWires'](wires)
  const area = controls.dragArea!, undo = controls.panel!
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

it.each([[390, 844], [844, 390], [568, 320], [480, 176], [320, 176]])('keeps the flight stick and action live at %i×%i', (width, height) => {
  const { controls, canvas, fillText, hud } = touchHud(width, height)
  controls.actionOnly = true
  Object.assign(hud.c, { beginPath() {}, ellipse() {}, moveTo() {}, lineTo() {}, stroke() {} })
  const cam = new PerspectiveCamera(54, width / height)
  const run = new SprintFlight({ days: 30, first: 'dispatch' })
  const fleet = new SprintFleet({ object: () => new Group() } as unknown as Assets)
  fleet.camera(cam, run, controls)
  cam.updateMatrixWorld()
  hud['sprintFlight'](run, cam, '17/25')
  expect(fillText.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining([
    '8 crews', '28 crews', '+$120k', width === 320 ? '0/2' : '0 / 2 SLOTS',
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
    const [, , act, , base, thumb] = box.mock.calls.slice(-6)
    const [[dispatchX, , dispatchRadius], [shiftX, , shiftRadius]] = ellipse.mock.calls
    expect((shiftX + shiftRadius) * scale + 2).toBeLessThan(act[0])
    expect((dispatchX - dispatchRadius) * scale - 2).toBeGreaterThan(Math.max(base[0] + base[2], thumb[0] + thumb[2]))
  }

  function checkLayout(hint: string) {
    const [header, footer, act, map, base, thumb] = box.mock.calls.slice(-6)
    const cards = box.mock.calls.slice(0, -6).filter(([, , w, h]) => w > 50 && h > 10).sort(([a], [b]) => a - b)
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
  expect(y + radius).toBeLessThan(box.mock.calls.at(-5)![1])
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
  expect(fillText.mock.calls.map(([text]) => text)).toContain('Buyer +$120k · 28 crews waiting on shift coverage')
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
  expect(fillText.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining([
    'BOOST EARLY · WALKOUT AT 36', 'Buyer +$120k · 8 crews waiting on dispatch', 'Start quarter',
  ]))
  run.plan = plans[1]
  fillText.mockImplementation(text => {
    if (text !== 'Walkout at 36') return
    const [zoom] = vi.mocked(hud.c.scale).mock.lastCall!
    const size = parseFloat(hud.c.font.match(/[\d.]+px/)![0]) * zoom * hud['scale']
    expect(size).toBeGreaterThanOrEqual(12)
  })
  for (const boosting of [false, true]) {
    fillText.mockClear()
    run.advance(0, boosting)
    hud['runway'](run, boosting ? 'Release to save' : 'Hold to boost')
    const calls = fillText.mock.calls
    const warning = calls.find(([text]) => text === 'Walkout at 36')!
    expect(warning).toBeDefined()
    const [left, , right] = calls.filter(([, , y]) => y === warning[2])
    expect(warning[3]).toBeGreaterThanOrEqual(88)
    expect(left[1] + left[3]!).toBeLessThan(warning[1] - warning[3]! / 2)
    expect(right[1] - right[3]!).toBeGreaterThan(warning[1] + warning[3]! / 2)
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
    const [[label, , , max]] = fillText.mock.calls
    const [[left, top, w]] = box.mock.calls
    expect(label).toBe('RIGHT')
    expect(max!).toBeGreaterThanOrEqual(measureText(label).width * .8)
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
] as const)('wraps full choices without shifting the row at %i×%i (%s)', (width, height, device) => {
  const touch = device === 'touch'
  const { hud, controls, box, fillText, measureText } = layout(width, height, touch)
  controls.choosing = true
  controls.gamepad = device === 'gamepad'
  const items = ['Full-time with “flexibility”', 'Trial week, unpaid', 'Four days, paid']
  const bottom = hud['height'] - (touch && width <= 550 ? 136 / hud['scale'] : 94)
  const draw = (selected: number) => {
    box.mockClear()
    fillText.mockClear()
    hud['challenge']({ title: '', goal: '', choices: { items, selected } }, bottom)
    const [panel, highlight] = box.mock.calls
    const [hint, ...labels] = fillText.mock.calls
    return { panel, highlight, hint, labels }
  }

  const { panel, highlight: [left, top, cell, h], hint: [hintText, hintX, hintY], labels } = draw(0)
  expect(hintText).toBe(({ keyboard: 'A / D', gamepad: 'X', touch: 'NEXT' })[device] + '    Switch choice')
  const halfHint = measureText(hintText).width / 2
  expect(hintX - halfHint).toBeGreaterThan(panel[0])
  expect(hintX + halfHint).toBeLessThan(panel[0] + panel[2])
  expect(hintY).toBeLessThan(top)
  expect(labels.length).toBeGreaterThan(items.length)
  for (const [i, item] of items.entries()) {
    const lines = labels.filter(([, x]) => Math.abs(x - (left + (i + 0.5) * cell)) < 0.01)
    expect(lines.map(([line]) => line).join(' ')).toBe(item)
  }
  for (const [line, , y, max] of labels) {
    expect(measureText(line).width).toBeLessThanOrEqual(Math.min(cell - 16, max ?? Infinity))
    expect(y).toBeGreaterThan(top + 9)
    expect(y).toBeLessThan(top + h - 9)
  }
  const switched = draw(2)
  expect(switched.labels).toEqual(labels)
  expect(switched.panel).toEqual(panel)
  expect(switched.highlight.slice(0, 4)).toEqual([left + 2 * cell, top, cell, h])
  if (!touch) expect(panel[0]).toBeGreaterThan(220)
  if (touch && width > 550) {
    const next = controls.touchLayout().get('Space')!
    expect((panel[0] + panel[2]) * hud['scale']).toBeLessThan(next.x - next.radius)
  }
})
