import * as T from 'three'
import { crookedBlock, flights, hill } from './lombard-block'
import { Actor } from './actors'
import type { Vehicle } from './actors'
import { crowd } from './assets'
import type { Assets, Character } from './assets'
import { crossingLanes, crossingSeconds, sharedLanes, Street, walkPriority } from './city'
import type { City } from './city'
import { touches, type Collision, type Obstacle } from './collision'
import { staysOnSidewalk, type Directions } from './directions'
import type { Assignment } from './assignment'
import type { Runner } from './runner'
import type { Point } from './math'
import { bearing, clamp, distance, mix, offset, randomSource, segmentT, turn } from './math'
import { roadPose } from './streets'
import { streetImpact } from './street-impact'
import { streetSet, type Crossing, type Traffic } from './traffic'
import { marketCrowd } from './market'

interface Walker {
  actor: Actor
  street: Street
  s: number
  side: number
  sign: number
  pace: number
  time: number
  pause: number
  elapsed: number
  clock: number
  waiting: string
  dodging: boolean
  impact?: ReturnType<typeof streetImpact>
  flinch?: { at: Point, until: number }
  passing?: { direction: number, remaining: number }
  crossing?: Crossing & { to: number, landing: Point, speed: number, waiting: number }
  cornerAttempt?: number
  destination?: number
  blocked?: number
  retreat?: { goal: number, resume: number, clearTo: number, retry: number }
  corner?: { street: Street, side: number, s: number, sign: number, origin: Point, goal: Point, blocked: number, returning?: boolean }
}

const idles: Partial<Record<Character, string>> = {
  casey: 'scratch', blake: 'phone', juno: 'idle', toni: 'text', mei: 'idle',
  carmen: 'text', otto: 'phone', kim: 'text', joy: 'text', nik: 'text', dev: 'phone',
}

const promenade: [Character, number, number, number, string?][] = [
  ['max', 76, 5.49, -3.41],
  ['mei', 50, 6.31, 1.14],
  ['toni', 92, 6.97, 0, 'text'],
  ['kyle', 84, 5.28, 3.89],
  ['dev', 117, 6.69, -1.54],
  ['juno', 136, 6.42, 0],
  ['casey', 139, 6.44, 0, 'talk'],
  ['blake', 165, 5.72, 1.24],
]

function waterfront(street: Street) {
  return street.id === '19507000' || street.name === 'Marine Dr' || street.name === 'The Embarcadero'
}

const escapeDelay = 9
const streetwear = [0x65a9ae, 0xc69e57, 0xab738e, 0x8ba672, 0x92a6d0, 0xc68064, 0x65a491, 0xd1a178]

export class Pedestrians {
  readonly inRoad: Crossing[] = []
  readonly reserved = new Set<Character>()
  private walkers: Walker[] = []
  private city: City
  private directions: Directions
  private collision: Collision
  private traffic: Pick<Traffic, 'crossingBusy'>
  private seed = randomSource(6517)
  private last: Point = { x: Infinity, z: Infinity }
  private streets: Street[] = []
  private footpaths: Street[]
  private market: ReturnType<typeof marketCrowd>
  private closed?: Street
  private shot?: { eye: Point, focus: Point }
  private driveway?: Obstacle
  private wait = 0
  private nextRecycle = 0
  private sight = new T.Vector3()
  private frustum = new T.Frustum()
  private projection = new T.Matrix4()
  private walkerBounds = new T.Sphere(new T.Vector3(), 2.5)

  constructor(scene: T.Scene, assets: Assets, city: City, directions: Directions, collision: Collision, traffic: Pick<Traffic, 'crossingBusy'>) {
    this.city = city
    this.directions = directions
    this.collision = collision
    this.traffic = traffic
    this.market = marketCrowd(city)
    // Reuse the sidewalk follower without adding the paths to the car network.
    this.footpaths = city.sites.flatMap(site => (site.paths ?? []).map((path, i) =>
      new Street([site.name + i, site.name, site.name, 7, 12, 14, 0, ...path])))
    for (const { start, end, d } of flights) {
      const a = hill(start, d), b = hill(end, d)
      this.footpaths.push(new Street(['steps-' + d + '-' + start, 'Lombard St', 'Russian Hill', 7, 0, 16, 0,
        a.x * 4, a.z * 4, b.x * 4, b.z * 4]))
    }
    for (let i = 0; i < 24; i++) {
      const name = i < promenade.length ? promenade[i][0] : crowd[i % crowd.length]
      const actor = new Actor(assets, name, streetwear[i - crowd.length])
      actor.root.visible = false
      actor.root.scale.setScalar(i < 8 ? 1 : 0.92 + 0.14 * this.seed())
      scene.add(actor.root)
      this.walkers.push({
        actor, street: city.streets.get('19507000')!, s: 0, side: 0, sign: 1, pace: 1.45,
        time: 0, pause: 0, elapsed: 0, clock: 0, waiting: 'idle', dodging: false,
      })
    }
  }

  clear() {
    for (const { actor } of this.walkers) actor.root.visible = false
    this.inRoad.length = 0
    this.collision.crowd.length = 0
    this.last = { x: Infinity, z: Infinity }
    this.wait = 0
    this.nextRecycle = 0
  }

  nearbySpeaker(weight: (point: T.Vector3) => number) {
    let nearest: Walker | undefined, best = Infinity
    for (const w of this.walkers) {
      if (!w.actor.root.visible || this.reserved.has(w.actor.name)) continue
      const score = weight(w.actor.position)
      if (score < best) {
        nearest = w
        best = score
      }
    }
    return nearest
  }

  // A driver about to turn needs to see Miles on the far side of the
  // intersection, before he steps directly into the path of the car.
  reserveCrosswalk({ position, speed, yaw }: Runner, clock: number) {
    for (const block of this.city.nearby(position, 32)) {
      for (const crossing of block.crosswalks) {
        const { center } = crossing
        const dx = position.x - center.x, dz = position.z - center.z
        const sin = Math.sin(center.yaw), cos = Math.cos(center.yaw)
        const along = dx * sin - dz * cos
        if (Math.abs(along) > 1.65) continue
        const side = dx * cos + dz * sin
        const curb = Math.abs(side) - crossing.width
        if (curb > 1.1) continue
        const light = crossing.control
        const approaching = speed * Math.sin(yaw - crossing.yaw) * Math.sign(side) < -0.6
        if (curb <= 0.18 || (approaching && (light.phase < 0 || walkPriority(light.phase, clock)))) {
          this.inRoad.push({ light, position })
        }
      }
    }
  }

  // A sidewalk on a cross street can extend well into a closed course.
  private onCourse(p: Point) {
    if (this.inShot(p, 1.15)) return true
    if (this.driveway && touches(p, this.driveway, 0.36)) return true
    if (!this.closed) return false
    const { distance, s } = this.closed.closest(p)
    return s > 5 && s < this.closed.length - 5 && distance < this.closed.halfWidth - 0.2
  }

  // Keep passers-by out from between a cutscene's camera and its subject.
  // Anyone already there leaves on the cut; the rest wait at the edge.
  clearShot(camera?: T.PerspectiveCamera) {
    if (!camera || camera.focus > 9) {
      this.shot = undefined
      return
    }
    const forward = camera.getWorldDirection(this.sight)
    const { x, z } = camera.position
    this.shot = { eye: { x, z }, focus: { x: x + forward.x * camera.focus, z: z + forward.z * camera.focus } }
    for (const { actor } of this.walkers) {
      if (actor.root.visible && !this.reserved.has(actor.name) && this.inShot(actor.position, .8)) actor.root.visible = false
    }
  }

  private inShot(p: Point, radius: number) {
    if (!this.shot) return false
    const { eye, focus } = this.shot
    const t = segmentT(p, eye, focus)
    return Math.hypot(p.x - mix(eye.x, focus.x, t), p.z - mix(eye.z, focus.z, t)) < radius
  }

  private start(walker: Walker, street: Street, s: number, side: number, speed: number, idle = 'idle', facing?: number) {
    walker.street = street
    walker.s = s
    walker.side = side
    walker.pace = Math.abs(speed) || 1.05 + this.seed() * 0.34
    walker.sign = speed < 0 ? -1 : 1
    walker.waiting = idle
    walker.dodging = false
    walker.impact = undefined
    walker.actor.lift = 0
    walker.flinch = undefined
    walker.actor.root.rotation.z = 0
    walker.passing = undefined
    walker.crossing = undefined
    walker.pause = speed === 0 ? 9 + this.seed() * 12 : 0
    walker.cornerAttempt = undefined
    walker.corner = undefined
    walker.destination = undefined
    walker.blocked = undefined
    walker.retreat = undefined
    walker.time = 6 + this.seed() * 24
    walker.clock = walker.elapsed = 0
    const p = roadPose(street, s, side)
    const yaw = speed === 0 ? (s === 139 ? p.yaw + Math.PI : p.yaw - 0.73) : p.yaw + (speed < 0 ? Math.PI : 0)
    walker.actor.place(this.city, p, facing ?? yaw)
    walker.actor.root.visible = true
    if (!speed) walker.actor.pose(idle, 0)
    else walker.actor.locomotion(walker.pace)
    if (walker.actor.current) walker.actor.current.time = this.seed() * walker.actor.current.getClip().duration
    walker.actor.animate(0.02)
  }

  private spawn(walker: Walker, i: number, p: Point, initial: boolean, accept?: (p: Point) => boolean) {
    if (!accept && distance(this.market.center, p) < 145) {
      if (walker.actor.name === 'juno') return
      const stand = this.market.shoppers.get(walker.actor.name)
      if (stand && distance(stand, p) < 106 && (initial || distance(stand, p) > 43)) {
        if (!this.walkers.some(w => w.street === stand.line && w.actor.root.visible)) {
          this.start(walker, stand.line, 8, 0, 0, stand.pose, stand.yaw)
          return
        }
      }
    }
    const assigned = initial && i < promenade.length && this.streets[0]?.id === '19507000'
    const road = assigned ? this.streets[0] : this.streets[Math.floor(this.seed() ** 2 * this.streets.length)]
    if (!road) return
    if (road.id === '19507000' && i < promenade.length && initial && road.closest(p).s < 180) {
      const [, s, side, speed, pose] = promenade[i]
      if (this.onCourse(roadPose(road, s, side))) return
      this.start(walker, road, s, side, speed, pose)
      return
    }
    const near = road.closest(p)
    const first = Math.max(7, (road.controls[0]?.setback ?? 0) + 3)
    const last = road.length - Math.max(7, (road.controls[1]?.setback ?? 0) + 3)
    if (last < first) return
    const s = clamp(near.s + (this.seed() - 0.5) * (initial ? 110 : 160), first, last)
    const direction = this.seed() > 0.49 ? 1 : -1
    const space = road.grade === 7 ? this.seed() * 0.64 : road.halfWidth + 0.52 + this.seed() * Math.max(0.46, road.sidewalk - 0.94)
    const side = road.id === '19507000' ? 5.3 + this.seed() * 1.91 : space * direction
    const q = roadPose(road, s, side)
    const span = distance(p, q)
    if (span < (initial ? 5 : 43) || span > 108 || this.onCourse(q)) return
    if (accept && !accept(q)) return
    if (this.walkers.some(w => w.actor.name === walker.actor.name && w.actor.root.visible && distance(w.actor.position, q) < 38)) return
    if (this.collision.blocked(q, 0.35) || this.walkers.some(w => w.actor.root.visible && distance(w.actor.position, q) < 2.8)) return
    const runner = walker.actor.name === 'max' || walker.actor.name === 'kyle'
    const speed = runner ? 3.27 + this.seed() : 1.06 + this.seed() * 0.63
    // Most people head past the player, so a street fills up instead of draining.
    const toward = s < near.s ? 1 : -1
    this.start(walker, road, s, side, (this.seed() < 0.72 ? toward : -toward) * speed)
    return true
  }

  // Mission crowds are not solid, so the follow camera can pass through one.
  clearCamera(camera?: Point) {
    for (const { actor } of this.walkers) actor.model.visible = !camera || distance(actor.position, camera) > 1.15
  }

  recycleBlocked(player: Point, clock: number, camera: T.PerspectiveCamera) {
    if (clock < this.nextRecycle) return
    this.nextRecycle = clock + 0.55
    const boxed = this.walkers.filter(w => w.actor.root.visible && (w.blocked ?? 0) >= escapeDelay &&
      !w.corner && !w.crossing && !w.dodging && !this.reserved.has(w.actor.name))
    if (!boxed.length) return
    camera.updateMatrixWorld()
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.projection, camera.coordinateSystem, camera.reversedDepth)
    const offscreen = (p: Point, y = this.city.ground(p)) => {
      this.walkerBounds.center.set(p.x, y + 1, p.z)
      return !this.frustum.intersectsSphere(this.walkerBounds)
    }
    for (const w of boxed) {
      const at = w.actor.position
      if (distance(player, at) < 3 || !offscreen(at, at.y) || this.escapeCorner(w)) continue
      const i = this.walkers.indexOf(w)
      for (let attempt = 0; attempt < 3; attempt++) {
        if (this.spawn(w, i, player, false, p => distance(at, p) >= 10 && offscreen(p))) break
      }
    }
  }

  // A walker already on the stripes has priority all the way to the
  // opposite sidewalk, including the last step over the curb.
  private pedestrianAt(w: Walker, goal: Point) {
    const clearance = 0.68 ** 2
    for (const other of this.walkers) {
      if (other === w || !other.actor.root.visible) continue
      const start = other.actor.position
      const dx = goal.x - start.x, dz = goal.z - start.z
      if (dx * dx + dz * dz < clearance) return start
      if (!other.crossing?.speed) continue
      const end = other.crossing.landing
      const t = segmentT(goal, start, end)
      if ((dx - t * (end.x - start.x)) ** 2 + (dz - t * (end.z - start.z)) ** 2 < clearance) return end
    }
  }

  private dodge(w: Walker, dt: number, car?: Vehicle) {
    const start = w.actor.position
    let goal = roadPose(w.street, w.s, w.side)
    let avoiding = false
    if (car) {
      const dx = goal.x - car.x, dz = goal.z - car.z
      const along = (dx * Math.sin(car.yaw) - dz * Math.cos(car.yaw)) * Math.sign(car.speed || 1)
      const side = dx * Math.cos(car.yaw) + dz * Math.sin(car.yaw)
      const clearance = car.radius + 0.96
      // Leave time to sidestep a slow car, but not to outrun a fast bumper.
      if (along > -car.halfLength - 0.8 && along < car.halfLength + 1.2 + Math.abs(car.speed) * 0.15 && Math.abs(side) < clearance) {
        const away = (side < 0 ? -1 : 1) * clearance - side
        goal = { ...goal, ...offset(goal, car.yaw, 0, away) }
        w.dodging = true
        avoiding = true
      }
    }
    if (!w.dodging) return false
    const d = distance(start, goal)
    if (d < 0.09) {
      w.dodging = avoiding
      w.actor.pose('idle')
      return true
    }
    const yaw = bearing(start, goal)
    const next = offset(start, yaw, Math.min(d, dt * 4.2))
    if (!this.collision.blocked(next, 0.28, car) && !this.pedestrianAt(w, next)) {
      w.actor.position.set(next.x, this.city.ground(next), next.z)
      w.actor.yaw = turn(w.actor.yaw, yaw, 14, dt)
      w.actor.locomotion(4.2)
    } else w.actor.pose('idle')
    return true
  }

  private giveWay(w: Walker, p: Point, dt: number, player?: Point) {
    const { actor, street, side } = w
    const { yaw } = roadPose(street, w.s)
    const lateral = (p.x - actor.position.x) * Math.cos(yaw) + (p.z - actor.position.z) * Math.sin(yaw)
    if (Math.abs(lateral) > 0.97) return false
    const away = Math.abs(lateral) < 0.08 ? w.sign : lateral > 0 ? -1 : 1
    for (const sign of [away, -away]) {
      // Commit to one side while passing a group. A new nearest neighbour
      // every step would otherwise send the walker back and forth.
      if (w.passing && sign !== w.passing.direction) continue
      const target = side + lateral + sign * 1.01
      if (street.grade !== 7 && (Math.abs(target) < street.halfWidth + 0.32 ||
        Math.abs(target) > street.halfWidth + street.sidewalk - 0.18)) continue
      const space = roadPose(street, w.s, target)
      // Don't move into Miles's path to pass someone who has just
      // stepped out of it. Otherwise the two sidesteps can alternate.
      if (player && distance(space, player) < 1.55) continue
      if (this.collision.blocked(space, 0.33) || this.pedestrianAt(w, space)) continue
      const next = side + sign * Math.min(dt * 2.15, Math.abs(target - side))
      const goal = roadPose(street, w.s, next)
      if (this.collision.blocked(goal, 0.33) || this.pedestrianAt(w, goal) ||
        Math.abs(this.city.ground(goal) - actor.position.y) > 0.32) continue
      w.side = next
      w.passing = { direction: sign, remaining: 0.72 }
      actor.yaw = turn(actor.yaw, yaw + sign * Math.PI / 2, 13, dt)
      actor.position.set(goal.x, this.city.ground(goal), goal.z)
      actor.locomotion(2.15)
      return true
    }
    return false
  }

  private approachCrosswalk(w: Walker, s: number) {
    const { street, sign, side } = w
    const endIndex = sign > 0 ? 1 : 0
    if (street.mergedEnd === endIndex) return false
    const light = street.controls[endIndex]
    if (!light || light.phase < 0 || street.reserved || street === this.closed) return false
    // Keep right on the stripes so that walkers in opposite directions pass.
    const center = street.crosswalk(endIndex)
    if (Math.abs(s - center) > 1.6) return false
    // A second row lets a jogger pass someone walking at a slower pace.
    const offsets = light.sharedStripe ? sharedLanes : crossingLanes
    const lanes = sign * side > 0 ? offsets : [offsets[1], offsets[0]]
    const lane = lanes.find(d => (s - center - Math.sign(side) * d) * sign >= 0 &&
      (w.s - center - Math.sign(side) * d) * sign <= 0)
    if (!lane) return false
    const at = center + Math.sign(side) * lane
    const to = -Math.sign(side) * street.landing
    if (Math.abs(side - to) > (light.sharedStripe ? 26 : 23) ||
      this.city.nearTracks(roadPose(street, at), street.halfWidth + 2)) return false
    const start = roadPose(street, at, side)
    const end = roadPose(street, at, to)
    if (!this.city.clearOfRoads(start) || !this.city.clearOfRoads(end)) return false
    for (const other of this.walkers) {
      if (!other.crossing || !other.actor.root.visible) continue
      // Two perpendicular crossings can use the same curb cut. Leave
      // room for whoever was already waiting to step onto the sidewalk.
      if (distance(other.crossing.landing, start) < 0.68 || distance(other.crossing.position, end) < 0.68 ||
        (other.street === street && Math.abs(other.s - at) < 0.68)) return false
    }
    if (this.pedestrianAt(w, start) || this.collision.blocked(start, 0.35) ||
      this.collision.blocked(end, 0.35) || this.onCourse(end)) return false
    // Street trees and signal poles can obstruct one of the curb cuts.
    // Try the next stripe before committing to wait for the walk light.
    for (let d = 0.3; d < Math.abs(to - side); d += 0.3) {
      const p = offset(start, start.yaw, 0, -Math.sign(side) * d)
      if (this.collision.scenery(p, 0.35, 0) || this.collision.building(p, 0.35) || this.onCourse(p)) return false
    }
    w.actor.position.set(start.x, this.city.ground(start), start.z)
    w.s = at
    w.crossing = { light, position: w.actor.position, to, landing: end, speed: 0, waiting: 0 }
    w.blocked = undefined
    return true
  }

  private cross(w: Walker, dt: number, clock: number) {
    const { actor, street, side } = w
    const route = w.crossing!
    const across = route.to - side
    const direction = Math.sign(across)
    const yaw = roadPose(street, w.s).yaw + direction * Math.PI / 2
    actor.yaw = turn(actor.yaw, yaw, 8, dt)
    if (!route.speed) {
      route.waiting += dt
      // Give a blocked crossing two full cycles before walking back.
      if (route.waiting > 64 || street === this.closed) {
        w.crossing = undefined
        w.sign *= -1
        return
      }
      // Walk up to the curb while the hand is lit. On wide sidewalks
      // this leaves space behind the queue for people passing through.
      const curb = Math.abs(side) - street.halfWidth - 0.75
      if (curb > 0.01) {
        const pace = Math.min(w.pace, 1.65)
        const next = side + Math.min(curb, dt * pace) * direction
        const goal = roadPose(street, w.s, next)
        if (!this.collision.blocked(goal, 0.32) && !this.pedestrianAt(w, goal)) {
          w.side = next
          actor.position.set(goal.x, this.city.ground(goal), goal.z)
          actor.locomotion(pace)
          return
        }
      }
      actor.pose('idle')
      // Look back up the nearest lane, then check the other direction.
      // Offset the head turns so a group doesn't move in lockstep.
      const scan = (route.waiting + w.pace * 3.2) % 5.3
      const glance = scan < 1 ? 1.13 : scan > 3.1 && scan < 4.2 ? -1.06 : 0
      actor.attention = offset(actor.position, yaw + glance, 5)
      const left = crossingSeconds(route.light.phase, clock)
      if (left <= 9 || route.waiting < 0.32 || this.traffic.crossingBusy(street, w.s)) return
      const speed = Math.max(w.pace, 1.46, Math.abs(across) / (left - 0.55))
      if (speed > 2.3 && w.pace < speed) return
      if (this.pedestrianAt(w, route.landing)) return
      for (let d = 0; d <= Math.abs(across); d += 0.3) {
        const p = offset(actor.position, yaw, d)
        if (this.collision.blocked(p, 0.35) || this.pedestrianAt(w, p)) return
      }
      route.speed = speed
    }
    const step = Math.min(Math.abs(across), dt * route.speed)
    const next = side + step * direction
    const goal = roadPose(street, w.s, next)
    if (this.collision.blocked(goal, 0.28)) {
      actor.pose('idle')
      return
    }
    actor.position.set(goal.x, this.city.ground(goal), goal.z)
    actor.locomotion(route.speed)
    w.side = next
    if (step >= Math.abs(across)) {
      w.crossing = undefined
      w.sign *= -1
      w.cornerAttempt = undefined
      w.time = Math.max(w.time, 4)
    }
  }

  private chooseCorner(w: Walker, direction = w.sign, retry = false) {
    if (this.city.streets.get(w.street.id) !== w.street) return
    const at = direction > 0 ? w.street.length : 0
    const remaining = Math.abs(at - w.s)
    if (remaining > 13 || remaining < 5.2 || (!retry && remaining > (w.cornerAttempt ?? Infinity) - 1.15)) return
    if (!retry) w.cornerAttempt = remaining
    const start = w.actor.position
    const roads = this.directions.cornerRoads(start)
    const options = []
    for (const leg of this.directions.exits(w.street, at)) {
      const { street, from } = leg
      if (street === w.street || street === this.closed || street.reserved || street.length < 23 ||
        street.grade === 1 || street.grade === 6 || street.sidewalk <= 0.62) continue
      const sign = from === 0 ? 1 : -1
      const s = from + sign * clamp(w.street.halfWidth + 2, 6, street.length * 0.38)
      for (const direction of [-1, 1]) {
        const side = direction * (street.halfWidth + Math.min(street.sidewalk - 0.2, 0.86))
        const goal = roadPose(street, s, side)
        if (!staysOnSidewalk(start, goal, roads)) continue
        const span = distance(start, goal), yaw = bearing(start, goal)
        let valid = true, height = start.y
        for (let d = 0.45; d <= span + 0.45; d += 0.45) {
          const p = offset(start, yaw, Math.min(d, span))
          const ground = this.city.ground(p)
          if (Math.abs(ground - height) > 0.3 || this.onCourse(p) || this.collision.blocked(p, 0.32)) {
            valid = false
            break
          }
          height = ground
        }
        if (valid) options.push({ street, side, s, sign, origin: { x: start.x, z: start.z }, goal, blocked: 0 })
      }
    }
    if (options.length) w.corner = options[Math.floor(this.seed() * options.length)]
  }

  private escapeCorner(w: Walker) {
    this.chooseCorner(w, w.sign, true)
    if (!w.corner) this.chooseCorner(w, -w.sign, true)
    if (!w.corner) return false
    w.retreat = undefined
    w.blocked = undefined
    return true
  }

  private followCorner(w: Walker, dt: number, player: Point) {
    const corner = w.corner
    if (!corner) return false
    const actor = w.actor, span = distance(actor.position, corner.goal)
    const pace = Math.min(w.pace, 1.7), step = Math.min(span, pace * dt)
    const yaw = bearing(actor.position, corner.goal)
    const p = offset(actor.position, yaw, step)
    if (this.onCourse(p) || this.collision.blocked(p, 0.32) || this.pedestrianAt(w, p)) {
      corner.blocked += dt
      if (corner.blocked > 1.8 && !corner.returning) {
        corner.returning = true
        corner.goal = corner.origin
      }
      actor.pose('idle')
      return true
    }
    corner.blocked = 0
    actor.position.set(p.x, this.city.ground(p), p.z)
    actor.yaw = turn(actor.yaw, yaw, 7, dt)
    actor.locomotion(pace)
    if (step >= span) {
      w.corner = undefined
      if (corner.returning) {
        this.turnBack(w, player)
        return true
      }
      w.cornerAttempt = undefined
      w.blocked = undefined
      w.street = corner.street
      w.s = corner.s
      w.side = corner.side
      w.sign = corner.sign
      const span = corner.sign > 0 ? corner.street.length - corner.s : corner.s
      w.destination = w.s + w.sign * Math.min(span * 0.55, 15 + 15 * this.seed())
    }
    return true
  }

  private linger(w: Walker) {
    const { actor, street } = w
    const market = distance(actor.position, this.market.center) < 36
    w.pause = 2.2 + this.seed() * 4.6
    w.time = 11 + this.seed() * 18
    w.waiting = market ? 'text' : waterfront(street) ? 'idle' : idles[actor.name] ?? 'idle'
    w.destination = undefined
  }

  private clearSidewalk(w: Walker, player: Point, sign: number, reach: number) {
    const { street, s, side } = w
    let height = w.actor.position.y
    let clear = 0
    const steps = Math.ceil(reach / 0.5)
    for (let i = 1; i <= steps; i++) {
      const d = reach * (i / steps)
      const goal = roadPose(street, s + sign * d, side)
      const y = this.city.ground(goal)
      if (Math.abs(y - height) > 0.4 || this.onCourse(goal) || this.collision.blocked(goal, 0.32)) break
      if (d <= 2 && (distance(player, goal) < 0.87 || this.pedestrianAt(w, goal))) break
      height = y
      clear = d
    }
    return clear
  }

  private turnBack(w: Walker, player: Point, allowShort = false) {
    const { street, s, sign } = w
    const fullReach = Math.min(10, (street.length - 10) / 2)
    const reach = Math.min(fullReach, sign > 0 ? s - 5 : street.length - 5 - s)
    if (reach <= 0 || (!allowShort && reach < fullReach)) return
    const clear = this.clearSidewalk(w, player, -sign, reach)
    if (clear < fullReach) {
      if (!allowShort || clear < 1.5) return
      w.retreat = { goal: s - sign * Math.min(2, clear / 2), resume: s, clearTo: s - sign * clear, retry: 0 }
      w.sign *= -1
      w.blocked = undefined
      return
    }
    w.sign *= -1
    w.cornerAttempt = undefined
    w.destination = s - sign * fullReach
    w.blocked = undefined
    w.time = Math.max(w.time, fullReach / w.pace + 0.25)
  }

  private blockedStep(w: Walker, player: Point, goal: Point, ahead: Point, climb: number) {
    return distance(player, goal) < 0.87 || this.onCourse(ahead) || this.pedestrianAt(w, goal) ||
      this.collision.blocked(ahead, 0.32) || Math.abs(climb) > 0.4
  }

  private moveWalker(w: Walker, dt: number, s: number, goal: ReturnType<typeof roadPose>, y: number) {
    const { actor } = w
    const speed = distance(actor.position, goal) / Math.max(0.001, dt)
    w.s = s
    actor.yaw = turn(actor.yaw, goal.yaw + (w.sign < 0 ? Math.PI : 0), 7, dt)
    actor.position.set(goal.x, y, goal.z)
    actor.locomotion(speed)
  }

  private holdRetreat(w: Walker, dt: number, player: Point) {
    const { street, side, sign, actor, retreat } = w
    if (!retreat) return false
    const s = sign > 0 ? Math.min(retreat.goal, w.s + 1.7 * dt) : Math.max(retreat.goal, w.s - 1.7 * dt)
    if (s !== w.s) {
      const goal = roadPose(street, s, side)
      const ahead = roadPose(street, s + sign * 0.48, side)
      const y = this.city.ground(goal)
      if (!this.blockedStep(w, player, goal, ahead, y - actor.position.y)) {
        w.blocked = undefined
        this.moveWalker(w, dt, s, goal, y)
        return true
      }
    }

    const next = retreat.resume - sign * w.pace * dt
    const resume = roadPose(street, next, side)
    const ahead = roadPose(street, next - sign * 0.48, side)
    const rise = this.city.ground(resume) - this.city.ground(roadPose(street, retreat.resume, side))
    if (next >= 5 && next <= street.length - 5 && !this.blockedStep(w, player, resume, ahead, rise)) {
      w.retreat = undefined
      w.blocked = undefined
      w.sign *= -1
      w.time = Math.max(w.time, 4)
      return false
    }
    w.blocked ??= 0
    retreat.retry -= dt
    if (retreat.retry <= 0) {
      retreat.retry = 0.62
      const reach = Math.min(10, sign > 0 ? street.length - 5 - w.s : w.s - 5)
      const clear = this.clearSidewalk(w, player, sign, reach)
      // Don't release the hold into the same short gap; require new clearance beyond the old limit.
      if (clear > (retreat.clearTo - w.s) * sign + 0.75) {
        w.retreat = undefined
        w.blocked = undefined
        w.cornerAttempt = undefined
        w.destination = undefined
        w.time = Math.max(w.time, 4)
        return false
      }
      if (w.blocked >= escapeDelay && this.escapeCorner(w)) return this.followCorner(w, dt, player)
    }
    actor.pose('idle')
    return true
  }

  private walk(w: Walker, dt: number, clock: number, p: Point, span: number, dance: boolean, car?: Vehicle) {
    const { actor, street } = w
    w.pause -= dt
    w.time -= dt
    if (w.blocked !== undefined) w.blocked += dt
    if (w.passing) {
      w.passing.remaining -= dt
      if (w.passing.remaining <= 0) w.passing = undefined
    }
    if (!w.corner && (w.dodging || car && span < 48) && this.dodge(w, dt, car)) return
    if (w.crossing) return this.cross(w, dt, clock)
    if (w.corner) return void this.followCorner(w, dt, p)
    if (!car && !dance && span < 3.4 && this.giveWay(w, p, dt)) return
    if (this.holdRetreat(w, dt, p)) return
    const watch = (dance && span < 11) || (span < 1.65 && w.pause > 0)
    if (watch) {
      actor.yaw = turn(actor.yaw, bearing(actor.position, p), 4.7, dt)
      if (dance && actor.name === 'casey') actor.pose('cheer')
      else if (dance && actor.name === 'juno') actor.pose('dance')
      else actor.pose('idle')
      return
    }
    if (w.pause > 0) {
      if (w.pace > 0 && w.waiting === 'idle') {
        const yaw = roadPose(street, w.s).yaw + (waterfront(street) ? Math.sign(w.side) * Math.PI / 2 : w.sign < 0 ? Math.PI : 0)
        actor.yaw = turn(actor.yaw, yaw, 6.5, dt)
      }
      actor.pose(w.waiting)
      return
    }
    if ((w.blocked === undefined && w.time < 0 && w.pace < 2) ||
      (w.destination !== undefined && (w.s - w.destination) * w.sign >= 0)) {
      this.linger(w)
      return
    }
    const s = w.s + w.sign * w.pace * dt
    if (this.approachCrosswalk(w, s)) return
    this.chooseCorner(w)
    if (w.corner) return void this.followCorner(w, dt, p)
    const p2 = roadPose(street, s, w.side)
    const ahead = roadPose(street, s + w.sign * 0.48, w.side)
    const person = this.pedestrianAt(w, ahead)
    if (person && this.giveWay(w, person, dt, p)) return
    const y = this.city.ground(p2)
    const atEnd = s < 5 || s > street.length - 5
    if (atEnd || this.blockedStep(w, p, p2, ahead, y - actor.position.y)) {
      w.waiting = 'idle'
      actor.pose('idle')
      w.blocked ??= 0
      if (atEnd || w.blocked >= 2.5) {
        if (w.blocked >= escapeDelay && this.escapeCorner(w)) return void this.followCorner(w, dt, p)
        this.turnBack(w, p, w.blocked >= 6)
        w.pause = 0.62
      }
      return
    }
    w.blocked = undefined
    this.moveWalker(w, dt, s, p2, y)
  }

  update(player: Point, dt: number, clock: number, dancing: boolean, car?: Vehicle, assignment?: Assignment) {
    this.inRoad.length = 0
    this.collision.crowd.length = 0
    this.closed = assignment?.closedStreet ? this.city.streets.get(assignment.closedStreet) : undefined
    this.driveway = assignment?.closedDriveway
    const initial = !Number.isFinite(this.last.x)
    if (distance(this.last, player) > 34) {
      this.last = { x: player.x, z: player.z }
      this.streets = streetSet(this.city, player, 94).filter(r => r.grade !== 1 && r.grade !== 6 && r.sidewalk > 0.62 && !crookedBlock(r.id))
      const paths = this.footpaths.filter(path => path.closest(player).distance < 78)
      if (paths.length) this.streets = paths.concat(this.streets)
    }
    this.wait -= dt
    if (this.wait <= 0) {
      for (let i = 0; i < this.walkers.length; i++) {
        const walker = this.walkers[i]
        if (this.reserved.has(walker.actor.name)) continue
        for (let attempt = 0; !walker.actor.root.visible && attempt < (initial ? 3 : 1); attempt++) {
          this.spawn(walker, i, player, initial)
        }
      }
      this.wait = 0.55
    }
    for (const w of this.walkers) {
      const actor = w.actor
      if (!actor.root.visible) continue
      const span = distance(actor.position, player)
      if (span > 116 || this.reserved.has(actor.name)) {
        actor.root.visible = false
        continue
      }
      actor.detail(span)
      w.elapsed += dt
      w.clock += dt
      if (!w.impact && car && span < 6) {
        w.impact = streetImpact(car, actor.root)
        if (w.impact) {
          w.blocked = undefined
          actor.pose('jog', 0.12, 0.12)
        }
      }
      if (w.impact) {
        w.flinch = undefined
        const falling = w.impact(dt, this.city, this.collision)
        actor.lift = falling ? actor.position.y - this.city.ground(actor.position) : 0
        if (!falling) {
          w.impact = undefined
          w.dodging = !w.corner
          actor.pose('idle')
        }
        w.elapsed = 0
      } else if (span < 44 || w.elapsed > 0.055) {
        this.walk(w, w.elapsed, clock, player, span, dancing, car)
        w.elapsed = 0
      }
      if (span < 3) this.collision.crowd.push(actor.position)
      const crossing = w.crossing
      if (crossing) {
        // Reserve the stripes during the all-red second before WALK.
        // A car turning on the next green must yield to people at the curb.
        if (crossing.speed || walkPriority(crossing.light.phase, clock)) this.inRoad.push(crossing)
      }
      if (span < 25 || w.clock > (span < 55 ? 1 / 25 : 0.105)) {
        if (w.flinch) {
          const remaining = Math.max(0, (w.flinch.until - clock) / 0.65)
          actor.root.rotation.z = Math.sin(remaining * Math.PI) * 0.23
          if (remaining > 0) actor.attention = w.flinch.at
          else w.flinch = undefined
        }
        actor.animate(w.clock)
        w.clock = 0
      } else actor.root.rotation.y = -actor.yaw
    }
  }
}
