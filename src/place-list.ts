import type { Place } from './locations'

export interface PlaceKinds {
  done: ReadonlySet<string>
  runs: ReadonlySet<string>
  encounters: ReadonlySet<string>
}

const titles = {
  pin: 'GPS pin',
  story: 'Missions',
  gig: 'Side jobs',
  run: 'Timed runs',
  encounter: 'Encounters',
  transit: 'Muni',
  landmark: 'Landmarks',
  done: 'Finished jobs',
}

export type SectionId = keyof typeof titles

export interface PlaceSection {
  id: SectionId
  title: string
  places: Place[]
}

export function sectionOf(place: Place, { done, runs, encounters }: PlaceKinds): SectionId {
  if (place.type === 'pin') return 'pin'
  if (runs.has(place.id)) return 'run'
  if (place.type !== 'place') return done.has(place.id) ? 'done' : place.type
  if (place.platform) return 'transit'
  return encounters.has(place.id) ? 'encounter' : 'landmark'
}

export function placeSections(places: readonly Place[], kinds: PlaceKinds): PlaceSection[] {
  const ids = Object.keys(titles) as SectionId[]
  return ids.map(id => ({ id, title: titles[id], places: places.filter(place => sectionOf(place, kinds) === id) }))
    .filter(section => section.places.length)
}
