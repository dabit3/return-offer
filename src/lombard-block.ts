import type { City } from './city'
import type { Collision, Wall } from './collision'
import { clamp, mix, offset } from './math'

// The walking routes run straight down the property lines, not around the
// eight bends. Local s goes from Hyde to Leavenworth, d points south.
const center = { x: 2750, z: -4675.125 }
export const downhill = 1.414
const dx = Math.sin(downhill), dz = -Math.cos(downhill)
export const hill = (s: number, d: number) => offset(center, downhill, s, d)
export const crookedBlock = (id: string) => id === '8449000' || id === '8448000'
export function lombardHomes(x: number, z: number) {
  return Math.abs(x - center.x) < 76 && Math.abs(z - center.z) < 44 &&
    Math.abs((z - center.z) * dx - (x - center.x) * dz) < 29
}

// The roof survey overhangs the south walk and even clips the carriageway
// on three bends. Set back those fronts before indexing walls or collisions.
export function lombardFrontage(polygon: Int16Array) {
  if (!lombardHomes(polygon[0] / 4, polygon[1] / 4)) return
  for (let i = 0; i < polygon.length; i += 2) {
    const x = polygon[i] / 4 - center.x, z = polygon[i + 1] / 4 - center.z
    const s = x * dx + z * dz, d = z * dx - x * dz
    if (Math.abs(s) > 66 || d < 7 || d > 16) continue
    const p = hill(s, mix(12.25, 16, (d - 7) / 9))
    polygon[i] = Math.round(4 * p.x)
    polygon[i + 1] = Math.round(4 * p.z)
  }
}

// Leave the entrance to Montclair Terrace open on the north side.
export const flights = [
  { start: -66, end: -25, d: -10.55 },
  { start: -4, end: 66, d: -10.55 },
  { start: -66, end: 66, d: 10.98 },
]
export const halfWalk = .92
export const railOffset = (d: number) => d - Math.sign(d) * (halfWalk - .06)
export const treadDepth = (length: number) => length / Math.ceil(length / .55)

export function treadHeight(city: City, s: number, d: number) {
  const p = hill(s, d)
  return city.terrainHeight(p.x, p.z) + .045
}

export function gardenClearance(city: City) {
  const upper = city.streets.get('8449000')!, lower = city.streets.get('8448000')!
  const terrace = city.streets.get('9264000')!
  return (p: { x: number, z: number }) => Math.min(
    Math.min(upper.closest(p).distance, lower.closest(p).distance) - 2.55,
    terrace.closest(p).distance - terrace.halfWidth,
  )
}

// One-metre planting rows, shared by the shrubs and jumpable bed colliders.
export function plantingRows(city: City) {
  const clearance = gardenClearance(city)
  const rows: { start: number, end: number, d: number }[] = []
  for (let d = -9; d <= 9; d++) {
    let start = -65
    for (let s = start; s <= 65; s++) {
      if (s < 65 && clearance(hill(s, d)) > .8) continue
      if (s > start) rows.push({ start, end: s - 1, d })
      start = s + 1
    }
  }
  return rows
}

export function lombardWalk(city: City, collision: Collision) {
  if (!city.streets.has('8449000') || !city.streets.has('8448000') || !city.streets.has('9264000')) return
  const walls: Wall[] = []
  for (const { start, end, d } of flights) {
    const a = hill(start, d), b = hill(end, d)
    const depth = treadDepth(end - start)
    city.addSurface(a.x - 2, b.z - 2, b.x + 2, a.z + 2, {
      height(x, z, terrain) {
        const u = (x - a.x) * dx + (z - a.z) * dz
        const v = (z - a.z) * dx - (x - a.x) * dz
        const edge = Math.min(u, end - start - u, halfWalk - Math.abs(v))
        if (edge <= 0) return 0
        // Round each riser over a shoe length so a slow uphill step never
        // exceeds the runner's maximum climb, even at high frame rates.
        const riser = Math.round(u / depth) * depth
        const top = treadHeight(city, start + Math.max(0, riser - depth), d + v)
        const next = treadHeight(city, start + riser, d + v)
        const walk = mix(top, next, clamp(.5 + (u - riser) / .34, 0, 1))
        return (walk - terrain) * Math.min(1, edge / .38)
      },
    })
    walls.push({ ...hill((start + end) / 2, railOffset(d)), yaw: downhill, halfLength: (end - start) / 2,
      radius: .05, height: 1.04 })
  }
  for (const { start, end, d } of plantingRows(city)) {
    walls.push({ ...hill((start + end) / 2, d), yaw: downhill, halfLength: (end - start) / 2 + .46,
      radius: .46, height: .77 })
  }
  collision.interiors.push({ ...center, yaw: downhill, radius: 12, halfLength: 68, ceiling: Infinity, walls })
}
