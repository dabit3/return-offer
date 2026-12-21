import type { City } from './city'
import { Collision } from './collision'
import { lombardWalk } from './lombard-block'
import { plantPark } from './south-park'
import { wharfWalk } from './warming-hut'

export function storyCourse(city: City, map?: Collision) {
  plantPark(city)
  const course = new Collision(city, map)
  wharfWalk(city, course)
  lombardWalk(city, course)
  return course
}
