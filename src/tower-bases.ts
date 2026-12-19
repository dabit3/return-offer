import type { Building } from './city'
import type { Point } from './math'
import type { XYZ } from './scenery'

// The survey bounding boxes include the corner projections. The actual
// ground-level enclosures are set back behind columns on both buildings.
export function towerPose(b: Building) {
  // Leave a pedestrian passage along the adjoining transit centre.
  if (b.code === 2) return { x: b.x - .8, z: b.z - .8, yaw: .798 }
  return { x: b.x - .25, z: b.z + 2.85, yaw: .15 }
}

export const podium = { width: 29.6, depth: 26, inset: 1.8, exponent: 3.5, post: .38, soffit: 9.69 }
export const pyramid = { core: 18, half: 25, setback: 24, bays: 6, brace: 1.28, foot: -1.8, apex: 14, soffit: 12.775 }

// Equiangular rays meet a rounded rectangle at the base and an almost
// circular crown. Use the same profile for the glazing and the colonnade.
export function salesforceRing(y: number, extra = 0): XYZ[] {
  const taper = Math.max(0, y / 326) ** 2.15
  const power = podium.exponent - 1.17 * taper
  const width = podium.width - 12.2 * taper + extra
  const depth = podium.depth - 8.6 * taper + extra
  return Array.from({ length: 65 }, (_, i) => {
    const angle = (i % 64) * Math.PI / 32
    const c = Math.cos(angle), s = Math.sin(angle)
    const scale = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power)
    return [width * c * scale, y, depth * s * scale]
  })
}

export const columns = salesforceRing(0, -.53).filter((_, i) => i < 64 && i % 2 === 0)

// Quarter-metre coordinates, clockwise like the city's building contours.
// Each hall spans eight sections on the ellipse or two on the square.
export function lobbyPlan(b: Building) {
  const { x, z, yaw } = towerPose(b)
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const points: number[] = []
  function corner(u: number, v: number) {
    points.push(4 * (x + c * u + s * v), 4 * (z - s * u + c * v))
  }
  if (b.code === 2) {
    // Keep the entrance doors on the axes of the four street elevations.
    const ring = salesforceRing(0, -podium.inset)
    for (let i = 0; i < 64; i++) {
      const [u, , v] = ring[(68 - i) % 64]
      corner(u, v)
    }
  } else {
    const d = pyramid.core
    for (let i = 0; i < 4; i++) corner(d, d - i * d / 2)
    for (let i = 0; i < 4; i++) corner(d - i * d / 2, -d)
    for (let i = 0; i < 4; i++) corner(-d, -d + i * d / 2)
    for (let i = 0; i < 4; i++) corner(-d + i * d / 2, d)
  }
  return points
}

export function towerContact(b: Building, p: Point, radius: number, height: number) {
  const { x, z, yaw } = towerPose(b)
  const dx = p.x - x, dz = p.z - z
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const u = dx * c - dz * s, v = dx * s + dz * c
  if (b.code === 2) {
    const { width, depth, inset, exponent, post } = podium
    const a = Math.abs(u) / (width - inset + radius)
    const d = Math.abs(v) / (depth - inset + radius)
    if (a ** exponent + d ** exponent <= 1) return true
    return columns.some(([x, , z]) => (u - x) ** 2 + (v - z) ** 2 < (post + radius) ** 2)
  }
  const { core, half, setback, bays, brace, foot, apex } = pyramid
  const a = Math.abs(u), d = Math.abs(v)
  if (Math.max(a, d) < core + radius) return true
  // Test both faces at corners. The foot of the last diagonal projects
  // past the return wall, where an outer-square test would miss it.
  const span = 2 * half / bays
  const clearance = radius + brace / 2
  const spread = ((height || 1.7) - foot) / (apex - foot) * span / 2
  function meetsBrace(across: number, along: number) {
    if (Math.abs(across - setback) > clearance || along > half + clearance) return false
    const nearest = Math.round(along / span) * span
    const distance = Math.abs(along - nearest)
    // A camera probes a single elevation. On foot include everything
    // from the ground up to shoulder height.
    return height > 0 ? Math.abs(distance - spread) <= clearance : distance <= spread + clearance
  }
  return meetsBrace(a, d) || meetsBrace(d, a)
}
