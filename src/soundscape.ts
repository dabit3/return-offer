import { bearing, clamp, distance } from './math'
import type { Point } from './math'

export const beds = ['downtown', 'commercial', 'neighborhood', 'parkland', 'industrial', 'nightfall'] as const
export type Bed = typeof beds[number]
type Place = Exclude<Bed, 'nightfall'>

const places: Record<Exclude<Place, 'neighborhood'>, string[]> = {
  downtown: ['Financial District North', 'Financial District South', 'Downtown - Tenderloin', 'Van Ness - Civic Center',
    'South of Market', 'South Beach', 'Mission Bay', 'Nob Hill'],
  commercial: ['Inner Mission', 'North Beach', 'North Waterfront', 'Hayes Valley', 'Haight Ashbury', 'Cow Hollow', 'Marina',
    'Eureka Valley - Dolores Height', 'Telegraph Hill', 'West Portal'],
  industrial: ['Bayview District', 'Hunters Point', 'Potrero Hill', 'Silver Terrace', 'Treasure Island'],
  parkland: ['Golden Gate Park', 'Presidio', 'Twin Peaks', 'Buena Vista Park', 'Pine Lake Park', 'Lakeshore',
    'Yerba Buena Island', 'Corona Heights', 'San Francisco'],
}
const placeOf = new Map(Object.entries(places).flatMap(([place, names]) => names.map(name => [name, place as Place])))

// Away from every street the game calls the district San Francisco: parks, bluffs and the shore.
export function placeAt(district: string): Place {
  return placeOf.get(district) ?? 'neighborhood'
}

const levels: Record<Place, number> = {
  downtown: .21, commercial: .19, neighborhood: .19, parkland: .19, industrial: .17,
}
const nightLevels: Record<Place, number> = {
  downtown: .7, commercial: .6, neighborhood: .2, parkland: .15, industrial: .8,
}

export function ambienceMix(district: string, coast: number, dusk: number, indoors: boolean) {
  const place = placeAt(district)
  const open = (1 - .55 * coast) * (indoors ? .4 : 1)
  const mix: Record<Bed, number> = { downtown: 0, commercial: 0, neighborhood: 0, parkland: 0, industrial: 0, nightfall: 0 }
  mix[place] = levels[place] * open * (1 - dusk * (1 - nightLevels[place]))
  mix.nightfall = .17 * dusk * open * (place === 'downtown' ? .5 : 1)
  return mix
}

export interface StreetEvent { name: string, gain: number, rate?: number }

const streetEvents: Record<Place, StreetEvent[]> = {
  downtown: [{ name: 'siren', gain: .11 }, { name: 'trolley', gain: .16 }, { name: 'horn', gain: .07, rate: .94 }, { name: 'cablebell', gain: .08 }],
  commercial: [{ name: 'trolley', gain: .15 }, { name: 'dogs', gain: .08 }, { name: 'horn', gain: .06, rate: 1.05 }, { name: 'siren', gain: .06 }],
  neighborhood: [{ name: 'dogs', gain: .1 }, { name: 'trolley', gain: .07 }],
  parkland: [{ name: 'dogs', gain: .05 }],
  industrial: [{ name: 'horn', gain: .05, rate: .82 }, { name: 'siren', gain: .07 }, { name: 'dogs', gain: .06 }],
}
const gulls: StreetEvent = { name: 'gull', gain: .13 }

// Picks a passing sound for the block, never the same one twice in a row unless it is the only one.
export function streetEvent(district: string, coast: number, last: string | undefined, random = Math.random) {
  const choices = [...streetEvents[placeAt(district)], ...coast > .3 ? [gulls, gulls] : []]
  const fresh = choices.filter(event => event.name !== last)
  const pool = fresh.length ? fresh : choices
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
}

interface Mover extends Point { speed: number }
interface Slot<T> { car?: T, range?: number }

// Follows the nearest moving cars. A car keeps its channel while it stays among them,
// and its pitch bends as it approaches and leaves.
export class TrafficEars<T extends Mover> {
  private readonly slots: Slot<T>[]

  constructor(count = 3, private readonly reach = 37) {
    this.slots = Array.from({ length: count }, () => ({}))
  }

  update(cars: T[], player: Point, yaw: number, dt: number) {
    const near = cars.map(car => ({ car, span: distance(player, car) }))
      .filter(({ car, span }) => span < this.reach && car.speed > .6)
      .sort((a, b) => a.span - b.span).slice(0, this.slots.length)
    for (const slot of this.slots) {
      if (slot.car && !near.some(({ car }) => car === slot.car)) slot.car = slot.range = undefined
    }
    for (const { car } of near) {
      if (this.slots.some(slot => slot.car === car)) continue
      this.slots.find(slot => !slot.car)!.car = car
    }
    return this.slots.map(slot => {
      const { car } = slot
      if (!car) return { gain: 0, pan: 0, doppler: 1 }
      const span = distance(player, car)
      const receding = slot.range === undefined || dt <= 0 ? 0 : clamp((span - slot.range) / dt, -45, 45)
      slot.range = span
      return {
        car, gain: (1 - span / this.reach) ** 1.6,
        pan: Math.sin(bearing(player, car) - yaw) * .8 * Math.min(1, span / 4),
        doppler: 343 / (343 + receding),
      }
    })
  }
}
