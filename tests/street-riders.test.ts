import { Frustum, Group, Matrix4, PerspectiveCamera, Sphere, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import type { Vehicle } from '../src/actors'
import { Street, roadPose, type City } from '../src/city'
import { Collision, touches } from '../src/collision'
import { StreetBanter } from '../src/street-banter'
import { StreetRiders } from '../src/street-riders'
import { curbside, lane } from '../src/vehicle-motion'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

it('recycles a rider that reaches a crosswalk without moving its reaction to the respawn', async () => {
  const { Game } = await import('../src/game')
  const road = new Street(['test', 'Test St', '', 0, 70, 12, 0, 0, 0, 0, -400])
  const s = road.crosswalk(1) - 2
  const root = new Group()
  const at = roadPose(road, s, 4.35)
  root.position.set(at.x, 0, at.z)
  const player = roadPose(road, s, 8)
  const rider = { road, s, root, shadow: new Group(), kind: 'scooter', sign: 1, speed: 0, cruise: 5, elapsed: 0, nextCheck: 0, flinch: 0, animate() {} }
  const riders: StreetRiders = Object.assign(Object.create(StreetRiders.prototype), {
    riders: [rider], streets: [road], last: player, nextSpawn: 0.85,
    city: { ground: () => 1, nearTracks: () => false }, collision: { blocked: () => false },
  })
  const streetBanter = new StreetBanter()
  const car = { ...roadPose(road, s - 4, 2.5), speed: 10, radius: 0.95, halfLength: 2.2 }
  const game: InstanceType<typeof Game> = Object.assign(Object.create(Game.prototype), {
    time: 5, streetBanter, streetRiders: riders, runner: { yawView: car.yaw }, driving: {
      active: { ...car, root: { position: new Vector3(car.x, 0, car.z) } },
    },
    pedestrians: { nearbySpeaker: () => undefined }, traffic: { nearbyDriver: () => undefined },
    sound: { play: vi.fn() },
  })
  game['updateStreetBanter'](false)
  expect(streetBanter.line?.kind).toBe('scooter')
  const anchor = { ...streetBanter.line!.at }

  riders.update(player, player.yaw, 1 / 30)

  expect(root.visible).toBe(false)
  riders.update(player, player.yaw, 1)
  expect(root.visible).toBe(true)
  expect(Math.abs(rider.s - s)).toBeGreaterThan(35)
  streetBanter.update(6, false)
  expect(streetBanter.line?.at).toMatchObject(anchor)
})

it('tips the bike and rider together, then rolls back into the lane after the car leaves', () => {
  const road = new Street(['test', 'Test St', '', 0, 70, 12, 0, 0, 0, 0, -400])
  const s = 36, side = curbside(road.halfWidth, 1)
  const player = roadPose(road, s - 2.6, side)
  const root = new Group()
  root.position.set(side, 1, -s)
  const rider = { root, shadow: new Group(), kind: 'cyclist', road, s, sign: 1, speed: 6, cruise: 6,
    elapsed: 0, nextCheck: 0, blocked: false, blockedFor: 0, flinch: 0, animate() {} }
  const riders: StreetRiders = Object.assign(Object.create(StreetRiders.prototype), {
    riders: [rider], streets: [road], last: player, nextSpawn: 0.85,
    city: { ground: () => 1 }, collision: { blocked: () => false },
  })
  const car = { ...player, speed: 20, radius: 1, halfLength: 2.2, root: new Group() } as Vehicle
  car.root.position.y = 1
  riders.update(player, player.yaw, 1 / 30, car)
  const after = roadPose(road, s + 20)
  for (let i = 0; i < 22; i++) riders.update(after, player.yaw, 1 / 30)
  expect(Math.abs(root.rotation.z)).toBeGreaterThan(1.4)
  expect(root.position.x).toBeGreaterThan(side + 1)
  expect(rider.shadow.visible).toBe(false)
  expect(rider.speed).toBe(0)
  for (let i = 0; i < 120; i++) riders.update(after, player.yaw, 1 / 30)
  expect(root.rotation.z).toBeCloseTo(0)
  expect(root.position.x).toBeCloseTo(side)
  expect(rider.shadow.visible).toBe(true)
  expect(rider.speed).toBeGreaterThan(4)
  expect(rider.s).toBeGreaterThan(s + 5)
})

it('leaves clearance for a van passing a rider on 18th Street', () => {
  const road = new Street(['873000', '18th St', 'Inner Mission', 5, 58, 37, 0, 12675, -958, 12334, -932])
  const s = road.length / 2
  const van = { ...roadPose(road, s, lane(road.halfWidth)), radius: 0.98, halfLength: 5.22 / 2 }
  const rider = roadPose(road, s, curbside(road.halfWidth, 1))

  expect(touches(rider, van, 0.38)).toBe(false)
})

it('recycles a rider blocked by a parked 18th Street van once offscreen', () => {
  const road = new Street(['873000', '18th St', 'Inner Mission', 5, 58, 37, 0, 12675, -958, 12334, -932])
  const s = 36
  const side = curbside(road.halfWidth, 1)
  const at = roadPose(road, s, side)
  const player = roadPose(road, s - 12, 9)
  const city = { ground: () => 1, waterLevel: () => 0, blocks: new Map() } as unknown as City
  const collision = new Collision(city)
  const van = { ...roadPose(road, s + 3.6, road.halfWidth - 0.98 - 0.13), radius: 0.98, halfLength: 5.22 / 2 }
  expect(touches(roadPose(road, s + 0.7, side), van, 0.38)).toBe(true)
  collision.objects.add(van)
  const root = new Group()
  root.position.set(at.x, 1, at.z)
  const rider = { road, s, root, sign: 1, speed: 0, cruise: 5, elapsed: 0, nextCheck: 0,
    blocked: false, blockedFor: 0, flinch: 0, animate() {} }
  const riders: StreetRiders = Object.assign(Object.create(StreetRiders.prototype), {
    riders: [rider], streets: [road], last: player, nextSpawn: 0.85, city, collision,
    frustum: new Frustum(), projection: new Matrix4(), bounds: new Sphere(new Vector3(), 1.5),
  })
  const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 100)
  camera.position.set(player.x, 2, player.z)
  camera.lookAt(root.position)
  for (let i = 0; i < 120; i++) {
    riders.update(player, player.yaw, 1 / 30)
    riders.recycleBlocked(camera)
  }
  expect(rider.s).toBeCloseTo(s)
  expect(root.visible).toBe(true)

  camera.rotateY(Math.PI)
  riders.recycleBlocked(camera)
  expect(root.visible).toBe(false)
})
