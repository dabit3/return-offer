import { readFile } from 'node:fs/promises'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { assets, Dialogue } from '../server/replay/headless'
import { Replay } from '../server/replay/client'
import type { ReplayState } from '../server/replay/protocol'
import type { Crew } from '../src/assignment'
import type { Progress } from '../src/career'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { Controls } from '../src/controls'
import type { Driving } from '../src/driving'
import { fogSeconds } from '../src/fog-run'
import type { FogRun } from '../src/fog-run'
import { Incident } from '../src/incident'
import { bearing, distance, offset } from '../src/math'
import type { Point } from '../src/math'
import { Runner } from '../src/runner'
import type { Sound } from '../src/sound'
import { storyCourse } from '../src/story-course'
import { batchSize, Playback, tick } from '../src/story-input'

vi.mock('../src/actors', async () => {
  const { Group } = await import('three')
  return {
    laptop: () => new Group(),
    Vehicle: class {},
    modelNames: [],
    Actor: class {
      root = new Group()
      model = new Group()
      position = this.root.position
      yaw = 0
      lift = 0
      place(city: City, p: Point, yaw: number) {
        this.position.set(p.x, city.ground(p), p.z)
        this.yaw = yaw
      }
      pose() {}
      borrow() {}
      animate() {}
      locomotion() {}
    },
  }
})
vi.mock('../src/reach', () => ({ gripBar: () => vi.fn(), supportLaptop: () => vi.fn() }))

const act = 1, jump = 4
const shift = { idle: [0, 0], walk: [1, 0], sprint: [1, 1] }
let city: City
let map: ReturnType<typeof storyCourse>
let runs = 0
const server = new Replay()
afterAll(() => server.close())

beforeAll(async () => {
  city = await City.load(async path => new Response(await readFile('public/' + path)))
  map = storyCourse(city)
}, 60_000)

function save(): Progress {
  return { completed: ['localhost', 'whiteboard'], discovered: [] }
}

function attempt() {
  const collision = new Collision(city, map)
  collision.objects = new Set(map.objects)
  collision.interiors = [...map.interiors]
  const input = new Playback(), voice = new Dialogue(), scene = new Scene()
  const sound = voice as unknown as Sound
  const runner = new Runner(assets, city, collision, sound, { imprint: () => 'gravel' })
  const controls = Object.assign(input, { label: Controls.prototype.label, gamepad: false }) as unknown as Controls
  const mission = new Incident({
    scene, runner, driving: {} as Driving, sound, collision, city, assets, controls, groundContacts: new Map(),
  } as Crew)
  const run = { activeMs: 0, errors: 0 }
  mission.start(save(), run)
  const course = mission['course'] as FogRun
  const frames: number[][] = []
  function step(pace: keyof typeof shift = 'idle', { side = 0, press = 0, hold = 0 } = {}) {
    const [forward, sprint] = shift[pace]
    // Finish each spoken line a little after its longest take.
    const cue = voice.line && voice['elapsed'] > voice.line.duration ? 1 : 0
    const frame = [forward, side, 0, 0, 0, press, hold, -1, sprint, cue, 0]
    frames.push(frame)
    voice.sync(input.read(frame).cue)
    mission.step(tick, 0)
    voice.tick(tick)
  }
  function until(done: () => boolean, move: () => void, seconds = 70) {
    for (let i = 0; i < seconds * 60 && !done(); i++) move()
    expect(done(), JSON.stringify(mission.objective)).toBe(true)
  }
  const ready = () => until(() => mission.objective?.seconds !== undefined, () => step())
  const racks = () => mission['index'] as number
  // Someone who only follows the marker: no fog chasing, no jumps, no steering.
  const newcomer = (pace: 'walk' | 'sprint') => () =>
    mission.objective?.prompt ? step('idle', { hold: act }) : step(pace)
  return { mission, collision, controls, course, runner, frames, step, until, ready, racks, newcomer }
}

async function verify(frames: number[][]) {
  let state: ReplayState = { progress: save(), phase: 'ready' }
  for (let at = 0, sequence = 0; at < frames.length; at += batchSize, sequence++) {
    const result = await server.play({
      ...state, id: 'cold-start-' + runs,
      batch: { action: at ? 'play' : 'begin', sequence, frames: frames.slice(at, at + batchSize) },
    })
    if (result === 'restart') throw new Error('Replay lost its run')
    state = result
  }
  runs++
  return state
}

it.each(['walk', 'sprint'] as const)('lets a newcomer who only %ss after the marker finish, and the replay agrees', async pace => {
  const { mission, frames, until, ready, newcomer, racks } = attempt()
  ready()
  until(() => racks() === 3, newcomer(pace))
  expect(mission.status).toBe('running')
  until(() => mission.settled, newcomer(pace), 30)
  const { progress, phase } = await verify(frames)
  expect(phase).toBe('ready')
  expect(progress.completed).toContain('thermal')
  expect(progress.runs?.thermal).toMatchObject({ errors: 0 })
}, 60_000)

it('pays fog in time and speed once per bank', () => {
  const { mission, course, runner, step, until, ready } = attempt()
  ready()
  const bank = course['legs'][0].fog[0]
  const before = mission.objective!.seconds!
  let steps = 0
  until(() => bank.caught, () => {
    runner.yawView = bearing(runner.position, bank)
    step('sprint')
    steps++
  }, 6)
  expect(mission.objective?.seconds).toBeCloseTo(before - steps * tick + fogSeconds)
  expect(mission.objective?.detail).toContain('Fog bank')
  expect(course.pace(true)).toBeGreaterThan(7.92)
  const paid = mission.objective!.seconds!
  step()
  expect(mission.objective?.seconds).toBeLessThan(paid)
})

it('slows a runner caught by steam, and spares one who jumps it', () => {
  const { course } = attempt()
  const joint = course['legs'][1].joints[0]
  for (let i = 0; i < 80; i++) course.step(tick, 1, { x: 0, z: 0 }, 0)
  expect(course.step(tick, 1, joint, 0.6)).toBeUndefined()
  expect(course.pace(true)).toBeUndefined()
  expect(course.step(tick, 1, joint, 0)).toBe('steam')
  expect(course.pace(true)).toBeLessThan(4)
  for (let i = 0; i < 30; i++) expect(course.step(tick, 1, joint, 0)).toBeUndefined()
})

it('jumps with the shared jump input during the run', () => {
  const { runner, step, ready } = attempt()
  ready()
  step('sprint', { press: jump })
  for (let i = 0; i < 6; i++) step('sprint')
  expect(runner.lift).toBeGreaterThan(0.4)
})

it('names the jump control on each device until the last steam joint is behind', () => {
  const { mission, controls, course, runner, step, until, ready, racks, newcomer } = attempt()
  const cue = () => mission.objective?.cue?.text
  ready()
  expect(cue()).toBeUndefined()
  for (const index of [1, 2]) {
    until(() => racks() === index, newcomer('sprint'))
    expect(cue()).toBe('Space · Jump the steam')
    controls.gamepad = true
    expect(cue()).toBe('X · Jump the steam')
    controls.gamepad = false
    const { joints, to } = course['legs'][index]
    const last = distance(joints.at(-1)!, to)
    until(() => distance(runner.position, to) < last - 1.3, () => step('sprint'))
    expect(cue()).toBeUndefined()
  }
}, 60_000)

it('retries the leg that ran out of time with earlier breakers still thrown', () => {
  const { mission, step, until, ready } = attempt()
  ready()
  until(() => mission.status === 'failed', () => step())
  expect(mission.objective?.prompt).toBe('Retry rack 1')
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.objective?.seconds).toBe(38)
  const second = attempt()
  second.ready()
  second.until(() => second.racks() === 1, second.newcomer('sprint'))
  second.until(() => second.mission.status === 'failed', () => second.step())
  expect(second.mission.objective?.prompt).toBe('Retry rack 2')
  expect(second.mission.retryCheckpoint()).toBe(true)
  expect(second.racks()).toBe(1)
  expect(second.mission.objective?.seconds).toBeGreaterThanOrEqual(32)
  expect(distance(second.runner.position, second.mission['stations'][0].rack.position)).toBeLessThan(3)
  second.until(() => second.racks() === 3, second.newcomer('walk'))
}, 60_000)

it('keeps the follow camera out of the cabinets and of Miles from every side', () => {
  const { mission, collision, runner, ready } = attempt()
  ready()
  const camera = new PerspectiveCamera(51.5, 16 / 9)
  const local = new Vector3()
  let inside = 0, looks = 0
  for (const { rack } of mission['stations']) {
    rack.updateMatrixWorld()
    for (let side = 0; side < 24; side++) {
      for (const reach of [1.15, 1.6, 2.4, 3.4]) {
        const spot = offset(rack.position, side * Math.PI / 12, reach)
        if (collision.blocked(spot)) continue
        for (let view = 0; view < 24; view++) {
          runner.travel(spot, view * Math.PI / 12)
          expect(runner.camera(camera, tick)).toBe(false)
          const { x, y, z } = rack.worldToLocal(local.copy(camera.position))
          looks++
          if (Math.abs(x) < 0.66 && Math.abs(z) < 0.72 && y < 2.5) inside++
        }
      }
    }
  }
  expect(looks).toBeGreaterThan(4000)
  expect(inside).toBe(0)
})

it.each([16 / 9, 390 / 844])('shows Miles and the way to the next cable with his back to a cabinet, at aspect %f', aspect => {
  const { mission, collision, runner, ready } = attempt()
  ready()
  const [{ rack }, { rack: next }] = mission['stations']
  const yaw = bearing(rack.position, next.position)
  let gap = .4
  while (collision.blocked(offset(rack.position, yaw, gap))) gap += .02
  const camera = new PerspectiveCamera(51.5, aspect)
  for (const pitch of [-.5, -.081, .3]) {
    runner.travel(offset(rack.position, yaw, gap), yaw)
    runner.pitch = pitch
    for (let i = 0; i < 90; i++) expect(runner.camera(camera, tick)).toBe(false)
    camera.updateMatrixWorld()
    const crown = runner.position.clone().setY(runner.position.y + 1.78).project(camera)
    const goal = next.position.clone().setY(next.position.y + .5).project(camera)
    for (const { x, y, z } of [crown, goal]) {
      expect(Math.abs(x)).toBeLessThan(1)
      expect(Math.abs(y)).toBeLessThan(1)
      expect(z).toBeLessThan(1)
    }
  }
})
