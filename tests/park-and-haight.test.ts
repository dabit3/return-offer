import { readFile } from 'node:fs/promises'
import { Group, Mesh } from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { neighborhoods } from '../src/locations'
import { buildHaightSwag, buildTeaGarden, haightSwag, haightSwagEncounter, mindfulnessFounder, teaGarden, teaGardenEncounter } from '../src/park-and-haight'
import { teaGardenMix } from '../src/sound'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    model = new Group()
    place() {}
    pose() {}
    animate() {}
  },
}))
vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  label: () => new Mesh(),
}))

let city: City
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  try {
    city = await City.load()
  } finally {
    vi.unstubAllGlobals()
  }
}, 15000)

describe('Golden Gate Park and Haight-Ashbury', () => {
  it.each([
    ['tea-garden-bison', teaGardenEncounter, 'Golden Gate Park', 'Grass-Fed Founder', 'Grass-Fed Compute'],
    ['haight-swag', haightSwagEncounter, 'Haight-Ashbury', 'Swag Curator', 'Faded YC W14 Hoodie'],
    ['tea-garden-mindfulness', mindfulnessFounder, 'Golden Gate Park', 'Enterprise Mindfulness SaaS Founder', 'Slack bot'],
  ] as const)('cycles three distinct lines with successive interactions at %s', (id, factory, area, speaker, first) => {
    const stop = factory()
    expect(stop.place).toMatchObject({ id, type: 'place', area })
    expect(stop.near(stop.place)).toBeDefined()
    const far = { x: stop.place.x + 20, z: stop.place.z }
    const lines = Array.from({ length: 3 }, () => {
      expect(stop.near(far)).toBeUndefined()
      expect(stop.interact(far)).toEqual([])
      const result = stop.interact(stop.place)
      expect(result).toEqual([expect.objectContaining({ speaker })])
      return result[0]
    })
    expect(lines[0].text).toContain(first)
    expect(new Set(lines.map(line => line.text)).size).toBe(3)
    expect(stop.interact(stop.place)).not.toEqual([lines[2]])
    expect(factory().interact(stop.place)).toEqual([lines[0]])
  })

  it('keeps the park approach and footbridge walkable, and the paddock fenced', () => {
    const stop = teaGardenEncounter()
    const collision = new Collision(city)
    buildTeaGarden(new Group(), {} as Assets, city, collision, stop)
    expect(collision.blocked(stop.place)).toBe(false)
    for (const street of city.streets.values()) {
      for (const [x, z] of [[-8.4, -8.8], [-8.4, 6.8], [9.5, 6.8], [9.5, -8.8], [0, 0]]) {
        expect(street.closest(stop.at([x, 0, z])).distance, street.name).toBeGreaterThan(street.halfWidth + street.sidewalk)
      }
    }
    const bridge = stop.at([-4.4, 0, -0.2])
    expect(city.ground(bridge) - city.terrainHeight(bridge.x, bridge.z)).toBeCloseTo(0.72)
    expect(collision.blocked(bridge)).toBe(false)
    const step = 4.32 / 60
    const frames = Math.ceil(5.2 / step)
    for (const direction of [-1, 1]) {
      const start = stop.at([-4.4, 0, -0.2 - direction * 2.6])
      let point = start
      for (let frame = 0; frame < frames; frame++)
        point = collision.move(point, 0, direction * step, false, city.ground(point))
      expect.soft(point.z, `walking across the bridge toward z ${direction}`).toBeCloseTo(start.z + direction * step * frames)
    }
    expect(collision.blocked(stop.at([-3.5, 0, -0.2]))).toBe(true)
    expect(collision.blocked(stop.at([5.75, 0, -1.7]))).toBe(true)
    expect(neighborhoods(city).find(place => place.id === 'ggp')).toBeDefined()
    expect(teaGardenMix(teaGarden, teaGarden, false)).toBe(1)
    expect(teaGardenMix(teaGarden, teaGarden, true)).toBe(0)
    expect(teaGardenMix(haightSwag, teaGarden, false)).toBe(0)
    expect(teaGardenMix(teaGarden, undefined, false)).toBe(0)
  })

  it('keeps both founder approaches open and centers the mindfulness prompt on its founder', () => {
    const grass = teaGardenEncounter()
    const mindfulness = mindfulnessFounder()
    const collision = new Collision(city)
    buildTeaGarden(new Group(), {} as Assets, city, collision, grass)
    mindfulness.obstacle(collision)
    expect(mindfulness.near(grass.place)).toBeUndefined()
    expect(mindfulness.near(mindfulness.spot)?.title).toBe('Enterprise Mindfulness SaaS Founder')
    expect(mindfulness.near({ ...mindfulness.spot, z: mindfulness.spot.z - 3.1 })).toBeUndefined()
    expect(collision.blocked(grass.place)).toBe(false)
    expect(collision.blocked(mindfulness.place)).toBe(false)
    expect(collision.blocked(mindfulness.spot)).toBe(true)
    expect(collision.blocked(grass.at([-1.93, 0, 3.05]))).toBe(true)
  })

  it('places the swag rack behind the curb with a clear sidewalk approach', () => {
    const stop = haightSwagEncounter()
    const collision = new Collision(city)
    buildHaightSwag(new Group(), {} as Assets, city, collision, stop)
    const road = city.streets.get('6618000')!
    expect(road.closest(haightSwag).distance).toBeGreaterThan(road.halfWidth)
    expect(road.closest(stop.place).distance).toBeLessThan(road.halfWidth + road.sidewalk)
    expect(road.closest(stop.place).distance).toBeGreaterThan(road.halfWidth + 0.4)
    expect(collision.blocked(stop.place)).toBe(false)
    expect(collision.blocked(neighborhoods(city).find(place => place.id === 'haight')!)).toBe(false)
  })
})
