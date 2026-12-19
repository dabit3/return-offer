import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { City } from '../src/city'
import { CoffeeRun, coffeePickup } from '../src/coffee-run'
import { Collision } from '../src/collision'
import { buildFerrySourdough, FerrySourdough, ferrySourdough, sourdoughObstacles } from '../src/ferry-sourdough'
import { buildMcCoveyCove, McCoveyCove, mccoveyObstacles, splashKayak } from '../src/mccovey-cove'
import { distance } from '../src/math'
import { bayLapMix } from '../src/sound'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    model = new Group()
    shadow = new Group()
    constructor() {
      this.root.add(this.model, this.shadow)
      for (const name of ['Spine02', 'LeftHand']) {
        const joint = new Group()
        joint.name = name
        this.model.add(joint)
      }
    }
    place() {}
    pose() {}
    sit() {}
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

it.each([
  { encounter: new McCoveyCove(), speaker: 'Splash Hit Founder', copy: ['IPO Splash Hit', 'Public markets', 'down round'] },
  { encounter: new FerrySourdough(), speaker: 'Artisanal Baker', copy: ['$22 Pre-Seed Sourdough', 'Seed-Stage Olive Oil', 'Saturdays'] },
])('cycles one line per interaction for $speaker and ignores presses outside the approach', ({ encounter, speaker, copy }) => {
  expect(encounter.place.type).toBe('place')
  expect(encounter.near(encounter.place)?.prompt).toBeTruthy()
  expect(encounter.near(coffeePickup)).toBeUndefined()
  expect(encounter.interact(coffeePickup)).toEqual([])
  for (const text of copy) {
    const lines = encounter.interact(encounter.place)
    expect(lines).toEqual([expect.objectContaining({ speaker, text: expect.stringContaining(text) })])
    encounter.update(lines[0])
    expect(encounter.speaking).toBe(true)
  }
  encounter.update()
  expect(encounter.speaking).toBe(false)
  expect(encounter.interact(encounter.place)[0].text).toContain(copy[0])
})

it('places the kayak afloat at a reachable dry overlook next to the ballpark', () => {
  const encounter = new McCoveyCove()
  const collision = new Collision(city)
  mccoveyObstacles(collision)
  const update = buildMcCoveyCove(new Group(), {} as Assets, city, encounter)
  update(1, encounter.place)
  expect(city.ground(splashKayak)).toBeLessThan(city.waterLevel(splashKayak))
  for (const body of collision.objects) expect(city.ground(body)).toBeGreaterThan(1)
  expect(collision.blocked(encounter.place)).toBe(false)
  expect([...city.streets.values()].find(street =>
    street.closest(encounter.place).distance < street.halfWidth)).toBeUndefined()
})

it('leaves Ferry Plaza, traffic lanes, existing stalls and the coffee route usable', () => {
  const encounter = new FerrySourdough()
  const collision = new Collision(city)
  sourdoughObstacles(collision)
  const update = buildFerrySourdough(new Group(), {} as Assets, city, encounter)
  update(1, encounter.place)
  expect(collision.blocked(encounter.place)).toBe(false)
  expect(collision.blocked(coffeePickup)).toBe(false)
  const coffee = new CoffeeRun()
  coffee.interact(coffeePickup)
  const handoff = coffee.objective(coffeePickup, true)!.destination!
  expect(collision.blocked(handoff)).toBe(false)
  expect(encounter.near(handoff)).toBeUndefined()
  expect(city.ground(ferrySourdough)).toBeGreaterThan(1)
  for (const body of collision.objects) {
    expect(collision.building(body, body.radius)).toBeUndefined()
    for (const street of city.streets.values()) {
      if (street.grade !== 7) expect(street.closest(body).distance).toBeGreaterThan(street.halfWidth + body.radius)
    }
  }
  const market = city.sites.find(site => site.name === 'Farmers Market')!
  expect(distance(ferrySourdough, market)).toBeLessThan(25)
  for (const [, x, , z, width, , depth] of market.models) {
    expect(distance({ x, z }, ferrySourdough)).toBeGreaterThan(2 + Math.hypot(width, depth) / 2)
  }
})

it.each([
  ['McCovey scoreboard', mccoveyObstacles],
  ['Ferry stand counter', sourdoughObstacles],
] as const)('keeps first-arrival pins and saved positions out of the %s before rendering', (_, addObstacles) => {
  const collision = new Collision(city)
  const original = new Collision(city)
  addObstacles(collision)
  const [{ x, z }] = collision.objects
  const pin = { x, z }
  const floor = city.ground(pin)
  expect(original.safePoint(pin)).toEqual(pin)
  expect(original.safePoint(pin, 0.32, floor)).toEqual(pin)
  expect(collision.blocked(pin, 0.32, undefined, true, floor)).toBe(true)
  for (const landing of [collision.safePoint(pin), collision.safePoint(pin, 0.32, floor)]) {
    expect(landing).not.toEqual(pin)
    expect(distance(landing, pin)).toBeLessThan(3)
    expect(collision.blocked(landing)).toBe(false)
  }
})

it('fades the bay laps with distance and mutes them indoors or without a source', () => {
  const mix = (dx: number) => bayLapMix({ ...splashKayak, x: splashKayak.x + dx }, splashKayak, false)
  expect(mix(0)).toBeGreaterThan(mix(14))
  expect(mix(14)).toBeGreaterThan(0)
  expect(mix(28)).toBe(0)
  expect(bayLapMix(splashKayak, splashKayak, true)).toBe(0)
  expect(bayLapMix(splashKayak, undefined, false)).toBe(0)
})
