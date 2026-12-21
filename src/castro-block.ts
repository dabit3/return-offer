import type { City } from './city'
import { bearing, offset } from './math'

export const theatreBlock = '3790000'
export const castroPromenade = (id: string) => id === theatreBlock || id === '3791000'

export function atEighteenth(id: string, end: number) {
  return end ? id === theatreBlock || id === '891000' : id === '3791000' || id === '892000'
}

export function castroTrees(city: City) {
  // Fill the bare east curb south of the theatre. Leave its marquee,
  // overhead supports and the stop at 18th clear.
  const street = city.streets.get(theatreBlock)
  if (!street) return
  for (const [s, height] of [[95, 4.6], [119, 5.1], [137, 4.2], [153, 4.9], [173, 4.4]]) {
    city.plant({ ...street.sample(s, -street.halfWidth - .62), kind: 4, height })
  }
}

// The marquee, not the lobby wall, accounts for the projection in the
// roof survey. Place the doors back in line with the storefronts.
const bend = { x: 1309, z: -268 }
const south = bearing(bend, { x: 1321.5, z: -98.75 })
export const theatreYaw = south + Math.PI / 2
export const theatreDoors = offset(bend, south, 46.87, -10.8)

export const theatreLot = (polygon: Int16Array) => polygon[0] === 1348.5 * 4 && polygon[1] === -208.75 * 4

export function theatreFrontage(polygon: Int16Array) {
  if (!theatreLot(polygon)) return
  for (let i = 0; i < polygon.length; i += 2) {
    const x = polygon[i] / 4 - theatreDoors.x, z = polygon[i + 1] / 4 - theatreDoors.z
    const along = x * Math.sin(south) - z * Math.cos(south)
    if (x > 2) continue
    const p = offset(theatreDoors, south, along, Math.abs(along) > 7 ? 0 : -1.05)
    polygon[i] = Math.round(p.x * 4)
    polygon[i + 1] = Math.round(p.z * 4)
  }
}
