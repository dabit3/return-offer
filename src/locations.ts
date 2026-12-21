import type { City, RailLine } from './city'
import type { Point } from './math'
import { bearing, offset } from './math'
import { roadPose } from './city'
import { coffeePickup, coffeeRunId, coffeeYaw } from './coffee-run'
import { dragonGateOverlook } from './chinatown'
import { deckDropId, deckDropTitle, deckPickup, deckYaw } from './deck-drop'
import { lombardStart, lombardStartYaw, lombardTrialId, lombardTrialTitle } from './lombard-trial'
import { ferryDashId, ferryDashStart, ferryDashTitle } from './ferry-dash'
import { satireApproach, satireSites } from './tech-satire'
import { surfFounderStop } from './surf-founder'
import { twinPeaksDriftId, twinPeaksDriftStart, twinPeaksDriftTitle } from './twin-peaks-drift'
import { demoStart, zeroDisengagementId, zeroDisengagementTitle } from './zero-disengagement'
import { lane } from './vehicle-motion'

export type PlaceType = 'story' | 'gig' | 'place' | 'pin'

export interface Place extends Point {
  id: string
  name: string
  area: string
  keywords?: string
  type: PlaceType
  yaw?: number
  pitch?: number
  platform?: { line: RailLine, s: number }
}

export interface StuntCrest extends Point {
  approach: Place
  yaw: number
  halfWidth: number
  markerOffset: number
  subtitle: string
}

// Surveyed centerlines and distances along the road in meters. Negative
// distances measure back from the road's end.
const stuntSites = [
  ['california', 'California St Nob Hill Crest', 'Nob Hill', '3543000', -3, 1, '3543000', -63, 'BULLITT-GRADE SERIES A ENERGY'],
  ['filbert', 'Filbert St Russian Hill Drop', 'Russian Hill', '5513000', 34, 1, '5513000', 8, 'ZERO DISENGAGEMENTS (AIRBORNE)'],
  ['jones', 'Jones St Nob Hill Plunge', 'Nob Hill', '7578000', -17, -1, '7579000', 39, 'FOUNDER MODE GRAVITY'],
  ['divisadero', 'Divisadero Alamo Square Crest', 'Alamo Square', '4806201', 52, 1, '4806201', 23, 'PITCH DECK IN LOW EARTH ORBIT'],
  ['hyde', 'Hyde / Lombard Crest', 'Russian Hill', '7145000', 15, 1, '7144000', -42, 'UNSCHEDULED RUNWAY EXTENSION'],
] as const

export function stuntCrests(city: City): StuntCrest[] {
  return stuntSites.flatMap(([id, name, area, roadId, at, direction, runupId, runupAt, subtitle]) => {
    const road = city.streets.get(roadId)
    const runup = city.streets.get(runupId)
    if (!road || !runup) return []
    const crest = roadPose(road, at < 0 ? road.length + at : at)
    const start = roadPose(runup, runupAt < 0 ? runup.length + runupAt : runupAt, direction * lane(runup.halfWidth))
    const turn = direction < 0 ? Math.PI : 0
    return [{
      ...crest, yaw: crest.yaw + turn, halfWidth: road.halfWidth - 0.7,
      markerOffset: road.oneWay ? 0 : lane(road.halfWidth), subtitle,
      approach: { ...start, yaw: start.yaw + turn, id: 'stunt-' + id, name, area, type: 'place' },
    }]
  })
}

// Each location starts on a real block. Distances are measured along the surveyed centerline.
export function address(city: City, street: string, meters: number, right: number, face?: Point) {
  const road = city.streets.get(street)!
  const p = roadPose(road, meters, right)
  return { x: p.x, z: p.z, yaw: face ? bearing(p, face) : p.yaw }
}

const stops: [string, string, string, number, number, number?, number?][] = [
  ['field', 'Crissy Field', '15113000', 427, -7, -2120, -5910],
  ['baker', 'Baker Beach', '19028000', 176, 5, -2820, -4770],
  ['square', 'Washington Square', '12848000', 51, -6.2, 3894, -4716],
  ['pier', 'Pier 39', '12562201', 76, -10, 3480, -5500],
  ['pyramid', 'Transamerica Pyramid', '9305000', 24, 6.4, 4158, -3913],
  ['soma', 'SoMa', '166000', 30, -9, 4678, -3309],
  ['tower', 'Salesforce Tower', '9087000', 84, 7.6, 4678, -3309],
  ['park', 'Ballpark', '7832101', 143, 8.3, 5280, -1948],
  ['station', '4th & King', '267001', 57, 7.7, 4881, -1800],
  ['mission', 'Mission Street', '9121000', 73, 9.72],
  ['castro', 'The Castro', '3790000', 46, -7.8, 1323, -222],
  ['haight', 'Haight-Ashbury', '6618000', 116, 8.5],
  ['ggp', 'Golden Gate Park', '4324002', 107, 5, -1515, -1210],
]

// Place the player on the public approach facing the landmark. The closest
// centerline is often behind it, particularly in the parks and at the Palace.
const overlooks: [string, string, string, number, number, number, number, number][] = [
  ['lombard', 'Lombard Street', 'Russian Hill', 2689.1, -4676.14, 2716, -4668.4, -.36],
  ['fort', 'Fort Point', 'Presidio', -2367.75, -5581.25, -2376.59, -5594.6, .176],
  ['hut', 'Warming Hut', 'Crissy Field', -1801.75, -5371, -1813, -5370, .126],
  ['wharf', 'Torpedo Wharf', 'Crissy Field', -1819.3, -5385.6, -1763.3, -5492.9, -.035],
  ['palace', 'Palace of Fine Arts', 'Marina', 255.8, -4782, 141, -4767, 0.064],
  ['coit', 'Coit Tower', 'Telegraph Hill', 3875.5, -4752, 3891, -4708, 0.591],
  ['ferry', 'Ferry Building', 'Embarcadero', 4889, -3877.1, 4964, -3933, 0.285],
  ['market', 'Ferry Plaza Farmers Market', 'Embarcadero', 4942.45, -3940.1, 4949.86, -3946.55, 0.013],
  ['union', 'Union Square', 'Union Square', 3758.4, -3063.5, 3743.6, -3102.75, 0.246],
  ['south-park', 'South Park', 'SoMa', 4934.13, -2398.0, 4937.67, -2401.54, -.06],
  ['church', 'Mission Dolores', 'Mission Dolores', 2096.25, -478.34, 2065, -481, 0.34],
  ['dolores', 'Dolores Park', 'Mission Dolores', 1969.15, 136.6, 1983.55, 126.15, -.06],
  ['civic', 'City Hall', 'Civic Center', 2820, -2150, 2712, -2140, 0.28],
  ['steiner', 'Painted Ladies', 'Alamo Square', 1478, -1790, 1519, -1807, 0.03],
  ['flowers', 'Conservatory of Flowers', 'Golden Gate Park', -895, -1342, -901, -1401, 0.082],
  ['windmill', 'Dutch Windmill', 'Golden Gate Park', -5222.8, -1108.5, -5234, -1160, 0.144],
  ['pacific', 'Ocean Beach', 'Outer Sunset', -5535, -1123, -5570, -1174, -.034],
  ['cliff', 'Cliff House', 'Point Lobos Ave', -5608.52, -2045.26, -5628.47, -2051.61, .112],
  ['obscura', 'Giant Camera Obscura', 'Cliff House terrace', -5637.45, -2029.38, -5643.22, -2027.1, .016],
  ['sutro', 'Sutro Baths', 'Lands End', -5590, -2284, -5650, -2236, -.108],
]

export function meridian(city: City) {
  const road = city.streets.get('11833000')!
  const lot = roadPose(road, 76, -road.halfWidth - road.sidewalk - 0.54)
  return { x: lot.x, z: lot.z, yaw: lot.yaw - Math.PI / 2 }
}

export function orbit(city: City) {
  const road = city.streets.get('5691000')!
  const lot = roadPose(road, 44, road.halfWidth + road.sidewalk + 0.54)
  return { x: lot.x, z: lot.z, yaw: lot.yaw + Math.PI / 2 }
}

export function neighborhoods(city: City): Place[] {
  const garage = meridian(city)
  const gym = orbit(city)
  const demoArrival = offset(demoStart, demoStart.yaw, -8, 6.35)
  const places: Place[] = stops.map(([id, name, street, meters, right, x, z]) => {
    const road = city.streets.get(street)!
    const face = x !== undefined && z !== undefined ? { x, z } : undefined
    const p = address(city, street, meters, right, face)
    return { id, name, type: 'place', area: road.area, ...p }
  })
  places.push({
    id: coffeeRunId, name: 'VC Coffee Run', area: 'Ferry Plaza · Side hustle', type: 'place',
    keywords: 'coffee delivery timer repeatable', ...coffeePickup, yaw: coffeeYaw, pitch: -0.12,
  }, {
    id: deckDropId, name: deckDropTitle, area: 'Russian Hill', type: 'gig',
    keywords: 'hyde lombard delivery usb pitch deck race repeatable', ...deckPickup, yaw: deckYaw, pitch: -0.12,
  }, {
    id: lombardTrialId, name: lombardTrialTitle, area: 'Russian Hill', type: 'gig',
    keywords: 'lombard crooked street hairpin time trial driving race hydrangea leaderboard repeatable',
    ...lombardStart, yaw: lombardStartYaw, pitch: -0.14,
  }, {
    id: zeroDisengagementId, name: zeroDisengagementTitle, area: 'Marina / Crissy Field', type: 'gig',
    keywords: 'mason marina crissy field timed driving lidar gates leaderboard repeatable',
    ...demoArrival, yaw: bearing(demoArrival, demoStart), pitch: 0.04,
  }, {
    id: twinPeaksDriftId, name: twinPeaksDriftTitle, area: 'Twin Peaks / Castro',
    type: 'gig', keywords: 'overlook downhill timed driving amber rings drift leaderboard repeatable',
    ...twinPeaksDriftStart, pitch: -0.12,
  }, {
    id: ferryDashId, name: ferryDashTitle, area: 'South Beach / Pier 14', type: 'gig',
    keywords: 'embarcadero ferry bay lights pier 39 waterfront driving coral arches leaderboard repeatable',
    ...offset(ferryDashStart, ferryDashStart.yaw, -2, 10.2), yaw: ferryDashStart.yaw, pitch: -.04,
  })
  places.push({
    id: 'twin', name: 'Twin Peaks', type: 'place', area: 'Christmas Tree Point',
    keywords: 'skyline lookout overlook telescope binoculars stealth founder headshots', x: 299.6, z: 568.1, yaw: .805, pitch: -.068,
  }, {
    id: 'meridian', name: 'Meridian House', type: 'place', area: 'Shotwell St',
    keywords: 'Mission District hacker house home roommates studio', ...offset(garage, garage.yaw, -1.82), yaw: garage.yaw,
  }, {
    id: 'orbit', name: 'Orbit Bouldering', type: 'place', area: 'Folsom St',
    keywords: 'Mission District climbing gym', ...offset(gym, gym.yaw, -1.82), yaw: gym.yaw,
  })
  for (const [id, name, area, x, z, tx, tz, pitch] of overlooks) {
    places.push({ id, name, type: 'place', area, x, z, yaw: bearing({ x, z }, { x: tx, z: tz }), pitch })
  }
  places.push({ id: 'dragon', name: 'Dragon Gate', area: 'Chinatown', type: 'place', ...dragonGateOverlook })
  places.push(surfFounderStop)
  for (const site of satireSites) {
    const p = satireApproach(site)
    const focus = site.encounter ? offset(site, site.yaw, 0, 1.16) : site
    places.push({ id: site.id, name: site.name, type: 'place', area: site.area, ...p, yaw: bearing(p, focus), pitch: -0.08 })
  }
  const platforms = [
    ['Fisherman’s Wharf', 'Greenwich St'],
    ['Hyde & Beach', 'Lombard St'],
    ['Market St', 'Grant Ave'],
  ]
  for (const [towards, stop] of platforms) {
    const line = city.lines.find(service => service.towards === towards)
    const station = line?.stops.find(([, title]) => title === stop)
    if (line && station) places.push(atStop(line, station))
  }
  return places
}

export function atStop(line: RailLine, [s, stop]: [number, string]): Place {
  const at = roadPose(line.track, s)
  const p = offset(at, at.yaw, -2.4, line.electric ? 4.2 : 3.4)
  const id = line.electric ? 'streetcar' : line.name === 'California' ? 'california' : 'hyde'
  const name = line.electric ? 'F Streetcar' : line.name + ' Cable Car'
  return { id, name, area: stop + ' → ' + line.towards, ...p, yaw: bearing(p, at), type: 'place', platform: { line, s } }
}

export function arrival(goal: Place, city: City) {
  if (goal.type === 'place' || goal.type === 'pin' || goal.id === deckDropId ||
    goal.id === lombardTrialId || goal.id === zeroDisengagementId || goal.id === twinPeaksDriftId || goal.id === ferryDashId) return goal
  const road = city.closestStreet(goal, undefined, 110)
  if (road) {
    const p = roadPose(road.street, road.s + (road.s > 18 ? -15 : 15))
    return { ...p, yaw: bearing(p, goal) }
  }
  const p = offset(goal, goal.yaw ?? 0, -10)
  return { ...p, yaw: bearing(p, goal) }
}

export function metric(value: number) {
  return value < 999.5 ? Math.round(value) + ' m' : (value / 1000).toFixed(1) + ' km'
}
