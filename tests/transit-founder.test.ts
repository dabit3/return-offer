import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { FerrySourdough, ferrySourdough, sourdoughObstacles } from '../src/ferry-sourdough'
import { atStop } from '../src/locations'
import { stalls } from '../src/market'
import { distance } from '../src/math'
import { playaArtCar } from '../src/playa-art-car'
import { Railcar } from '../src/railcar'
import { Railway } from '../src/railway'
import { TransitFounder, transitFounderObstacles, transitFounderSite } from '../src/transit-founder'

it('exposes a discoverable Ferry Plaza place with a local pitch prompt', () => {
  const founder = new TransitFounder()
  expect(founder.place).toMatchObject({
    id: 'transit-founder', name: 'Ferry Plaza · Transit-Oriented Founder',
    area: 'Ferry Plaza · Embarcadero', type: 'place',
  })
  expect(founder.near(founder.place)).toEqual({
    title: 'Transit-Oriented Urbanist Founder',
    goal: "Uber for Trains (It's Just a Train)",
    prompt: 'Hear the transit pitch',
  })
  expect(founder.near(ferrySourdough)).toBeUndefined()
  expect(founder.interact(ferrySourdough)).toEqual([])
})

it('cycles through three lines and animates only while its speaker has the floor', () => {
  const founder = new TransitFounder()
  const [first] = founder.interact(founder.place)
  expect(first.text).toContain("Uber for Trains (It's Just a Train)")
  expect(first.text).toContain('Clipper card')
  expect(founder.interact(ferrySourdough)).toEqual([])
  const rest = [founder.interact(founder.place)[0], founder.interact(founder.place)[0]]
  expect(rest.map(line => line.text)).toEqual(expect.arrayContaining([
    expect.stringContaining('horizontal scaling'), expect.stringContaining('track gauge is public'),
  ]))
  expect(founder.interact(founder.place)[0]).not.toEqual(rest[1])

  expect(founder.speaking).toBe(false)
  founder.update(first)
  expect(founder.speaking).toBe(true)
  founder.update({ ...first, speaker: 'Artisanal Baker' })
  expect(founder.speaking).toBe(false)
  founder.update(first)
  founder.update()
  expect(founder.speaking).toBe(false)
})

it('keeps the stop, existing waterfront encounters, and founder approach clear', async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  let city: City
  try {
    city = await City.load()
  } finally {
    vi.unstubAllGlobals()
  }
  const collision = new Collision(city)
  sourdoughObstacles(collision)
  const { place } = new TransitFounder()
  const line = city.lines.find(line => line.electric && line.towards === 'Fisherman’s Wharf')!
  const stop = atStop(line, line.stops.find(([, name]) => name === 'Ferry Building')!)
  expect(distance(place, stop)).toBeLessThan(25)
  expect(distance(place, stop)).toBeGreaterThan(6 + 2.35)
  for (const point of [...stalls(city), new FerrySourdough().place, playaArtCar]) {
    expect(distance(transitFounderSite, point)).toBeGreaterThan(9)
  }
  expect(city.ground(place)).toBeGreaterThan(city.waterLevel(place) + 0.3)
  expect(collision.blocked(transitFounderSite, 0.5)).toBe(false)
  transitFounderObstacles(collision)
  expect(collision.blocked(transitFounderSite, 0.5)).toBe(true)
  expect(collision.blocked(place, 0.5)).toBe(false)
  expect(collision.blocked(stop, 0.5)).toBe(false)
}, 15000)

it('rings the electric car bell while aboard and respects the bell cooldown', () => {
  const play = vi.fn()
  const railway = Object.assign(Object.create(Railway.prototype), {
    sound: { play }, bellCooldown: 0, bellNotice: 0,
  }) as Railway
  railway.clang()
  expect(play).not.toHaveBeenCalled()

  railway.aboard = Object.assign(Object.create(Railcar.prototype), { line: { electric: true } })
  railway.clang()
  expect(play).toHaveBeenCalledWith('bell', 0.64, 1.16, false, -0.26)
  expect(railway.bellRecent).toBe(true)
  railway.clang()
  expect(play).toHaveBeenCalledTimes(1)
})
