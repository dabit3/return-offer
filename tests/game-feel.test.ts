import { PerspectiveCamera, Scene } from 'three'
import { expect, it, vi } from 'vitest'
import { assets, Actor as StubActor, Vehicle } from '../server/replay/headless'
import type { Assets } from '../src/assets'
import type { City } from '../src/city'
import { Collision } from '../src/collision'
import type { Controls } from '../src/controls'
import { Driving } from '../src/driving'
import { Sparks } from '../src/driving-effects'
import type { Footprints } from '../src/footprints'
import type { Runner as RunnerType } from '../src/runner'
import type { Sound } from '../src/sound'
import { cornering, steeringLock, throttle } from '../src/vehicle-motion'

vi.mock('../src/cockpit', () => ({ Cockpit: class {} }))
vi.mock('../src/motorist', () => ({ Motorist: class {} }))
vi.mock('../src/reach', () => ({ supportLaptop: () => vi.fn() }))

const city = {
  ground: () => 2, waterLevel: () => 0, blocks: new Map(), nearby: () => [], closestStreet: () => undefined,
} as unknown as City
const paved = {
  distance: 0, s: 50,
  street: { halfWidth: 8, oneWay: true, sample: () => ({ x: 900, z: 900, yaw: 0 }) },
}
const sound = { play: vi.fn(), loop: vi.fn(), step: vi.fn(), brighten: vi.fn() } as unknown as Sound

function input() {
  const state = {
    forward: 0, side: 0, turn: 0, lookX: 0, lookY: 0, zoom: 0, sprint: false, driving: false,
    get steering() { return state.side },
    keys: new Set<string>(),
    pressed: (...codes: string[]) => codes.some(code => state.keys.has(code)),
    down: (...codes: string[]) => codes.some(code => state.keys.has(code)),
  }
  return state
}

async function walker() {
  vi.resetModules()
  vi.doMock('../src/actors', () => ({ Actor: StubActor, laptop: () => new StubActor().root }))
  const { Runner } = await import('../src/runner')
  vi.doUnmock('../src/actors')
  const runner = new Runner(assets, city, new Collision(city), sound, {} as Footprints)
  runner.travel({ x: 0, z: 0 }, 0)
  const controls = input()
  const step = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      const c = controls as unknown as Controls
      runner.look(1 / 60, c)
      runner.move(1 / 60, c)
      controls.keys.clear()
    }
  }
  return { runner, controls, step }
}

function driver() {
  const collision = new Collision(city)
  const runner = {
    root: { visible: true }, position: { copy: vi.fn() }, look: vi.fn(), travel: vi.fn(),
    firstPerson: false, yaw: 0, yawView: 0, pitch: 0, lastLook: 2,
  } as unknown as RunnerType
  const street = { ...city, closestStreet: () => paved } as unknown as City
  const driving = new Driving(new Scene(), assets as Assets, street, collision, runner, sound)
  const car = new Vehicle(assets, 'coupe')
  car.place(city, { x: 0, z: 0 }, 0)
  driving.enter(car)
  const controls = input()
  const step = () => driving.update(1 / 60, controls as unknown as Controls)
  return { driving, car, controls, collision, runner, step }
}

it('keeps full steering lock near the grip limit so fast turns build instead of snapping', () => {
  const base = 2.76
  expect(steeringLock(5, base, .62)).toBeCloseTo(.62 / (1 + 5 ** 1.45 * .036))
  for (const speed of [20, 30, 40]) {
    const requested = speed / base * Math.tan(steeringLock(speed, base, .62))
    expect(requested * speed).toBeCloseTo(13.8 * 1.1, 3)
    expect(cornering(speed, base, steeringLock(-speed, base, .62) / 2, 0, true).yawRate).toBeCloseTo(requested / 2, 2)
  }
})

it('turns the handbrake into a slide while keeping straight braking at full strength', () => {
  const grip = cornering(14, 2.76, .2, 0, true), slide = cornering(14, 2.76, .2, 0, true, 1)
  expect(slide.yawRate).toBeGreaterThan(grip.yawRate * 1.4)
  expect(slide.grip).toBeLessThan(grip.grip * .5)
  const stats = { acceleration: 9.8, limit: 46, steering: .62 }
  expect(throttle(18, 1, true, true, 0, stats, .5)).toBe(9)
  expect(throttle(18, 1, true, true, 0, stats, .5, 1)).toBe(13.5)
})

it.each([-1, 1])('swings the car round on Space with the wheel turned %i', side => {
  const { driving, car, controls, step } = driver()
  car.speed = 18
  controls.keys.add('Space')
  for (let i = 0; i < 30; i++) step()
  expect(Math.abs(car.yaw)).toBeLessThan(.01)
  const straight = car.speed
  car.speed = 18
  controls.side = side
  let slip = 0
  for (let i = 0; i < 45; i++) { step(); slip = Math.max(slip, driving.slip) }
  expect(car.yaw * side).toBeGreaterThan(.7)
  expect(slip).toBeGreaterThan(.2)
  expect(car.speed).toBeGreaterThan(0)
  expect(straight).toBeLessThan(10)
})

it('brakes at full strength again as soon as the wheel straightens out of a slide', () => {
  const { car, controls, step } = driver()
  controls.keys.add('Space')
  controls.side = 1
  car.speed = 24
  for (let i = 0; i < 20; i++) step()
  controls.side = 0
  const before = car.speed
  for (let i = 0; i < 12; i++) step()
  expect(before - car.speed).toBeCloseTo(18 * 12 / 60, 1)
})

it('shoves traffic, but stops dead against a mission vehicle, and reports one impact per hit', () => {
  for (const loose of [true, false]) {
    const { driving, car, controls, collision, step } = driver()
    const other = new Vehicle(assets, 'sedan')
    other.place(city, { x: 0, z: -8 }, 0)
    other.loose = loose
    collision.objects.add(other)
    car.speed = 16
    controls.forward = 1
    let hits = 0
    for (let i = 0; i < 20; i++) { step(); if (driving.impact) hits++ }
    expect(hits).toBeGreaterThan(0)
    expect(hits).toBeLessThan(3)
    expect(Math.hypot(other.push.x, other.push.z) > 1).toBe(loose)
    expect(other.stunned > 0).toBe(loose)
    other.settle(1 / 60)
    expect(other.body.rotation.x).not.toBe(0)
    for (let i = 0; i < 300; i++) other.settle(1 / 60)
    expect(other.body.rotation.x).toBe(0)
  }
})

it('rests against an obstacle instead of chattering back and forth', () => {
  const { car, controls, collision, step } = driver()
  collision.objects.add({ x: 0, z: -8, yaw: 0, radius: 4, halfLength: 4, height: 3 })
  controls.forward = 1
  for (let i = 0; i < 180; i++) step()
  for (let i = 0; i < 30; i++) { step(); expect(car.speed).toBeGreaterThanOrEqual(0) }
})

it('swings the camera toward a diagonal run without bending its path', async () => {
  const { runner, controls, step } = await walker()
  const cam = new PerspectiveCamera(55, 16 / 9)
  const yaw = () => { runner.camera(cam, 1 / 60); return -cam.rotation.y }
  controls.side = 1
  step(1)
  expect(yaw()).toBeCloseTo(0)
  for (const side of [1, -1]) {
    runner.travel({ x: 0, z: 0 }, 0)
    controls.side = side
    controls.forward = 1
    step(2)
    const heading = runner.yaw
    expect(yaw() * side).toBeGreaterThan(.3)
    step(2)
    expect(runner.yaw).toBeCloseTo(heading, 2)
    expect(runner.yawView).toBe(0)
  }
  controls.lookX = .01
  step(1 / 60)
  controls.lookX = 0
  step(.8)
  expect(Math.abs(yaw())).toBeLessThan(.1)
  step(2)
  expect(Math.abs(yaw())).toBeGreaterThan(.3)
  controls.keys.add('KeyC')
  step(1 / 60)
  controls.keys.clear()
  expect(yaw()).toBeCloseTo(runner.yawView)
})

it('jumps on landing when Space came just before, and drops a press made too early', async () => {
  const { runner, controls, step } = await walker()
  const land = (early: number) => {
    controls.keys.add('Space')
    step(1 / 60)
    expect(runner.lift).toBeGreaterThan(0)
    step(.73 - early)
    expect(runner.lift).toBeGreaterThan(0)
    controls.keys.add('Space')
    step(early + .05)
    const again = runner.lift > 0
    step(1)
    expect(runner.lift).toBe(0)
    return again
  }
  expect(land(.09)).toBe(true)
  expect(land(.3)).toBe(false)
})

it('bursts sparks from a hit and reuses a fixed pool', () => {
  const sparks = new Sparks()
  sparks.emit({ x: 0, y: 1, z: 0, strength: 1, scrape: false }, 5, 0)
  expect(sparks.activeCount).toBe(40)
  for (let i = 0; i < 6; i++) sparks.emit({ x: 0, y: 1, z: 0, strength: 1, scrape: false }, 5, 0)
  expect(sparks.activeCount).toBe(Sparks.capacity)
  for (let i = 0; i < 60; i++) sparks.update(1 / 60)
  expect(sparks.activeCount).toBe(0)
  expect(sparks.mesh.visible).toBe(false)
})

const beside = (runner: RunnerType, cam: PerspectiveCamera) =>
  Math.hypot(cam.position.x - runner.position.x, cam.position.y - runner.position.y - 1.6, cam.position.z - runner.position.z)

it.each([16 / 9, 390 / 844])('keeps Miles in view with his back against a cabinet or a wall, at aspect %f', async aspect => {
  const { runner, controls, step } = await walker()
  const cam = new PerspectiveCamera(51.5, aspect)
  for (const halfWidth of [.66, 12]) {
    const block = { x: 0, z: .75, yaw: 0, radius: halfWidth, halfLength: .3, height: 6 }
    runner.collision.objects.add(block)
    runner.travel({ x: 0, z: 0 }, 0)
    expect(runner.camera(cam, 1 / 60)).toBe(false)
    expect(beside(runner, cam)).toBeGreaterThan(1.2)
    // Walking away brings the camera back over the shoulder.
    controls.forward = 1
    for (let i = 0; i < 240; i++) {
      step(1 / 60)
      expect(runner.camera(cam, 1 / 60)).toBe(false)
    }
    controls.forward = 0
    expect(cam.position.z).toBeGreaterThan(runner.position.z + 2)
    expect(cam.position.x).toBeGreaterThan(runner.position.x)
    runner.collision.objects.delete(block)
  }
})

it('looks through his eyes when there is no room for a camera at all', async () => {
  const { runner } = await walker()
  const cam = new PerspectiveCamera(51.5, 16 / 9)
  runner.collision.objects.add({ x: 0, z: 0, yaw: 0, radius: 3, halfLength: 3, height: 9 })
  runner.travel({ x: 0, z: 0 }, 0)
  expect(runner.camera(cam, 1 / 60)).toBe(true)
  expect(beside(runner, cam)).toBeLessThan(.3)
})

it.each([-1, 1])('never gets out through a railing beside the car (side %i)', side => {
  const { driving, car, collision, runner } = driver()
  const rail = { x: side * (car.radius + .12), z: 0, yaw: 0, radius: .05, halfLength: 20, height: 1 }
  collision.objects.add(rail)
  driving.disembark(car)
  const [out] = vi.mocked(runner.travel).mock.lastCall!
  expect(Math.sign(out.x)).toBe(-side)
  // With the other side shut in too, he gets out at the back.
  collision.objects.add({ ...rail, x: -rail.x })
  driving.enter(car)
  driving.disembark(car)
  const [back] = vi.mocked(runner.travel).mock.lastCall!
  expect(Math.abs(back.x)).toBeLessThan(.1)
  expect(back.z).toBeGreaterThan(car.halfLength)
})
