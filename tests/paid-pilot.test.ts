import { Group, Mesh, MeshStandardMaterial, Scene, Texture } from 'three'
import { expect, it, vi } from 'vitest'
import type { Character } from '../src/assets'
import type { Crew } from '../src/assignment'
import { Collision } from '../src/collision'
import { Face } from '../src/face'
import type { Footprints } from '../src/footprints'
import { bearing, distance, offset, type Point } from '../src/math'
import { PaidPilot } from '../src/paid-pilot'
import { Runner } from '../src/runner'
import { Sound } from '../src/sound'
import { coffeeCartObstacle, parkPoint, parkYaw } from '../src/south-park'
import { mouthTracks, voiceId } from '../src/voice'

vi.mock('../src/actors', () => ({
  laptop: () => new Group(),
  Actor: class {
    root = new Group()
    model = new Group()
    position = this.root.position
    expression: Face
    constructor(_assets: unknown, readonly name: Character) {
      this.expression = new Face(this.model, name, new Texture())
    }
    place(_city: unknown, p: Point) { this.position.set(p.x, 2, p.z) }
    pose() {}
    locomotion() {}
    animate(dt: number, sound?: Sound) { this.expression.animate(dt, sound, 0, 0) }
  },
}))
vi.mock('../src/reach', () => ({ gripBar: () => vi.fn(), supportLaptop: () => vi.fn() }))
vi.mock('../src/scenery', () => ({ label: () => new Mesh(undefined, new MeshStandardMaterial()) }))
vi.mock('../src/courier', () => ({
  Courier: class {
    root = Object.assign(new Group(), { name: 'courier' })
    signal() {}
    animate() {}
  },
}))

const progress = { completed: [], discovered: [] }

function pilot(fps = 30) {
  const controls = {
    forward: 1, side: 0, sprint: false, walk: false, turn: 0, lookX: 0, lookY: 0, zoom: 0, act: false,
    pressed: (code: string) => controls.act && code === 'KeyE',
    down: (...codes: string[]) => controls.act && codes.includes('KeyE') || controls.walk && codes.includes('KeyX'),
  }
  const sound = {
    clear: vi.fn(), say: vi.fn(), score: vi.fn(), play: vi.fn(), loop: vi.fn(),
    load: vi.fn(), loadMissionDialogue: vi.fn(),
  }
  const crew = {
    scene: new Scene(), controls, sound, assets: { wardrobe: vi.fn() },
    city: { ground: () => 2, waterLevel: () => 0, blocks: new Map(), nearby: () => [] },
  } as unknown as Crew
  const collision = crew.collision = new Collision(crew.city)
  collision.objects.add(coffeeCartObstacle)
  const runner = crew.runner = new Runner(crew.assets, crew.city, collision, crew.sound, {} as Footprints)
  const mission = new PaidPilot(crew)
  mission.start(progress)
  const step = () => mission.step(1 / fps, 0)
  function until(condition: () => boolean) {
    for (let frame = 0; frame < 12 * fps && !condition(); frame++) step()
    expect(condition(), JSON.stringify(mission.objective)).toBe(true)
  }
  function intercept() {
    until(() => mission.objective?.prompt === 'Take dispatch slip')
    controls.act = true
    step()
    controls.act = false
    controls.sprint = true
    expect(runner.rightGrip).toBeDefined()
    until(() => mission.objective?.prompt === 'Hold to match stride')
    controls.sprint = false
    controls.act = true
  }
  function sign() {
    intercept()
    until(() => mission.objective?.cue?.text.includes('SIGNED') === true)
    controls.act = false
    controls.forward = 0
    until(() => mission.objective?.seconds !== undefined)
  }
  function sprint() {
    controls.sprint = true
    controls.forward = 1
    until(() => mission.status !== 'running')
  }
  const robots = () => mission.site.getObjectsByProperty('name', 'courier').filter(robot => robot.visible)
  return { mission, controls, runner, sound, collision, step, until, intercept, sign, sprint, robots }
}

it('requires a moving pickup and forward strides, pausing the ink when Miles stops or releases', () => {
  const { mission, controls, step, intercept, until } = pilot()
  const start = mission.objective!.destination!.x
  controls.act = true
  step()
  expect(mission.objective?.destination?.x).not.toBe(start)
  expect(mission.objective?.progress).toBeUndefined()
  controls.act = false
  intercept()
  until(() => (mission.objective?.progress ?? 0) > 0.2)
  const ink = mission.objective!.progress
  controls.forward = 0
  for (let i = 0; i < 6; i++) step()
  controls.forward = -1
  step()
  controls.act = false
  controls.forward = 1
  step()
  expect(mission.objective?.progress).toBe(ink)
  expect(mission.objective?.prompt).toBe('Hold to match stride')
  expect(mission.objective?.cue).toBeUndefined()
  controls.act = true
  until(() => (mission.objective?.progress ?? 0) > ink!)
})

it('lifts the pen and looks up while stopped, then resumes the same signature without releasing', () => {
  const { mission, controls, step, intercept, until } = pilot()
  intercept()
  until(() => (mission.objective?.progress ?? 0) > 0.2)
  const ink = mission.objective!.progress!
  const pen = mission['slip']['pen']
  const writingHeight = pen.position.y
  const animate = vi.spyOn(mission['kim'], 'animate')
  controls.forward = 0
  for (let i = 0; i < 10; i++) step()
  mission.show(false, 0)
  expect(mission.objective).toMatchObject({
    progress: ink, prompt: 'Keep holding', cue: { text: 'PAUSED  /  MOVE FORWARD', warning: true },
  })
  expect(pen.position.y).toBeGreaterThan(writingHeight)
  expect(animate.mock.lastCall?.[2]).toBeUndefined()
  controls.forward = 1
  until(() => (mission.objective?.progress ?? 0) > ink)
  mission.show(false, 0)
  expect(mission.objective?.cue).toEqual({ text: 'SIGNING  /  KEEP WALKING' })
  expect(pen.position.y).toBe(writingHeight)
  expect(animate.mock.lastCall?.[2]).toBeDefined()
})

it.each([
  [-1.8, 0, 'CATCH UP TO KIM'],
  [1.8, 0, 'LET KIM CATCH UP'],
  [0, Math.PI / 2, 'TURN LEFT WITH KIM'],
  [0, -Math.PI / 2, 'TURN RIGHT WITH KIM'],
  [-3, 0, 'GET CLOSER TO KIM'],
] as const)('explains a %f m offset and %f rad turn without adding ink', (offsetX, turn, hint) => {
  const { mission, runner, controls, step, intercept } = pilot()
  intercept()
  runner.travel(offset(mission.objective!.destination!, parkYaw, offsetX, -1), parkYaw)
  controls.lookX = turn
  step()
  expect(mission.objective).toMatchObject({ progress: 0, cue: { text: hint, warning: true } })
})

it('accepts action held on approach without taking the slip before reaching Carmen', () => {
  const { mission, controls, runner, step, until } = pilot()
  controls.act = true
  step()
  expect(runner.rightGrip).toBeUndefined()
  controls.pressed = () => false
  until(() => !!runner.rightGrip)
  expect(mission.objective?.goal).toContain('Catch Kim')
})

it('closes a 1.8 m gap and signs on the first pass even with the walk key held', () => {
  const { mission, runner, controls, step, intercept } = pilot()
  intercept()
  runner.travel(offset(mission.objective!.destination!, parkYaw, -1.8, -1), parkYaw)
  controls.walk = true
  for (let frame = 0; frame < 4 * 30 && !mission.objective?.cue?.text.includes('SIGNED'); frame++) step()
  expect(mission.objective?.cue?.text).toContain('SIGNED')
})

it.each([15, 30, 60])('can sprint through the gap, invoice the run and replay at %i fps', fps => {
  const { mission, sign, sprint, runner, collision } = pilot(fps)
  sign()
  expect(mission.retryCheckpoint()).toBe(false)
  sprint()
  expect(mission.status).toBe('done')
  expect(mission.result).toMatch(/\$500 invoice.*Fully automated.*Miles ran [1-9]\d+ m/)
  mission.leave()
  expect(runner.rightGrip).toBeUndefined()
  expect(collision.objects).toEqual(new Set([coffeeCartObstacle]))
  mission.start(progress)
  expect(mission.objective?.goal).toContain('Catch Carmen')
  expect(mission.result).toContain('Miles ran 0 m')
})

it('charges a spill once, adds the duplicate robot and retries with the signed slip', () => {
  const { mission, sign, sprint, robots, runner, sound, step, until, controls } = pilot()
  sign()
  const checkpoint = runner.position.clone()
  const seconds = mission.objective!.seconds!
  expect(robots()).toHaveLength(1)
  until(() => mission.clock > 0.5)
  controls.forward = 1
  controls.sprint = true
  until(() => !!mission.objective?.cue?.text.includes('SPILL'))
  step()
  expect(mission.objective?.cue?.text).toContain('SPILL')
  expect(mission.objective!.seconds! + mission.clock).toBeCloseTo(seconds - 2)
  until(() => mission.status === 'failed')
  mission.show(false, 0)
  expect(robots()).toHaveLength(2)
  expect(mission.objective?.prompt).toBe('Retry return leg')
  const calls = sound.say.mock.calls.length
  expect(mission.retryCheckpoint()).toBe(true)
  expect(robots()).toHaveLength(1)
  expect(mission.objective?.seconds).toBeCloseTo(seconds)
  expect(runner.position).toEqual(checkpoint)
  expect(runner.rightGrip).toBeDefined()
  expect(sound.say).toHaveBeenCalledTimes(calls)
  sprint()
  expect(mission.status).toBe('done')
})

it('animates Carmen, not Kim, on failure and stops the line on checkpoint retry', () => {
  const { mission, sign, until } = pilot()
  sign()
  const sound = new Sound()
  mission['crew'].sound = sound
  until(() => mission.status === 'failed')
  const carmen = mission['contact'].expression['lips']
  const kim = mission['kim'].expression['lips']
  for (let i = 0; i < 250 && sound.speaking; i++) {
    sound.update(.02, mission.job)
    mission.show(false, .02)
    expect(kim.length()).toBe(0)
    if (/[B-H]/.test(sound.mouthShape)) break
  }
  expect(sound.line?.speaker).toBe('Carmen')
  expect(carmen.x).toBeGreaterThan(0)
  expect(mission.retryCheckpoint()).toBe(true)
  expect(sound.speaking).toBe(false)
  expect(sound.mouthShape).toBe('X')
  mission.show(false, .4)
  expect(carmen.length()).toBeCloseTo(0)
})

it('calls the sprint as Kim signs, even while earlier dialogue is still playing', () => {
  const { mission, sign } = pilot()
  const sound = new Sound()
  mission['crew'].sound = sound
  mission.start(progress)
  sound.update(.02, mission.job)
  expect(sound.line?.speaker).toBe('Carmen')
  sign()
  sound.update(.02, mission.job)
  expect(sound.line?.audio).toBe(voiceId('Kim', 'Signed! Beat that robot back to Carmen!'))
})

it('lets Miles sprint around the closed line on the lawn and still catch Carmen', () => {
  const { mission, runner, sign, step, until, controls, sprint } = pilot()
  sign()
  until(() => !!mission.objective?.cue?.warning)
  const before = mission.objective!.seconds! + mission.clock
  controls.forward = 1
  controls.sprint = true
  for (const goal of [parkPoint(21, -5.3), parkPoint(24, -5.3)]) {
    for (let i = 0; i < 60 && distance(runner.position, goal) > 0.4; i++) {
      controls.lookX = bearing(runner.position, goal) - runner.yawView
      step()
    }
    expect(distance(runner.position, goal)).toBeLessThan(0.4)
  }
  expect(mission.objective?.cue?.text).toContain('CLEAR  /  CATCH')
  expect(mission.objective!.seconds! + mission.clock).toBeCloseTo(before)
  controls.lookX = bearing(runner.position, mission.objective!.destination!) - runner.yawView
  step()
  controls.lookX = 0
  sprint()
  expect(mission.status).toBe('done')
})

it('preloads voiced directions, invoice and failure with two alternate performances each', async () => {
  const { mission, sound } = pilot()
  await mission.preload()
  const lines = sound.loadMissionDialogue.mock.calls[0][0]
  expect(lines).toHaveLength(5)
  for (const { audio } of lines) {
    for (const suffix of ['', '-2', '-3']) expect(mouthTracks[audio + suffix]).toBeTruthy()
  }
})
