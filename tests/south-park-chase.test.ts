import * as T from 'three'
import { expect, it, vi } from 'vitest'
import { Angel } from '../src/angel'
import type { City } from '../src/city'
import { Collision } from '../src/collision'
import { Runner } from '../src/runner'
import { coffeeCartObstacle, parkPoint, parkYaw } from '../src/south-park'

it('can catch all First Check pages by holding forward', () => {
  const city = { blocks: new Map(), ground: () => 8, nearby: () => [], waterLevel: () => 0 } as unknown as City
  const collision = new Collision(city)
  collision.objects.add(coffeeCartObstacle)
  const controls = { forward: 1, side: 0, lookX: 0, lookY: 0, turn: 0, zoom: 0, down: () => false, pressed: () => false }
  const sound = { play: vi.fn(), say: vi.fn() }
  const runner = Object.assign(Object.create(Runner.prototype), {
    root: new T.Group(), city, collision, sound, velocity: new T.Vector2(), locomotion: vi.fn(),
    pitch: 0, zoom: 0, lift: 0, ascending: 0, speed: 0,
    yaw: parkYaw, place: (_city: City, p: { x: number, z: number }, yaw: number) => {
      runner.position.set(p.x, 8, p.z)
      runner.yawView = yaw
    },
  })
  const mission = Object.assign(Object.create(Angel.prototype), {
    clock: 0, elapsed: 0, phase: 'gust', caught: 0, status: 'running',
    attempt: { activeMs: 0, errors: 0 },
    crew: { runner, controls, city, sound }, pages: Array.from({ length: 3 }, () => new T.Object3D()),
    stand: { y: 8.87 }, lines: [], contact: { position: parkPoint(7.76, 4.84), pose: vi.fn(), yaw: 0 },
  })
  for (let i = 0; i < 26 * 30 && !['lost', 'return'].includes(mission.phase); i++) {
    mission.step(1 / 30, i / 30)
  }
  expect({ phase: mission.phase, caught: mission.caught }).toEqual({ phase: 'return', caught: 3 })
})
