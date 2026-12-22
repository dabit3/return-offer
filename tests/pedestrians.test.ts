import { expect, it } from 'vitest'
import { BLOCK, City, gridId, roadPose, Street } from '../src/city'
import { Directions, staysOnSidewalk } from '../src/directions'

it('connects sidewalks around the same corner but not diagonally across traffic', () => {
  const inbound = new Street(['north', 'North', '', 2, 50, 20, 0, 0, -200, 0, 0])
  const outbound = new Street(['east', 'East', '', 2, 50, 20, 0, 0, 0, 200, 0])
  const start = { x: 6, z: -11 }
  expect(staysOnSidewalk(start, { x: 8, z: -6 }, [inbound, outbound])).toBe(true)
  expect(staysOnSidewalk(start, { x: 8, z: 6 }, [inbound, outbound])).toBe(false)
  expect(staysOnSidewalk(start, { x: 40, z: -6 }, [inbound, outbound])).toBe(false)
})

it('rejects the straight Hampshire sidewalk route across 18th Street', () => {
  const north = new Street(['6650000', 'Hampshire St', '', 5, 75, 46, 0, 14694, -1387, 14735, -833])
  const south = new Street(['6651000', 'Hampshire St', '', 5, 72, 46, 0, 14735, -833, 14778, -267])
  const west = new Street(['867000', '18th St', '', 5, 43, 46, 0, 14735, -833, 14393, -807])
  const start = roadPose(north, north.length - 8, 8.36)
  const straight = roadPose(south, 9.5, 8.06)
  const corner = roadPose(west, 9.5, 5.16)
  const city = new City(new Int16Array(), new Int16Array())
  const { x, z } = west.points[0]
  const id = gridId(Math.floor(x / BLOCK), Math.floor(z / BLOCK))
  city.blocks.set(id, {
    id, x, z, streets: [north, south, west], buildings: [], trees: [],
    sections: [], fixtures: [], crosswalks: [], corners: [], poles: [], tracks: [], lakes: [],
  })
  const directions = new Directions(city)
  expect(staysOnSidewalk(start, straight, [north, south])).toBe(true)
  const roads = directions.cornerRoads(start)
  expect(staysOnSidewalk(start, straight, roads)).toBe(false)
  expect(staysOnSidewalk(start, corner, roads)).toBe(true)
})
