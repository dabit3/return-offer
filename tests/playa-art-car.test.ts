import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { coffeePickup } from '../src/coffee-run'
import { distance } from '../src/math'
import { buildPlayaArtCar, PlayaArtCar, playaArtCar } from '../src/playa-art-car'
import { playaThumpMix } from '../src/sound'
import { satireSites } from '../src/tech-satire'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    place() {}
    pose() {}
    animate() {}
  },
  contact: () => new Mesh(),
}))
vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  label: () => new Mesh(undefined, new MeshStandardMaterial()),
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

describe('Embarcadero playa art car', () => {
  it('leaves the Ferry promenade spawn, nearby routes, market and satire sites clear', () => {
    const encounter = new PlayaArtCar()
    const collision = new Collision(city)
    const update = buildPlayaArtCar(new Group(), {} as Assets, city, collision, encounter)
    update(0, encounter.place)
    expect(encounter.place).toMatchObject({ id: 'playa-art-car', type: 'place', area: 'Embarcadero' })
    expect(collision.blocked(encounter.place)).toBe(false)
    expect(collision.blocked(playaArtCar)).toBe(true)
    expect(city.ground(playaArtCar)).toBeGreaterThan(2)
    const ferry = city.sites.find(site => site.name === 'Ferry Building')!
    expect(distance(ferry, playaArtCar)).toBeLessThan(115)
    expect(collision.building(playaArtCar, 4)).toBeUndefined()
    for (const street of city.streets.values()) {
      if (street.grade === 7) continue
      expect(street.closest(playaArtCar).distance, street.name).toBeGreaterThan(street.halfWidth + 4)
    }
    const market = city.sites.find(site => site.name === 'Farmers Market')!
    for (const [, x, , z, width, , depth] of market.models) {
      expect(distance({ x, z }, playaArtCar)).toBeGreaterThan(4 + Math.hypot(width, depth) / 2)
    }
    for (const point of [...satireSites, coffeePickup]) {
      expect(distance(point, encounter.place)).toBeGreaterThan(10)
      expect(encounter.near(point)).toBeUndefined()
    }
  })

  it('cycles three exchanges without consuming a turn when out of range', () => {
    const encounter = new PlayaArtCar()
    expect(encounter.near(encounter.place)?.prompt).toBe('Hear the playa pitch')
    expect(encounter.interact(coffeePickup)).toEqual([])
    const first = encounter.interact(encounter.place)
    expect(first[0]).toMatchObject({ speaker: 'Onewheel Founder', text: expect.stringContaining('Decompression-as-a-Service') })
    expect(first[1].text).toContain('Onewheel')
    const rest = [encounter.interact(encounter.place)[0], encounter.interact(encounter.place)[0]]
    expect(rest.map(line => line.text)).toEqual(expect.arrayContaining([
      expect.stringContaining('dust'), expect.stringContaining('SAFE note'),
    ]))
    expect(encounter.interact(encounter.place)[0]).not.toEqual(rest[1])
  })

  it('attenuates the low synth by distance and when indoors, with silence outside the radius', () => {
    const sample = (dx: number, indoors = false) => playaThumpMix(
      { x: playaArtCar.x + dx, z: playaArtCar.z }, playaArtCar, indoors,
    )
    expect(sample(0)).toBeCloseTo(0.14)
    expect(sample(3)).toBe(sample(0))
    expect(sample(15)).toBeGreaterThan(sample(26))
    expect(sample(26)).toBeGreaterThan(0)
    expect(sample(0, true)).toBeLessThan(sample(0))
    expect(sample(30)).toBe(0)
    expect(sample(200)).toBe(0)
  })
})
