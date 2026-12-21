import type { City } from './city'
import { Collision } from './collision'
import { lombardWalk } from './lombard-block'
import { wharfWalk } from './warming-hut'

// These story routes aren't on the terrain mesh: the Torpedo Wharf deck is
// over open water and Lombard's sidewalks run straight down the hillside.
export function storyCourse(city: City, map?: Collision) {
  const course = new Collision(city, map)
  wharfWalk(city, course)
  lombardWalk(city, course)
  return course
}
