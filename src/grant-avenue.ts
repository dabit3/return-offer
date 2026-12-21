import * as T from 'three'
import type { Building } from './city'
import { offset } from './math'
import type { Scenery, XYZ } from './scenery'

const lacquer = 0x962f21, red = 0xc3492c, gilt = 0xe9b65b, jade = 0x296759, soot = 0x30312b
const crossroads = { x: 3881.75, z: -3603.75 }
const grant = -.159

// Both towers face the intersection from the west side of Grant. Identify
// their surveyed envelopes rather than relying on the order in the tile.
export function grantCorner(b: Building) {
  if (Math.abs(b.x - 3863.5) < .5 && Math.abs(b.z + 3580.125) < .5) return 'Sing Fat'
  if (Math.abs(b.x - 3860.5) < .5 && Math.abs(b.z + 3622.875) < .5) return 'Sing Chong'
}

// The hips lift at the corners. Model the underside too: on the sidewalk
// most of the silhouette is the soffit and rolled edge of each tier.
function pavilionRoof() {
  const positions: number[] = [], indices: number[] = []
  const tiles = 28
  const spans = tiles * 4
  for (let side = 0; side < 4; side++) {
    const c = Math.cos(side * Math.PI / 2), s = Math.sin(side * Math.PI / 2)
    for (let j = 0; j <= 10; j++) {
      const t = j < 2 ? 1 - j : (j - 2) / 8
      const r = 1 - .96 * t
      for (let i = 0; i <= spans; i++) {
        const a = 2 * i / spans - 1
        const arch = .26 * a ** 4 * r ** 3
        const roll = .032 * (1 + Math.cos(i * Math.PI / 2)) * r
        const y = arch + t ** 1.76 + (j < 2 ? -.125 : roll)
        const n = positions.length / 3
        positions.push(r * (c * a + s), y, r * (c - s * a))
        if (i && j) indices.push(n - spans - 2, n - spans - 1, n, n - spans - 2, n, n - 1)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

let roof: T.BufferGeometry | undefined
export function pagoda(parts: Scenery, trim: Scenery, name: string, top: number) {
  const north = name === 'Sing Chong'
  const center = north ? offset(crossroads, grant, 15.35, -7.38) : offset(crossroads, grant, -11.04, -6.7)
  const at = (x: number, y: number, z: number): XYZ => {
    const p = offset(center, grant, -z, x)
    return [p.x, y, p.z]
  }
  let y = top - .4
  let radius = north ? 2.12 : 1.93
  for (let i = 0; i < (north ? 3 : 2); i++) {
    const height = i === 0 ? 2.22 : 1.72
    const wall = north ? 0xe4b354 : 0xe5d4b5
    parts.box(at(0, y + height / 2, 0), [2 * radius, height, 2 * radius], wall, -grant)
    for (let side = 0; side < 4; side++) {
      const yaw = -grant + side * Math.PI / 2
      const panel = (u: number, h: number, depth: number, w: number, rise: number, thick: number, color: number) => {
        const p = offset(center, -yaw, -radius - depth, u)
        trim.box([p.x, y + h, p.z], [w, rise, thick], color, yaw)
      }
      panel(0, .57 * height, .012, 1.78 * radius, height * .6, .046, 0x263235)
      for (let j = -4; j <= 4; j++) {
        panel(j * radius * .22, height * .57, .053, .057, height * .6, .075, gilt)
      }
      for (const h of [.27, .72, .87]) panel(0, height * h, .081, 1.86 * radius, .074, .08, lacquer)
      for (const sign of [-1, 1]) {
        panel(sign * radius * .96, height / 2, .048, .16, height, .23, red)
        panel(sign * radius * .96, height - .32, .14, .35, .17, .42, jade)
        panel(sign * radius * .96, height - .18, .18, .56, .1, .63, gilt)
      }
    }
    y += height
    const eave = radius * 1.58, rise = radius * .77
    parts.solid(roof ??= pavilionRoof(), at(0, y, 0), [eave, rise, eave], north ? jade : 0x7d432b, -grant)
    parts.box(at(0, y - .23, 0), [radius * 2.47, .21, radius * 2.47], lacquer, -grant)
    parts.box(at(0, y - .12, 0), [radius * 2.54, .065, radius * 2.54], gilt, -grant)
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const hip = (t: number) => {
        const r = 1 - .96 * t
        return at(x * eave * r, y + rise * (.26 * r ** 3 + t ** 1.76 + .064 * r), z * eave * r)
      }
      for (let k = 0; k < 6; k++) trim.beam(hip(k / 6), hip((k + 1) / 6), .105, gilt)
      trim.sphere(hip(0), [.09, .15, .09], gilt)
    }
    y += rise * (i === (north ? 2 : 1) ? 1 : .36)
    radius *= .82
  }
  parts.cylinder(at(0, y + .57, 0), .067, 1.44, soot)
  for (let i = 0; i < 4; i++) {
    const size = .25 - .046 * i
    parts.sphere(at(0, y + i * .31, 0), [size, size, size], gilt)
  }
}

export function grantGallery(parts: Scenery, trim: Scenery, a: T.Vector2, b: T.Vector2, yaw: number,
  bottom: number, top: number, north: boolean) {
  const span = a.distanceTo(b)
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const at = (u: number, y: number, d: number): XYZ => [a.x + u * c + d * s, y, a.y - u * s + d * c]
  const rail = north ? lacquer : jade
  const line = (y: number, d: number, h: number, w: number, color: number) =>
    parts.box(at(span / 2, y, d), [span + .24, h, w], color, yaw)
  line(top - .09, .38, .29, 1.15, lacquer)
  line(top - .23, .86, .083, .19, gilt)
  const tiles = Math.round(span / .178)
  for (let i = 0; i <= tiles; i++) {
    trim.tube(at(span * i / tiles, top + .51, -.14), at(span * i / tiles, top + .035, 1.04), .105,
      north ? 0x39695a : 0x995035)
  }
  const bays = Math.max(2, Math.round(span / 2.37))
  for (let y = top - 3.34; y >= bottom - .13; y -= 3.34) {
    line(y, .52, .18, 1.25, rail)
    line(y + .09, 1.13, .07, .09, gilt)
    line(y + .92, 1.07, .092, .12, rail)
    line(y + .72, 1.07, .048, .065, rail)
    for (let i = 0; i <= bays; i++) {
      const x = i * span / bays
      trim.box(at(x, y + 1.64, 1.06), [.134, 3.29, .134], rail, yaw)
      trim.box(at(x, y + 3.04, 1.06), [.35, .17, .21], gilt, yaw)
      trim.beam(at(x, y - .56, .07), at(x, y - .1, 1.02), .1, rail)
      if (i === bays) continue
      for (let k = 1; k < 10; k++) trim.box(at(x + k * span / (10 * bays), y + .47, 1.07), [.046, .85, .04], rail, yaw)
    }
  }
}
