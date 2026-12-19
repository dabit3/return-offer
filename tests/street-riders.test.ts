import { Frustum, Group, Matrix4, PerspectiveCamera, Sphere, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { Street, roadPose, type City } from '../src/city'
import { Collision, touches } from '../src/collision'
import { StreetRiders } from '../src/street-riders'
import { curbside, lane } from '../src/vehicle-motion'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))

it('recycles a rider that reaches a crosswalk while the player stays nearby', () => {
  const road = new Street(['test', 'Test St', '', 0, 70, 12, 0, 0, 0, 0, -400])
  const s = road.crosswalk(1) - 2
  const root = new Group()
  const at = roadPose(road, s, 4.35)
  root.position.set(at.x, 0, at.z)
  const player = roadPose(road, s, 8)
  const rider = { road, s, root, sign: 1, speed: 0, cruise: 5, elapsed: 0, nextCheck: 0, flinch: 0, animate() {} }
  const riders: StreetRiders = Object.assign(Object.create(StreetRiders.prototype), {
    riders: [rider], streets: [road], last: player, nextSpawn: 0.85,
    city: { ground: () => 1, nearTracks: () => false }, collision: { blocked: () => false },
  })

  riders.update(player, player.yaw, 1 / 30)

  expect(root.visible).toBe(false)
  riders.update(player, player.yaw, 1)
  expect(root.visible).toBe(true)
  expect(Math.abs(rider.s - s)).toBeGreaterThan(35)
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
