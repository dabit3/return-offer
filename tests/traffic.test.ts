import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import { City } from '../src/city'
import { Collision, overlaps } from '../src/collision'
import { Directions } from '../src/directions'
import { approach } from '../src/math'
import { Traffic } from '../src/traffic'
import { lidarDistance, pathGap, robotaxiYieldSpeed, updateLidarYield } from '../src/vehicle-motion'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))

const turning = [
  { x: 0, z: 0, yaw: 0, ahead: 0 },
  { x: 0, z: -3, yaw: 0.45, ahead: 3 },
  { x: 2, z: -5, yaw: 1.1, ahead: 6 },
  { x: 5, z: -5.5, yaw: Math.PI / 2, ahead: 9 },
]
const car = { radius: 0.9, halfLength: 2.2 }

it('sees a player car cutting into the turn rather than braking for an off-path vehicle', () => {
  const vehicle = { x: 5.5, z: -9, yaw: 0, ...car }
  expect(pathGap(turning, car, vehicle)).toBe(Infinity)
  expect(pathGap(turning, car, { ...vehicle, z: -6 })).toBe(9)
})

it('looks around the turn for a crosswalk user outside the initial heading', () => {
  expect(pathGap(turning, car, { x: 3.8, z: -5.6, yaw: 0, radius: 0.55, halfLength: 0.55 })).toBe(6)
})

it('gives pedestrians and lead cars an exaggerated cushion without braking for objects behind', () => {
  const taxi = { x: 0, z: 0, yaw: 0 }
  const pedestrian = lidarDistance(taxi, { x: 2.1, z: -9.8 }, 2.8)
  const lead = lidarDistance(taxi, { x: 0, z: -12 }, 2.3)
  expect(robotaxiYieldSpeed(pedestrian, 2.32, 12)).toBe(0)
  expect(robotaxiYieldSpeed(lead, 4.64, 12)).toBe(0)
  expect(robotaxiYieldSpeed(lidarDistance(taxi, { x: 0, z: 4 }, 2.8), 2.32, 12)).toBe(12)
  expect(robotaxiYieldSpeed(lidarDistance(taxi, { x: 3, z: -9 }, 2.8), 2.32, 12)).toBe(12)
})

it('lets a cruising robotaxi finish braking and enter the honk window before resuming', () => {
  const cruise = 13.9
  const dt = 1 / 60
  const scan = { hold: 0, seen: false, yielding: false }
  let gap = 23.5
  let speed = cruise
  let stoppedWhileYielding = false
  for (let i = 0; i < 240; i++) {
    const early = robotaxiYieldSpeed(gap, 2.32, cruise)
    const safe = updateLidarYield(scan, early, cruise, speed, dt)
    speed = approach(speed, safe, (safe < speed ? 10.8 : 2.6) * dt)
    gap -= speed * dt
    if (!scan.yielding) break
    stoppedWhileYielding ||= speed < 1 && scan.hold < 1.45
  }
  expect(stoppedWhileYielding).toBe(true)
  expect(speed).toBeLessThan(0.1)
  expect(scan.yielding).toBe(false)
})

it('releases an active yield immediately when the way ahead clears', () => {
  const scan = { hold: 0, seen: false, yielding: false }
  updateLidarYield(scan, 3, 12, 10, 1 / 60)
  expect(scan.yielding).toBe(true)
  expect(updateLidarYield(scan, 12, 12, 10, 1 / 60)).toBe(12)
  expect(scan.yielding).toBe(false)
})

it('clears the longest-stalled car near the player, waiting longer for one on screen', () => {
  const stall = (z: number, wait: number) => ({ car: { x: 0, z, root: { visible: true } }, wait })
  const jam = (...moving: ReturnType<typeof stall>[]) => {
    const traffic = Object.assign(Object.create(Traffic.prototype), {
      moving, traversing: new Map(), collision: { objects: new Set() }, relief: 0,
    })
    traffic.clearJam({ x: 0, z: 0 }, 0)
    return moving.map(d => d.car.root.visible)
  }
  expect(jam(stall(-10, 19), stall(10, 19))).toEqual([true, true])
  expect(jam(stall(-10, 25), stall(10, 22))).toEqual([true, false])
  expect(jam(stall(-10, 40), stall(10, 22))).toEqual([false, true])
})

it('detects a turning car swinging its side into another car', () => {
  const player = { x: 0, z: 0, yaw: 0, ...car }
  expect(overlaps(player, { x: 1.5, z: 1.8, yaw: Math.PI / 2, ...car })).toBe(true)
  expect(overlaps(player, { x: 2.2, z: 0, yaw: 0, ...car })).toBe(false)
})

it('turns traffic around at the Fort Point dead end instead of blocking the road', async () => {
  const city = await City.load(async path => new Response(await readFile(`public/${path}`)))
  const street = city.streets.get('19507000')!
  const car = {
    kind: 'sedan', radius: .9, halfLength: 2.2, speed: 6, root: { visible: true }, brake() {}, roll() {},
    place(_: City, p: { x: number, z: number }, yaw: number) { Object.assign(this, { x: p.x, z: p.z, yaw }) },
  }
  const start = street.sample(street.length - 60)
  car.place(city, start, start.yaw)
  const driver = { car, street, sign: 1, s: street.length - 60, cruise: 10, wait: 0, passed: false, cleared: false }
  const traffic = Object.assign(Object.create(Traffic.prototype), {
    city, collision: new Collision(city), directions: new Directions(city), crossing: [], traversing: new Map(), seed: () => .5,
  })
  let longest = 0
  for (let i = 0; i < 60 * 30; i++) {
    traffic.drive(driver, undefined, 1 / 60, i / 60, false)
    longest = Math.max(longest, driver.wait)
  }
  expect(driver).toMatchObject({ street, sign: -1 })
  expect(driver.s).toBeLessThan(street.length - 60)
  expect(longest).toBeLessThan(1)
})

it('keeps fewer moving cars around the player during rides', () => {
  const count = (light: boolean) => {
    const moving = Array.from({ length: 21 }, (_, i) => ({ car: { root: { visible: i < 8 } } }))
    const traffic = Object.assign(Object.create(Traffic.prototype), {
      moving, light, park() {}, pickRoad: () => ({ id: 'open' }),
      spawn(driver: typeof moving[number]) { driver.car.root.visible = true },
    })
    traffic.populate({ x: 0, z: 0 }, false, false)
    return moving.filter(d => d.car.root.visible).length
  }
  expect([count(false), count(true)]).toEqual([21, 12])
})
