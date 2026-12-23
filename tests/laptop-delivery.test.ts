import { readFile } from 'node:fs/promises'
import { Group, Scene } from 'three'
import { expect, it, vi } from 'vitest'
import { assets } from '../server/replay/headless'
import { City } from '../src/city'
import type { Collision } from '../src/collision'
import { distance } from '../src/math'
import { Opening } from '../src/opening'
import type { Runner } from '../src/runner'
import type { Sound } from '../src/sound'

vi.mock('../src/world', () => ({ World: vi.fn() }))
vi.mock('../src/scenery', async original => ({
  ...await original<typeof import('../src/scenery')>(), contactTexture: () => null,
}))
vi.mock('../src/actors', async original => ({
  ...await original<typeof import('../src/actors')>(),
  Actor: class {
    root = new Group()
    place = vi.fn()
    pose = vi.fn()
  },
}))

it('counts down the walk to Priya without jumping where the route leaves Marine Drive', async () => {
  const city = await City.load(async path => new Response(await readFile('public/' + path)))
  const position = { x: 0, y: 0, z: 0 }
  const runner = { position, travel: vi.fn(), carry: vi.fn(), pose: vi.fn() } as unknown as Runner
  const opening = new Opening(new Scene(), city, assets as never, runner, { clear: vi.fn(), score: vi.fn() } as unknown as Sound,
    { objects: new Set() } as unknown as Collision)
  opening.stage = 'return'
  const { road } = opening
  const plaza = city.streets.get('hut-approach')!
  const entrance = city.streets.get('park-store')!
  const steps = (length: number) => Array.from({ length: Math.floor(length) + 1 }, (_, i) => i)
  const walk = [
    ...steps(130).map(s => road.sample(130 - s)),
    ...steps(plaza.length).map(s => plaza.sample(s)),
    ...steps(entrance.length).map(s => entrance.sample(s)),
  ]
  const shown = walk.map(({ x, z }) => {
    Object.assign(position, { x, z })
    const { destination, remaining } = opening.objective
    // Without a walking distance, the HUD shows the distance to the next marker.
    return remaining ?? distance(position, destination!)
  })
  for (let i = 1; i < shown.length; i++) {
    const change = shown[i] - shown[i - 1]
    expect(change, `${shown[i - 1]} m to ${shown[i]} m`).toBeLessThan(.5)
    expect(change, `${shown[i - 1]} m to ${shown[i]} m`).toBeGreaterThan(-5)
  }
  expect(shown.at(-1)).toBeLessThan(1)
})
