import { Group, PerspectiveCamera, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import { Controls } from '../src/controls'
import { cartX, InviteLaunch, lanes, tray } from '../src/invite-launch'
import { PublicBeta } from '../src/public-beta'
import { mouthTracks, VoiceDirector } from '../src/voice'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    place() {}
    pose() {}
  },
}))

afterEach(() => vi.unstubAllGlobals())

it('locks the shot and judges the moving tray at touchdown, not on button press', () => {
  const run = new InviteLaunch()
  expect(run.advance(0, -1.8, 1.6, true)).toBe('fire')
  expect(Math.abs(run.aim.x - cartX(lanes[0], 0))).toBeLessThan(tray.width / 2)
  run.advance(.5, -2, 2, true)
  expect(run.aim).toEqual({ x: -1.8, range: 3.2 })
  expect(run.landed).toBe(0)
  expect(run.advance(.3, 0, 0, true)).toBe('miss')
  expect(run.dent).toEqual({ x: -1.8, range: 3.2, time: run.duration, result: 'miss' })
  expect(run.feedback).toContain('Aim left')
  expect(run.flight).toBeUndefined()
  run.advance(1, 1, 1, false)
  expect(run.dent?.x).toBe(-1.8)
})

it('distinguishes an overshoot from missing to the left', () => {
  const run = new InviteLaunch()
  run.advance(0, 0, 10, true)
  expect(run.advance(1.2, 0, 0, false)).toBe('miss')
  expect(run.feedback).toContain('Ease forward')
  run.advance(1.8, -5, lanes[0].range - run.aim.range, true)
  expect(run.advance(1, 0, 0, false)).toBe('miss')
  expect(run.feedback).toContain('Aim right')
})

it('rejects early deliveries and overloads without awarding an extra batch', () => {
  const run = new InviteLaunch()
  function deliver(index: number) {
    const lane = lanes[index]
    run.advance(0, 0, lane.range - run.aim.range, false)
    run.advance(0, cartX(lane, run.time + run.duration) - run.aim.x, 0, true)
    return run.advance(run.duration, 0, 0, false)
  }
  expect(deliver(1)).toBe('miss')
  expect(run.feedback).toContain('Not open')
  expect(deliver(0)).toBe('hit')
  expect(deliver(0)).toBe('overload')
  expect(run).toMatchObject({ landed: 1, misses: 2, dent: { result: 'overload' } })
  expect(deliver(1)).toBe('hit')
  expect(deliver(2)).toBe('hit')
  expect(run.complete).toBe(true)
})

function setup(input = 'keyboard', fps = 30) {
  const events = Object.assign(new EventTarget(), { setPointerCapture: vi.fn() })
  vi.stubGlobal('window', events)
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect: vi.fn(), fillText: vi.fn() }) }) })
  vi.stubGlobal('matchMedia', () => ({ matches: input === 'touch' }))
  vi.stubGlobal('innerWidth', 667)
  vi.stubGlobal('innerHeight', 262)
  const pad = { connected: true, mapping: 'standard', axes: [0, 0], buttons: [{ pressed: false }] }
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  const controls = new Controls(events as unknown as HTMLCanvasElement)
  const sound = { play: vi.fn(), say: vi.fn(), clear: vi.fn(), score: vi.fn(), loop: vi.fn(), speaking: false }
  const runner = {
    position: { x: 0, z: 0 }, travel: vi.fn(), pose: vi.fn(), freeze: vi.fn(), carry: vi.fn(), move: vi.fn(), look: vi.fn(),
  }
  const crew = {
    sound, runner, controls, assets: { object: () => new Group() }, scene: new Group(),
    collision: { objects: new Set() }, city: { ground: () => 2 },
  } as unknown as Crew
  const mission = new PublicBeta(crew)
  const progress = { completed: ['firsthire'], discovered: [] }
  function move(seconds: number, side = 0, pull = 0) {
    pad.axes = input === 'pad' ? [side, pull] : [0, 0]
    controls.held.clear()
    if (input === 'touch') controls.stick = { id: 1, x: 80, y: 150, dx: side, dy: pull }
    if (input === 'keyboard') {
      if (side) controls.held.add(side > 0 ? 'ArrowRight' : 'KeyA')
      if (pull) controls.held.add(pull > 0 ? 'ArrowDown' : 'KeyW')
    }
    for (let i = 0; i < Math.max(1, Math.round(seconds * fps)); i++) {
      controls.pollGamepad(1 / fps)
      mission.step(seconds ? 1 / fps : 0, 0)
      controls.endFrame()
    }
  }
  function pressAction() {
    if (input === 'touch') {
      const task = mission.objective!
      Object.assign(controls, { monitor: task.monitor, actionOnly: !!task.actionOnly, dialogue: !!task.dialogue })
      const buttons = controls.touchLayout()
      expect(buttons.get('KeyE')?.text).toBe('ACT')
      if (task.monitor) expect(buttons.has('Space')).toBe(false)
      const { x, y } = buttons.get('KeyE')!
      for (const type of ['pointerdown', 'pointerup']) {
        events.dispatchEvent(Object.assign(new Event(type), { pointerId: 2, pointerType: 'touch', clientX: x, clientY: y }))
      }
    } else if (input === 'pad') pad.buttons[0].pressed = true
    else controls['presses'].add('KeyE')
  }
  function fire() {
    pressAction()
    move(0)
    pad.buttons[0].pressed = false
  }
  mission.start(progress)
  runner.position = mission.objective!.destination!
  expect(mission.objective?.prompt).toBe('Use invite launcher')
  fire()
  return { mission, run: mission['run'], move, fire, pressAction, progress, crew, pad }
}

it('teaches aim and range in every voiced briefing, even on the first visit', () => {
  const { crew } = setup()
  const [intro] = vi.mocked(crew.sound.say).mock.calls[0]
  const director = new VoiceDirector()
  const takes = Array.from({ length: 3 }, () => director.cast([intro])[0])
  expect(new Set(takes.map(take => take.sample)).size).toBe(3)
  for (const { line, sample } of takes) {
    expect(line.speaker).toBe('Toni')
    expect(line.text).toMatch(/aim .*green cart/i)
    expect(line.text).toMatch(/pull back/i)
    expect(mouthTracks[sample]).toBeTruthy()
  }
})

it.each([['keyboard', 15], ['pad', 30], ['touch', 60]] as const)(
  'lands all three with %s aim, pull and launch, then clears the range on replay', (input, fps) => {
    const { mission, move, fire, crew, progress } = setup(input, fps)
    const help = input === 'touch' ? 'Stick: aim & pull back   ·   ACT launch'
      : input === 'pad' ? 'Stick: aim, pull back & ease forward   ·   A launch'
        : 'A/D aim   ·   S pull back   ·   W ease   ·   E launch'
    expect(mission.objective?.cue?.text).toBe(help)
    const camera = new PerspectiveCamera(55, input === 'touch' ? 390 / 844 : 16 / 9)
    expect(mission.camera(camera)).toBe(true)
    camera.updateMatrixWorld()
    const stage = mission['stage']!
    for (const x of [-4.6, 4.6]) for (const z of [-9.4, -1.6]) {
      const p = stage.root.localToWorld(new Vector3(x, 1.45, z)).project(camera)
      expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(1)
    }
    move(.45, -1)
    move(.4, 0, 1)
    move(1.23)
    fire()
    move(.8)
    expect(mission.objective?.progress).toBe(1 / 3)
    move(1.25, 1)
    move(.65, 0, 1)
    fire()
    move(.94)
    expect(mission.objective?.progress).toBe(2 / 3)
    move(1.6, -1)
    move(.65, 0, 1)
    fire()
    move(1.1)
    expect(mission.objective?.progress).toBe(1)
    move(1)
    expect(mission.status).toBe('done')
    const [outro] = vi.mocked(crew.sound.say).mock.calls[1]
    expect(outro.text).toContain('Three carts loaded')
    expect(mouthTracks[outro.audio]).toBeTruthy()
    expect(stage.root.visible).toBe(false)
    mission.leave()
    expect(crew.collision.objects.size).toBe(0)
    mission.start(progress)
    expect(mission['run']).toMatchObject({ landed: 0, misses: 0, dent: undefined })
    expect(mission.camera(camera)).toBe(false)
  },
)

it.each(['keyboard', 'pad', 'touch'])('cannot clear by waiting and tapping; retries only the current cart via %s', input => {
  const { mission, move, fire, pressAction, run, crew, pad } = setup(input)
  vi.stubGlobal('innerWidth', 844)
  vi.stubGlobal('innerHeight', 390)
  move(10)
  fire()
  move(1)
  expect(run).toMatchObject({ landed: 0, misses: 1 })
  move(.4, 0, 1)
  move(.5, -1)
  fire()
  move(.8)
  expect(run.landed).toBe(1)
  move(1, 0, -1)
  for (let i = 0; i < 2; i++) {
    fire()
    move(.8)
    expect(mission.status).toBe('running')
    expect(mission.attempt.errors).toBe(i + 2)
    move(.7)
  }
  expect(mission.status).toBe('failed')
  expect(mission.objective?.prompt).toBe('Retry cart 02')
  expect(mission.objective?.cue?.footer).toBe(true)
  expect(mission.failure).toBe('Three misses. The queue fell over.')
  expect(mission.objective?.goal).toBe(input === 'touch' ? 'Three misses. Tap ACT to retry cart 02.' : mission.failure)
  const failed = { ...mission.attempt }
  expect(failed.errors).toBe(3)
  expect(failed.activeMs).toBeGreaterThan(10_000)
  pressAction()
  if (input === 'pad') crew.controls.pollGamepad(1 / 30)
  expect(crew.controls.pressed('KeyE')).toBe(true)
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.attempt).toEqual(failed)
  pad.buttons[0].pressed = false
  if (input === 'pad') crew.controls.pollGamepad(1 / 30)
  crew.controls.endFrame()
  expect(mission.objective).toMatchObject({ progress: 1 / 3, detail: '1 / 3 landed · 0 / 3 misses' })
  expect(mission.retryCheckpoint()).toBe(false)
  fire()
  expect(mission.objective?.cue?.text).toBe('INVITES IN FLIGHT')
})

it('spills tickets toward the open cart and leaves a dent after they disappear', () => {
  const { mission, move, fire } = setup()
  const stage = mission['stage']!
  move(.45, -1)
  move(.4, 0, 1)
  move(1.23)
  fire()
  move(.8)
  fire()
  move(1)
  expect(mission.objective?.feedback).toContain('Overload')
  const ticket = stage['tickets'][0]
  expect(ticket.visible).toBe(true)
  expect(ticket.position.z).toBeLessThan(-lanes[0].range)
  expect(ticket.position.z).toBeGreaterThan(-lanes[1].range)
  move(1)
  expect(ticket.visible).toBe(false)
  expect(stage['mark'].visible).toBe(true)
})
