import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import { chinatown, dimSumFounder, dragonGate, dragonGateObstacles } from '../src/chinatown'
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

it('keeps Grant Avenue, Bush Street and the sidewalks clear at the Dragon Gate', async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(new URL('../public' + url, import.meta.url))))
  try {
    const city = await City.load()
    const collision = new Collision(city)
    const founder = dimSumFounder()
    dragonGateObstacles(collision)
    const gateObstacles = [...collision.objects]
    founder.obstacle(collision)
    const grant = city.streets.get('6388000')!
    const otherRoads = ['6389000', '3430000', '3431000'].map(id => city.streets.get(id)!)
    const center = grant.closest(dragonGate).s
    const checkSidewalk = (position: { x: number, z: number }, radius: number) => {
      const { distance } = grant.closest(position)
      expect(distance - radius).toBeGreaterThan(grant.halfWidth)
      expect(distance + radius).toBeLessThan(grant.halfWidth + grant.sidewalk)
      for (const road of otherRoads)
        expect(road.closest(position).distance - radius, road.id).toBeGreaterThan(road.halfWidth)
    }
    for (const obstacle of gateObstacles) {
      const radius = Math.hypot(obstacle.radius, obstacle.halfLength)
      checkSidewalk(obstacle, radius)
      expect(collision.building(obstacle, radius)).toBeUndefined()
    }
    checkSidewalk(founder.spot, 0.32)
    checkSidewalk(founder.place, 0.32)
    for (let s = center - 2.5; s <= center + 1; s += 0.5) {
      for (const side of [-1, 1]) {
        const lane = roadPose(grant, s, side * 2.5)
        expect(collision.fits({ ...lane, radius: 1.29, halfLength: 4.8 }, lane, lane.yaw)).toBe(true)
        const sidewalk = roadPose(grant, s, side * (grant.halfWidth + (side < 0 ? 1.1 : 0.42)))
        expect(collision.blocked(sidewalk)).toBe(false)
      }
    }
    for (const bush of otherRoads.filter(road => road.name === 'Bush St')) {
      const crossing = bush.closest(grant.points.at(-1)!).s
      for (let d = 0; d <= 12; d += 1) {
        const station = crossing === 0 ? d : crossing - d
        for (const side of [-4.5, 0, 4.5]) {
          const lane = roadPose(bush, station, side)
          expect(collision.fits({ ...lane, radius: 1.29, halfLength: 4.8 }, lane, lane.yaw), bush.id).toBe(true)
        }
      }
    }
    for (const obstacle of collision.objects) expect(collision.blocked(obstacle)).toBe(true)
    expect(collision.blocked(founder.place)).toBe(false)
    expect(founder.place.id).toBe('dragon-gate-dim-sum')
    expect(founder.interact({ x: founder.spot.x + 3.1, z: founder.spot.z })).toEqual([])
    const lines = Array.from({ length: 3 }, () => founder.interact(founder.place)[0].text)
    expect(lines[0]).toContain('sub-millisecond bamboo-steamer telemetry')
    expect(new Set(lines).size).toBe(3)
    expect(founder.interact(founder.place)[0].text).not.toBe(lines[2])
  } finally {
    vi.unstubAllGlobals()
  }
}, 15000)

it('removes the old Dragon Gate supports without removing neighboring buildings', async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(new URL('../public' + url, import.meta.url))))
  try {
    const city = await City.load()
    const collision = new Collision(city)
    const props = city.nearby({ x: 3892, z: -3539 }, 8).flatMap(block => block.buildings)
    for (const [x, z] of [[3899.625, -3540.25], [3895.875, -3539.5], [3889, -3538.5], [3885.25, -3537.75]]) {
      expect(props.some(prop => prop.code === 4 && prop.x === x && prop.z === z)).toBe(false)
    }
    for (const [x, z] of [[3895.875, -3539.5], [3889, -3538.5]])
      expect(collision.blocked({ x, z })).toBe(false)
    expect(collision.building({ x: 3907.5, z: -3538.625 }, 0.32)?.code).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
}, 15000)
