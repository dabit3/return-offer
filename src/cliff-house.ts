import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision, Wall } from './collision'
import type { Site } from './landmarks'
import { clamp } from './math'
import { glazeLandmark, type WindowReflection } from './reflection'

// The 1909 building and the north wing run parallel to Point Lobos Ave.
// Local +x faces the street, +z faces Ocean Beach. All heights are above sea level.
const angle = Math.PI / 8
const c = Math.cos(angle), s = Math.sin(angle)
const upper = 24.82, lower = 19.84
const palms = [-10.13, 5.13, -28.67, -36.1]
export const cliffHouse: Site = {
  name: 'Cliff House', x: -5633.6, z: -2045.7, range: 1900, models: [],
}

function point(u: number, v: number) {
  return { x: cliffHouse.x + u * c + v * s, z: cliffHouse.z - u * s + v * c }
}

export const giantCamera = { ...point(-19, 14), base: lower, door: point(-15.74, 13.5) }

for (const [i, z] of palms.entries()) {
  const p = point(8.554, z)
  cliffHouse.models.push(['fanpalm', p.x, upper + .93, p.z, 2.75, 4.26 - i * .21, 2.63, i * 2.4])
}

// Smooth the stair treads for continuous motion at any walking speed.
// The two flights beside the building share a two-metre middle landing.
function terrace(x: number, z: number, ground: number) {
  if (x < -24 || x > 27) return ground
  if (z < -46) {
    if (x < 21.9 || x > 25.1 || z < -78.8) return ground
    const d = -z - 46
    const y = upper - 3.92 * clamp(d / 9, 0, 1) - 4.23 * clamp((d - 11.2) / 9, 0, 1)
      - 4.97 * clamp((d - 22.4) / 10, 0, 1)
    return y + (ground - y) * clamp((d - 32.4) / .4, 0, 1)
  }
  if (x <= -5 && z <= 19.5) return lower
  if (z > 16) return ground
  if (x < 7) {
    if (z < 10 && z > -40) return ground
    return lower + 2.49 * (clamp((x + 5) / 5, 0, 1) + clamp((x - 2) / 5, 0, 1))
  }
  const edge = Math.min(x - 17, Math.max(x - 26.5, z + 34))
  return upper + (ground - upper) * clamp(edge / .4, 0, 1)
}

// Install before restoring a save, even if the landmark is still streaming.
export function cliffWalk(city: City, collision: Collision) {
  const { x, z } = cliffHouse
  city.addSurface(x - 56, z - 84, x + 34, z + 30, {
    height(px, pz, ground) {
      const u = (px - x) * c - (pz - z) * s
      const v = (px - x) * s + (pz - z) * c
      return terrace(u, v, ground) - ground
    },
  })

  const walls: Wall[] = []
  function block(u: number, v: number, width: number, depth: number, height: number, yaw = 0) {
    walls.push({ ...point(u, v), radius: width / 2, halfLength: depth / 2, yaw: -angle - yaw, height })
  }
  block(-3.5, -3.5, 22, 28.04, 14.8)
  block(-3.5, -28.64, 21.48, 23.4, 12)
  block(-19, 14, 4.81, 7.13, 4.25)
  block(-16.23, 14, .92, 4.73, 2.62)
  block(-23.85, -13.25, .37, 65.5, 1.18)
  block(-14.5, 19.34, 19, .37, 1.18)
  block(-14.5, -45.84, 19, .37, 1.18)
  block(-5.16, 17.76, .36, 3.43, 1.18)
  block(12, 15.84, 10, .37, 1.18)
  block(14.45, -45.84, 14.94, .37, 1.18)
  block(25.78, -45.84, 1.45, .37, 1.18)
  for (const v of [-45.89, -40.71, 10.71, 15.89]) block(1, v, 12, .24, 1.12)
  for (const u of [22.01, 24.99]) block(u, -62.2, .24, 32.4, 1.12)

  for (const v of palms) block(8.554, v, 1.52, 1.52, 1.07)
  for (const v of [-34.7, -13.75, 6.99]) block(15.274, v, .28, .28, 4.9)
  for (const v of [-28, -24, -20, -16, -10, -6, -2, 2, 10, 14]) block(16.53, v, .37, .37, .97)
  for (const v of [3.9, -25]) block(-22.86, v, .64, 2, .87)
  for (const v of [-14, -3]) block(-15.7, v, .64, 2, .87)
  block(12.17, 14.77, 2, .64, .87)
  block(11.2, -44.9, 2, .64, .87)
  block(9.5, 11.39, 1.42, .23, 1.41, .44)
  block(20.2, -44.25, 1.42, .23, 1.41)
  collision.interiors.push({ ...point(1, -30), yaw: -angle, radius: 28, halfLength: 51, ceiling: Infinity, walls })
}

export function buildCliffHouse(assets: Assets, windows: WindowReflection) {
  // This model is already in surveyed metres, including its eccentric origin.
  const house = assets.models.cliffhouse.scene.clone()
  house.position.set(cliffHouse.x, 0, cliffHouse.z)
  house.rotation.y = angle
  windows.addLandmark([point(-14.35, 10.35), point(7.39, 10.35), point(7.39, -40.18), point(-14.35, -40.18)])
  return glazeLandmark(house, windows, new T.Vector2(9, 4.5))
}
