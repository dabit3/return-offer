import { Group } from 'three'
import { expect, it, vi } from 'vitest'
import { Street, roadPose } from '../src/city'
import { StreetRiders } from '../src/street-riders'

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
