import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import { chinatown, dimSumFounder, dragonGateObstacles } from '../src/chinatown'
import { City, roadPose, Street } from '../src/city'
import { Collision } from '../src/collision'

it('blocks movement at the lantern poles without obstructing the Chinatown roadways', () => {
  const city = new City(new Int16Array(), new Int16Array())
  const rows: ConstructorParameters<typeof Street>[0][] = JSON.parse(
    gunzipSync(readFileSync(new URL('../public/city/roads.gz', import.meta.url))).toString(),
  )
  const grant = rows.filter(([id]) => id === '6390000' || id === '6391000').map(row => new Street(row))
  const roadways = rows.filter(([id]) => ['6389000', '10464000', '10465000', '13310000'].includes(id))
    .map(row => new Street(row)).concat(grant)
  for (const street of grant) city.streets.set(street.id, street)
  city.ground = () => 30
  const collision = new Collision(city)
  chinatown(city)

  const poles = [...city.blocks.values()].flatMap(block => block.poles)
  expect(poles).toHaveLength(16)
  for (const pole of poles) {
    expect(grant.some(street => street.closest(pole).distance < street.halfWidth + street.sidewalk)).toBe(true)
    expect(collision.blocked(pole)).toBe(true)
    expect(collision.cameraBlocked(pole, 1.6)).toBe(true)
    for (const street of roadways) {
      expect(street.closest(pole).distance, street.id).toBeGreaterThan(street.halfWidth + 1)
    }
  }
  for (const street of roadways) {
    for (let station = 0; station <= street.length; station += 1) {
      for (const side of [-1, 0, 1]) {
        const pose = roadPose(street, station, side * (street.halfWidth - 1.29))
        const bus = { ...pose, radius: 1.29, halfLength: 4.8 }
        expect(collision.fits(bus, pose, pose.yaw), street.id).toBe(true)
      }
    }
  }
})

it('leaves Grant Avenue and the sidewalks open under the Dragon Gate', async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(new URL('../public' + url, import.meta.url))))
  try {
    const city = await City.load()
    const collision = new Collision(city)
    const founder = dimSumFounder()
    dragonGateObstacles(collision)
    founder.obstacle(collision)
    const grant = city.streets.get('6389000')!
    for (let s = 4; s <= 8; s += 0.5) {
      for (const side of [-1, 1]) {
        const lane = roadPose(grant, s, side * 2.5)
        expect(collision.fits({ ...lane, radius: 1.29, halfLength: 4.8 }, lane, lane.yaw)).toBe(true)
        expect(collision.blocked(roadPose(grant, s, side * (grant.halfWidth + 0.42)))).toBe(false)
      }
    }
    for (const obstacle of collision.objects) expect(collision.blocked(obstacle)).toBe(true)
    expect(collision.blocked(founder.place)).toBe(false)
    expect(founder.place.id).toBe('dragon-gate-dim-sum')
    expect(founder.interact({ x: founder.spot.x + 3.1, z: founder.spot.z })).toEqual([])
    const lines = Array.from({ length: 3 }, () => founder.interact(founder.place)[0].text)
    expect(lines[0]).toContain('sub-millisecond bamboo-steamer telemetry')
    expect(new Set(lines).size).toBe(3)
    expect(founder.interact(founder.place)[0].text).toBe(lines[0])
  } finally {
    vi.unstubAllGlobals()
  }
}, 15000)
