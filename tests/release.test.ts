import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector2, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import type { City } from '../src/city'
import { Collision } from '../src/collision'
import { Controls } from '../src/controls'
import type { Point } from '../src/math'
import { Release } from '../src/release'
import { crosses, CableRun, EvalWatch, plug, relays, WeightDrop } from '../src/release-trials'
import { lab } from '../src/research-floor'
import { Runner } from '../src/runner'
import { capture, Playback, tick, validFrame } from '../src/story-input'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    model = new Group()
    constructor() { this.model.add(Object.assign(new Group(), { name: 'Spine02' })) }
    get position() { return this.root.position }
    place(city: City, p: Point) { this.position.set(p.x, city.ground(p), p.z) }
    pose() {}
    animate() {}
  },
  laptop: () => new Group(),
}))

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  label: () => new Mesh(undefined, new MeshStandardMaterial()),
}))

afterEach(() => vi.unstubAllGlobals())

type Input = 'keys' | 'arrows' | 'gamepad' | 'touch'

function build(controls: Controls) {
  const city = { blocks: new Map(), ground: () => 5, nearby: () => [], waterLevel: () => 0 } as unknown as City
  const collision = new Collision(city)
  const sound = { play: vi.fn(), say: vi.fn(), clear: vi.fn(), score: vi.fn(), loop: vi.fn(), speaking: false }
  const runner: Runner = Object.assign(Object.create(Runner.prototype), {
    root: new Group(), model: new Group(), city, collision, sound, velocity: new Vector2(), speed: 0, lift: 0, ascending: 0,
    pose: vi.fn(), locomotion: vi.fn(), carry: vi.fn(), yaw: 0,
    travel(this: Runner, p: Point) { this.position.set(p.x, lab.y, p.z) },
  })
  const texture = { repeat: new Vector2() }
  const assets = { object: () => new Group(), textures: { datafloor: texture } }
  const mission = new Release({ runner, controls, city, collision, sound, assets, scene: new Scene() } as unknown as Crew)
  mission.start({ completed: ['driver'], discovered: [] })
  return { mission, runner, sound, collision }
}

function setup(input: Input = 'keys', dt = tick) {
  const listener = { addEventListener: vi.fn() }
  vi.stubGlobal('window', listener)
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('innerHeight', 844)
  vi.stubGlobal('matchMedia', () => ({ matches: input === 'touch' }))
  const controls = new Controls(listener as unknown as HTMLCanvasElement)
  const axes = [0, 0, 0, 0]
  const action = { pressed: false, value: 0 }
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: input === 'gamepad', axes, buttons: [action] }] })
  const game = build(controls)
  const frames: number[][] = []
  const { mission, runner } = game
  const at = () => ({ x: runner.position.x - lab.x, z: runner.position.z - lab.z })

  function step(side = 0, forward = 0, use = false) {
    if (input === 'touch') {
      controls.stick = side || forward ? { id: 1, x: 80, y: 700, dx: side, dy: -forward } : undefined
      if (use) controls['presses'].add('KeyE')
    } else if (input === 'gamepad') {
      axes[0] = side
      axes[1] = -forward
      action.pressed = use
    } else {
      const [up, back, left, right] = input === 'arrows'
        ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] : ['KeyW', 'KeyS', 'KeyA', 'KeyD']
      controls.held.clear()
      if (forward) controls.held.add(forward > 0 ? up : back)
      if (side) controls.held.add(side > 0 ? right : left)
      if (use) controls['presses'].add('KeyE')
    }
    controls.pollGamepad(dt)
    const frame = capture(controls, 0, false)
    expect(validFrame(frame)).toBe(true)
    frames.push(frame)
    mission.step(dt, 0)
    controls.endFrame()
  }

  function until(goal: string, move: () => [side?: number, forward?: number, use?: boolean], limit = 40) {
    for (let t = 0; t < limit; t += dt) {
      if (mission.objective?.goal.startsWith(goal)) return
      step(...move())
    }
    throw new Error('Never reached ' + goal + ', still at ' + mission.objective?.goal)
  }

  const steer = (x: number): number => Math.abs(x - at().x) < 0.12 ? 0 : Math.sign(x - at().x)
  const catchWeights = () => until('Weights loaded', () => {
    const next = mission['drop'].plates.find(plate => !plate.bad)
    return [next && steer(next.x)]
  })
  const sneak = () => {
    until('Sneak', () => [])
    until('Photograph', () => [0, Number(mission.objective?.cue?.text === 'GO')])
  }
  let pressed = false
  const photo = () => until('Caught it', () => {
    pressed = !pressed && mission.objective?.cue?.text === 'CHEATING' && mission.clock > 0.5
    return [0, 0, pressed]
  })
  const follow = (path: [number, number][]) => {
    for (const [x, z] of path) {
      for (let t = 0; t < 5 && !mission['run'].complete && Math.hypot(x - at().x, z - at().z) > 0.2; t += dt) {
        const p = at()
        step(Math.abs(x - p.x) < 0.1 ? 0 : Math.sign(x - p.x), Math.abs(z - p.z) < 0.1 ? 0 : Math.sign(p.z - z))
      }
    }
  }
  const route: [number, number][] = [[0, -1.5], [0, -6.2], [-1.75, -6.2], [-1.75, -2.7], [-1.75, 0.2], [1.75, 0.2], [1.75, -3.3]]
  const cable = () => {
    until('Walk to the yellow plug', () => [])
    follow(route)
  }
  step()
  return { ...game, controls, frames, step, until, at, follow, catchWeights, sneak, photo, cable }
}

it.each([['keys', 30], ['arrows', 60], ['gamepad', 60], ['touch', 60]] as const)(
  'clears all three tests cleanly with %s at %d fps', (input, fps) => {
    const game = setup(input, 1 / fps)
    const { mission } = game
    expect(mission.objective?.timing).toBeUndefined()
    game.catchWeights()
    game.sneak()
    game.photo()
    game.cable()
    expect(mission.objective?.goal).toBe('Relays online.')
    game.until('Remove the CEO', () => [])
    expect(mission.attempt.errors).toBe(0)
    expect(mission.attempt.activeMs).toBeGreaterThan(15_000)
    expect(mission.attempt.activeMs).toBeLessThan(45_000)
  })

it('replays the recorded inputs to the same time, errors and decision', () => {
  const game = setup('arrows')
  game.catchWeights()
  game.until('Sneak', () => [])
  // Get caught once so the replay has a mistake to reproduce.
  for (let i = 0; i < 240; i++) game.step(0, 1)
  expect(game.mission.attempt.errors).toBeGreaterThan(0)
  game.sneak()
  game.photo()
  game.cable()
  game.until('Remove the CEO', () => [])
  game.step(1)
  game.step(0, 0, true)
  game.step()
  game.step()
  expect(game.mission.status).toBe('done')

  const input = new Playback()
  const copy = build(input as unknown as Controls)
  for (const frame of JSON.parse(JSON.stringify(game.frames))) {
    input.read(frame)
    copy.mission.step(tick, 0)
  }
  expect(copy.mission.status).toBe('done')
  expect(copy.mission.alternate).toBe(game.mission.alternate)
  expect(copy.mission.attempt).toEqual(game.mission.attempt)
})

it('retries only the failed test and keeps its mistakes', () => {
  const game = setup()
  const { mission } = game
  game.catchWeights()
  const { errors } = mission.attempt
  game.until('The all-hands started without evals', () => [], 60)
  expect(mission.objective?.prompt).toBe('Retry evals')
  expect(mission.attempt.errors).toBe(errors + 1)
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.retryCheckpoint()).toBe(false)
  expect(mission.objective).toMatchObject({ seconds: 45 })
  game.sneak()
  game.photo()
  game.cable()
  expect(mission.objective?.goal).toBe('Relays online.')
  mission.leave()
  expect(game.collision.objects.size).toBe(0)
})

it('sneaks again when the photo runs out of time', () => {
  const game = setup()
  const { mission } = game
  game.catchWeights()
  game.sneak()
  game.until('The all-hands started without evals', () => [], 60)
  expect(mission.retryCheckpoint()).toBe(true)
  game.step()
  expect(mission.objective?.goal).toMatch(/^Sneak/)
  game.sneak()
  game.photo()
})

it.each([-1, 1])('opens the camera on the photo spot when hugging side %d', side => {
  const game = setup()
  game.catchWeights()
  game.until('Sneak', () => [])
  game.until('Photograph', () => {
    const go = game.mission.objective?.cue?.text === 'GO'
    return [go ? side : 0, Number(go)]
  })
  expect(Math.abs(game.at().x)).toBeLessThan(0.6)
})

// Chase one kind of weight from wherever the last one landed.
const load = (size: number, reaction = 0) => {
  const drop = new WeightDrop()
  const events: string[] = []
  let cart = 0, time = 0
  while (!drop.complete && time < 45) {
    const wave = drop.plates.filter(plate => plate.fall === drop.plates[0].fall)
    const aim = wave.find(plate => plate.size === size) ?? wave[0]
    if (aim && aim.fall * 1.45 > reaction && Math.abs(aim.x - cart) > 0.05) cart += Math.sign(aim.x - cart) * 4 * tick
    const event = drop.step(tick, cart)
    if (event) events.push(event)
    time += tick
  }
  return { drop, events, time }
}

it('rewards going for the big weights with a faster clear', () => {
  const safe = load(1, 0.3), greedy = load(3, 0.3)
  for (const { drop, events } of [safe, greedy]) {
    expect(drop.complete).toBe(true)
    expect(events.every(event => event === 'caught')).toBe(true)
  }
  expect(safe.time).toBeGreaterThan(greedy.time + 5)
  expect(safe.time).toBeLessThan(25)
})

it('never loads a weight while the cart stands still, and keeps every landing in reach', () => {
  for (let x = -2.4; x <= 2.4; x += 0.1) {
    const drop = new WeightDrop()
    for (let t = 0; t < 45; t += tick) {
      drop.step(tick, x)
      for (const plate of drop.plates) {
        expect(Math.abs(plate.x)).toBeLessThanOrEqual(2.4)
        // The middle of a green ring is always clear of its own wave's NaNs.
        if (plate.bad) continue
        for (const other of drop.plates) {
          if (other.bad && other.fall === plate.fall) expect(Math.abs(other.x - plate.x)).toBeGreaterThan(0.7)
        }
      }
    }
    expect(drop.loaded).toBe(0)
  }
}, 20_000)

it.each([0, 1, 4])('brings the first big weight after two small ones, however many were missed first (%i)', misses => {
  const drop = new WeightDrop()
  let cart = 0, time = 0
  while (!drop.plates.some(plate => plate.size === 3) && time < 20) {
    if (time > 0.5 + misses * 1.45 && drop.plates[0]) cart = drop.plates[0].x
    drop.step(tick, cart)
    time += tick
  }
  expect(time).toBeCloseTo(0.4 + (misses + 2) * 1.45, 1)
})

it('knocks the top weight off when a NaN lands in the cart', () => {
  const drop = new WeightDrop()
  drop.stack = [1, 3]
  drop.plates = [{ x: 0.5, size: 1, bad: false, fall: 1 }, { x: 0, size: 0, bad: true, fall: 1 }]
  expect(drop.step(tick, 0)).toBe('corrupt')
  expect(drop.stack).toEqual([1])
  expect(drop.feedback).toMatch(/top weight/)
})

it('forgives misses until the first catch, then counts one mistake a wave', () => {
  const game = setup()
  game.until('Catch', () => [])
  const drop = () => game.mission['drop']
  // Watching the first drops is free, however long it takes.
  for (let t = 0; t < 8; t += tick) game.step()
  expect(game.mission.attempt.errors).toBe(0)
  expect(drop().plates.every(plate => plate.size === 1)).toBe(true)
  while (!drop().loaded) game.step(Math.sign(drop().plates[0].x - game.at().x))
  for (let t = 0; t < 3.5; t += tick) game.step()
  expect(game.mission.attempt.errors).toBe(2)
})

it('drops the rejected photo message once the model cheats again', () => {
  const game = setup()
  const { mission } = game
  const cue = () => mission.objective?.cue?.text
  game.catchWeights()
  game.sneak()
  while (cue() !== 'ACTING NICE' || mission.clock < 0.5) game.step()
  game.step(0, 0, true)
  expect(mission.objective?.feedback).toMatch(/^It looks innocent/)
  while (cue() !== 'CHEATING') game.step()
  expect(mission.objective?.feedback).toBeUndefined()
})

it('keeps the camera behind the player when the photo runs out of time', () => {
  const game = setup()
  game.catchWeights()
  game.sneak()
  game.until('The all-hands started without evals', () => [], 60)
  const camera = new PerspectiveCamera()
  game.mission.camera(camera)
  expect(camera.position.z - game.runner.position.z).toBeGreaterThan(2)
})

it('gives a free first look, then time to stop before it catches the player', () => {
  const watch = new EvalWatch()
  let caught = 0, looked = 0
  for (let t = 0; t < 1; t += tick) expect(watch.step(tick, 1.25)).toBe(false)
  for (let t = 0; t < 8; t += tick) {
    if (watch.gaze === 'watching') looked += tick
    // Keep moving for a beat after the eye opens, then stop.
    if (watch.step(tick, watch.gaze === 'watching' && looked > 0.25 ? 0 : 1.25)) caught++
    if (watch.gaze !== 'watching') looked = 0
  }
  expect(caught).toBe(0)
})

it('shorts the straight route and lets the player start over from the plug', () => {
  const walk = (run: CableRun, path: Point[]) => {
    let from = path[0], event
    for (const to of path) {
      const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.07) || 1
      for (let i = 1; i <= steps && event !== 'short'; i++) {
        event = run.step({ x: from.x + (to.x - from.x) * i / steps, z: from.z + (to.z - from.z) * i / steps })
      }
      from = to
    }
    return event
  }
  const start = { x: 0.1, z: -0.2 }
  const run = new CableRun()
  expect(walk(run, [start, plug, ...relays])).toBe('short')
  expect(run).toMatchObject({ linked: 0, attached: false, target: plug })
  // Both ways around the first cable work.
  walk(run, [start, plug, relays[0], relays[1], { x: -1.75, z: 0.5 }, { x: 1.75, z: 0.5 }, relays[2]])
  expect(run.complete).toBe(true)
  const over = new CableRun()
  walk(over, [start, plug, { x: 0, z: -5.4 }, relays[1], { x: -2.3, z: -3.5 }, { x: -1, z: -6.6 }, { x: 1.75, z: -6.6 }, relays[2]])
  expect(over.complete).toBe(true)
  expect(crosses({ x: 0, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }, { x: 2, z: 0 })).toBe(true)
  expect(crosses({ x: 0, z: 0 }, { x: 2, z: 2 }, { x: 3, z: 0 }, { x: 5, z: 2 })).toBe(false)
})

it.each([16 / 9, 9 / 19.5])('keeps every relay in frame at %f', aspect => {
  const game = setup()
  game.catchWeights()
  game.sneak()
  game.photo()
  game.until('Walk to the yellow plug', () => [])
  const camera = new PerspectiveCamera(50, aspect)
  game.mission.camera(camera)
  camera.updateMatrixWorld()
  for (const p of [plug, ...relays, { x: -2.4, z: -1.5 }, { x: 2.4, z: -1.5 }]) {
    const seen = new Vector3(lab.x + p.x, lab.y, lab.z + p.z).project(camera)
    expect(Math.abs(seen.x)).toBeLessThan(1)
    expect(Math.abs(seen.y)).toBeLessThan(1)
  }
})
