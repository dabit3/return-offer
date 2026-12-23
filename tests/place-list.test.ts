import { expect, it } from 'vitest'
import type { Place, PlaceType } from '../src/locations'
import { placeSections } from '../src/place-list'

const place = (id: string, type: PlaceType, extra: Partial<Place> = {}): Place =>
  ({ id, type, name: id, area: '', x: 0, z: 0, ...extra })

const kinds = {
  done: new Set(['localhost', 'burrito', 'drift']),
  runs: new Set(['drift', 'slalom']),
  encounters: new Set(['yoga']),
}

it('sorts every place into one section and keeps the given order inside it', () => {
  const platform = {} as Place['platform']
  const places = [
    place('thermal', 'story'), place('attendance', 'gig'), place('drift', 'gig'), place('localhost', 'story'),
    place('burrito', 'gig'), place('wharf', 'place'), place('yoga', 'place'), place('hyde', 'place', { platform }),
    place('slalom', 'place'), place('fort', 'place'), place('pin', 'pin'),
  ]
  expect(placeSections(places, kinds).map(({ title, places }) => [title, ...places.map(item => item.id)])).toEqual([
    ['GPS pin', 'pin'],
    ['Missions', 'thermal'],
    ['Side jobs', 'attendance'],
    ['Timed runs', 'drift', 'slalom'],
    ['Encounters', 'yoga'],
    ['Muni', 'hyde'],
    ['Landmarks', 'wharf', 'fort'],
    ['Finished jobs', 'localhost', 'burrito'],
  ])
})

it('leaves out empty sections', () => {
  expect(placeSections([place('fort', 'place')], kinds).map(section => section.id)).toEqual(['landmark'])
})
