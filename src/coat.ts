import { type BufferGeometry, MathUtils, Vector3 } from 'three'
import { smoothstep } from './math'

const reach = .06
const thickness = .025
const lining = .008
const collar = .69
const step = .02
const { lerp } = MathUtils

type Panel = { center: Vector3, facing: Vector3, corners: number[] }

// Finds the outermost of the overlapping sheets behind the body as one smooth surface.
function outerSheet(geometry: BufferGeometry) {
  const { position } = geometry.attributes
  const index = geometry.index!
  const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i))

  const cells = new Map<string, Panel[]>()
  const near = (p: Vector3) => {
    const x = Math.floor(p.x / reach), y = Math.floor(p.y / reach)
    return [-1, 0, 1].flatMap(i => [-1, 0, 1].flatMap(j => cells.get((x + i) + ',' + (y + j)) ?? []))
  }
  const panels: Panel[] = []
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const [a, b, c] = corners.map(corner => points[corner])
    const center = a.clone().add(b).add(c).divideScalar(3)
    const facing = b.clone().sub(a).cross(c.clone().sub(a))
    if (center.z > -.06 || facing.z >= 0) continue
    const panel = { center, facing, corners }
    panels.push(panel)
    const key = Math.floor(center.x / reach) + ',' + Math.floor(center.y / reach)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key)!.push(panel)
  }

  const surface = (p: Vector3) => {
    const around = near(p).map(({ center, facing }) => ({
      center, facing, weight: Math.max(0, 1 - Math.hypot(center.x - p.x, center.y - p.y) / reach) ** 2,
    })).filter(({ weight }) => weight)
    const outermost = Math.min(...around.map(({ center }) => center.z))
    const facing = new Vector3()
    let total = 0, z = 0
    for (const panel of around) {
      if (panel.center.z > outermost + thickness) continue
      const weight = panel.weight * -panel.facing.z
      total += weight
      z += weight * panel.center.z
      facing.addScaledVector(panel.facing, panel.weight)
    }
    return total ? { z: z / total, facing: facing.normalize() } : undefined
  }
  return { points, panels, near, surface }
}

// The back of Kim's coat is modelled as crumpled sheets that cross each other,
// so the lining shows through as torn flakes. Press the outer sheet onto one
// smooth surface and tuck the others behind it. fabric() leaves
// out the matching part of the normal map.
export function pressCoat(geometry: BufferGeometry) {
  const { position, normal, tangent } = geometry.attributes
  const { points, panels, near, surface } = outerSheet(geometry)
  const back = (p: Vector3) => smoothstep(.06, .1, -p.z) * smoothstep(.25, .2, Math.abs(p.x)) *
    smoothstep(.66, .58, p.y) * smoothstep(.12, .2, p.y)

  const place = (p: Vector3) => [p.x, p.y, p.z].join()
  const covered = ({ center }: Panel) => near(center).some(other => {
    const [a, b, c] = other.corners.map(corner => points[corner])
    const side = (from: Vector3, to: Vector3) =>
      (to.x - from.x) * (center.y - from.y) - (to.y - from.y) * (center.x - from.x)
    return other.center.z < center.z && side(a, b) < 0 && side(b, c) < 0 && side(c, a) < 0
  })
  const outer = new Set(panels.filter(panel => !covered(panel))
    .flatMap(({ corners }) => corners.map(corner => place(points[corner]))))
  const n = new Vector3(), t = new Vector3()
  points.forEach((p, i) => {
    const amount = back(p)
    const flat = amount && surface(p)
    if (!flat || Math.abs(p.z - flat.z) > thickness * 1.6) return
    const z = flat.z + (outer.has(place(p)) ? 0 : lining)
    position.setZ(i, p.z + (z - p.z) * amount)
    n.fromBufferAttribute(normal, i).lerp(flat.facing, amount).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
    t.fromBufferAttribute(tangent, i)
    t.addScaledVector(n, -t.dot(n)).normalize()
    tangent.setXYZ(i, t.x, t.y, t.z)
  })
  position.needsUpdate = normal.needsUpdate = tangent.needsUpdate = true
}

// Max's scan left a tangle of splinters where her ponytail met her jacket, and
// spikes around the collar. Lay the splinters flat on the jacket and cut the
// spikes down to the collar.
export function mendJacket(geometry: BufferGeometry) {
  const { position, normal, tangent } = geometry.attributes
  const { points, surface } = outerSheet(geometry)
  const torn = (p: Vector3) => smoothstep(1, .8, Math.hypot(p.x / .15, (p.y - .59) / .13)) * smoothstep(.02, .05, -p.z)
  // Sampled once on a grid, since thousands of splinters overlap here.
  const samples = new Map<string, number | undefined>()
  const sample = (column: number, row: number) => {
    const key = column + ',' + row
    if (!samples.has(key)) samples.set(key, surface(new Vector3(column * step, row * step, 0))?.z)
    return samples.get(key)
  }
  const n = new Vector3(), t = new Vector3(), facing = new Vector3()
  points.forEach((p, i) => {
    if (p.y > collar && p.z < 0) position.setY(i, collar + (p.y - collar) * .1)
    const amount = torn(p)
    if (!amount) return
    const column = Math.floor(p.x / step), row = Math.floor(p.y / step)
    const u = p.x / step - column, v = p.y / step - row
    const a = sample(column, row), b = sample(column + 1, row), c = sample(column, row + 1), d = sample(column + 1, row + 1)
    if (a === undefined || b === undefined || c === undefined || d === undefined) return
    const z = lerp(lerp(a, b, u), lerp(c, d, u), v)
    if (Math.abs(p.z - z) > thickness * 1.6) return
    position.setZ(i, lerp(p.z, z, amount))
    facing.set(lerp(b - a, d - c, v), lerp(c - a, d - b, u), -step).normalize()
    n.fromBufferAttribute(normal, i).lerp(facing, amount).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
    // Splinters' tangents oppose each other and can cancel out.
    if (amount > .5) t.set(1, 0, 0)
    else t.fromBufferAttribute(tangent, i)
    t.addScaledVector(n, -t.dot(n)).normalize()
    tangent.setXYZ(i, t.x, t.y, t.z)
  })
  position.needsUpdate = normal.needsUpdate = tangent.needsUpdate = true
}
