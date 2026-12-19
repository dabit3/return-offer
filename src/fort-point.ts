import type { Assets } from './assets'
import type { City } from './city'
import type { Collision, Wall } from './collision'
import { clamp, type Point } from './math'

type Ring = [number, number][]

export interface FortPlan {
  apron: Ring
  perimeter: Ring
  solids: [x: number, z: number, yaw: number, width: number, depth: number, bottom: number, top: number][]
}

// Local X follows the south wall. The parade is below the parking apron.
const angle = Math.atan2(2, 3)
const c = Math.cos(angle), s = Math.sin(angle)
const base = 2.76, tier = 4.03

function inside(x: number, z: number, ring: Ring) {
  let hit = false
  let a = ring[ring.length - 1]
  for (const b of ring) {
    if ((a[1] > z) !== (b[1] > z) && x < a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])) hit = !hit
    a = b
  }
  return hit
}

function level(u: number, v: number, floor: number) {
  // The three cast-iron flights stack directly above one another. Use the
  // closest ramp to the feet so a jump can't switch the current floor.
  if (v >= -15.45 && v <= -13.06 && u >= 14.8 && u <= 22) {
    const ascent = (u - 14.8) / 7.2
    return ascent + clamp(Math.round((floor - base) / tier - ascent), 0, 2)
  }
  const n = clamp(Math.round((floor - base) / tier), 0, 3)
  if (n && v < -15.45 && v > -34 && u > -7.75 + (v + 34) * (-13.25 / 23.25)) {
    // The central parade ground is open to the sky.
    const east = v < -25.7 ? 30 + (v + 34) * 5.35 / 8.3 : 27 - (v + 10.75) * 8.35 / 14.95
    if (u < east) return 0
  }
  return n
}

export function fortWalk(site: Point, plan: FortPlan, city: City, collision: Collision) {
  city.addSurface(-2452, -5670, -2317, -5554, {
    height(x, z, terrain, floor = base) {
      if (!inside(x, z, plan.apron)) return 0
      const u = (x - site.x) * c - (z - site.z) * s
      const v = (x - site.x) * s + (z - site.z) * c
      if (v >= 0 && v < 3.56 && Math.abs(u - 7.4) < 1.75) return base + .44 * v / 3.56 - terrain
      if (!inside(u, v, plan.perimeter)) return 3.2 - terrain
      return base + tier * level(u, v, floor) - terrain
    },
  })

  const walls: Wall[] = plan.solids.map(([u, v, yaw, width, depth, low, high]) => ({
    x: site.x + u * c + v * s, z: site.z - u * s + v * c, yaw: -angle - yaw,
    radius: width / 2, halfLength: depth / 2, bottom: base + low, top: base + high,
  }))
  collision.interiors.push({ ...site, radius: 74, halfLength: 84, yaw: 0, ceiling: Infinity, walls })
}

export function buildFort(site: Point, assets: Assets) {
  const fort = assets.models.fortpoint.scene.clone()
  fort.position.set(site.x, base, site.z)
  fort.rotation.y = angle
  return fort
}
