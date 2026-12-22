import { readFile } from 'node:fs/promises'
import { Group, Scene, Texture } from 'three'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { Replay } from '../server/replay/client'
import type { Phase } from '../server/replay/protocol'
import { assets, Dialogue } from '../server/replay/headless'
import type { Crew, Objective } from '../src/assignment'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import type { Controls } from '../src/controls'
import { Driving } from '../src/driving'
import { RoadTest } from '../src/road-test'
import { angleDelta } from '../src/math'
import { Runner } from '../src/runner'
import type { Sound } from '../src/sound'
import { storyCourse } from '../src/story-course'
import { batchSize, Playback, tick } from '../src/story-input'

vi.mock('../src/actors', async original => ({
  ...await original<typeof import('../src/actors')>(),
  Actor: class {
    root = new Group()
    model = new Group()
    position = this.root.position
    place() {}
    pose() {}
    animate() {}
  },
}))
vi.mock('../src/cockpit', () => ({ Cockpit: class {} }))
vi.mock('../src/motorist', () => ({ Motorist: class {} }))
vi.mock('../src/reach', () => {
  const noop = () => {}
  return { twoBone: noop, reachArm: () => noop, seatedHands: noop, usePhone: noop, gripBar: () => noop,
    supportLaptop: () => noop }
})
vi.mock('../src/scenery', async original => ({
  ...await original<typeof import('../src/scenery')>(), contactTexture: () => new Texture(),
}))

let city: City
let map: Collision
beforeAll(async () => {
  city = await City.load(async path => new Response(await readFile('public/' + path)))
  map = storyCourse(city)
}, 60_000)
const replay = new Replay()
afterAll(() => replay.close())

type Drive = { forward: number, side?: number, brake?: boolean }
// Where the car sits on the road, in meters right of the middle, and how far it points to the right.
type View = { side: number, heading: number, speed: number, s: number }
const needsAct = (task: Objective) => ['Get behind the wheel', 'Sign Parallax offer'].includes(task.prompt ?? '')

// Play from the on-screen task alone, recording the frames the game would upload.
function play(respond: (task: Objective, view: View, driving: Driving) => Drive, device: 'keyboard' | 'touch' | 'gamepad' = 'keyboard') {
  const input = new Playback()
  Object.assign(input, { touch: device === 'touch', gamepad: device === 'gamepad' })
  const voice = new Dialogue()
  const played = vi.spyOn(voice, 'play')
  const sound = voice as unknown as Sound
  const collision = new Collision(city, map)
  collision.objects = new Set(map.objects)
  collision.interiors = [...map.interiors]
  const scene = new Scene()
  const runner = new Runner(assets, city, collision, sound, { imprint: () => 'gravel' })
  const driving = new Driving(scene, assets, city, collision, runner, sound)
  const mission = new RoadTest({
    scene, runner, driving, sound, collision, city, assets, groundContacts: new Map(),
    controls: input as unknown as Controls,
  } satisfies Crew)
  const view = () => {
    const car = driving.active
    if (!car) return { side: 0, heading: 0, speed: 0, s: 0 }
    const { s } = road.closest(car), p = road.sample(s)
    return { s, speed: car.speed, heading: angleDelta(p.yaw, car.yaw),
      side: (car.x - p.x) * Math.cos(p.yaw) + (car.z - p.z) * Math.sin(p.yaw) }
  }
  const attempt = { activeMs: 0, errors: 0 }
  mission.start({ completed: ['localhost', 'whiteboard', 'thermal', 'labels'], discovered: [] }, attempt)
  const frames: number[][] = [], cues: string[] = []
  let spoken = 0
  const road = city.streets.get('12556202')!
  for (let i = 0; i < 60 * 90 && mission.status === 'running' ; i++) {
    const task = mission.objective!
    if (task.cue && cues.at(-1) !== task.cue.text) cues.push(task.cue.text)
    const act = needsAct(task) && i % 30 === 0
    const { forward, side = 0, brake } = respond(task, view(), driving)
    const line = voice.line
    const ended = !!line && spoken > line.duration + tick
    const frame = [forward, side, 0, 0, 0, Number(act), Number(act) | Number(!!brake) << 2, -1, 0, Number(ended), 0]
    frames.push(frame)
    voice.sync(input.read(frame).cue)
    spoken = ended ? 0 : voice.line ? spoken + tick : 0
    mission.step(tick, 0)
    voice.tick(tick)
  }
  const { status, failure } = mission
  while (status === 'done' && !mission.settled) {
    const frame = [0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0]
    frames.push(frame)
    input.read(frame)
    mission.step(tick, 0)
  }
  const stops = played.mock.calls.filter((args: unknown[]) => args[0] === 'gate').length
  return { status, failure, attempt, cues, frames, stops }
}

const toward = (side: number, view: View) => {
  const turn = (side - view.side) * 0.05 - view.heading
  return Math.abs(turn) < 0.02 ? 0 : Math.sign(turn)
}

const obey = (task: Objective, view: View): Drive => {
  const braking = task.goal.startsWith('Hold')
  return { forward: Number(!braking), brake: braking, side: toward(0, view) }
}

async function verify(frames: number[][]) {
  let state = { progress: { completed: ['localhost', 'whiteboard', 'thermal', 'labels'], discovered: [] as string[] },
    phase: 'ready' as Phase, playing: false as boolean | undefined }
  const send = async (action: 'begin' | 'play', sequence: number, frames: number[][]) => {
    const result = await replay.play({ ...state, id: 'driver', batch: { action, sequence, frames } })
    if (result === 'restart') throw Error('Unexpected restart')
    Object.assign(state, result)
  }
  for (let i = 0; i < frames.length; i += batchSize) {
    await send(i ? 'play' : 'begin', i / batchSize, frames.slice(i, i + batchSize))
  }
  return state as typeof state & { progress: { runs?: Record<string, unknown>, attempt?: unknown } }
}

it.each([['keyboard', 'A'], ['touch', 'Drag left'], ['gamepad', 'Left stick left']] as const)(
  'gives a driver on the curb time to steer back with %s, and the server agrees', async (device, key) => {
    let back = false
    const goals: string[] = []
    const run = play((task, view) => {
      if (task.cue) goals.push(task.goal)
      back ||= !!task.cue
      return back || !view.speed && view.s > 60 || view.s > 120 ? obey(task, view) : { forward: 0.5, side: toward(9.5, view) }
    }, device)
    expect(run.cues).toEqual(['BACK ON THE ROAD'])
    expect(goals[0]).toBe(key + ' to steer back onto the road, or the test ends.')
    expect(run).toMatchObject({ status: 'done', attempt: { errors: 0 } })
    const { progress } = await verify(run.frames)
    expect(progress.runs?.driver).toEqual({ activeMs: Math.round(run.attempt.activeMs), errors: 0 })
  }, 60_000)

it.each([[9.5, 'D'], [-9.5, 'A']] as const)(
  'steers a taxi facing back along the route from the curb at %s onto the road with %s', (curb, key) => {
    let turned = false, back = false
    const goals: string[] = []
    play((task, view, driving) => {
      if (!turned && task.cue) {
        driving.active!.yaw += Math.PI
        driving.active!.speed = 0
        turned = true
        return { forward: 0 }
      }
      back ||= turned && !task.cue
      if (back) return { forward: 0, brake: true }
      if (turned) {
        goals.push(task.goal)
        return { forward: 0.5, side: task.goal.startsWith('D ') ? 1 : -1 }
      }
      return { forward: view.speed || view.s < 60 ? 0.5 : 0, side: toward(curb, view) }
    })
    expect(new Set(goals)).toEqual(new Set([key + ' to steer back onto the road, or the test ends.']))
    expect(back).toBe(true)
  }, 60_000)

it('still fails a driver who stays off the road', () => {
  const run = play((_, view) => ({ forward: 0.5, side: toward(9.5, view) }))
  expect(run.cues).toEqual(['BACK ON THE ROAD'])
  expect(run).toMatchObject({ status: 'failed', attempt: { errors: 1 }, failure: 'Stay on the test route.' })
}, 60_000)

// Stop once the middle of the car is this far from the middle of the first box, then wait.
const stopShort = (distance: number) => play((_, view) => {
  const left = 163 - distance - view.s
  return view.speed * view.speed / 24 > left ? { forward: 0, brake: true } : { forward: view.speed < 6 ? 0.4 : 0, side: toward(0, view) }
})

it('counts a stop once the front of the car is well inside the box', () => {
  expect(stopShort(12).stops).toBe(1)
}, 60_000)

it('does not count a stop with only the bumper over the line', () => {
  expect(stopShort(13.2)).toMatchObject({ stops: 0, status: 'failed', failure: 'The investor called another car.' })
}, 60_000)
