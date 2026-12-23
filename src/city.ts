import { lane } from './vehicle-motion'
import { angleDelta, bearing, clamp, distance, mix, offset, segmentT } from './math'
import type { Point } from './math'
import { Collision, marineRail, type Obstacle } from './collision'
import type { Prop } from './assets'
import type { Site } from './landmarks'
import { lobbyPlan } from './tower-bases'
import { museumFootprint } from './museum-sites'
import { cathedralFootprint } from './nob-hill-sites'
import { lombardFrontage } from './lombard-block'
import { atEighteenth, castroPromenade, castroTrees, theatreBlock, theatreFrontage } from './castro-block'

export const HALF = 8192
export const STRIDE = 4097
export const BLOCK = 128

export function gridId(col: number, row: number) {
  return col * 1024 + row
}

export function blockId(x: number, z: number) {
  return gridId(Math.floor(x / BLOCK), Math.floor(z / BLOCK))
}

export interface Building {
  polygon: Int16Array
  lobby?: number[]
  height: number
  code: number
  x: number
  z: number
  radius: number
}

export interface Tree extends Point {
  kind: number
  height: number
  ficus?: boolean
}

// Horizontal strips between dry samples on the 4 m elevation grid.
export type WaterPatch = [left: number, top: number, right: number, bottom: number, level: number]

// Height, half width across the sidewalk, half length along it, and model yaw facing the street.
const fixtureSizes = {
  meter: [1.35, 0.11, 0.13, 0],
  hydrant: [0.8, 0.2, 0.21, 0],
  bike: [1.11, 0.23, 0.88, 0],
  busstop: [2.51, 0.91, 1.92, Math.PI / 2],
  gripstand: [2.86, 0.18, 0.18, 0],
  canopystop: [2.56, 1.05, 2.16, 0],
  station: [2.96, 1.65, 1.8, 0],
  bin: [1.08, 0.32, 0.32, 0],
  box: [1.56, 0.34, 0.44, Math.PI],
  mail: [1.19, 0.36, 0.35, Math.PI],
  paper: [1.15, 0.31, 0.31, Math.PI],
  fruit: [1.13, 0.53, 0.61, 0],
  chalk: [1.02, 0.32, 0.37, Math.PI / 2],
  trash: [0.76, 0.48, 0.54, 0],
  pallet: [0.99, 0.58, 0.59, 0],
} satisfies Partial<Record<Prop, [number, number, number, number]>>

export interface Fixture extends Obstacle {
  model: keyof typeof fixtureSizes
  height: number
  rotation: number
}

export interface Intersection {
  // Street and rail data use offsets 0–8 and 12–20 for the two approaches.
  // Negative for a stop sign.
  phase: number
  cross: string
  setback: number
  sharedStripe?: number
  bar?: { back: number, side: number, span: number }
}

function signalTime(phase: number, clock: number) {
  // Keep opposing approaches half a cycle apart on a 32-second clock.
  const offset = phase >= 12 ? phase + 4 : phase
  return (offset + clock) % 32
}

export function signalColor(phase: number, clock: number) {
  const t = signalTime(phase, clock)
  return t < 12.5 ? 'green' : t < 15 ? 'amber' : 'red'
}

// After the all-red second, give walkers three seconds to start and nine
// to finish. Leave a protected turn at the end of the opposing green.
export function crossingSeconds(phase: number, clock: number) {
  const t = signalTime(phase, clock)
  return t >= 16 && t < 28 ? 28 - t : 0
}

export function walkPriority(phase: number, clock: number) {
  const t = signalTime(phase, clock)
  return t >= 15 && t < 19
}

export function stopSetback(control: Intersection) {
  return control.setback + (control.bar?.back ?? 0)
}

export const stripeCenter = 1.72
export const crossingLanes = [.36, 1.08]
// A constricted shared crossing has two walking directions but no room
// to overtake. The second offset is a fallback if the first is blocked.
export const sharedLanes = [.36, .66]
export const stopBar = 3.65
export const minMarkedSpan = 15

// Search curb sites nearest the stop line first, refining only if the
// metre grid misses a narrow gap. Prefer the right curb at equal distance.
const stopSites = [1, .5].flatMap(step => {
  const sites = []
  for (let ahead = -3.5; ahead <= 20; ahead += step) {
    for (let side = 0; side <= 20; side += step) {
      sites.push({ ahead, side, cost: (ahead + stopBar - stripeCenter) ** 2 + side ** 2 })
    }
  }
  return sites.sort((a, b) => a.cost - b.cost)
})

type Approaches = Map<Intersection, { road: Street, end: number }>

type WalkingBand = { lanes: ReturnType<typeof roadPose>[], landing: number }

function walkingBand(road: Street, center: number, offsets: number[]): WalkingBand {
  const lanes = offsets.flatMap(d => [roadPose(road, center - d), roadPose(road, center + d)])
  return { lanes, landing: road.landing }
}

function inBand(p: Point, { lanes, landing }: WalkingBand, margin = .5) {
  return lanes.some(lane => {
    const side = (p.x - lane.x) * Math.cos(lane.yaw) + (p.z - lane.z) * Math.sin(lane.yaw)
    return distance(p, offset(lane, lane.yaw, 0, clamp(side, -landing, landing))) < margin
  })
}

export interface Corner extends Point {
  yaw: number
  center: ReturnType<typeof roadPose>
  control: Intersection
  width: number
  farSideReach?: number
}

export const stripeHalfLength = 1.38

// One-way carriageways can overlap at a junction. Leave the whole
// controlled crossing (including its stop bar) clear of extra stripes.
export function overlapsCrossing({ x, z }: Point, { center, width }: Corner) {
  const dx = x - center.x, dz = z - center.z
  const sin = Math.sin(center.yaw), cos = Math.cos(center.yaw)
  const along = dx * sin - dz * cos
  const side = dx * cos + dz * sin
  const padding = 1.6 // stripe radius plus clearance for the stop bar
  // Don't leave a second row under a car waiting at the stop line.
  return along > stripeCenter - stopBar - padding - 3 && along < padding + stripeHalfLength &&
    Math.abs(side) < width + padding
}

type StreetscapeRow = [number, Intersection | null, Intersection | null, [Fixture['model'], number, number][]]

interface Service {
  name: string
  towards: string
  stops: [number, string][]
  signals: [number, number][]
}

interface TransitData {
  trolley: number[]
  reserved: number[]
  routes: (Service & { coordinates: number[] })[]
}

export interface RailLine extends Service {
  track: Street
  electric: boolean
}

export interface Block {
  id: number
  x: number
  z: number
  buildings: Building[]
  trees: Tree[]
  scrub?: Tree[]
  streets: Street[]
  sections: StreetSection[]
  fixtures: Fixture[]
  crosswalks: (Corner & { band?: WalkingBand })[]
  corners: Corner[]
  poles: (Point & { height?: number })[]
  tracks: Street[]
  lakes: WaterPatch[]
}

export interface StreetSection {
  road: Street
  start: number
  end: number
}

// Along a straight block the curb runs parallel to the surveyed centerline.
// Its ends grade down to the two pedestrian landings. Use the same profile
// for the mesh, shoes, roadside furniture and vehicles climbing the curb.
export class Curb {
  road: Street
  origin: Point
  first: number
  last: number
  width: number
  dx: number
  dz: number

  constructor(road: Street) {
    this.road = road
    // The Castro sidewalk starts after the bend out of Market. Keep s
    // measured from the intersection, like the stop lines and poles.
    const leg = road.points.length - 2
    const start = road.lengths[leg]
    const a = road.points[leg], b = road.points[leg + 1]
    this.first = Math.max(start, road.crosswalk(0) + 1.4)
    this.last = road.crosswalk(1) - 1.4
    this.width = Math.min(3.15, road.sidewalk - 0.4)
    this.dx = (b.x - a.x) / (road.length - start)
    this.dz = (b.z - a.z) / (road.length - start)
    this.origin = start ? { x: a.x - start * this.dx, z: a.z - start * this.dz } : a
  }

  // Intersections with a diagonal street or a divided boulevard can reach
  // well beyond the stop line. Clip against its full width in road space.
  trim(other: Street) {
    if (other === this.road || other.grade === 7 || other.name.endsWith(' Tunl')) return
    const origin = this.origin
    const radius = other.halfWidth + 0.32
    const edge = this.road.halfWidth + this.width + radius
    let along = 0, side = 0
    for (let i = 0; i < other.points.length; i++) {
      const x = other.points[i].x - origin.x, z = other.points[i].z - origin.z
      const a = along, b = side
      along = x * this.dx + z * this.dz
      side = z * this.dx - x * this.dz
      if (!i || Math.min(b, side) > edge || Math.max(b, side) < -edge) continue
      const from = Math.abs(b) <= edge ? a : mix(a, along, (Math.sign(b) * edge - b) / (side - b))
      const to = Math.abs(side) <= edge ? along : mix(a, along, (Math.sign(side) * edge - b) / (side - b))
      const left = Math.min(from, to) - radius, right = Math.max(from, to) + radius
      if (right <= this.first || left >= this.last) continue
      if (left - this.first < this.last - right) this.first = right
      else this.last = left
    }
  }

  rise(s: number, across: number) {
    const ramp = Math.min(1, (s - this.first) / 1.65, (this.last - s) / 1.65)
    const fall = clamp((this.width - across) / (this.width - 0.22), 0, 1)
    return 0.118 * Math.max(0, ramp) * fall
  }

  height(x: number, z: number) {
    const a = x - this.origin.x
    const b = z - this.origin.z
    const across = Math.abs(b * this.dx - a * this.dz) - this.road.halfWidth
    if (across < -0.11 || across >= this.width) return 0
    // Spread the step over the footprint so slow walkers can mount the lip.
    return this.rise(a * this.dx + b * this.dz, across) * Math.min(1, (across + 0.11) / 0.18)
  }
}

type StreetRow = [string, string, string, number, number, number, number, ...number[]]

export class Street {
  id: string
  name: string
  area: string
  grade: number
  halfWidth: number
  sidewalk: number
  oneWay: boolean
  points: Point[] = []
  private minX = Infinity
  private maxX = -Infinity
  private minZ = Infinity
  private maxZ = -Infinity
  lengths = [0]
  length = 0
  controls: [Intersection | null, Intersection | null] = [null, null]
  mergedEnd?: number
  curb?: Curb
  trolley = false
  reserved = false
  supports: number[] = []

  constructor([id, name, area, grade, width, sidewalk, oneWay, ...coords]: StreetRow) {
    this.id = id
    this.name = name
    this.area = area
    this.grade = grade
    this.halfWidth = width / 10
    this.sidewalk = sidewalk / 10
    this.oneWay = !!oneWay
    for (let i = 0; i < coords.length; i += 2) {
      const p = { x: coords[i] / 4, z: coords[i + 1] / 4 }
      const last = this.points.at(-1)
      if (last) {
        const step = distance(last, p)
        if (!step) continue
        this.length += step
        this.lengths.push(this.length)
      }
      this.points.push(p)
      this.minX = Math.min(this.minX, p.x)
      this.maxX = Math.max(this.maxX, p.x)
      this.minZ = Math.min(this.minZ, p.z)
      this.maxZ = Math.max(this.maxZ, p.z)
    }
  }

  nearBounds(p: Point, radius: number) {
    return p.x >= this.minX - radius && p.x <= this.maxX + radius &&
      p.z >= this.minZ - radius && p.z <= this.maxZ + radius
  }

  get buffer() {
    return this.name === 'Marine Dr' ? 2 : clamp(this.halfWidth * 1.1, 5.5, 11)
  }

  crosswalk(end: number) {
    const control = this.controls[end]
    const s = control?.sharedStripe ?? (control?.setback ?? this.buffer) + stripeCenter
    return end ? this.length - s : s
  }

  get landing() {
    return this.halfWidth + Math.min(1.19, this.sidewalk * .64)
  }

  sample(s: number, right = 0) {
    let i = 1
    while (i < this.points.length - 1 && this.lengths[i] < s) i++
    const a = this.points[i - 1]
    const b = this.points[i]
    const yaw = bearing(a, b)
    return { ...offset(a, yaw, s - this.lengths[i - 1], right), yaw }
  }

  closest(p: Point) {
    let d = Infinity
    let s = 0
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1]
      const b = this.points[i]
      const t = segmentT(p, a, b)
      const norm = (p.x - mix(a.x, b.x, t)) ** 2 + (p.z - mix(a.z, b.z, t)) ** 2
      if (norm < d) {
        d = norm
        s = mix(this.lengths[i - 1], this.lengths[i], t)
      }
    }
    return { street: this, s, distance: Math.sqrt(d) }
  }
}

export function roadPose(road: Street, s: number, side = 0) {
  const t = clamp(s, 0, road.length)
  const a = road.sample(Math.max(0, t - 4.5))
  const b = road.sample(Math.min(road.length, t + 4.5))
  const yaw = bearing(a, b)
  return { ...offset(road.sample(t), yaw, 0, side), yaw }
}

export function marineSpeedSigns(road: Street) {
  return [52, 148, 189, 249, 324].map(s => ({ ...roadPose(road, s, marineRail), height: 2.66 }))
}

export async function fetchAsset(file: string) {
  const response = await fetch(import.meta.env.BASE_URL + file)
  if (!response.ok) throw new Error('Could not load ' + file)
  return response
}

async function binaryAsset(name: string, load: typeof fetchAsset) {
  const response = await load('city/' + name + '.gz')
  const bytes = new Uint8Array(await response.arrayBuffer())
  // Static hosts can apply Content-Encoding: gzip to .gz files.
  if (bytes[0] !== 31 || bytes[1] !== 139) return bytes.buffer
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

// The city elevation drops below sea level in a strip along the county line, so the bay
// showed through it as a dark line. Bridge the strip between the rows on either side.
function fillCountyLine(heights: Int16Array) {
  const top = 3478, bottom = 3494
  for (let col = 0; col < STRIDE; col++) {
    const a = heights[top * STRIDE + col], b = heights[bottom * STRIDE + col]
    for (let row = top + 1; row < bottom; row++) {
      const i = row * STRIDE + col
      heights[i] = Math.max(heights[i], Math.round(a + (b - a) * (row - top) / (bottom - top)))
    }
  }
  return heights
}

function decodeDEM(raw: ArrayBuffer, stride: number) {
  const values = new Int16Array(raw)
  if (values.length !== stride * stride) throw new Error('Incomplete elevation data')
  for (let start = 0; start < values.length; start += stride) {
    for (let i = start + 1; i < start + stride; i++) values[i] += values[i - 1]
  }
  return values
}

interface WalkingSurface {
  // The previous floor disambiguates overlapping decks at the same map position.
  height(x: number, z: number, terrain: number, floor?: number): number
}

export class City {
  blocks = new Map<number, Block>()
  streets = new Map<string, Street>()
  private surfaces = new Map<number, WalkingSurface[]>()
  lines: RailLine[] = []
  towers = new Map<number, Building[]>()
  lakes: WaterPatch[] = []
  sites: Site[] = []
  tiles = new Set<string>()
  heights: Int16Array
  bay: Int16Array

  static async load(load = fetchAsset) {
    const binary = (name: string) => binaryAsset(name, load)
    const [raw, bay, roads, buildings, trees, tiles, streetscape, transit, lakes, sites] = await Promise.all([
      binary('ground'), binary('bay'), binary('roads'), binary('buildings'), binary('trees'),
      load('city/tiles.json').then(res => res.json() as Promise<string[]>),
      binary('streetscape'), binary('transit'), binary('lakes'),
      binary('sites'),
    ])
    const city = new City(fillCountyLine(decodeDEM(raw, STRIDE)), decodeDEM(bay, 1025))
    city.tiles = new Set(tiles)
    city.readRoads(JSON.parse(new TextDecoder().decode(roads)))
    city.readBuildings(buildings)
    city.readTrees(trees)
    castroTrees(city)
    const collision = new Collision(city)
    city.readStreetscape(JSON.parse(new TextDecoder().decode(streetscape)), collision)
    city.indexCurbs()
    city.readTransit(JSON.parse(new TextDecoder().decode(transit)))
    city.completeControls(collision)
    for (const sign of marineSpeedSigns(city.streets.get('19507000')!)) city.addPole(sign)
    city.readLakes(JSON.parse(new TextDecoder().decode(lakes)))
    city.sites = JSON.parse(new TextDecoder().decode(sites))
    return city
  }

  constructor(heights: Int16Array, bay: Int16Array) {
    this.heights = heights
    this.bay = bay
  }

  // Interpolate the same two triangles as the close terrain mesh, including their diagonal.
  terrainHeight(x: number, z: number) {
    const u = clamp((x + HALF) / 4, 0, 4095.99999)
    const v = clamp((z + HALF) / 4, 0, 4095.99999)
    const i = Math.floor(v) * STRIDE + Math.floor(u)
    const fx = u % 1
    const fz = v % 1
    const h = this.heights
    if (fx + fz < 1) {
      return (h[i] * (1 - fx - fz) + h[i + 1] * fx + h[i + STRIDE] * fz) / 50
    }
    return (h[i + 1 + STRIDE] * (fx + fz - 1) + h[i + 1] * (1 - fz) + h[i + STRIDE] * (1 - fx)) / 50
  }

  height(x: number, z: number, floor?: number) {
    const nearby = this.surfaces.get(gridId(Math.floor(x / 32), Math.floor(z / 32)))
    const terrain = this.terrainHeight(x, z)
    let rise = 0
    if (nearby) for (const surface of nearby) rise = Math.max(rise, surface.height(x, z, terrain, floor))
    return terrain + rise
  }

  ground(p: Point, floor?: number) {
    return this.height(p.x, p.z, floor)
  }

  addSurface(left: number, top: number, right: number, bottom: number, surface: WalkingSurface) {
    for (let x = Math.floor(left / 32); x <= Math.floor(right / 32); x++) {
      for (let z = Math.floor(top / 32); z <= Math.floor(bottom / 32); z++) {
        const id = gridId(x, z)
        const cell = this.surfaces.get(id)
        if (cell) cell.push(surface)
        else this.surfaces.set(id, [surface])
      }
    }
  }

  private indexCurbs() {
    for (const road of this.streets.values()) {
      if ((road.points.length !== 2 && road.id !== theatreBlock) || road.length < 40 || road.halfWidth < 3.1 || road.sidewalk < 1.8
        || road.grade < 2 || road.grade > 5 || road.name.endsWith(' Tunl')) continue
      const curb = new Curb(road)
      const a = curb.origin, b = road.points.at(-1)!
      const edge = road.halfWidth + curb.width
      // Roads are indexed at intervals of at most BLOCK/3. Include one
      // sample beyond each end and the half-width of the widest street.
      const nearby = new Set<Street>()
      const center = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      for (const block of this.nearby(center, road.length / 2 + edge + BLOCK / 3 + 14)) {
        for (const street of block.streets) nearby.add(street)
      }
      for (const street of nearby) curb.trim(street)
      if (curb.last - curb.first < 12) continue
      road.curb = curb
      this.addSurface(Math.min(a.x, b.x) - edge, Math.min(a.z, b.z) - edge,
        Math.max(a.x, b.x) + edge, Math.max(a.z, b.z) + edge, curb)
    }
  }

  private readLakes(lakes: WaterPatch[]) {
    this.lakes = lakes
    for (const patch of lakes) {
      const [left, top, right, bottom] = patch
      for (let x = Math.floor(left / BLOCK); x <= Math.floor(right / BLOCK); x++) {
        for (let z = Math.floor(top / BLOCK); z <= Math.floor(bottom / BLOCK); z++) {
          this.ensureBlock(x * BLOCK, z * BLOCK).lakes.push(patch)
        }
      }
    }
  }

  waterLevel(p: Point) {
    const block = this.blocks.get(blockId(p.x, p.z))
    if (block) {
      for (const [left, top, right, bottom, level] of block.lakes) {
        if (p.x >= left && p.x <= right && p.z >= top && p.z <= bottom) return level
      }
    }
    return 0
  }

  private ensureBlock(x: number, z: number) {
    const id = blockId(x, z)
    let block = this.blocks.get(id)
    if (!block) {
      const cx = (Math.floor(x / BLOCK) + 0.5) * BLOCK
      const cz = (Math.floor(z / BLOCK) + 0.5) * BLOCK
      block = {
        id, x: cx, z: cz, buildings: [], trees: [], streets: [], sections: [],
        fixtures: [], crosswalks: [], corners: [], poles: [], tracks: [], lakes: [],
      }
      this.blocks.set(id, block)
    }
    return block
  }

  plant(tree: Tree) {
    this.ensureBlock(tree.x, tree.z).trees.push(tree)
  }

  addFixture(model: Fixture['model'], p: Point, yaw: number) {
    const [height, radius, halfLength, angle] = fixtureSizes[model]
    this.ensureBlock(p.x, p.z).fixtures.push({ ...p, model, yaw, height, radius, halfLength, rotation: angle - yaw })
  }

  addPole(p: Point & { height?: number }) {
    this.ensureBlock(p.x, p.z).poles.push(p)
  }

  nearby(point: Point, radius: number) {
    const blocks: Block[] = []
    const left = Math.floor((point.x - radius) / BLOCK)
    const right = Math.floor((point.x + radius) / BLOCK)
    const top = Math.floor((point.z - radius) / BLOCK)
    const bottom = Math.floor((point.z + radius) / BLOCK)
    for (let col = left; col <= right; col++) {
      for (let row = top; row <= bottom; row++) {
        const block = this.blocks.get(gridId(col, row))
        if (block) blocks.push(block)
      }
    }
    return blocks
  }

  closestStreet(p: Point, filter?: (street: Street) => boolean, radius = 90) {
    let best: ReturnType<Street['closest']> | undefined
    for (const block of this.nearby(p, radius)) {
      for (const street of block.streets) {
        if (filter && !filter(street)) continue
        const candidate = street.closest(p)
        if (candidate.distance < (best?.distance ?? radius)) best = candidate
      }
    }
    return best
  }

  nearTracks(p: Point, radius: number) {
    const block = this.blocks.get(blockId(p.x, p.z))
    return block?.tracks.some(track => track.closest(p).distance < radius) ?? false
  }

  clearOfRoads(p: Point, margin: number | 'paint' = .35) {
    // The nearest centerline can be a narrow street beside a wider one.
    // Include half the sampling interval plus the widest road and obstacle.
    const padding = margin === 'paint' ? 0 : margin
    for (const block of this.nearby(p, BLOCK / 6 + 14 + padding)) {
      for (const road of block.streets) {
        if (!road.nearBounds(p, road.halfWidth + padding)) continue
        if (road.grade === 7 || road.name.endsWith(' Tunl')) continue
        const hit = road.closest(p)
        // A road's rounded endpoint is a safety margin for people and posts,
        // not evidence of duplicate stripes past the end of the asphalt.
        if (margin === 'paint' && (hit.s <= 0 || hit.s >= road.length)) continue
        if (hit.distance < road.halfWidth + padding) return false
      }
    }
    return true
  }

  clearPoleSite(p: Point) {
    return this.clearOfRoads(p) && !this.inCrossing(p) && !this.nearby(p, 2.6).some(block =>
      block.fixtures.some(item => distance(item, p) < item.halfLength + .37) ||
      block.trees.some(tree => distance(tree, p) < 1) ||
      block.corners.some(corner => distance(corner, p) < 1) ||
      block.poles.some(pole => distance(pole, p) < 1))
  }

  private readRoads(rows: StreetRow[]) {
    for (const row of rows) {
      const road = new Street(row)
      // The Market–19th redesign narrowed the roadway to 40 feet. Keep
      // the surveyed property lines; some east-side lots sit closer.
      if (castroPromenade(road.id)) {
        road.halfWidth = 6.1
        road.sidewalk = 3.9
      }
      if (road.length < 0.25) continue
      this.streets.set(road.id, road)
      const count = Math.ceil(road.length / (BLOCK / 3))
      for (let i = 0; i <= count; i++) {
        const p = road.sample(road.length * i / count)
        const block = this.ensureBlock(p.x, p.z)
        if (block.streets.at(-1) !== road) block.streets.push(road)
      }
      if (road.grade === 7 || road.length < 8 || road.halfWidth < 3.1 || road.name.endsWith(' Tunl')) continue
      // A road may cross several search blocks. Give each rendered section a single
      // owner so the lane stripes and wire spans stay put as the camera moves.
      const sections = Math.ceil(road.length / 190)
      for (let i = 0; i < sections; i++) {
        const start = road.length * i / sections
        const end = road.length * (i + 1) / sections
        const p = road.sample((start + end) * 0.5)
        this.ensureBlock(p.x, p.z).sections.push({ road, start, end })
      }
    }
  }

  private clearFixture(model: Fixture['model'], p: ReturnType<typeof roadPose>) {
    // Cover the whole footprint, splitting long bikes and shelters along the curb.
    const [, radius, length] = fixtureSizes[model]
    if (this.clearOfRoads(p, Math.hypot(radius, length))) return true
    const span = length / 4
    const margin = Math.hypot(radius, span)
    return [-3, -1, 1, 3].every(i => this.clearOfRoads(offset(p, p.yaw, i * span), margin))
  }

  private readStreetscape(rows: StreetscapeRow[], collision: Collision) {
    const displaced: { road: Street, model: Fixture['model'], s: number, curb: number }[] = []
    for (const [id, start, end, items] of rows) {
      const road = this.streets.get(String(id))
      if (!road) continue
      road.controls = [start, end]
      for (const [model, s, side] of items) {
        const curb = castroPromenade(road.id) ? Math.sign(side) * (road.halfWidth + .54) : side
        const p = roadPose(road, s, curb)
        if (this.clearFixture(model, p)) this.addFixture(model, p, p.yaw + (side > 0 ? Math.PI : 0))
        else displaced.push({ road, model, s, curb })
      }
    }
    this.shareCrossings(collision)
    for (const road of this.streets.values()) {
      for (const [i, control] of road.controls.entries()) {
        if (!control || road.mergedEnd === i) continue
        if (road.name === '18th St' && atEighteenth(road.id, i)) control.setback = 7.2
        this.placeCorner(road, i, control, collision)
      }
    }
    // Give signals and crossing landings priority. Omit props with no safe space nearby.
    for (const { road, model, s, curb } of displaced) this.moveFixture(road, model, s, curb, collision)
  }

  private moveFixture(road: Street, model: Fixture['model'], s: number, curb: number, collision: Collision) {
    const [, radius, length] = fixtureSizes[model]
    const reach = Math.hypot(radius, length)
    for (let step = 1; step <= 20; step++) for (const at of [s - step, s + step]) {
      if (at < road.buffer + length || at > road.length - road.buffer - length) continue
      const p = roadPose(road, at, curb)
      if (!this.clearFixture(model, p) || collision.blocked(p, reach + .65)) continue
      if (this.nearby(p, 32).some(block => block.crosswalks.some(({ center, width, band }) =>
        band ? inBand(p, band, reach + .5) : inBand(p, { lanes: [center], landing: width + 1.2 }, reach + 2)))) continue
      this.addFixture(model, p, p.yaw + (curb > 0 ? Math.PI : 0))
      return
    }
  }

  // A slip street can merge entirely into a wider approach (Leese and
  // Mission at Highland). Cars on both legs must yield to the same walkers.
  private shareCrossings(collision: Collision) {
    for (const road of this.streets.values()) {
      const light = road.controls[1]
      if (!road.oneWay || !light || light.phase < 0) continue
      const node = road.points.at(-1)!
      const stripe = roadPose(road, road.crosswalk(1))
      for (const other of this.nearby(node, 1).flatMap(b => b.streets)) {
        const owner = other.controls[0]
        if (!owner || owner.phase !== light.phase || owner.cross !== light.cross ||
          owner.setback !== light.setback || distance(node, other.points[0]) > .5 ||
          other.halfWidth <= road.landing || Math.cos(stripe.yaw - other.sample(0).yaw) > -.9) continue
        if (![-1, 1].every(sign =>
          other.closest(offset(stripe, stripe.yaw, 0, sign * road.landing)).distance < other.halfWidth)) continue
        // Fit the entire walking band between the cross street and the
        // storefront. Keep the stop bar back and mount the light across it.
        for (let s = other.crosswalk(0); s > 5; s -= .1) {
          if (!this.clearCrossing(walkingBand(other, s, sharedLanes), collision)) continue
          owner.sharedStripe = s
          road.controls[1] = owner
          road.mergedEnd = 1
          break
        }
        if (road.mergedEnd !== undefined) break
      }
    }
  }

  // Later signals, trolley supports and lamps must leave relocated routes open.
  private inCrossing(p: Point) {
    return this.nearby(p, 32).some(block => block.crosswalks.some(c =>
      c.band && distance(p, c.center) < c.band.landing + 3 && inBand(p, c.band)))
  }

  private clearCrossing({ lanes, landing }: WalkingBand, collision: Collision) {
    return lanes.every(p => {
      for (const sign of [-1, 1]) {
        const end = offset(p, p.yaw, 0, sign * landing)
        if (!this.clearOfRoads(end) || collision.blocked(end, .35)) return false
      }
      for (let d = -landing; d < landing; d += .15) {
        if (collision.blocked(offset(p, p.yaw, 0, d), .36)) return false
      }
      return true
    })
  }

  private placeCorner(road: Street, end: number, control: Intersection, collision: Collision) {
    const at = (setback: number) => roadPose(road, end ? road.length - setback : setback,
      (end ? 1 : -1) * (road.halfWidth + .62))
    let p = at(control.setback)
    let clear = this.clearOfRoads(p) && !this.inCrossing(p)
    let band = control.sharedStripe ? walkingBand(road, road.crosswalk(end), sharedLanes) : undefined
    // Slide the stop line and stripes with the pole, but don't push them
    // into the opposite crossing or erase the markings on short blocks.
    const other = road.controls[1 - end]
    const opposite = other ? other.setback + stopBar : road.buffer
    // A diagonal across both halves of a divided boulevard can span over 30 m.
    const limit = Math.min(control.phase < 0 ? 28 : 38, road.length - opposite - stopBar - minMarkedSpan)
    const marked = road.halfWidth >= 3.1 && road.grade > 1 && road.grade !== 7 && road.name !== 'Marine Dr'
    for (let setback = control.setback + .5; marked && !band && !clear && setback <= limit; setback += .5) {
      const candidate = at(setback)
      if (!this.clearPoleSite(candidate) || collision.building(candidate, .2)) continue
      const center = end ? road.length - setback - stripeCenter : setback + stripeCenter
      // Walkers keep right. Both directions need a route onto the opposite sidewalk.
      const path = walkingBand(road, center, crossingLanes)
      if (inBand(candidate, path) || !this.clearCrossing(path, collision)) continue
      band = path
      p = candidate
      control.setback = setback
      clear = true
    }
    if (!end) p.yaw += Math.PI
    const center = roadPose(road, road.crosswalk(end))
    if (!end) center.yaw += Math.PI
    const corner = { ...p, control, width: road.halfWidth, center, band }
    const block = this.ensureBlock(p.x, p.z)
    // Even a short block without room for hardware needs pedestrian priority.
    block.crosswalks.push(corner)
    if (clear && control.sharedStripe === undefined) block.corners.push(corner)
    else if (control.phase >= 0) this.farSideSignal(corner, collision)
  }

  // Where a building prevents moving the crossing, reach over from the
  // far curb without moving the stop bar or either pedestrian landing.
  private farSideSignal(corner: Corner, collision: Collision) {
    const junction = corner.control.setback
    for (let reach = 0; reach <= 8; reach += .5) {
      for (let ahead = junction + 3; ahead <= junction + 19; ahead++) {
        const p = offset(corner, corner.yaw, ahead, reach)
        if (!this.clearPoleSite(p) || collision.building(p, .25)) continue
        const farSideReach = clamp(corner.width - .95, 2.8, 7.6) + reach
        this.ensureBlock(p.x, p.z).corners.push({ ...corner, ...p, farSideReach })
        return
      }
    }
  }

  // Rail clearance can also remove a light. After all tracks and routes
  // are fixed, reach in from either curb without moving the crossing.
  private completeControls(collision: Collision) {
    const mounted = new Set<Intersection>()
    for (const block of this.blocks.values()) for (const p of block.corners) mounted.add(p.control)
    const approaches: Approaches = new Map()
    for (const road of this.streets.values()) for (const [end, control] of road.controls.entries()) {
      if (control && road.mergedEnd !== end) approaches.set(control, { road, end })
    }
    for (const [control, { road, end }] of approaches) {
      if (!mounted.has(control)) this.mountControl(road, end, control, collision, approaches)
    }
    for (const block of this.blocks.values()) for (const { road, start, end } of block.sections) {
      if (road.grade === 1 || road.name === 'Marine Dr') continue
      const [a, b] = road.controls
      const first = Math.max(start, a ? a.setback + stopBar : road.buffer)
      const last = Math.min(end, road.length - (b ? b.setback + stopBar : road.buffer))
      if (last - first < minMarkedSpan) continue
      for (const [i, control] of road.controls.entries()) {
        if (!control || control.phase < 0 || road.mergedEnd === i) continue
        const at = road.crosswalk(i)
        if (at >= start && at < end) this.fitStopBar(road, i, control, approaches)
      }
    }
  }

  crossingPeers(road: Street, end: number) {
    const at = road.crosswalk(end)
    const control = road.controls[end]
    const nearby = this.nearby(road.sample(at), 48).flatMap(b => b.crosswalks)
      .filter(c => !control || (control.phase >= 0 && c.control.phase === control.phase &&
        c.control.cross === control.cross && c.width > road.halfWidth))
    // Trim duplicate paint only where every path ends inside another lane.
    if (nearby.length && crossingLanes.some(d => [at - d, at + d].some(s =>
      [-1, 1].every(sign => this.clearOfRoads(roadPose(road, s, sign * road.landing), 'paint'))))) return []
    return nearby
  }

  // Adjacent approaches can share stripes without sharing a traffic lane.
  // Fit a bar to the incoming lane, backing up only when paint cuts across it.
  private fitStopBar(road: Street, end: number, control: Intersection, approaches: Approaches) {
    const width = road.halfWidth
    const sign = end ? 1 : -1
    const at = road.crosswalk(end)
    const peers = this.crossingPeers(road, end)
    if (!peers.length) return
    let shared = false
    for (let side = -width + .65; side < width && !shared; side += 1.12) {
      const p = roadPose(road, at, side)
      shared = peers.some(c => overlapsCrossing(p, c))
    }
    if (!shared) return
    const bars = peers.map(c => {
      const { road, end } = approaches.get(c.control)!
      const s = stopSetback(c.control) + stopBar
      const side = road.oneWay ? 0 : c.width / 2
      const pose = roadPose(road, end ? road.length - s : s, c.control.bar?.side ?? (end ? side : -side))
      if (!end) pose.yaw += Math.PI
      return { pose, control: c.control, end, offset: side, half: c.control.bar ? c.control.bar.span / 2 : c.width - side - .16 }
    })
    const side = road.oneWay ? 0 : lane(width)
    const s = control.setback + stopBar
    const atBar = (back: number, across: number) =>
      roadPose(road, end ? road.length - s - back : s + back, sign * across)
    const origin = atBar(0, side)
    for (const bar of bars) {
      const { pose, half } = bar
      if (sign * Math.cos(pose.yaw - origin.yaw) <= .7 || !inBand(origin, { lanes: [pose], landing: half }, .23)) continue
      // An aligned bar can just clip the lane centre at a fork. Extend that
      // same stroke across both wheels instead of drawing a second line.
      const across = (origin.x - pose.x) * Math.cos(pose.yaw) + (origin.z - pose.z) * Math.sin(pose.yaw)
      const extra = Math.abs(across) + 1.1 - half
      if (extra > 0) {
        const direction = bar.end ? 1 : -1
        const offset = bar.control.bar?.side ?? direction * bar.offset
        const side = offset + direction * Math.sign(across) * extra / 2
        bar.control.bar = { back: bar.control.bar?.back ?? 0, side, span: 2 * half + extra }
      }
      return
    }
    const other = road.controls[1 - end]
    const limit = road.length - (other ? stopSetback(other) + stopBar : road.buffer) - s - minMarkedSpan
    for (let back = 0; back <= Math.min(6, limit); back += .25) {
      const blocked = (across: number) => {
        const p = atBar(back, across)
        return peers.some(c => inBand(p, { lanes: [c.center], landing: c.width }, 1.68)) ||
          bars.some(({ pose, half }) => inBand(p, { lanes: [pose], landing: half }, .48))
      }
      if (blocked(side)) continue
      // Count decimetres to avoid rounding away a 2.2 m fit.
      const reach = (direction: number, room: number) => {
        let n = 0
        while ((n + 1) / 10 <= room - .16 && !blocked(side + direction * (n + 1) / 10)) n++
        return n
      }
      const left = reach(-1, road.oneWay ? width : side)
      const right = reach(1, width - side)
      if (left < 11 || right < 11) continue
      control.bar = { back, side: sign * (side + (right - left) / 20), span: (right + left) / 10 }
      return
    }
  }

  private clearSight(from: Point, to: Point, collision: Collision, height = 1.6) {
    const length = distance(from, to)
    const yaw = bearing(from, to)
    for (let d = 0; d < length; d += .4) {
      if (collision.building(offset(from, yaw, d), .25, height)) return false
    }
    return true
  }

  private mountControl(road: Street, end: number, control: Intersection, collision: Collision, approaches: Approaches) {
    const at = road.crosswalk(end)
    const center = roadPose(road, at)
    if (!end) center.yaw += Math.PI
    const width = road.halfWidth
    // Divided approaches bend sharply at the junction. Face the incoming
    // lane, not the short segment that joins it to the intersection node.
    const side = road.oneWay ? 0 : lane(width)
    const driver = roadPose(road, at + (end ? -12 : 12), end ? side : -side)
    const yaw = driver.yaw + (end ? 0 : Math.PI)
    const clear = (p: Point) => this.clearPoleSite(p) &&
      !this.nearTracks(p, 2.08) && !collision.blocked(p, .4) &&
      !this.nearby(p, 32).some(b => b.crosswalks.some(c => {
        const { road, end } = approaches.get(c.control)!
        // Walkers can start farther back on a wide sidewalk than they land.
        if (distance(p, c.center) > c.width + road.sidewalk + 4) return false
        if (inBand(p, { lanes: [c.center], landing: c.width + 1.2 }, 1.7)) return true
        const band = c.band ?? walkingBand(road, road.crosswalk(end), crossingLanes)
        if (inBand(p, band)) return true
        if (c.control.phase < 0) return false
        const landing = c.width + .52 + Math.max(.46, road.sidewalk - .94)
        return band.lanes.some(lane => {
          if (!inBand(p, { lanes: [lane], landing })) return false
          const side = (p.x - lane.x) * Math.cos(lane.yaw) + (p.z - lane.z) * Math.sin(lane.yaw)
          return this.clearOfRoads(offset(lane, lane.yaw, 0, -Math.sign(side) * road.landing))
        })
      }))
    if (control.phase < 0) {
      const original = roadPose(road, end ? road.length - control.setback : control.setback,
        (end ? 1 : -1) * (width + .62))
      if (this.nearTracks(original, 2.08)) return
      for (const site of stopSites) for (const sign of [1, -1]) {
        const p = offset(center, yaw, site.ahead, side + sign * site.side)
        const facing = bearing(driver, p)
        if (Math.cos(facing - yaw) < .65 || !clear(p) || !this.clearSight(driver, p, collision)) continue
        this.ensureBlock(p.x, p.z).corners.push({ ...p, yaw: yaw + angleDelta(yaw, facing) / 2, width, control, center })
        return
      }
      return
    }
    for (let length = 3; length <= 26; length += .5) {
      for (let ahead = 3; ahead <= 36; ahead++) for (const reach of [length, -length]) {
        const p = offset(center, yaw, ahead, side + reach)
        if (!clear(p)) continue
        const head = offset(p, yaw, 0, -reach)
        if (this.ground(p) < this.ground(head) - 1 || collision.building(head, .4)) continue
        if (!this.clearSight(head, p, collision, 5) || !this.clearSight(driver, head, collision)) continue
        const display = offset(p, yaw, 0, -.82 * Math.sign(reach))
        if (!this.clearSight(center, display, collision)) continue
        this.ensureBlock(p.x, p.z).corners.push({ ...p, yaw, width, control, center, farSideReach: reach })
        return
      }
    }
  }

  private readTransit(data: TransitData) {
    for (const id of data.reserved) {
      const street = this.streets.get(String(id))
      if (street) street.reserved = true
    }
    for (const id of data.trolley) {
      const street = this.streets.get(String(id))
      // The Stockton tunnel has no surface wires. Its poles would obstruct the
      // streets on the hill above even though the tunnel geometry is omitted.
      if (!street || street.name.endsWith(' Tunl')) continue
      street.trolley = true
      const count = Math.ceil(street.length / 34)
      for (let i = 0; i < count; i++) {
        const center = (i + .5) * street.length / count
        for (const shift of [0, 3, -3, 6, -6]) {
          if (Math.abs(shift) >= street.length / count / 2) continue
          const s = center + shift
          const ends = [-1, 1].map(side => roadPose(street, s, side * (street.halfWidth + .49)))
          if (!ends.every(p => this.clearPoleSite(p))) continue
          street.supports.push(s)
          for (const p of ends) this.addPole(p)
          break
        }
      }
    }
    for (const [i, { coordinates, ...service }] of data.routes.entries()) {
      // Each direction has its own alignment, including Jackson outbound and Washington inbound.
      const track = new Street(['rail-' + i, service.name, '', 7, 0, 0, 1, ...coordinates])
      this.lines.push({ ...service, track, electric: service.name === 'F' })
      // Stop signs inferred from the street width can land directly on the
      // running rails at skew intersections. Allow for car overhang at bends.
      const blocks = new Set<Block>()
      for (let s = 0; s < track.length; s += 44) {
        for (const block of this.nearby(track.sample(s), 48)) blocks.add(block)
      }
      for (const block of blocks) {
        block.tracks.push(track)
        block.corners = block.corners.filter(p => track.closest(p).distance > 2.08)
        block.trees = block.trees.filter(p => track.closest(p).distance > 1.73 + p.height * 0.033)
      }
    }
    const median = this.lines.find(line => line.electric)?.track
    if (median) {
      for (let s = 14; s < median.length - 12; s += 28) {
        const p = roadPose(median, s, -1.9)
        if (!this.clearOfRoads(p) || this.inCrossing(p)) continue
        const crossing = this.closestStreet(p, street => street.name !== 'The Embarcadero', 11)
        if (crossing && crossing.distance < crossing.street.halfWidth + 1.5) continue
        median.supports.push(s)
        this.addPole(p)
      }
    }
  }

  private readBuildings(raw: ArrayBuffer) {
    const bytes = new Uint8Array(raw)
    const data = new DataView(raw)
    let p = 0
    while (p < data.byteLength) {
      const length = bytes[p] * 2
      const code = bytes[p + 1]
      const height = data.getUint16(p + 2, true) / 10
      const polygon = new Int16Array(raw, p + 4, length)
      p += 4 + length * 2
      if (code === 0) {
        lombardFrontage(polygon)
        theatreFrontage(polygon)
      }
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
      for (let i = 0; i < length; i += 2) {
        x0 = Math.min(x0, polygon[i])
        x1 = Math.max(x1, polygon[i])
        z0 = Math.min(z0, polygon[i + 1])
        z1 = Math.max(z1, polygon[i + 1])
      }
      const x = (x0 + x1) / 8
      const z = (z0 + z1) / 8
      // The Dragon Gate's four old surveyed supports were replaced by new scenery at Bush Street.
      if (code === 4 && x >= 3885 && x <= 3900 && z >= -3541 && z <= -3537) continue
      // Keep the same footprint for rendering and collision at 100 Van Ness and Fox Plaza.
      if (code === 1 && ((x === 2715.875 && z === -1857) || (x === 2849.625 && z === -1899.75))) continue
      if (museumFootprint(code, x, z) || cathedralFootprint(code, x, z)) continue
      const radius = Math.hypot(x1 - x0, z1 - z0) / 8
      const building: Building = { polygon, height, code, x, z, radius }
      if (code === 2 || code === 3) building.lobby = lobbyPlan(building)
      const block = this.ensureBlock(x, z)
      block.buildings.push(building)
      if (height > 39 && code !== 4) {
        const towers = this.towers.get(block.id)
        if (towers) towers.push(building)
        else this.towers.set(block.id, [building])
      }
    }
  }

  private readTrees(raw: ArrayBuffer) {
    const data = new DataView(raw)
    for (let p = 0; p < raw.byteLength; p += 6) {
      const x = data.getInt16(p, true) / 4
      const z = data.getInt16(p + 2, true) / 4
      const kind = data.getUint8(p + 4)
      const height = data.getUint8(p + 5) / 10
      // Ficus shares the laurel sprite for distant trees and road reflections.
      if (kind < 6) this.plant({ x, z, kind, height })
      else if (kind === 10) this.plant({ x, z, kind: 5, height, ficus: true })
      else {
        // Low brush shares the canopy atlas, but has no solid trunk or tree well.
        const block = this.ensureBlock(x, z)
        block.scrub ??= []
        block.scrub.push({ x, z, kind, height })
      }
    }
  }
}
