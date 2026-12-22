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
import { brakingPace, RoadTest } from '../src/road-test'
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
const needsAct = (task: Objective) => ['Get behind the wheel', 'Sign Parallax offer'].includes(task.prompt ?? '')

// Play from the on-screen task alone, recording the frames the game would upload.
function play(respond: (task: Objective) => Drive, device: 'keyboard' | 'touch' | 'gamepad' = 'keyboard') {
  const input = new Playback()
  const label = (code: string, touch?: string) =>
    device === 'touch' ? touch : device === 'gamepad' ? 'X' : code.replace('Key', '')
  Object.assign(input, { label, touch: device === 'touch', gamepad: device === 'gamepad' })
  const voice = new Dialogue()
  const play = vi.spyOn(voice, 'play')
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
  const attempt = { activeMs: 0, errors: 0 }
  mission.start({ completed: ['localhost', 'whiteboard', 'thermal', 'labels'], discovered: [] }, attempt)
  const frames: number[][] = [], cues: string[] = []
  let spoken = 0
  for (let i = 0; i < 60 * 90 && mission.status === 'running' ; i++) {
    const task = mission.objective!
    if (task.cue && cues.at(-1) !== task.cue.text) cues.push(task.cue.text)
    const act = needsAct(task) && i % 30 === 0
    const { forward, side = 0, brake } = respond(task)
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
  return { status, failure, attempt, cues, frames, play }
}

const obey = (task: Objective): Drive => {
  const cue = task.cue?.text ?? ''
  return {
    forward: /^(BOX IN|INTERVENTION)/.test(cue) ? 1 : 0,
    brake: /^(BRAKE NOW|ROBOT CUTTING IN|IN THE BOX)/.test(cue),
  }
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

it('warns well before the last safe braking point, and never while creeping', () => {
  for (const speed of [15, 25, 35]) {
    let distance = 150, fast = 0, brake = 0
    for (let pace = brakingPace(speed, distance); pace !== 'brake'; distance -= speed * tick) {
      pace = brakingPace(speed, distance, pace)
      if (pace === 'fast') fast += tick
      if (pace === 'brake') brake = distance
    }
    expect(fast).toBeGreaterThan(1)
    expect(brake).toBeGreaterThan(speed * speed / 36)
  }
  for (const speed of [2, 5, 9]) expect(brakingPace(speed, 4)).toBe('clear')
  // Lifting off slows the car a little. The warning must not flicker away.
  expect(brakingPace(28, 60)).toBe('fast')
  expect(brakingPace(27, 60, 'fast')).toBe('fast')
})

it.each(['keyboard', 'touch', 'gamepad'] as const)('clears by following the %s cues alone, and the server agrees', async device => {
  const run = play(obey, device)
  expect(run).toMatchObject({ status: 'done', attempt: { errors: 0 } })
  expect(run.cues.filter(cue => cue.startsWith('TOO FAST')).length).toBeGreaterThan(2)
  expect(run.cues).toContain('BRAKE NOW')
  expect(run.cues).toContain('ROBOT CUTTING IN')
  expect(run.cues).toContain('INTERVENTION LOGGED')
  expect(run.play.mock.calls.filter((args: unknown[]) => args[0] === 'turn').length).toBeGreaterThan(4)
  const { progress, phase } = await verify(run.frames)
  expect(phase).toBe('ready')
  expect(progress.runs?.driver).toEqual({ activeMs: Math.round(run.attempt.activeMs), errors: 0 })
}, 60_000)

it('lets a late braker back into the box, and the server agrees', async () => {
  let late = 0
  const run = play(task => {
    const cue = task.cue?.text ?? ''
    if (cue === 'TOO FAR · BACK UP') return { forward: -1 }
    if (cue === 'BRAKE NOW') return { forward: 0, brake: ++late > 55 }
    return obey(task)
  })
  expect(run.cues).toContain('TOO FAR · BACK UP')
  expect(run).toMatchObject({ status: 'done', attempt: { errors: 0 } })
  const { progress } = await verify(run.frames)
  expect(progress.runs?.driver).toEqual({ activeMs: Math.round(run.attempt.activeMs), errors: 0 })
}, 60_000)

it('still fails a driver who ignores every warning, and explains the red box', () => {
  const run = play(() => ({ forward: 1 }))
  expect(run).toMatchObject({ status: 'failed', attempt: { errors: 1 },
    failure: 'You missed the stop. Brake when the box turns red.' })
  expect(run.cues).toContain('BRAKE NOW')
}, 60_000)

it('fails a driver who ignores the robot cutting in', () => {
  const run = play(task => task.cue?.text === 'ROBOT CUTTING IN' ? { forward: 1 } : obey(task))
  expect(run).toMatchObject({ status: 'failed', attempt: { errors: 1 },
    failure: 'You hit the delivery robot. Brake or steer when it cuts in.' })
}, 60_000)

it.each([-1, 1])('rewards steering around the robot (side %i) with a faster run', async side => {
  let time = 0
  const run = play(task => {
    if (task.cue?.text !== 'ROBOT CUTTING IN' && (!time || time > 1.5)) return obey(task)
    time += tick
    return { forward: 0, side: time < 0.75 ? side : time < 1.5 ? -side : 0 }
  })
  expect(run).toMatchObject({ status: 'done', attempt: { errors: 0 } })
  expect(run.attempt.activeMs).toBeLessThan(play(obey).attempt.activeMs - 2000)
  const { progress } = await verify(run.frames)
  expect(progress.runs?.driver).toEqual({ activeMs: Math.round(run.attempt.activeMs), errors: 0 })
}, 60_000)
