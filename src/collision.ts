import type { Building, City } from './city'
import type { Point } from './math'
import { clamp, distance, offset } from './math'
import { podium, pyramid, towerContact } from './tower-bases'

export const marineRail = 8.45

export interface Obstacle extends Point {
  yaw: number
  radius: number
  halfLength: number
  height?: number
}

// A surveyed outcrop may be buried by a terrace at one end, exposed at
// the other. Its top is absolute, while props stand on the local ground.
export type Wall = Obstacle & ({ height: number } | { bottom?: number, top: number })

interface Interior extends Obstacle {
  ceiling: number
  // Patios and covered steps limit the camera like a room does, but stand in the open air.
  outdoors?: boolean
  walls: Wall[]
}

function footprint(p: Point, b: Building, radius: number, height: number) {
  const poly = b.polygon
  if ((p.x - b.x) ** 2 + (p.z - b.z) ** 2 > (b.radius + radius) ** 2) return false
  if ((b.code === 2 && height < podium.soffit) || (b.code === 3 && height < pyramid.soffit)) {
    return towerContact(b, p, radius, height)
  }
  let inside = false
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const x = poly[j] / 4
    const z = poly[j + 1] / 4
    const dx = poly[i] / 4 - x
    const dz = poly[i + 1] / 4 - z
    const t = clamp(((p.x - x) * dx + (p.z - z) * dz) / (dx * dx + dz * dz || 1), 0, 1)
    if ((p.x - x - t * dx) ** 2 + (p.z - z - t * dz) ** 2 < radius * radius) return true
    if (z > p.z !== z + dz > p.z && p.x < x + dx * (p.z - z) / dz) inside = !inside
  }
  return inside
}

export function clearance(p: Point, obstacle: Obstacle, range: number) {
  const dx = p.x - obstacle.x
  const dz = p.z - obstacle.z
  if (dx * dx + dz * dz > (range + obstacle.halfLength + obstacle.radius) ** 2) return Infinity
  const s = Math.sin(obstacle.yaw)
  const c = Math.cos(obstacle.yaw)
  const corner = Math.min(0.27, obstacle.radius, obstacle.halfLength)
  const across = Math.max(0, Math.abs(dx * c + dz * s) - obstacle.radius + corner)
  const along = Math.max(0, Math.abs(dx * s - dz * c) - obstacle.halfLength + corner)
  return Math.sqrt(across * across + along * along) - corner
}

export function touches(p: Point, obstacle: Obstacle, radius: number) {
  return clearance(p, obstacle, radius) < radius
}

export function overlaps(body: Obstacle, other: Obstacle) {
  const length = body.halfLength - body.radius
  const steps = Math.max(2, Math.ceil(length * 2 / body.radius))
  for (let i = 0; i <= steps; i++) {
    if (touches(offset(body, body.yaw, length * (2 * i / steps - 1)), other, body.radius)) return true
  }
  return false
}

function nearbyFreePoint(origin: Point, free: (p: Point) => boolean) {
  for (let r = 0.5; r < 42; r += 0.6) {
    for (let j = 0; j < 18; j++) {
      const p = offset(origin, j * Math.PI / 9, r)
      if (free(p)) return p
    }
  }
}

export class Collision {
  private city: City
  objects = new Set<Obstacle>()
  // Only streetcars stop for these. Nothing else can bump into them.
  readonly railStops = new Set<Obstacle>()
  readonly crowd: Point[] = []
  interiors: Interior[] = []
  private structures = new Map<number, Building[]>()

  constructor(city: City, map?: Collision) {
    this.city = city
    if (map) {
      this.structures = map.structures
      return
    }
    // Large footprints can straddle several cells. Index by occupied cells for camera and body queries.
    for (const block of city.blocks.values()) {
      for (const b of block.buildings) {
        const left = Math.floor((b.x - b.radius) / 24)
        const right = Math.floor((b.x + b.radius) / 24)
        const bottom = Math.floor((b.z + b.radius) / 24)
        for (let x = left; x <= right; x++) {
          for (let z = Math.floor((b.z - b.radius) / 24); z <= bottom; z++) {
            const id = x * 1024 + z
            const buildings = this.structures.get(id)
            if (buildings) buildings.push(b)
            else this.structures.set(id, [b])
          }
        }
      }
    }
  }

  building(p: Point, radius: number, height = 0) {
    for (let x = Math.floor((p.x - radius) / 24); x <= (p.x + radius) / 24; x++) {
      for (let z = Math.floor((p.z - radius) / 24); z <= (p.z + radius) / 24; z++) {
        const nearby = this.structures.get(x * 1024 + z)
        if (!nearby) continue
        for (const b of nearby) {
          if (height < b.height && footprint(p, b, radius, height)) return b
        }
      }
    }
  }

  scenery(p: Point, radius: number, height: number, floor?: number) {
    for (const room of this.interiors) {
      if (!touches(p, room, radius)) continue
      if (height >= room.ceiling - radius) return true
      for (const item of room.walls) {
        if (!touches(p, item, radius)) continue
        if ('top' in item) {
          const y = (floor ?? this.city.ground(p)) + height
          if (item.bottom === undefined) {
            if (y <= item.top) return true
          } else if (floor === undefined) {
            if (y >= item.bottom && y <= item.top) return true
          } else if (y + .18 < item.top && y + 1.68 > item.bottom) {
            // Test the body above the tread. The radius overlaps the next
            // riser on an incline, even when both feet are clear of it.
            return true
          }
        } else if (height <= item.height) return true
      }
    }
    for (const block of this.city.nearby(p, radius + 2.2)) {
      for (const pylon of block.poles) {
        if (height < (pylon.height ?? 7) && (pylon.x - p.x) ** 2 + (pylon.z - p.z) ** 2 < (radius + 0.14) ** 2) return true
      }
      for (const pole of block.corners) {
        if ((pole.x - p.x) ** 2 + (pole.z - p.z) ** 2 < (radius + 0.12) ** 2) return true
      }
      for (const item of block.fixtures) {
        if (item.height >= height && touches(p, item, radius)) return true
      }
      for (const tree of block.trees) {
        if (tree.height < height || (tree.x - p.x) ** 2 + (tree.z - p.z) ** 2 > (radius + tree.height * 0.033) ** 2) continue
        if (p.z < -5378 && p.x < -1870 && p.x > -2360 && this.city.ground(tree) < 4.1) continue
        return true
      }
    }
    return false
  }

  indoors(p: Point) {
    return this.interiors.some(room => room.ceiling < Infinity && !room.outdoors && touches(p, room, 0))
  }

  // The bodies a camera within reach of a point could touch, for casting many rays at once.
  around(p: Point, reach: number) {
    const near: Obstacle[] = []
    for (const body of this.objects) {
      if (body.height !== undefined && distance(p, body) < reach + body.radius + body.halfLength) near.push(body)
    }
    return near
  }

  cameraBlocked(p: Point, height: number, ignore?: Obstacle, bodies: Iterable<Obstacle> = this.objects) {
    for (const body of bodies) {
      if (body !== ignore && body.height !== undefined && height < body.height + 0.15 && touches(p, body, 0.2)) return true
    }
    return this.building(p, 0.23, height) || this.scenery(p, 0.18, height - 0.08)
  }

  blocked(p: Point, radius = 0.32, ignore?: Obstacle, jumping = false, floor?: number, airborneY?: number) {
    if (Math.abs(p.x) > 8000 || p.z > 5720 || p.z < -8050) return true
    if ((floor ?? this.city.ground(p)) < Math.max(0.24, this.city.waterLevel(p) + 0.055) || this.building(p, radius)) return true
    for (const body of this.objects) {
      if (body === ignore || !touches(p, body, radius)) continue
      if (airborneY !== undefined && body.height !== undefined &&
        airborneY > this.city.ground(body) + body.height + 0.15) continue
      return true
    }
    if (this.scenery(p, radius, jumping ? 0.92 : 0, floor ?? this.city.ground(p))) return true
    if (!jumping && p.x < -1880 && p.x > -2370 && p.z < -5370) {
      const road = this.city.streets.get('19507000')!
      const { distance: d, s } = road.closest(p)
      if (s > 12 && s < road.length - 69 && d > 4.7 && d < 10) {
        const center = road.sample(s)
        const side = Math.cos(center.yaw) * (p.x - center.x) + Math.sin(center.yaw) * (p.z - center.z)
        if (Math.abs(side - marineRail) < radius + 0.18 || Math.abs(side + 5.68) < radius + 0.09) return true
      }
    }
    return false
  }

  fits(body: Obstacle, p: Point, yaw: number, airborneY?: number) {
    const length = body.halfLength - body.radius
    const radius = body.radius * 0.97
    const steps = Math.max(2, Math.ceil(length * 2 / radius))
    const ground = this.city.ground(p)
    for (let i = 0; i <= steps; i++) {
      const q = offset(p, yaw, length * (2 * i / steps - 1))
      if (this.blocked(q, radius, body, false, undefined, airborneY)) return false
      if (Math.abs(this.city.ground(q) - ground) > length * 0.53 + 0.12) return false
    }
    return true
  }

  freeVehiclePosition(body: Obstacle) {
    return nearbyFreePoint(body, p => this.fits(body, p, body.yaw))
  }

  move(p: Point, dx: number, dz: number, jumping: boolean, previousFloor?: number) {
    const startY = this.city.ground(p, previousFloor)
    const valid = (q: Point) => {
      const floor = this.city.ground(q, startY)
      const climb = floor - startY
      return climb < distance(p, q) * 1.1 + 0.009 && !this.blocked(q, 0.3, undefined, jumping, floor)
    }
    // Project the footstep out of a passerby's personal space. Sliding
    // along the tangent lets two people pass on a narrow sidewalk.
    const goal = { x: p.x + dx, z: p.z + dz }
    for (const person of this.crowd) {
      const span = distance(person, goal)
      if (span >= 0.62 || span < 0.001) continue
      goal.x = person.x + (goal.x - person.x) * 0.62 / span
      goal.z = person.z + (goal.z - person.z) * 0.62 / span
    }
    if (valid(goal)) return goal
    if (dx !== 0 && valid({ x: goal.x, z: p.z })) return { x: goal.x, z: p.z }
    if (dz !== 0 && valid({ x: p.x, z: goal.z })) return { x: p.x, z: goal.z }
    return { x: p.x, z: p.z }
  }

  safePoint(origin: Point, radius = 0.32, floor?: number): Point {
    const free = (p: Point) => !this.blocked(p, radius, undefined, false, this.city.ground(p, floor))
    if (free(origin)) return { x: origin.x, z: origin.z }
    return nearbyFreePoint(origin, free) ?? { x: -1921, z: -5407 }
  }
}
