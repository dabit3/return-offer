import * as T from 'three'
import type { Building, Corner } from './city'
import type { Scenery, XYZ } from './scenery'
import type { ShopSigns } from './shop-signs'

// Northwest corner, 1500 Haight. The survey includes the hip roof in
// the height of the Doolan-Larson House above the shops.
export const doolanLarson = (b: Building) => b.x === 248.5 && b.z === -1124.5
export const clockCorner = (p: Corner) => p.control.cross === 'Haight St'
  && Math.abs(p.x - 263.1) < 1 && Math.abs(p.z + 1117.7) < 1

const roof = new T.BufferGeometry()
roof.setAttribute('position', new T.Float32BufferAttribute([
  -1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1, -.36, 1, 0, .36, 1, 0,
], 3))
roof.setIndex([0, 5, 1, 5, 0, 4, 1, 5, 2, 2, 4, 3, 4, 2, 5, 3, 4, 0])
const hip = roof.toNonIndexed()
hip.computeVertexNormals()
const arch = new T.CylinderGeometry(1, 1, 1, 20, 1, false, Math.PI / 2, Math.PI)

export function haightHouse(parts: Scenery, trim: Scenery, signs: ShopSigns, b: Building, top: number) {
  const yaw = .155, c = Math.cos(yaw), s = Math.sin(yaw)
  const at = (x: number, y: number, z: number): XYZ => [b.x + c * x + s * z, top + y, b.z - s * x + c * z]
  const ivory = 0xeeeae2, slate = 0x574f46, iron = 0x2c302e
  parts.solid(hip, at(0, .1, 0), [8.68, 2.19, 5.65], slate, yaw)
  parts.box(at(0, 2.3, 0), [6.41, .09, .16], slate, yaw)
  parts.box(at(0, .02, 0), [17.38, .22, 11.31], ivory, yaw)
  for (const side of [-1, 1]) {
    parts.box(at(0, 1.03, side * 3.22), [2.05, 1.65, 1.83], ivory, yaw)
    parts.box(at(0, 1.38, side * 4.15), [1.56, 1.07, .09], iron, yaw)
    for (let j = 0; j < 6; j++) trim.box(at(0, 1 + j * .146, side * 4.23), [1.56, .045, .09], slate, yaw)
    parts.solid(arch, at(0, 1.85, side * 3.24), [1.14, 2.18, .65], ivory, yaw, Math.PI / 2)
    trim.solid(arch, at(0, 1.87, side * 4.34), [.91, .06, .46], slate, yaw, Math.PI / 2)
  }

  // Holcombe Jewelers' projecting clock has been stopped at 4:20 for years.
  const angle = yaw + Math.PI / 4
  const face = (x: number, y: number, d: number): XYZ => at(8.54 + (x + d) * Math.SQRT1_2,
    y - 6.3, 5.62 + (d - x) * Math.SQRT1_2)
  parts.box(face(0, 0, -.56), [.19, .96, .96], iron, angle)
  parts.box(face(0, 0, 0), [1.64, 1.64, .33], iron, angle)
  signs.dial(face)
  for (const y of [-.83, .83]) parts.box(face(0, y, 0), [1.81, .078, .51], iron, angle)
  const radial = (hour: number, r: number) => face(Math.sin(hour * Math.PI / 6) * r, Math.cos(hour * Math.PI / 6) * r, .21)
  for (const [hour, r] of [[4, .54], [4 + 1 / 3, .37]]) trim.beam(radial(hour, -.06), radial(hour, r), .052, iron)
  trim.box(face(0, 0, .22), [.19, .19, .046], iron, angle)
}

// Matching Palladian windows on the two street elevations.
export function haightWindows(trim: Scenery, cx: number, cz: number, yaw: number, top: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const at = (u: number, y: number, d: number): XYZ => [cx + c * u + s * d, top - 5.77 + y, cz - s * u + c * d]
  const paint = 0xeeeae2, glass = 0x383d3e
  trim.box(at(0, 1.18, .115), [3.89, 2.95, .252], paint, yaw)
  trim.solid(arch, at(0, 1.72, .29), [.728, .16, .728], paint, yaw, Math.PI / 2)
  trim.solid(arch, at(0, 1.72, .376), [.59, .023, .59], glass, yaw, Math.PI / 2)
  for (const side of [-1, 0, 1]) {
    const x = side * 1.23, w = side ? .76 : 1.18
    trim.box(at(x, .86, .255), [w, 1.72, .04], glass, yaw)
    trim.box(at(x, .86, .291), [w, .051, .05], paint, yaw)
    trim.box(at(x, -.054, .294), [w + .22, .126, .32], paint, yaw)
    trim.box(at(x, 1.733, .294), [w + .24, .102, .24], paint, yaw)
    for (const edge of [-1, 1]) {
      trim.box(at(x + edge * (w / 2 + .05), .86, .286), [.098, 1.72, .14], paint, yaw)
    }
  }
}
