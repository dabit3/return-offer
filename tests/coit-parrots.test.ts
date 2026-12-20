import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { City } from '../src/city'
import { buildCoitParrots, CoitParrots, coitParrots } from '../src/coit-parrots'
import { Collision } from '../src/collision'
import { neighborhoods } from '../src/locations'
import { distance, offset } from '../src/math'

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

describe('Telegraph Hill parrot overlook', () => {
  it('adds a walk-up lookout and stairway clear of the tower, original atlas stop and roads', () => {
    const encounter = new CoitParrots()
    const collision = new Collision(city)
    const update = buildCoitParrots(new Group(), {} as Assets, city, collision, encounter)
    update(0.52, encounter.place)
    expect(encounter.place).toMatchObject({ id: 'coit-parrots', type: 'place', area: 'Telegraph Hill' })
    expect(collision.blocked(encounter.place)).toBe(false)
    expect(city.ground(coitParrots)).toBeGreaterThan(85)
    const tower = city.sites.find(site => site.name === 'Coit Tower')!
    expect(distance(tower, coitParrots)).toBeLessThan(34)
    expect(collision.building(coitParrots, 4)).toBeUndefined()
    const oldStop = neighborhoods(city).find(place => place.id === 'coit')!
    expect(encounter.near(oldStop)).toBeUndefined()
    expect(collision.blocked(oldStop)).toBe(false)
    for (const street of city.streets.values()) {
      if (street.grade === 7) continue
      expect(street.closest(coitParrots).distance, street.name).toBeGreaterThan(street.halfWidth + 5.5)
    }

    const stairBottom = offset(coitParrots, encounter.place.yaw!, -5.5, 0.36)
    const step = offset({ x: 0, z: 0 }, encounter.place.yaw!, 0.045)
    let position = stairBottom
    for (let i = 0; i < 113; i++) {
      position = collision.move(position, step.x, step.z, false)
    }
    expect(distance(position, coitParrots)).toBeLessThan(0.7)
    expect(city.ground(position) - city.ground(stairBottom)).toBeGreaterThan(0.8)
  })

  it('blocks sidesteps through either stone border but leaves the treads and lower approach open', () => {
    const encounter = new CoitParrots()
    const collision = new Collision(city)
    buildCoitParrots(new Group(), {} as Assets, city, collision, encounter)
    const yaw = encounter.place.yaw!
    const stair = (cross: number, along: number) => offset(coitParrots, yaw, -along, cross)
    const start = stair(0.36, 2.35)
    expect(collision.blocked(start)).toBe(false)

    for (const side of [-1, 1]) {
      const borderX = 0.36 + side * 1.36
      for (const along of [1.45, 2.35, 3.3]) expect(collision.blocked(stair(borderX, along))).toBe(true)
      expect(collision.blocked(stair(borderX, 4.13))).toBe(false)

      const step = offset({ x: 0, z: 0 }, yaw, 0, side * 0.04)
      let position = start
      for (let i = 0; i < 45; i++) position = collision.move(position, step.x, step.z, false)
      const sidestep = side * ((position.x - start.x) * Math.cos(yaw) + (position.z - start.z) * Math.sin(yaw))
      expect(sidestep).toBeGreaterThan(0.85)
      expect(sidestep).toBeLessThan(1.23)
    }
  })

  it('grades founder aura in three cycling E exchanges and leaves distant visitors alone', () => {
    const encounter = new CoitParrots()
    expect(encounter.near(encounter.place)?.prompt).toBe('Ask for an aura grade')
    const away = { x: 3875.5, z: -4752 }
    expect(encounter.interact(away)).toEqual([])
    const first = encounter.interact(encounter.place)
    expect(first[0]).toMatchObject({ speaker: 'Angel Investor', text: expect.stringContaining('founder aura') })
    expect(first[1].text).toContain('investment committee')
    const rest = [encounter.interact(encounter.place)[0], encounter.interact(encounter.place)[0]]
    expect(rest.map(line => line.text)).toEqual(expect.arrayContaining([
      expect.stringContaining('red mask'), expect.stringContaining('sunflower seed'),
    ]))
    expect(encounter.interact(encounter.place)[0]).not.toEqual(rest[1])
  })
})
