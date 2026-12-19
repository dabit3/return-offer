import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { buildCastroTheatre, CastroPremiere, castroTheatre } from '../src/castro-theatre'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { bearing, distance, offset } from '../src/math'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    model = new Group()
    constructor() {
      const neck = new Group()
      neck.name = 'neck'
      this.model.add(neck)
    }
    place() {}
  },
}))
vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  label: () => new Mesh(undefined, new MeshStandardMaterial()),
}))

it('keeps the red carpet walkable up to the closed theatre doors', async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  let city: City
  try {
    city = await City.load()
  } finally {
    vi.unstubAllGlobals()
  }
  const premiere = new CastroPremiere()
  const collision = new Collision(city)
  const yaw = -1.48
  const carpet = offset(castroTheatre, yaw, 2.2, 2.46)
  const door = offset(castroTheatre, yaw, 0.44, 2.46)
  expect(collision.building(door, 0.32)).toBeUndefined()
  buildCastroTheatre(new Group(), {} as Assets, city, collision, premiere)
  expect(collision.blocked(premiere.place)).toBe(false)
  expect(collision.blocked(carpet)).toBe(false)
  expect(collision.blocked(door)).toBe(true)

  const step = offset({ x: 0, z: 0 }, bearing(carpet, door), 0.05)
  let position = carpet
  for (let i = 0; i < 55; i++) position = collision.move(position, step.x, step.z, false)
  expect(distance(position, door)).toBeGreaterThan(0.25)
  expect(distance(position, door)).toBeLessThan(0.5)
}, 15000)
