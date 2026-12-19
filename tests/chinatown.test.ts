import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { chinatown } from '../src/chinatown'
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
  const site = { name: 'Dragon Gate', x: 3892, z: -3540, range: 530, models: [] }

  chinatown(site, city)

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
