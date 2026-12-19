import * as T from 'three'
import type { Scenery, XYZ } from './scenery'
import { openings } from './apartments'
import { clamp } from './math'

type PointOnWall = (along: number, y: number, depth: number) => XYZ

// Sweep a stepped casing around a measured opening. Each corner is mitred
// and the bevels have their own normals. The recess is left open to the
// parallax glass. All the houses in a block instance the same two profiles.
function casing(referenceWidth: number) {
  const positions: number[] = []
  const indices: number[] = []
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  const profile = [[.068, -.006], [.068, .067], [.054, .084], [.012, .084],
    [-.006, .061], [-.021, .061], [-.021, -.004]]
  for (let i = 1; i < profile.length; i++) {
    for (let j = 0; j < 4; j++) {
      const first = positions.length / 3
      for (const [offset, depth] of [profile[i - 1], profile[i]]) {
        for (const [x, y] of [corners[j], corners[(j + 1) % 4]]) {
          positions.push(x * (.5 + offset / referenceWidth), y * (.5 + offset / 1.72), depth)
        }
      }
      indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
    }
  }
  const frame = new T.BufferGeometry()
  frame.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  frame.setIndex(indices)
  frame.computeVertexNormals()
  return frame
}

const sash = casing(1.07)
const picture = casing(2.96)
const surround: Record<number, number> = {
  0: 0x463e36, 1: 0x694838, 2: 0xe6ded2, 3: 0x574f47, 4: 0x784130, 5: 0xe8dbbe,
  7: 0xdedfd6, 12: 0x433f38, 13: 0x304137, 15: 0x553a2b, 16: 0xece8de, 17: 0xf1e5cc,
  18: 0x614333, 19: 0xeae5dd, 20: 0xeee9e2, 22: 0x494139, 23: 0xe4e1dc, 25: 0xf0ece1,
  26: 0x474239, 27: 0xe3e1d4, 83: 0xe4d7c9, 84: 0xe9dfcc, 85: 0x493f39,
  86: 0x513428, 87: 0xbdc4c4, 88: 0x393a36,
}

function frame(parts: Scenery, center: XYZ, yaw: number, width: number, height: number, tile: number) {
  if (!surround[tile] || width < .34 || height < .59) return
  const broad = width > 1.96
  const depth = broad || tile === 0 || tile === 3 ? .66 : 1
  parts.solid(broad ? picture : sash, center, [width, height, depth], surround[tile], yaw)
}

// Each face of a projecting bay spans only part of the elevation. Constrain
// a sash to its own face so the casing never cuts across the angled cheek.
export function bayTrim(parts: Scenery, a: T.Vector2, b: T.Vector2, tile: number, from: number, to: number,
  top: number, bottom: number, elevationHeight: number) {
  const layout = openings[tile]
  const trim = surround[tile]
  if (!layout || !trim || to <= from) return
  const yaw = -Math.atan2(b.y - a.y, b.x - a.x)
  const length = a.distanceTo(b)
  for (const [left, right] of layout[0]) {
    const u = (left * .001 - from) / (to - from)
    const v = (right * .001 - from) / (to - from)
    const mid = (u + v) / 2
    if (mid < 0 || mid >= 1) continue
    const lo = Math.max(.046, u), hi = Math.min(.954, v)
    const p = a.clone().lerp(b, .5 * (lo + hi))
    for (const [head, foot] of layout[1]) {
      const y = top - foot * .001 * elevationHeight
      if (y < bottom + .05) continue
      const height = (foot - head) * .001 * elevationHeight
      const width = length * (hi - lo)
      if (width < .34 || height < .59) continue
      frame(parts, [p.x, y + height / 2, p.y], yaw, width, height, tile)
      const at = (level: number, depth: number): XYZ => [
        p.x + Math.sin(yaw) * depth, level, p.y + Math.cos(yaw) * depth,
      ]
      parts.box(at(y - .052, .061), [width + .16, .09, .196], trim, yaw)
      parts.box(at(y + height * .51, .034), [width, .057, .072], trim, yaw)
    }
  }
}

// The steel landings sit just below the sashes. Keep a ladder opening in
// each deck, with a folded drop ladder under the bottom landing.
function fireEscape(parts: Scenery, point: PointOnWall, yaw: number, center: number,
  width: number, levels: number[], color: number) {
  const half = width / 2
  const step = half - .52
  const at = (u: number, y: number, d: number) => point(center + u, y, d)
  for (const [i, y] of levels.entries()) {
    for (const depth of [.08, 1.03]) {
      parts.box(at(0, y, depth), [width + .03, .13, .066], color, yaw)
    }
    // Expanded metal and folded angle stock along the edges.
    parts.box(at(-.48, y, .55), [width - .96, .045, .92], 0x343532, yaw)
    for (const depth of [.18, .91]) {
      parts.box(at(step, y, depth), [1.02, .043, .17], color, yaw)
    }
    for (const sign of [-1, 1]) {
      const x = sign * half
      parts.box(at(x, y, .51), [.062, .133, 1.11], color, yaw)
      parts.beam(at(x, y - .05, 1.01), at(x, y - .68, 0), .053, color)
      parts.box(at(x, y - .42, .028), [.083, .86, .09], color, yaw)
      parts.box(at(x, y + .98, .51), [.056, .046, 1.08], color, yaw)
      for (let j = 1; j <= 4; j++) {
        parts.box(at(x, y + .5, j * .208), [.021, .98, .021], color, yaw)
      }
    }
    parts.box(at(0, y + .986, 1.03), [width + .07, .049, .064], color, yaw)
    parts.box(at(0, y + .157, 1.03), [width, .035, .036], color, yaw)
    const bars = Math.ceil(width / .16)
    for (let j = 0; j <= bars; j++) {
      const post = j === 0 || j === bars || j === Math.floor(bars / 2)
      const w = post ? .049 : .023
      parts.box(at(j * width / bars - half, y + .5, 1.03), [w, .98, w], color, yaw)
    }
    const above = i === 0 ? y + 1.47 : levels[i - 1]
    const below = i === levels.length - 1 ? y - .53 : y
    const rise = above - below
    for (const side of [-.31, .31]) {
      parts.box(at(step + side, below + rise / 2, .39), [.049, rise, .078], color, yaw)
    }
    for (let j = below + .17; j < above; j += .298) {
      parts.box(at(step, j, .39), [.63, .031, .06], 0x51504b, yaw)
    }
  }
}

// Measure in the same top-down repeats as the glass shader. Keep the
// details inside the surveyed edge even on very narrow corner facets.
export function windowTrim(parts: Scenery, a: T.Vector2, b: T.Vector2, yaw: number,
  bottom: number, top: number, high: number, tile: number, panels: number, repeatHeight: number) {
  const layout = openings[tile]
  if (!layout || bottom >= top || repeatHeight <= 0) return
  const [columns, rows] = layout
  const pitch = a.distanceTo(b) / panels
  const dx = Math.cos(yaw), dz = -Math.sin(yaw)
  const point: PointOnWall = (along, y, depth) => [
    a.x + along * dx - depth * dz, y, a.y + along * dz + depth * dx,
  ]
  const iron = tile === 1 || tile === 4 || tile === 14 || tile === 83
  const balcony = tile === 7
  const painted = tile === 2 || tile === 5 || tile === 84 || tile === 88
  const trim = tile === 4 ? 0xd5b985 : painted ? 0xece1cd : tile === 13 ? 0x505546 : 0xb5a995
  const levels: number[] = []
  for (let start = top; start > Math.max(bottom, high - 1); start -= repeatHeight) {
    for (const [head, foot] of rows) {
      const sill = start - repeatHeight * foot * .001
      if (sill < bottom + .1 || sill < high + .28) continue
      if (iron && sill > Math.max(high + 3.78, bottom + .47)) levels.push(sill - .43)
      const lintel = start - head * .001 * repeatHeight
      for (let panel = 0; panel < panels; panel++) {
        for (const [left, right] of columns) {
          const width = (right - left) * pitch * .001
          if (width < .43) continue
          const mid = (panel + (left + right) * .0005) * pitch
          if (sill < high + 17) {
            frame(parts, point(mid, (lintel + sill) / 2, 0), yaw, width, lintel - sill, tile)
          }
          parts.box(point(mid, sill - .066, .064), [width + .21, .106, .192], trim, yaw)
          if (painted || tile === 4) {
            parts.box(point(mid, lintel + .134, .046), [width + .39, .088, .166], trim, yaw)
          }
          if (balcony && sill > high + 2.8) {
            const rail = width + .41
            parts.box(point(mid, sill - .09, .237), [rail, .135, .54], trim, yaw)
            parts.box(point(mid, sill + .72, .45), [rail, .05, .051], 0x504f48, yaw)
            const bars = Math.ceil(rail / .15)
            for (let i = 0; i <= bars; i++) {
              const x = mid - rail * .5 + i * rail / bars
              parts.box(point(x, sill + .35, .45), [.021, .76, .021], 0x59594d, yaw)
            }
          }
        }
      }
    }
  }
  if (!levels.length || pitch < 4.4 || pitch > 15) return
  const span = clamp(pitch * .58, 3.4, 5.48)
  for (let i = 0; i < panels; i += 2) {
    fireEscape(parts, point, yaw, (i + .5) * pitch, span, levels, tile === 4 ? 0x433936 : 0x303330)
  }
}
