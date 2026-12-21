import { Group, Texture } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Character } from '../src/assets'
import type { Crew } from '../src/assignment'
import { Controls } from '../src/controls'
import { Face } from '../src/face'
import { Hud } from '../src/hud'
import { Renewal, Switchboard } from '../src/renewal'
import { Sound, type Line } from '../src/sound'
import { mouthTracks } from '../src/voice'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    expression: Face
    constructor(_assets: unknown, name: Character) {
      this.expression = new Face(this.root, name, new Texture())
    }
    animate(dt: number, sound?: Sound) { this.expression.animate(dt, sound, 0, 0) }
    place() {}
    pose() {}
  },
}))
afterEach(() => vi.unstubAllGlobals())

function play(device: 'keyboard' | 'gamepad' | 'touch') {
  const canvas = Object.assign(new EventTarget(), { setPointerCapture() {} })
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false }))
  const ctx = { fillRect() {}, fillText() {}, beginPath() {}, arc() {}, fill() {}, roundRect() {} }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  vi.stubGlobal('window', canvas)
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('innerHeight', 844)
  vi.stubGlobal('HTMLButtonElement', class {})
  vi.stubGlobal('matchMedia', () => ({ matches: device === 'touch' }))
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes: [], buttons }] })
  const controls = new Controls(canvas as unknown as HTMLCanvasElement)
  const sound = {
    speaking: false, play() {}, score() {}, loop() {},
    clear() { this.speaking = false },
    say(...lines: Line[]) {
      for (const line of lines) expect(mouthTracks[line.audio], line.text).toBeTruthy()
      this.speaking = true
    },
  }
  const runner = {
    position: { x: 0, z: 0 }, travel(point: typeof this.position) { this.position = point },
    pose() {}, freeze() {}, move() {}, look() {}, carry() {},
  }
  const mission = new Renewal({
    runner, controls, sound, city: { ground: () => 0 }, collision: { objects: new Set() }, scene: new Group(),
  } as unknown as Crew)
  function pointer(down: boolean, x: number, y: number, id = 1) {
    canvas.dispatchEvent(Object.assign(new Event(down ? 'pointerdown' : 'pointerup'), {
      pointerType: 'touch', pointerId: id, clientX: x, clientY: y,
    }))
  }
  function key(code: 'KeyE' | 'Space', down: boolean) {
    const index = code === 'KeyE' ? 0 : 2
    if (device === 'gamepad') buttons[index].pressed = down
    else if (device === 'touch') {
      const { x, y } = controls.touchLayout().get(code)!
      pointer(down, x, y, index + 1)
    } else canvas.dispatchEvent(Object.assign(new Event(down ? 'keydown' : 'keyup'), { code }))
  }
  function tick(raise = false, secondary = false, dt = .05) {
    if (raise !== controls.down('KeyE')) key('KeyE', raise)
    if (secondary !== controls.down('Space')) key('Space', secondary)
    controls.pollGamepad(dt)
    mission.step(dt, 0)
    controls.endFrame()
    controls.switchboard = !!mission.objective?.switchboard
    controls.choosing = !!mission.objective?.choices
  }
  function start(retry = false) {
    mission.start({ completed: [], discovered: [], failed: retry ? ['renewal'] : [] })
    if (retry) {
      expect(mission.objective?.prompt).toBe('Skip intro')
      tick(true)
      tick()
    } else sound.clear()
    runner.position = mission.objective!.destination!
    tick(true)
    tick()
    return mission.objective!.switchboard!
  }
  return { mission, sound, start, tick, controls, pointer }
}

it.each(['end', 'leave'])('animates Toni only for her failure reply and stops on %s', stop => {
  const { mission, start, tick } = play('keyboard')
  start()
  const sound = new Sound()
  mission['crew'].sound = sound
  tick(true, false, 10)
  expect(mission.status).toBe('failed')
  const lips = mission['contact'].expression['lips']
  sound.update(0, mission.job)
  expect(sound.line?.speaker).toBe('Pilot support line')
  for (let i = 0; i < 500 && sound.speaking; i++) {
    sound.update(.02, mission.job)
    mission.show(false, .02)
    if (sound.line?.speaker === 'Pilot support line') expect(lips.length()).toBe(0)
    if (sound.line?.speaker === 'Toni' && /[B-H]/.test(sound.mouthShape)) break
  }
  expect(sound.line?.speaker).toBe('Toni')
  expect(lips.x).toBeGreaterThan(0)
  if (stop === 'leave') mission.leave()
  else sound.update(10, mission.job)
  expect(sound.speaking).toBe(false)
  expect(sound.mouthShape).toBe('X')
  mission.show(true, .4)
  expect(lips.length()).toBeCloseTo(0)
})

for (const device of ['keyboard', 'gamepad', 'touch'] as const) {
  it.each(['bridge', 'quarter', 'lost'])('plays the same first fix to %s with ' + device, outcome => {
    const { mission, sound, start, tick } = play(device)
    const board = start()
    const [dispatch, shift, billing] = board.calls
    tick(false, false, 20)
    expect(board.phase).toBe('ready')
    for (let i = 0; i < 100 && billing.progress < 1; i++) {
      tick(board.signal < billing.band, i === 10)
    }
    expect(board.holdUsed).toBe(true)
    expect(billing.progress).toBe(1)
    expect(dispatch.hold).toBeGreaterThan(0)
    expect(dispatch.seconds).toBeGreaterThan(8)
    expect(shift.seconds).toBeGreaterThan(9)
    expect(shift.progress).toBeGreaterThan(0)
    expect(mission.objective?.choices).toBeUndefined()
    for (let i = 0; i < 150 && board.phase === 'live'; i++) tick(board.signal < dispatch.band)
    expect(board.phase).toBe('offer')
    expect(board.first).toBe('dispatch')
    const left = shift.seconds
    tick()
    expect(shift.seconds).toBeLessThan(left)
    expect(mission.objective?.choices).toBeUndefined()
    for (let i = 0; i < 80 && !sound.speaking && board.phase === 'offer'; i++) {
      tick(outcome !== 'bridge' && board.signal < shift.band)
    }
    if (outcome !== 'bridge') {
      expect(board.phase).toBe('risk')
      expect(mission.objective?.choices).toBeUndefined()
      for (let i = 0; i < 300 && !sound.speaking; i++) tick(outcome === 'quarter' && board.signal < shift.band)
    }
    sound.clear()
    tick()
    if (outcome === 'lost') {
      expect(mission.status).toBe('failed')
      expect(mission.failure).toMatch(/Customer lost.*handle time/)
      expect(mission.objective?.detail).toBe('The red bar filled. No 30-day fallback.')
      expect(mission.venture.renewal).toBeUndefined()
      mission.leave()
      const retry = start(true)
      expect(retry).toEqual(new Switchboard())
    } else {
      expect(mission.status).toBe('done')
      expect(mission.venture.renewal).toEqual({ days: outcome === 'quarter' ? 90 : 30, first: 'dispatch' })
      expect(mission.result).toBe(outcome === 'quarter' ? 'Quarterly renewal agreed' : '30-day bridge agreed')
    }
  })
}

it.each([[390, 844], [384, 216], [568, 320], [844, 390]])('keeps the tuner live instead of opening a deal menu at %i×%i', (width, height) => {
  const { mission, start, tick, controls } = play('touch')
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  const board = start()
  const text = vi.fn<Hud['text']>()
  const scale = vi.fn()
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    controls, box() {}, text,
    c: { setTransform() {}, save() {}, translate() {}, scale, restore() {} },
    canvas: { parentElement: { style: { setProperty() {} } } },
  })
  hud['resize']()
  hud['switchboard'](mission.objective!, 0)
  const zoom = scale.mock.calls[0][0] * hud['scale']
  const timers = text.mock.calls.filter(([label]) => /^\d+\.\ds$/.test(label))
  expect(timers).toHaveLength(3)
  for (const [, , , font] of timers) {
    expect(Number(font.match(/([\d.]+)px/)![1]) * zoom).toBeGreaterThanOrEqual(11)
  }
  for (let i = 0; i < 120 && board.phase !== 'offer'; i++) tick(board.signal < .5)
  expect(board.first).toBe('shift')
  function labels() {
    text.mockClear()
    hud['switchboard'](mission.objective!, 0)
    return text.mock.calls.map(([label]) => label)
  }
  expect(labels()).toContain('30 DAYS AVAILABLE')
  expect(controls.panel).toBeUndefined()
  expect(controls.touchLayout().get('KeyE')?.text).toBe('RAISE')
  for (let i = 0; i < 60 && board.lock < .9; i++) tick(board.signal < board.pending.band)
  expect(board.phase).toBe('offer')
  expect(labels()).toEqual(expect.arrayContaining(['30 DAYS AVAILABLE', 'When this bar fills: 90 days or nothing']))
  for (let i = 0; i < 60 && board.phase === 'offer'; i++) tick(board.signal < board.pending.band)
  expect(board.phase).toBe('risk')
  const committed = labels()
  expect(committed).toContain('90 DAYS OR NOTHING')
  expect(committed).not.toContain('30 DAYS AVAILABLE')
  expect(mission.objective?.detail).toBe('The 30-day offer is gone.')
})

it('does not offer a month if both crews hang up after a courtesy hold', () => {
  const { mission, start, tick } = play('keyboard')
  const board = start()
  for (let i = 0; i < 10; i++) tick(true)
  tick(true, true)
  expect(board.holdUsed).toBe(true)
  tick(true, false, 15)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.goal).toBe('Both crews hung up.')
  expect(mission.objective?.detail).not.toContain('30 days')
})

it('can drop from shift through dispatch to bank 30 days without committing to a second call', () => {
  const { start, tick, mission, sound } = play('keyboard')
  const board = start()
  for (let i = 0; i < 120 && board.phase !== 'offer'; i++) tick(board.signal < .5)
  for (let i = 0; i < 60 && !sound.speaking; i++) {
    tick()
    expect(board.phase).not.toBe('risk')
  }
  expect(mission.venture.renewal).toEqual({ days: 30, first: 'shift' })
})

it('can rescue the shift first without billing, and never grants a second hold', () => {
  const board = new Switchboard()
  const [dispatch, shift, billing] = board.calls
  for (let i = 0; i < 120 && board.phase !== 'offer'; i++) {
    board.tune(.05, board.signal < shift.band, i === 10 || i === 38)
  }
  expect(board.first).toBe('shift')
  expect(board.pending).toBe(dispatch)
  expect(shift.hold).toBe(0)
  expect(billing.progress).toBe(0)
})

it('cancels a partial lock and keeps the month if the second caller hangs up', () => {
  const board = new Switchboard()
  for (let i = 0; i < 100 && !board.first; i++) board.tune(.05, board.signal < .18, false)
  for (let i = 0; i < 20; i++) board.tune(.05, board.signal < .5, false)
  expect(board.lock).toBeGreaterThan(0)
  for (let i = 0; i < 10; i++) board.tune(.05, false, false)
  expect(board.lock).toBe(0)
  expect(board.phase).toBe('offer')
  expect(board.tune(board.pending.seconds, true, false)).toBe('bridge')
})

it('loses the customer if neither crew is saved, even with a cleared invoice', () => {
  const board = new Switchboard()
  for (let i = 0; i < 70; i++) board.tune(.05, board.signal < .82, false)
  expect(board.calls[2].progress).toBe(1)
  expect(board.tune(18, false, false)).toBe('lost')
})

it('does not offer the quarter if the other crew already hung up', () => {
  const board = new Switchboard()
  const [dispatch, shift] = board.calls
  for (let i = 0; i < 100; i++) board.tune(.05, board.signal < .34, false)
  let event
  for (let i = 0; i < 90 && !board.first; i++) event = board.tune(.05, board.signal < shift.band, false)
  expect(dispatch.seconds).toBe(0)
  expect(board.first).toBe('shift')
  expect(event).toBe('bridge')
})
