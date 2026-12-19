import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision, Wall } from './collision'
import { clamp, type Point } from './math'
import { glazeLandmark, type WindowReflection } from './reflection'

// Local X runs up Steiner toward Grove. The front steps of 722 through 710
// face the park along +Z. Each landing is level across the hillside.
const angle = -Math.PI / 2 + .158
const c = Math.cos(angle), s = Math.sin(angle)
const entries = [-25.748, -11.995, -9.105, -2.085, 4.935, 11.955, 18.975]
const foot = 10.31, landing = 7.25, door = 5.13

function point(site: Point, u: number, v: number) {
  return { x: site.x + u * c + v * s, z: site.z - u * s + v * c }
}

export function frontSteps(site: Point, city: City, collision: Collision) {
  for (const x of entries) {
    const start = point(site, x, foot)
    const base = city.terrainHeight(start.x, start.z)
    city.addSurface(start.x - 7, start.z - 7, start.x + 7, start.z + 7, {
      height(px, pz, ground) {
        const u = (px - start.x) * c - (pz - start.z) * s
        const v = (px - start.x) * s + (pz - start.z) * c
        if (Math.abs(u) > 1.04 || v > .25 || v < door - foot) return 0
        // Smooth the twelve risers, blending the downhill edge of the
        // bottom tread into the cross slope of the sidewalk.
        const ascent = clamp((.13 - v) / (foot - landing), 0, 1)
        return (base - ground) * clamp(ascent * 5, 0, 1) + ascent * 2.061
      },
    })
    const walls: Wall[] = []
    for (const side of [-1, 1]) {
      walls.push({
        ...point(site, x + side * 1.045, (foot + door) / 2),
        yaw: -angle, radius: .12, halfLength: (foot - door) / 2 + .08, top: base + 3,
      })
    }
    collision.interiors.push({
      ...point(site, x, (foot + door) / 2), yaw: -angle, radius: 1.26, halfLength: 2.89,
      ceiling: 2.98, walls,
    })
  }
}

export function paintedLadies(site: Point, assets: Assets, windows: WindowReflection) {
  const row = assets.models.postcard.scene.clone()
  row.position.set(site.x, 0, site.z)
  row.rotation.y = angle
  // The front panes of the projecting bays share a plane across all seven
  // lots. The white apartments on the corner stand closer to the sidewalk.
  windows.addLandmark([
    point(site, -27.32, 8.17), point(site, 24.45, 8.17),
    point(site, 24.45, -8.16), point(site, -27.32, -8.16),
  ])
  windows.addLandmark([
    point(site, 25.97, 10.38), point(site, 58.08, 10.38),
    point(site, 58.08, -3.98), point(site, 25.97, -3.98),
  ])
  return glazeLandmark(row, windows, new T.Vector2(4.86, 3.55))
}
