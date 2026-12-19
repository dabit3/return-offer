import { BLOCK, type City, type Street } from './city'
import type { Point } from './math'
import { angleDelta, bearing, clamp, distance, mix, offset, segmentT } from './math'

export function drivable(street: Street) {
  return street.grade !== 7 && street.halfWidth >= 2.65 && !street.name.endsWith(' Tunl')
}

export function localStreet(street: Street) {
  return drivable(street) && street.grade !== 1 && street.grade !== 6
}

function walkable(street: Street) {
  return street.grade !== 1 && street.grade !== 6 && !street.name.endsWith(' Tunl')
}

const cornerReach = 24

export function staysOnSidewalk(start: Point, end: Point, roads: readonly Street[]) {
  const span = distance(start, end)
  if (span > cornerReach) return false
  const yaw = bearing(start, end)
  const steps = Math.max(1, Math.ceil(span / 0.44))
  for (let i = 0; i <= steps; i++) {
    const p = offset(start, yaw, span * i / steps)
    if (roads.some(road => road.closest(p).distance < road.halfWidth + 0.22)) return false
  }
  return true
}

export type Leg = { street: Street, from: number, to: number }

interface Junction extends Point {
  exits: Leg[]
}

interface Search {
  node: Junction
  leg: Leg
  previous?: Search
  cost: number
  estimate: number
}

// A small binary heap for the open intersections in A*.
class Frontier {
  items: Search[] = []

  add(entry: Search) {
    const items = this.items
    let i = items.length
    while (i) {
      const parent = (i - 1) >> 1
      if (items[parent].estimate <= entry.estimate) break
      items[i] = items[parent]
      i = parent
    }
    items[i] = entry
  }

  next() {
    const items = this.items
    const first = items[0]
    const last = items.pop()!
    if (items.length) {
      let i = 0
      while (i * 2 + 1 < items.length) {
        let child = i * 2 + 1
        if (child + 1 < items.length && items[child + 1].estimate < items[child].estimate) child++
        if (last.estimate <= items[child].estimate) break
        items[i] = items[child]
        i = child
      }
      items[i] = last
    }
    return first
  }
}

function junctionKey(p: Point) {
  // Survey coordinates are quantized to 25 cm. Match only actual shared endpoints.
  return p.x * 4 * 65536 + p.z * 4
}

function endpoint(road: Street, at: number) {
  return at === 0 ? road.points[0] : road.points.at(-1)!
}

function cost({ street, from, to }: Leg, drive: boolean) {
  const length = Math.abs(to - from)
  if (!drive || !street.grade) return length
  return length * (street.grade < 4 ? 1 : street.grade === 4 ? 1.07 : 1.23)
}

function allowed(leg: Leg, drive: boolean) {
  if (!drive) return walkable(leg.street)
  return drivable(leg.street) && (leg.to >= leg.from || !leg.street.oneWay)
}

export class Directions {
  private nodes = new Map<number, Junction>()
  private city: City

  constructor(city: City) {
    this.city = city
    for (const street of city.streets.values()) {
      for (const from of [0, street.length]) {
        const position = endpoint(street, from)
        const key = junctionKey(position)
        let node = this.nodes.get(key)
        if (!node) {
          node = { ...position, exits: [] }
          this.nodes.set(key, node)
        }
        node.exits.push({ street, from, to: street.length - from })
      }
    }
  }

  private end(street: Street, at: number) {
    return this.nodes.get(junctionKey(endpoint(street, at)))!
  }

  exits(street: Street, at: number) {
    return this.end(street, at).exits
  }

  cornerRoads(start: Point) {
    const roads = new Set(this.city.nearby(start, cornerReach + BLOCK / 3 + 14).flatMap(block => block.streets))
    return Array.from(roads).filter(road => road.grade !== 7 && !road.name.endsWith(' Tunl') &&
      road.closest(start).distance <= cornerReach + road.halfWidth + 0.22)
  }

  find(origin: Point, destination: Point, drive: boolean): Leg[] {
    const filter = drive ? drivable : walkable
    const a = this.city.closestStreet(origin, filter, 440)
    const b = this.city.closestStreet(destination, filter, 440)
    if (!a || !b) return []
    const direct = { street: a.street, from: a.s, to: b.s }
    if (a.street === b.street && allowed(direct, drive)) return [direct]
    const target = b.street.sample(b.s)
    const frontier = new Frontier()
    const best = new Map<Junction, number>()
    let result: Search | undefined
    let ceiling = Infinity
    const visit = (leg: Leg, previous?: Search) => {
      if (!allowed(leg, drive)) return
      const node = this.end(leg.street, leg.to)
      const total = cost(leg, drive) + (previous?.cost ?? 0)
      if (total >= (best.get(node) ?? Infinity)) return
      best.set(node, total)
      frontier.add({ node, leg, cost: total, estimate: total + distance(node, target), previous })
    }
    for (const to of [0, a.street.length]) visit({ street: a.street, from: a.s, to })
    while (frontier.items.length) {
      const here = frontier.next()
      if (here.estimate >= ceiling) break
      if (here.cost !== best.get(here.node)) continue
      for (const leg of here.node.exits) {
        if (leg.street === b.street) {
          const finish = { ...leg, to: b.s }
          const total = here.cost + cost(finish, drive)
          if (total < ceiling && allowed(finish, drive)) {
            ceiling = total
            result = { node: here.node, previous: here, leg: finish, cost: total, estimate: total }
          }
        } else if (leg.street !== here.leg.street) visit(leg, here)
      }
    }
    const legs: Leg[] = []
    for (let edge = result; edge; edge = edge.previous) legs.push(edge.leg)
    return legs.reverse()
  }
}

export interface Turn {
  at: number
  name: string
  angle: number
}

export class Route {
  points: Point[] = []
  meters: number[] = []
  turns: Turn[] = []
  length = 0

  constructor(legs: Leg[], destination: Point) {
    let previous: Leg | undefined
    for (const leg of legs) {
      const { street, from, to } = leg
      const sign = Math.sign(to - from)
      if (Math.abs(to - from) < 0.1) continue
      const corner = street.sample(from)
      if (previous) {
        const approach = previous.street.sample(previous.to - Math.sign(previous.to - previous.from) * Math.min(8, Math.abs(previous.to - previous.from)))
        const exit = street.sample(from + sign * Math.min(8, Math.abs(to - from)))
        const angle = angleDelta(bearing(approach, corner), bearing(corner, exit))
        if (Math.abs(angle) > 0.52) this.turns.push({ angle, name: street.name, at: this.length })
      }
      this.add(corner)
      for (let i = 1; i < street.points.length - 1; i++) {
        const j = sign > 0 ? i : street.points.length - 1 - i
        const s = street.lengths[j]
        if ((s - from) * sign > 0 && (to - s) * sign > 0) this.add(street.points[j])
      }
      this.add(street.sample(to))
      previous = leg
    }
    this.add(destination)
  }

  private add(p: Point) {
    const last = this.points.at(-1)
    const d = last ? distance(last, p) : 0
    if (last && d < 0.03) return
    this.length += d
    this.meters.push(this.length)
    this.points.push({ x: p.x, z: p.z })
  }

  sample(s: number) {
    let i = 1
    while (i < this.points.length - 1 && this.meters[i] < s) i++
    if (i === this.points.length) return this.points[0]
    const t = clamp((s - this.meters[i - 1]) / (this.meters[i] - this.meters[i - 1]), 0, 1)
    const a = this.points[i - 1]
    const b = this.points[i]
    return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t) }
  }

  closest(p: Point) {
    let d = Infinity
    let s = 0
    let index = 0
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1]
      const b = this.points[i]
      const t = segmentT(p, a, b)
      const span = Math.hypot(p.x - mix(a.x, b.x, t), p.z - mix(a.z, b.z, t))
      if (span < d) {
        d = span
        index = i
        s = mix(this.meters[i - 1], this.meters[i], t)
      }
    }
    return { s, distance: d, index }
  }
}

export class Guidance {
  private directions: Directions
  private target?: Point
  private last?: Point
  private driving = false
  private path?: Route
  private elapsed = 0
  points: Point[] = []
  turn?: Turn
  remaining = 0

  constructor(directions: Directions) {
    this.directions = directions
  }

  reset() {
    this.target = this.last = this.path = this.turn = undefined
    this.points = []
    this.remaining = 0
  }

  update(dt: number, origin: Point, goal: Point | undefined, drive: boolean) {
    if (!goal) {
      if (this.target) this.reset()
      return
    }
    this.elapsed += dt
    const near = distance(origin, goal) < 20
    const changed = !this.target || distance(goal, this.target) > 5 || this.driving !== drive
    if (near || changed || this.elapsed > 0.67 && (!this.last || distance(origin, this.last) > 8)) {
      this.last = { x: origin.x, z: origin.z }
      this.target = { x: goal.x, z: goal.z }
      this.elapsed = 0
      this.driving = drive
      this.path = near ? undefined : new Route(this.directions.find(origin, goal, drive), goal)
    }
    if (!this.path || this.path.points.length < 2) {
      this.points = [goal]
      this.turn = undefined
      this.remaining = distance(origin, goal)
      return
    }
    const closest = this.path.closest(origin)
    this.points = [this.path.sample(closest.s), ...this.path.points.slice(closest.index)]
    this.remaining = this.path.length - closest.s + closest.distance
    const turn = this.path.turns.find(turn => turn.at > closest.s + 1.5)
    this.turn = turn ? { ...turn, at: turn.at - closest.s } : undefined
  }
}
