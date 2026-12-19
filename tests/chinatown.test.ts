import { expect, it } from 'vitest'
import { chinatown } from '../src/chinatown'
import { City, roadPose, Street } from '../src/city'
import { Collision } from '../src/collision'

it('blocks movement at the lantern poles without obstructing Grant Avenue', () => {
  const city = new City(new Int16Array(), new Int16Array())
  const grant = new Street(['6390000', 'Grant Ave', 'Chinatown', 5, 49, 30, 1, 15597, -13991, 15576, -14116])
  city.streets.set(grant.id, grant)
  city.ground = () => 30
  const collision = new Collision(city)
  const site = { name: 'Dragon Gate', x: 3892, z: -3540, range: 530, models: [] }

  chinatown(site, city)

  for (const station of [5, 13, 25]) {
    expect(collision.blocked(roadPose(grant, station))).toBe(false)
    for (const side of [-1, 1]) {
      const pole = roadPose(grant, station, side * (grant.halfWidth + 1.55))
      expect(collision.blocked(pole)).toBe(true)
      expect(collision.cameraBlocked(pole, 1.6)).toBe(true)
    }
  }
})
