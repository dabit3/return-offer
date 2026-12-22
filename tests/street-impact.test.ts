import { Group } from 'three'
import { expect, it } from 'vitest'
import type { Vehicle } from '../src/actors'
import type { City } from '../src/city'
import { Collision } from '../src/collision'
import { streetImpact } from '../src/street-impact'

const city = { ground: () => 1, waterLevel: () => 0, blocks: new Map(), nearby: () => [] } as unknown as City

function vehicle(speed: number) {
  const root = new Group()
  root.position.y = 1
  return { x: 0, z: 0, speed, root, yaw: 0, radius: 1, halfLength: 2 } as Vehicle
}

it('requires contact with a moving car on the same level, including bicycle wheels', () => {
  const root = new Group()
  const car = vehicle(15)
  root.position.set(1.34, 1, -1)
  expect(streetImpact(car, root)).toBeUndefined()
  root.position.set(0, 1, -2.65)
  expect(streetImpact(car, root)).toBeUndefined()
  expect(streetImpact(car, root, 1.12, 6)).toBeDefined()
  expect(streetImpact(vehicle(4), root, 1.12, 6)).toBeUndefined()
  root.position.z = -2
  expect(streetImpact(vehicle(0), root)).toBeUndefined()
  expect(streetImpact(vehicle(-8), root)).toBeUndefined()
  car.root.position.y = 4
  expect(streetImpact(car, root)).toBeUndefined()
})

it('throws in the direction of travel, tips over, then rights itself on the ground', () => {
  const collision = new Collision(city)
  function sample(speed: number, fps: number) {
    const root = new Group()
    root.position.set(-0.3, 1, -2 * Math.sign(speed))
    const fall = streetImpact(vehicle(speed), root)!
    let lift = 0, tilt = 0
    for (let i = 0; i < 4 * fps; i++) {
      if (!fall(1 / fps, city, collision)) break
      lift = Math.max(lift, root.position.y - 1)
      tilt = Math.max(tilt, root.rotation.z)
    }
    expect(root.rotation.z).toBe(0)
    expect(root.position.y).toBe(1)
    expect(root.position.x).toBeLessThan(-0.3)
    return { lift, tilt, z: root.position.z }
  }
  const fast = sample(21, 60)
  const bump = sample(3, 60)
  expect(fast.tilt).toBeGreaterThan(1.4)
  expect(bump.tilt).toBeLessThan(0.65)
  expect(fast.lift).toBeGreaterThan(bump.lift)
  expect(fast.z).toBeLessThan(bump.z)
  expect(sample(21, 15).z).toBeCloseTo(fast.z, 2)
  expect(sample(-8, 60).z).toBeGreaterThan(2)
})

it('stops the slide at scenery even on a slow frame', () => {
  const collision = new Collision(city)
  const car = vehicle(30)
  collision.objects.add(car)
  collision.objects.add({ x: 0, z: -3.5, yaw: 0, radius: 6, halfLength: 0.1 })
  const root = new Group()
  root.position.set(0, 1, -2)
  const fall = streetImpact(car, root)!
  fall(0.25, city, collision)
  expect(root.position.z).toBeGreaterThan(-3.1)
  expect(root.position.z).toBeLessThan(-2.5)
})
