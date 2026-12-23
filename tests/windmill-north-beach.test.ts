import { readFileSync } from 'node:fs'
import { Group } from 'three'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { buildDutchWindmill, isDutchWindmill, windTokenFounder } from '../src/dutch-windmill'
import { distance } from '../src/math'
import { beatPoetFounder, literaryCorner, literaryCornerObstacles } from '../src/north-beach'

let city: City
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(new URL('../public' + url, import.meta.url))))
  city = await City.load()
}, 15000)
afterAll(() => vi.unstubAllGlobals())

it('reuses the surveyed windmill footprint, with a walkable tulip garden approach and moving sails', () => {
  const site = city.sites.find(isDutchWindmill)!
  const collision = new Collision(city)
  expect(collision.blocked(site)).toBe(true)
  expect(collision.blocked({ x: site.x - 6, z: site.z })).toBe(true)
  expect(collision.blocked({ x: site.x - 10, z: site.z })).toBe(false)
  expect(collision.blocked({ x: -5251, z: -1151 })).toBe(false)
  const founder = windTokenFounder()
  const animateFounder = vi.fn()
  vi.spyOn(founder, 'build').mockReturnValue(animateFounder)
  const root = new Group()
  const update = buildDutchWindmill(root, null!, city, founder, { value: 0 })
  const sails = root.getObjectByName('Wooden lattice sails')!
  update(1, founder.place)
  const angle = sails.rotation.z
  update(2, founder.place)
  expect(sails.rotation.z - angle).toBeCloseTo(-.55)
  expect(animateFounder).toHaveBeenLastCalledWith(2, founder.place)
})

it('puts the literary corner on Broadway at Columbus, with aligned scenery and sidewalk room', () => {
  const collision = new Collision(city)
  const near = city.closestStreet(literaryCorner, street => street.name === 'Broadway')!
  const columbus = city.closestStreet(literaryCorner, street => street.name === 'Columbus Ave')!
  expect(near.distance).toBeLessThan(15)
  expect(columbus.distance).toBeLessThan(18)
  const table = { x: 3828.93, z: -4218.04 }
  const sidewalk = { x: 3829.52, z: -4215.8 }
  expect(collision.blocked(table)).toBe(false)
  literaryCornerObstacles(collision)
  expect(collision.blocked(table)).toBe(true)
  expect(collision.blocked(sidewalk)).toBe(false)
  for (const p of [{ x: 3821.02, z: -4218.6 }, { x: 3829.03, z: -4219.82 }]) {
    expect(collision.blocked(p)).toBe(true)
  }
})

it('has separate dry, unblocked travel stops and cycles exactly three lines at each founder', () => {
  const collision = new Collision(city)
  literaryCornerObstacles(collision)
  const wind = windTokenFounder(), beat = beatPoetFounder()
  expect([wind.place.id, beat.place.id]).toEqual(['ggp-dutch-windmill', 'north-beach-literary-corner'])
  for (const [founder, title, quote] of [
    [wind, 'Wind-Tokenized DePIN Founder', 'We put a 1903 windmill on the blockchain. Every gust mints you a token. On paper it’s worth $120M. It can’t charge my phone.'],
    [beat, 'AI Beat-Poet Substack Founder', 'I trained a model on Kerouac and Sequoia memos. 40,000 people pay me to be sad in lowercase.'],
  ] as const) {
    for (const p of [founder.spot, founder.place]) {
      expect(city.ground(p)).toBeGreaterThan(city.waterLevel(p) + .5)
      expect(collision.blocked(p)).toBe(false)
    }
    const middle = { x: (founder.spot.x + founder.place.x) / 2, z: (founder.spot.z + founder.place.z) / 2 }
    expect(distance(founder.spot, founder.place)).toBeLessThan(3)
    founder.obstacle(collision)
    expect(collision.blocked(founder.spot)).toBe(true)
    expect(collision.blocked(founder.place)).toBe(false)
    expect(collision.blocked(middle)).toBe(false)
    const far = { x: founder.spot.x, z: founder.spot.z + 3.01 }
    expect(founder.near(far)).toBeUndefined()
    expect(founder.interact(far)).toEqual([])
    expect(founder.near(middle)?.title).toBe(title)
    const lines = Array.from({ length: 3 }, () => founder.interact(founder.place)[0])
    expect(lines[0]).toMatchObject({ speaker: title, text: quote })
    expect(new Set(lines.map(line => line.text)).size).toBe(3)
    expect(founder.interact(founder.place)[0]).not.toEqual(lines[2])
  }
})
