import { Group, PerspectiveCamera, Texture, Vector2 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Replay } from '../server/replay/client'
import type { ReplayState } from '../server/replay/protocol'
import type { Progress } from '../src/career'
import type { Character } from '../src/assets'
import type { Crew } from '../src/assignment'
import type { City } from '../src/city'
import { Collision } from '../src/collision'
import { Controls } from '../src/controls'
import { Face } from '../src/face'
import { Hud } from '../src/hud'
import type { Point } from '../src/math'
import { Renewal, SupportLine } from '../src/renewal'
import { FollowCamera } from '../src/follow-camera'
import { Runner } from '../src/runner'
import { Sound, type Line } from '../src/sound'
import { mouthTracks, shortestCue, spoken } from '../src/voice'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    expression: Face
    get position() { return this.root.position }
    constructor(_assets: unknown, name: Character) {
      this.expression = new Face(this.root, name, new Texture())
    }
    animate(dt: number, sound?: Sound) { this.expression.animate(dt, sound, 0, 0) }
    place(city: City, p: Point) { this.position.set(p.x, city.ground(p), p.z) }
    pose() {}
  },
}))
afterEach(() => vi.unstubAllGlobals())

type Device = 'letters' | 'arrows' | 'gamepad' | 'touch'
type Place = 'dispatch' | 'billing' | 'desk' | 'shift'
const right = { dispatch: -5, billing: -2.5, desk: 0, shift: 5 }

function setup(device: Device = 'letters', width = 390, height = 844, fps = 30) {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  const listener = new EventTarget()
  vi.stubGlobal('window', listener)
  vi.stubGlobal('HTMLButtonElement', class {})
  vi.stubGlobal('matchMedia', () => ({ matches: device === 'touch' }))
  const ctx = { fillRect() {}, fillText() {}, beginPath() {}, arc() {}, fill() {}, roundRect() {} }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  const canvas = Object.assign(new EventTarget(), { setPointerCapture() {} })
  const axes = [0, 0, 0, 0], button = { pressed: false, value: 0 }
  vi.stubGlobal('navigator', { getGamepads: () => device === 'gamepad' ? [{ mapping: 'standard', connected: true, axes, buttons: [button] }] : [] })
  const controls = new Controls(canvas as unknown as HTMLCanvasElement)
  const sound = {
    speaking: false, play: vi.fn(), score() {}, loop() {}, step() {},
    clear() { this.speaking = false },
    say(...lines: Line[]) {
      for (const line of lines) expect(mouthTracks[line.audio], line.text).toBeTruthy()
      this.speaking = true
    },
  }
  const city = { blocks: new Map(), ground: () => 1, nearby: () => [], waterLevel: () => 0 } as unknown as City
  const collision = new Collision(city)
  const runner: Runner = Object.assign(Object.create(Runner.prototype), {
    root: new Group(), model: new Group(), city, collision, sound, velocity: new Vector2(), follow: new FollowCamera(),
    locomotion() {}, carry() {}, pose() {}, yaw: 0,
  })
  const mission = new Renewal({ runner, controls, sound, city, collision, scene: new Group() } as unknown as Crew)
  const point = (event: string, clientX: number, clientY: number, pointerId = 1) =>
    canvas.dispatchEvent(Object.assign(new Event(event), { pointerType: 'touch', pointerId, clientX, clientY }))
  const key = (event: string, code: string) => listener.dispatchEvent(Object.assign(new Event(event), { code }))
  const tick = (dt = 1 / fps) => {
    controls.pollGamepad(dt)
    mission.step(dt, 0)
    controls.endFrame()
    controls.actionOnly = !!mission.objective?.actionOnly
  }
  const act = () => {
    if (device === 'gamepad') button.pressed = true
    else if (device === 'touch') {
      const { x, y } = controls.touchLayout().get('KeyE')!
      point('pointerdown', x, y, 2)
      point('pointerup', x, y, 2)
    } else key('keydown', 'KeyE')
    tick()
    if (device !== 'touch') key('keyup', 'KeyE')
    button.pressed = false
    tick()
  }
  let heading = 0
  const steer = (side: number) => {
    if (side === heading) return
    if (device === 'gamepad') axes[0] = side
    else if (device === 'touch') {
      if (heading) point('pointerup', 80, height - 60)
      if (side) {
        point('pointerdown', 80, height - 60)
        // Stay under the sprint threshold, so every device walks at the same pace.
        point('pointermove', 80 + side * 49 * .8, height - 60)
      }
    } else {
      const codes = device === 'arrows' ? ['ArrowLeft', 'ArrowRight'] : ['KeyA', 'KeyD']
      for (const code of codes) key('keyup', code)
      if (side) key('keydown', codes[side < 0 ? 0 : 1])
    }
    heading = side
  }
  const board = () => mission['board']
  const go = (place: Place) => {
    const from = right[at() as Place ?? 'desk']
    const side = Math.sign(right[place] - from)
    for (let i = 0; i < fps * 6 && at() !== place && mission['phase'] === 'work'; i++) {
      steer(side)
      tick()
    }
    steer(0)
    expect(at()).toBe(place)
  }
  const at = () => mission['at']
  const wait = (done: () => boolean, seconds = 12) => {
    for (let i = 0; i < fps * seconds && !done(); i++) tick()
    expect(done()).toBe(true)
  }
  const start = (retry = false) => {
    mission.start({ completed: [], discovered: [], failed: retry ? ['renewal'] : [] })
    if (retry) {
      expect(mission.objective?.prompt).toBe('Skip intro')
      act()
    } else sound.clear()
    runner.travel(mission.objective!.destination!, mission.spawn.yaw)
    act()
    expect(mission.objective?.phones).toHaveLength(3)
  }
  start()
  return { mission, sound, start, key, tick, act, steer, go, wait, board, at, controls, runner }
}

for (const device of ['letters', 'arrows', 'gamepad', 'touch'] as const) {
  it.each(['bank', 'quarter', 'lost'])('runs between the phones to %s with ' + device, outcome => {
    const { mission, sound, start, tick, act, go, wait, board, steer } = setup(device)
    tick(20)
    expect(board().phase).toBe('ready')
    go('billing')
    wait(() => board().calls[1].progress === 1)
    go('dispatch')
    wait(() => board().phase === 'offer')
    expect(mission.attempt.errors).toBe(0)
    tick(20)
    expect(board().phase).toBe('offer')
    expect(mission.venture.renewal).toBeUndefined()
    if (outcome === 'bank') {
      go('desk')
      expect(mission.objective?.prompt).toBe('Bank 30 days')
      act()
    } else {
      go('shift')
      expect(mission.objective?.prompt).toBe('Risk it for 90 days')
      tick(.2)
      expect(board().calls[2].progress).toBe(0)
      act()
      expect(mission.objective?.detail).toBe('The 30-day offer is gone.')
      if (outcome === 'lost') {
        steer(-1)
        wait(() => mission.status === 'failed')
        steer(0)
        expect(mission.failure).toMatch(/ran out of time/)
        expect(mission.venture.renewal).toBeUndefined()
        mission.leave()
        start(true)
        expect(board()).toEqual(new SupportLine())
        return
      }
      wait(() => sound.speaking)
    }
    sound.clear()
    tick()
    expect(mission.status).toBe('done')
    expect(mission.attempt.errors).toBe(0)
    expect(mission.venture.renewal).toEqual({ days: outcome === 'bank' ? 30 : 90, first: 'dispatch' })
    expect(mission.result).toBe(outcome === 'bank' ? '30-day bridge agreed' : 'Quarterly renewal agreed')
  })
}

it('moves A and Left, and D and Right, by the same distance', () => {
  const path = (device: Device, side: number) => {
    const { steer, tick, runner } = setup(device)
    steer(side)
    for (let i = 0; i < 20; i++) tick()
    return runner.position.toArray()
  }
  for (const side of [-1, 1]) expect(path('arrows', side)).toEqual(path('letters', side))
  expect(path('letters', -1)).not.toEqual(path('letters', 1))
})

it('starts when Miles walks up to a phone without using the desk', () => {
  const { mission, sound, go, tick, runner, steer, wait, board } = setup()
  go('billing')
  const { x, z } = runner.position
  mission.leave()
  mission.start({ completed: [], discovered: [], failed: [] })
  tick()
  expect(mission.objective?.phones).toBeUndefined()
  runner.travel({ x, z }, 0)
  tick()
  expect(mission.objective?.phones).toBeUndefined()
  sound.clear()
  steer(-1)
  tick()
  expect(mission.objective?.phones).toHaveLength(3)
  expect(mission.objective?.detail).toContain('The clock starts in 3.')
  for (let i = 0; i < 80; i++) tick()
  steer(0)
  expect(board().phase).toBe('ready')
  expect(board().calls.map(call => call.seconds)).toEqual(new SupportLine().calls.map(call => call.seconds))
  go('billing')
  wait(() => board().phase === 'live', 1)
  wait(() => board().calls[1].progress === 1)
})

it('answers a phone from anywhere in front of it, and warns when the other crew cannot be saved', () => {
  const { mission, go, wait, board, key, tick, at } = setup()
  go('dispatch')
  wait(() => board().phase === 'offer')
  expect(mission.objective?.cue?.text).toBe('TONI: BANK 30  /  SHIFT: RISK 90')
  go('desk')
  wait(() => board().calls[2].seconds < 3.6)
  expect(mission.objective?.cue).toMatchObject({ text: 'TOO LATE FOR SHIFT · BANK 30', warning: true })
  expect(mission.objective?.prompt).toBe('Bank 30 days')
  key('keydown', 'KeyS')
  for (let i = 0; i < 12; i++) tick()
  key('keyup', 'KeyS')
  expect(at()).toBe('desk')
})

it('counts time already spent with the other crew before warning that it is too late', () => {
  const { mission, go, wait, board } = setup()
  go('shift')
  wait(() => board().calls[2].progress > .5)
  go('dispatch')
  wait(() => board().phase === 'offer')
  const shift = board().calls[2]
  const need = shift.work * (1 - shift.progress)
  expect(mission.objective?.detail).toContain('SHIFT needs ' + need.toFixed(1) + 's')
  shift.seconds = need + .5
  expect(mission.objective?.cue?.warning).toBeFalsy()
  shift.seconds = need - .1
  expect(mission.objective?.cue?.text).toBe('TOO LATE FOR SHIFT · BANK 30')
})

it('cannot be won without leaving the desk', () => {
  const { mission, steer, tick, wait } = setup()
  steer(1)
  tick()
  steer(0)
  wait(() => mission.status === 'failed', 15)
  expect(mission.objective?.goal).toBe('Both crews hung up.')
})

it('does not count a missed invoice as an error', () => {
  const { mission, go, wait, board, act, sound, tick } = setup()
  go('shift')
  wait(() => board().phase === 'offer')
  go('desk')
  wait(() => !board().calls[1].seconds)
  expect(mission.attempt.errors).toBe(0)
  act()
  sound.clear()
  tick()
  expect(mission.attempt.errors).toBe(0)
  expect(mission.venture.renewal).toEqual({ days: 30, first: 'shift' })
})

it('counts a crew that hangs up, and signs the month if only one is left', () => {
  const board = new SupportLine()
  expect(board.step(6, 'desk', true)).toBeUndefined()
  expect(board.step(1, 'desk', true)).toBeUndefined()
  expect(board.step(1, 'shift', true)).toBe('dropped')
  board.calls[2].seconds = 5
  expect(board.step(4, 'shift', false)).toBe('bridge')
})

it('keeps the month if the other crew hangs up before Miles risks it', () => {
  const board = new SupportLine()
  expect(board.step(4, 'dispatch', true)).toBe('offer')
  expect(board.step(60, 'dispatch', false)).toBeUndefined()
  expect(board.step(4.9, 'desk', true)).toBeUndefined()
  expect(board.step(.2, 'shift', false)).toBe('bridge')
})

it('adds time to both crews for one invoice', () => {
  const board = new SupportLine()
  expect(board.step(1.1, 'billing', true)).toBe('invoice')
  expect(board.calls.map(call => call.seconds)).toEqual([10.9, 5.4, 11.9])
  expect(board.step(1, 'billing', false)).toBeUndefined()
  expect(board.calls[0].seconds).toBeCloseTo(9.9)
})

it.each([[1280, 720], [1024, 768], [844, 390], [568, 320], [384, 216], [390, 844], [320, 568]])(
  'labels every phone in order without overlap at %i×%i', (width, height) => {
    const { mission, go, wait, board } = setup('touch', width, height)
    const box = vi.fn(), text = vi.fn()
    const c = { setTransform() {}, save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, fill() {} }
    const hud: Hud = Object.assign(Object.create(Hud.prototype), {
      controls: mission['crew'].controls, box, text, c, city: { ground: () => 1 },
      canvas: { parentElement: { style: { setProperty() {} } } },
    })
    hud['resize']()
    const camera = new PerspectiveCamera(50, width / height)
    const check = (count: number) => {
      expect(mission.camera(camera)).toBe(true)
      camera.updateMatrixWorld()
      box.mockClear()
      text.mockClear()
      hud['phoneTags'](mission.objective!.phones!, camera)
      const cards = box.mock.calls.filter(([, , , h]) => h > 25)
      expect(cards).toHaveLength(count)
      cards.reduce((edge, [x, , w]) => {
        expect(x).toBeGreaterThanOrEqual(edge)
        return x + w
      }, 0)
      const [x, , w] = cards.at(-1)!
      expect(x + w).toBeLessThanOrEqual(hud['width'])
      for (const [, , , font] of text.mock.calls) {
        expect(Number(font.match(/([\d.]+)px/)![1]) * hud['scale']).toBeGreaterThanOrEqual(11)
      }
    }
    check(3)
    go('dispatch')
    wait(() => board().phase === 'offer')
    check(4)
    expect(text.mock.calls.map(([label]) => label)).toEqual(expect.arrayContaining(['BANK 30 DAYS', 'RISK 90 DAYS']))
  })

it.each(['end', 'leave'])('animates Toni only for her failure reply and stops on %s', stop => {
  const { mission, wait, steer, tick } = setup()
  const sound = new Sound()
  mission['crew'].sound = sound
  steer(1)
  tick()
  steer(0)
  wait(() => mission.status === 'failed')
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

it('returns to the offer with the first crew saved each time the second crew hangs up', () => {
  const { mission, sound, go, tick, act, wait, board, at, steer } = setup()
  const obstacles = mission['obstacles'].length
  go('billing')
  wait(() => board().calls[1].progress === 1)
  go('dispatch')
  wait(() => board().phase === 'offer')
  for (let failures = 1; failures <= 2; failures++) {
    go('shift')
    act()
    wait(() => board().calls[2].progress > .2)
    steer(-1)
    wait(() => mission.status === 'failed')
    steer(0)
    expect(mission.objective?.prompt).toBe('Retry second crew')
    expect(mission.attempt.errors).toBe(failures)
    const { activeMs } = mission.attempt
    expect(mission.retryCheckpoint()).toBe(true)
    expect(mission.attempt).toMatchObject({ activeMs, errors: failures })
    tick()
    expect(at()).toBe('dispatch')
    expect(board()).toMatchObject({ phase: 'offer', first: 'dispatch', paused: true })
    expect(board().calls.map(call => call.progress)).toEqual([1, 1, 0])
    expect(board().calls[2].seconds).toBe(9)
  }
  expect(mission['obstacles'].length).toBe(obstacles)
  go('shift')
  act()
  wait(() => sound.speaking)
  sound.clear()
  tick()
  expect(mission.venture.renewal).toEqual({ days: 90, first: 'dispatch' })
})

it('lets a returning player skip the briefing after reaching the phones', () => {
  const { mission, sound, tick, act, board, at } = setup()
  mission.leave()
  mission.start({ completed: [], discovered: [], failed: ['renewal'] })
  mission['crew'].runner.travel(mission.objective!.destination!, mission.spawn.yaw)
  tick()
  expect(mission.objective?.prompt).toBe('Skip intro')
  const { activeMs } = mission.attempt
  tick(3)
  expect(mission.attempt.activeMs).toBe(activeMs)
  act()
  expect(sound.speaking).toBe(false)
  expect(mission.objective?.phones).toHaveLength(3)
  expect(board().phase).toBe('ready')
  expect(at()).toBe('desk')
})

it('restarts at the phones with reading time when both crews hang up', () => {
  const { mission, go, tick, wait, board, at } = setup()
  go('billing')
  wait(() => mission.status === 'failed', 20)
  expect(mission.objective?.prompt).toBe('Retry at the phones')
  expect(at()).toBe('billing')
  expect(mission.retryCheckpoint()).toBe(true)
  tick()
  expect(at()).toBe('desk')
  expect(board()).toMatchObject({ phase: 'ready', first: undefined })
  expect(mission.objective?.detail).toContain('The clock starts in 3.')
  const { errors } = mission.attempt
  tick(20)
  expect(board().phase).toBe('ready')
  expect(mission.status).toBe('running')
  expect(mission.attempt.errors).toBe(errors)
  expect(mission.objective?.detail).toContain('The clock starts when you move.')
  go('dispatch')
  wait(() => board().phase === 'offer')
})

it.each(['letters', 'arrows', 'gamepad', 'touch'] as const)('does not score the rest of the briefing at the phones with %s', device => {
  const run = (briefing: number, place: Place, held = false) => {
    const { mission, sound, runner, steer, tick, go, wait, board, at } = setup(device)
    go(place)
    const { x, z } = runner.position
    mission.leave()
    mission.start({ completed: [], discovered: [], failed: [] })
    tick()
    runner.travel({ x, z }, 0)
    steer(-1)
    for (let i = 0; i < briefing * 30; i++) tick()
    expect(at()).toBe('desk')
    expect(mission.objective?.phones).toBeUndefined()
    if (!held) steer(0)
    sound.clear()
    tick()
    expect(board()).toMatchObject({ phase: 'ready' })
    expect(mission.objective?.detail).toContain(held ? 'The clock starts in 3.' : 'The clock starts when you move.')
    const waited = mission.attempt.activeMs
    go('dispatch')
    wait(() => board().phase === 'offer')
    return { waited, total: mission.attempt.activeMs, errors: mission.attempt.errors }
  }
  for (const held of [false, true]) {
    const short = run(1, 'desk', held)
    expect(short.waited).toBeLessThan(150)
    expect(run(8, 'desk', held)).toEqual(short)
    expect(run(8, 'dispatch', held)).toEqual(short)
  }
})

// Play the recorded inputs through the real verifier and the real city.
it.each([[30, false], [90, false], [90, true]] as const)('verifies a saved %i-day replay, second crew retried: %s', async (days, retried) => {
  const replay = new Replay()
  const progress: Progress = { completed: Array.from({ length: 15 }, (_, i) => 'mission' + i), discovered: [] }
  let frames: number[][] = []
  const hold = (seconds: number, side = 0, forward = 0, use = false, cue = 0) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      frames.push([forward, side, 0, 0, 0, Number(use && !i), 0, -1, 0, i ? 0 : cue, 0])
    }
  }
  const voice = (text: string) => shortestCue(spoken('Toni', text)) + .1
  const intro = voice('Both crews want to cancel. We promised them a whole support team, so do different voices. Stay on one crew’s phone until they calm down, and they’ll renew for a month. The invoice phone buys you time.')
  hold(.88, 0, 1)
  hold(intro)
  hold(.1, 0, 0, false, 1)
  hold(.1, 0, 0, true)
  hold(.55, -1)
  hold(1.4)
  hold(.65, -1)
  hold(3.6)
  if (days === 30) hold(1.05, 1)
  else hold(2.2, 1)
  hold(.3)
  hold(.1, 0, 0, true)
  if (days === 90 && !retried) hold(3.8)
  const signed = () => {
    hold(voice('They signed. Now a much bigger buyer wants in. He loves the product. He’d just like it to be a different product.'))
    hold(1 / 60, 0, 0, false, 1)
  }
  if (!retried) signed()
  try {
    const id = 'renewal-' + days
    const play = async (state: ReplayState, sequence: number, action: 'begin' | 'play' | 'retry') => {
      const result = await replay.play({ id, ...state, batch: { sequence, action, frames } })
      if (result === 'restart') throw Error('Unexpected restart')
      return result
    }
    let result = await play({ progress, phase: 'ready' }, 0, 'begin')
    if (retried) {
      let sequence = 1
      frames = []
      hold(1 / 60, -1)
      while (result.phase === 'running' && sequence < 1200) result = await play(result, sequence++, 'play')
      expect(result.phase).toBe('failed')
      frames = []
      hold(2.2, 1)
      hold(.3)
      hold(.1, 0, 0, true)
      hold(3.8)
      signed()
      result = await play(result, sequence, 'retry')
    }
    expect(result.progress.renewal).toEqual({ days, first: 'dispatch' })
    expect(result.progress.runs?.renewal).toMatchObject({ errors: Number(retried) })
  } finally { replay.close() }
}, 30_000)

it('verifies the same score for a longer briefing, however Miles spends it', async () => {
  const replay = new Replay()
  const progress: Progress = { completed: Array.from({ length: 15 }, (_, i) => 'mission' + i), discovered: [] }
  const run = async (id: string, extra: number, side: number) => {
    const frames: number[][] = []
    const hold = (seconds: number, side = 0, forward = 0, use = false, cue = 0) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        frames.push([forward, side, 0, 0, 0, Number(use && !i), 0, -1, 0, i ? 0 : cue, 0])
      }
    }
    const voice = (text: string) => shortestCue(spoken('Toni', text)) + .1
    hold(.88, 0, 1)
    hold(voice('Both crews want to cancel. We promised them a whole support team, so do different voices. Stay on one crew’s phone until they calm down, and they’ll renew for a month. The invoice phone buys you time.') + extra, side)
    hold(.1, 0, 0, false, 1)
    hold(1.3, -1)
    hold(4)
    hold(1.45, 1)
    hold(.3)
    hold(.1, 0, 0, true)
    hold(voice('They signed. Now a much bigger buyer wants in. He loves the product. He’d just like it to be a different product.'))
    hold(1 / 60, 0, 0, false, 1)
    const result = await replay.play({ id, progress, phase: 'ready', batch: { sequence: 0, action: 'begin', frames } })
    if (result === 'restart') throw Error('Unexpected restart')
    expect(result.progress.renewal).toEqual({ days: 30, first: 'dispatch' })
    return result.progress.runs?.renewal
  }
  try {
    const short = await run('short', 0, 0)
    expect(short).toMatchObject({ errors: 0 })
    expect(await run('long', 5, 0)).toEqual(short)
    expect(await run('long-left', 5, -1)).toEqual(short)
    expect(await run('long-right', 5, 1)).toEqual(short)
  } finally { replay.close() }
}, 30_000)
