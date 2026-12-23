import type * as T from 'three'
import { Vehicle } from './actors'
import type { Assets, Car } from './assets'
import { blockId, signalColor, stopBar, stopSetback } from './city'
import type { City, Intersection, Street } from './city'
import { clearance, overlaps, touches } from './collision'
import type { Collision } from './collision'
import { Directions, localStreet } from './directions'
import { angleDelta, approach, bearing, clamp, distance, mix, offset, randomSource, smoothstep, turn } from './math'
import { Motorist } from './motorist'
import type { Point } from './math'
import type { Sound } from './sound'
import { TrafficEars } from './soundscape'
import { orbitCycleway, roadPose } from './streets'
import { Railcar } from './railcar'
import { lane, lidarDistance, pathGap, robotaxiYieldSpeed, updateLidarYield, type LidarYield } from './vehicle-motion'

interface Lane {
  street: Street
  sign: number
}

export interface Crossing {
  light: Intersection
  position: Point
}

interface Driver extends Lane {
  car: Vehicle
  motorist?: Motorist
  s: number
  cruise: number
  wait: number
  retreat?: number
  cleared: boolean
  next?: Lane
  passed: boolean
  scan?: LidarYield
  nextHorn?: number
}

export interface Trip extends Driver {
  route: Lane[]
  pickup: number
  dropoff: number
}

const vehicles: Car[] = ['sedan', 'car', 'wagon', 'hatch', 'sedan', 'van', 'coupe', 'pickup', 'wagon', 'hatch', 'car', 'bus']
const motorists = ['nik', 'kim', 'lou', 'carmen', 'asha', 'joy', 'otto', 'isaac'] as const
const rentals: Car[] = ['hatch', 'wagon', 'pickup', 'coupe', 'sedan', 'car', 'van', 'hatch', 'sedan', 'wagon']
const finishes = [0xc14336, 0x47998b, 0xe6bb71, 0x719bcb, 0x879c65]

function driveLane({ street, sign }: Lane, s: number) {
  const edge = street.oneWay ? 0 : sign * lane(street.halfWidth)
  const p = roadPose(street, s, edge)
  return { x: p.x, z: p.z, yaw: sign < 0 ? p.yaw + Math.PI : p.yaw }
}

// Ease between the parking lane and traffic. The first and last curb
// approach are on different blocks, away from crosswalks and turn arcs.
export function tripPose(d: Trip, s: number) {
  if (d.street !== d.route[0].street && d.street !== d.route.at(-1)!.street) return driveLane(d, s)
  const at = d.street === d.route[0].street ? d.pickup : d.dropoff
  const setback = d.street.id === orbitCycleway.street ? orbitCycleway.width : 0
  const curb = d.street.halfWidth - d.car.radius - 0.23 - setback
  const sample = (meters: number) => {
    const shift = smoothstep(0, 21, Math.abs(meters - at))
    return roadPose(d.street, meters, d.sign * mix(curb, lane(d.street.halfWidth), shift))
  }
  const p = sample(s)
  return { x: p.x, z: p.z, yaw: bearing(sample(s - d.sign * 0.4), sample(s + d.sign * 0.4)) }
}

function interval(a: Lane, b: Lane) {
  // The Embarcadero has separate carriageways. Survey lines meet at a
  // single node on the median, so join the through lanes before that kink.
  if (a.street.name === 'The Embarcadero' && b.street.name === a.street.name) {
    return Math.min(42, a.street.length * 0.35, b.street.length * 0.35)
  }
  // The North Point to Kearny turn cuts the corner of a six-way junction
  // before reaching the streetcar tracks on the far side.
  if ((a.street.name === 'North Point St' && b.street.name === 'Kearny St')
    || (a.street.name === 'Kearny St' && b.street.name === 'North Point St')) return 23
  return Math.min(9.2, Math.max(a.street.halfWidth, b.street.halfWidth) + 1.75,
    a.street.length * 0.29, b.street.length * 0.29)
}

// Connect offset lanes across each intersection with a cubic matching both road tangents.
function cross(a: Lane, b: Lane, s: number) {
  const span = interval(a, b)
  if (s >= span) return driveLane(b, b.sign > 0 ? s : b.street.length - s)
  const t = clamp(0.5 + 0.5 * s / span, 0, 1)
  const p = driveLane(a, a.sign > 0 ? a.street.length - span : span)
  const q = driveLane(b, b.sign > 0 ? span : b.street.length - span)
  const r = offset(p, p.yaw, span * 0.62)
  const u = offset(q, q.yaw, -span * 0.62)
  const v = 1 - t
  const x = v * v * v * p.x + 3 * v * v * t * r.x + 3 * v * t * t * u.x + t * t * t * q.x
  const z = v * v * v * p.z + 3 * v * v * t * r.z + 3 * v * t * t * u.z + t * t * t * q.z
  const dx = v * v * (r.x - p.x) + 2 * v * t * (u.x - r.x) + t * t * (q.x - u.x)
  const dz = v * v * (r.z - p.z) + 2 * v * t * (u.z - r.z) + t * t * (q.z - u.z)
  return { x, z, yaw: Math.atan2(dx, -dz) }
}

function end(d: Driver) {
  return d.sign > 0 ? d.street.length : 0
}

// On wide diagonal crossings the stop line can be more than 24 m
// from the intersection. Reserve the turn before reaching the line.
function junctionRange(d: Driver) {
  const control = d.street.controls[d.sign > 0 ? 1 : 0]
  return Math.max(24, (control ? stopSetback(control) : 0) + 10)
}

function stopDistance(d: Driver, control: Intersection | undefined | null) {
  const setback = control ? stopSetback(control) : d.street.halfWidth
  return setback + (stopBar + .7) + d.car.halfLength
}

function betweenCrosswalks(street: Street, car: Vehicle, s: number) {
  const clearance = (i: number) => (street.controls[i] ? stopSetback(street.controls[i]) : street.halfWidth) + 5.4 + car.halfLength
  const low = clearance(0)
  const high = street.length - clearance(1)
  if (low < high) return clamp(s, low, high)
}

export function streetSet(city: City, center: Point, radius: number) {
  const streets = new Set(city.nearby(center, radius).flatMap(block => block.streets))
  return Array.from(streets).filter(street => street.length >= 24 && street.closest(center).distance < radius)
    .sort((a, b) => a.closest(center).distance - b.closest(center).distance)
}

const lightTraffic = 12

export class Traffic {
  closedStreet?: string
  private feeders = new Set<string>()
  dropoff?: Point
  // Fewer moving cars, so a timed ride isn't spent in a queue.
  light = false
  parked: Vehicle[] = []
  private moving: Driver[] = []
  private crossing: readonly Crossing[] = []
  private traversing = new Map<Vehicle, { node: Point, from: Street, into: Street }>()
  private city: City
  collision: Collision
  private sound: Sound
  private ears = new TrafficEars<Vehicle>()
  private directions: Directions
  private seed = randomSource(406)
  private last: Point = { x: Infinity, z: Infinity }
  private cooldown = 0
  private pass = 0
  private relief = 0
  private streets: Street[] = []
  private spaces: (Point & { yaw: number })[]

  constructor(scene: T.Scene, assets: Assets, city: City, directions: Directions, collision: Collision, sound: Sound, populated = true) {
    this.city = city
    this.collision = collision
    this.sound = sound
    this.directions = directions
    this.spaces = city.sites.flatMap(site => (site.parking ?? []).map(([x, z, yaw]) => ({ x, z, yaw })))
    if (!populated) return
    const make = (kind: Car, slot: number) => {
      const color = kind === 'car' || kind === 'bus' || slot % 3 === 0 ? undefined : finishes[slot % finishes.length]
      const car = new Vehicle(assets, kind, false, color)
      car.root.visible = false
      scene.add(car.root)
      return car
    }
    for (let i = 0; i < 32; i++) this.parked.push(make(rentals[i % rentals.length], i))
    for (let i = 0; i < 21; i++) {
      const kind = vehicles[i % vehicles.length]
      this.moving.push({
        car: make(kind, i + this.parked.length), street: city.streets.get('19507000')!,
        motorist: kind === 'car' ? undefined : new Motorist(assets, motorists[i % motorists.length]),
        scan: kind === 'car' ? { hold: 0, seen: false, yielding: false } : undefined,
        sign: 1, s: 0, cruise: 0, wait: 0, passed: false, cleared: false,
      })
    }
  }

  private show(car: Vehicle) {
    car.root.visible = true
    car.loose = true
    car.still()
    this.collision.objects.add(car)
  }

  private hide(car: Vehicle) {
    car.root.visible = false
    this.traversing.delete(car)
    this.collision.objects.delete(car)
  }

  // A car already turning onto this block can reach the stripes before a
  // pedestrian finishes crossing, even with a red light on this approach.
  crossingBusy(street: Street, s: number) {
    const end = s < street.length / 2 ? 0 : 1
    const node = street.sample(end ? street.length : 0)
    const light = street.controls[end]
    for (const turn of this.traversing.values()) {
      if (distance(turn.node, node) >= 2) continue
      if (turn.from === street || turn.into === street) return true
      if (light?.sharedStripe && (turn.from.controls.includes(light) || turn.into.controls.includes(light))) return true
    }
    return false
  }

  // Stalled traffic near the player would otherwise never clear. Remove the
  // car that has waited longest and let the queue behind it move. A red light
  // lasts under 20 seconds. Cars on screen get longer to sort themselves out.
  private clearJam(player: Point, yaw: number) {
    let stalled: Driver | undefined
    for (const d of this.moving) {
      if (!d.car.root.visible || d.wait <= (stalled?.wait ?? 20)) continue
      const onScreen = Math.abs(angleDelta(yaw, bearing(player, d.car))) < 1.2
      if (!onScreen || d.wait > 28) stalled = d
    }
    if (!stalled) return
    this.hide(stalled.car)
    this.relief = 3
  }

  // The player's car can't move either way. Have nearby drivers back off and
  // wait. If that wasn't enough, remove whatever is still touching the car.
  makeWay(player: Vehicle, force: boolean) {
    let room = false
    for (const d of this.moving) {
      const { car } = d
      if (!car.root.visible || distance(car, player) > 20 || car.speed > 1) continue
      const facing = Math.cos(bearing(car, player) - car.yaw) > .3
      if (force && distance(car, player) < car.halfLength + player.halfLength + 1.5) this.hide(car)
      else if (facing) d.retreat = 7
      else continue
      room = true
    }
    if (force) for (const car of this.parked) {
      if (!car.root.visible || car === player || distance(car, player) > car.halfLength + player.halfLength + .5) continue
      this.hide(car)
      room = true
    }
    return room
  }

  private backOff(d: Driver, dt: number) {
    const { car } = d
    d.retreat! -= dt
    d.wait = 0
    car.speed = 0
    car.brake(true)
    const s = d.s - d.sign * 2.4 * dt
    if (d.retreat! < 4.5 || s < 6 || s > d.street.length - 6) return
    const pose = driveLane(d, s)
    if (distance(pose, car) > 1 || !this.collision.fits(car, pose, car.yaw)
      || this.crossing.some(walker => touches(walker.position, { ...pose, yaw: car.yaw, radius: car.radius, halfLength: car.halfLength }, .4))) return
    d.s = s
    car.roll(-distance(car, pose))
    car.place(this.city, pose, turn(car.yaw, pose.yaw, 4, dt))
  }

  // Also close the streets meeting it, so no car waits in a junction the player has to cross.
  closeRoad(id?: string) {
    this.closedStreet = id
    this.feeders.clear()
    const road = id ? this.city.streets.get(id) : undefined
    if (!road) return
    for (const at of [0, road.length]) for (const { street } of this.directions.exits(road, at)) this.feeders.add(street.id)
    for (const d of this.moving) if (d.car.root.visible && this.closed(d.street)) this.hide(d.car)
  }

  private closed(street: Street) {
    return street.id === this.closedStreet || this.feeders.has(street.id)
  }

  clear() {
    for (const car of this.parked) this.hide(car)
    for (const d of this.moving) this.hide(d.car)
    this.last = { x: Infinity, z: Infinity }
    this.cooldown = 0
  }

  private park(center: Point, initial: boolean) {
    // Fill marked bays from the same fleet as curbside parking. An occupied
    // space fails the fit check, including after the player has parked here.
    const minimum = initial ? 7 : 66
    for (const space of this.spaces) {
      const span = distance(center, space)
      if (span < minimum || span > 151) continue
      const parked = this.parked.find(car => !car.root.visible)
      if (!parked) return
      if (this.collision.fits(parked, space, space.yaw)) this.parkAt(parked, space, space.yaw, span)
    }
    let count = 0
    for (const car of this.parked) {
      if (car.root.visible) continue
      const road = this.pickRoad(count++)
      if (!road || this.closed(road) || road.halfWidth < 4.65 || road.name === 'Marine Dr') continue
      if (road.reserved) continue
      const near = road.closest(center)
      const sign = this.seed() < 0.5 ? 1 : -1
      if (road.name === 'The Embarcadero' && sign < 0) continue
      if (road.id === orbitCycleway.street && sign > 0) continue
      const s = betweenCrosswalks(road, car, near.s + (this.seed() - 0.5) * 213)
      if (s === undefined) continue
      const curb = road.halfWidth - car.radius - 0.13
      const travelLane = road.oneWay ? 0 : lane(road.halfWidth)
      // Leave space for a passing bus even on a narrow side street.
      if (curb - car.radius < travelLane + 1.46) continue
      const p = roadPose(road, s, sign * curb)
      if (this.dropoff && distance(p, this.dropoff) < 23) continue
      // Divided roads are mapped as two streets, so the inner curb of one can
      // sit in a driving lane of the other.
      if (this.city.closestStreet(p, street => street !== road && localStreet(street) &&
        street.closest(p).distance < street.halfWidth, 12)) continue
      const yaw = p.yaw + (!road.oneWay && sign < 0 ? Math.PI : 0)
      const span = distance(center, p)
      if (span < minimum || span > 151) continue
      if (this.overlapsRails(car, p, yaw, true) || !this.collision.fits(car, p, yaw)) continue
      this.parkAt(car, p, yaw, span)
    }
  }

  private parkAt(car: Vehicle, p: Point, yaw: number, span: number) {
    // Parked cars can enter the close LOD without another position update.
    car.detail(true)
    car.place(this.city, p, yaw)
    car.detail(span < 40)
    this.show(car)
  }

  // A parked car hit by the player slides on locked wheels until it runs out
  // of momentum or meets another obstacle.
  private shove(car: Vehicle, dt: number) {
    const { push } = car
    const speed = Math.hypot(push.x, push.z)
    if (dt <= 0) return
    if (speed < .15) {
      if (push.x || push.z) car.speed = 0
      push.x = push.z = push.spin = 0
      return
    }
    const p = { x: car.x + push.x * dt, z: car.z + push.z * dt }
    const yaw = car.yaw + push.spin * dt
    if (this.collision.fits(car, p, yaw)) car.place(this.city, p, yaw)
    else if (this.collision.fits(car, p, car.yaw)) car.place(this.city, p, car.yaw)
    else push.x = push.z = 0
    const drag = Math.max(0, 1 - 9 * dt / speed)
    push.x *= drag
    push.z *= drag
    push.spin *= drag
    car.speed = push.x * Math.sin(car.yaw) - push.z * Math.cos(car.yaw)
  }

  private pickRoad(index: number) {
    if (index < 2) return this.streets[index]
    const n = Math.floor(this.seed() ** 1.7 * this.streets.length)
    return this.streets[n]
  }

  // Cars can cross the cable lines but never park with a bumper over the tracks.
  // The F line's raised median stays clear even at street crossings.
  private overlapsRails(car: Vehicle, p: Point, yaw: number, parking = false) {
    const block = this.city.blocks.get(blockId(p.x, p.z))
    if (!block?.tracks.length) return false
    for (const line of this.city.lines) {
      if ((!parking && !line.electric) || !block.tracks.includes(line.track)) continue
      const near = line.track.closest(p)
      if (near.distance > car.halfLength + 3.5) continue
      const angle = yaw - roadPose(line.track, near.s).yaw
      const across = car.radius * Math.abs(Math.cos(angle)) + car.halfLength * Math.abs(Math.sin(angle))
      if (near.distance < across + (parking ? 1.95 : 1.76)) return true
    }
    return false
  }

  private spawn(driver: Driver, center: Point, street: Street, initial: boolean, opening: boolean) {
    const car = driver.car
    if (street.halfWidth < (car.kind === 'bus' ? 6.5 : 3.25)) return
    const near = street.closest(center)
    const s = betweenCrosswalks(street, car, near.s + (this.seed() - 0.5) * (initial ? 170 : 290))
    if (s === undefined) return
    // Most new cars drive toward the player rather than straight out of view.
    const toward = s < near.s ? 1 : -1
    const sign = opening && street.id === '19507000' ? -1 : street.oneWay ? 1 : this.seed() < 0.72 ? toward : -toward
    const pose = driveLane({ street, sign }, s)
    if (this.overlapsRails(car, pose, pose.yaw, true)) return
    const span = distance(center, pose)
    if (span < (initial ? 22 : 93) || span > 207) return
    const ahead = offset(pose, pose.yaw, 5)
    if (Math.abs(this.city.ground(ahead) - this.city.ground(pose)) > 1.99) return
    if (!this.collision.fits(car, pose, pose.yaw)) return
    for (const body of this.collision.objects) if (distance(body, pose) < 10) return
    driver.s = s
    driver.street = street
    driver.sign = sign
    driver.next = undefined
    driver.passed = false
    driver.cleared = false
    driver.wait = 0
    driver.retreat = 0
    driver.nextHorn = 0
    if (driver.scan) Object.assign(driver.scan, { hold: 0, seen: false, yielding: false })
    driver.cruise = (street.grade <= 4 ? 10.3 : 7) + 3.6 * this.seed()
    car.speed = driver.cruise * 0.74
    car.place(this.city, pose, pose.yaw)
    car.detail(span < 40)
    this.show(car)
  }

  private populate(center: Point, initial: boolean, opening: boolean) {
    this.park(center, initial)
    let count = 0
    let room = (this.light ? lightTraffic : this.moving.length) - this.moving.filter(d => d.car.root.visible).length
    for (const driver of this.moving) {
      if (driver.car.root.visible || room-- <= 0) continue
      const road = this.pickRoad(count++)
      if (road && !road.reserved && !this.closed(road)) this.spawn(driver, center, road, initial, opening)
    }
  }

  private choose(d: Driver, opening: boolean) {
    const choices = this.directions.exits(d.street, end(d)).filter(({ street, from }) =>
      street !== d.street && !street.reserved && localStreet(street) && (!street.oneWay || from === 0)
      && (street.name !== 'The Embarcadero' || d.street.name === street.name)
      && street.length > 9 && (d.car.kind !== 'bus' || street.halfWidth >= 5.5)
      && !this.closed(street) && (!opening || street.id !== '19507000'))
    // Turn around at a dead end rather than blocking everyone behind.
    if (!choices.length) return opening || d.street.oneWay || d.street.name === 'The Embarcadero' || d.street.halfWidth < 3.25 || d.car.kind === 'bus'
      ? undefined : { street: d.street, sign: -d.sign }
    if (d.street.name === 'The Embarcadero') {
      const junction = d.street.sample(end(d))
      const from = d.street.sample(end(d) - d.sign * 48)
      const across = choices.find(({ street, from: start }) => {
        if (street.name !== d.street.name) return false
        const to = street.sample(start + (start === 0 ? 1 : -1) * 48)
        return Math.abs(angleDelta(bearing(from, junction), bearing(junction, to))) < 1.39
      })
      if (across) return { street: across.street, sign: across.from === 0 ? 1 : -1 }
      return
    }
    const straight = choices.find(leg => leg.street.name === d.street.name)
    const next = straight && this.seed() < 0.64 ? straight : choices[Math.floor(this.seed() * choices.length)]
    return { street: next.street, sign: next.from === 0 ? 1 : -1 }
  }

  private passengerSafety(car: Vehicle, p: Point, speed: number) {
    const dx = p.x - car.x
    const dz = p.z - car.z
    if (dx * dx + dz * dz > 28 ** 2) return speed
    const along = dx * Math.sin(car.yaw) - dz * Math.cos(car.yaw)
    if (along < -0.25 || Math.abs(dx * Math.cos(car.yaw) + dz * Math.sin(car.yaw)) > car.radius + 0.58) return speed
    return Math.min(speed, Math.max(0, along - 2.2 - car.halfLength) * 1.32)
  }

  private avoid(driver: Driver, player: Point | undefined, target: number) {
    const { car, next } = driver
    const left = (end(driver) - driver.s) * driver.sign
    if (next && left <= 24) {
      const horizon = clamp(4 + Math.max(car.speed, target) * 1.55, 8, 23)
      const arc = interval(driver, next)
      const path = []
      for (let ahead = 0; ahead <= horizon; ahead += 0.85) {
        const pose = left - ahead < arc ? cross(driver, next, ahead - left) : driveLane(driver, driver.s + ahead * driver.sign)
        path.push({ ...pose, ahead })
      }
      let gap = Infinity
      for (const other of this.collision.objects) {
        if (other === car || distance(car, other) > horizon + other.halfLength + car.halfLength) continue
        gap = Math.min(gap, pathGap(path, car, other))
      }
      for (const person of [player, ...this.crossing.map(walker => walker.position)]) {
        if (!person || distance(car, person) > horizon + car.halfLength + 1) continue
        gap = Math.min(gap, pathGap(path, car, { ...person, radius: 0.55, halfLength: 0.55, yaw: 0 }))
      }
      const space = Math.max(0, gap - 1.85)
      return Math.min(target, space * 1.24, Math.sqrt(space * 9))
    }
    let speed = player ? this.passengerSafety(car, player, target) : target
    for (const walker of this.crossing) speed = this.passengerSafety(car, walker.position, speed)
    for (const other of this.collision.objects) {
      if (car === other) continue
      const dx = other.x - car.x
      const dz = other.z - car.z
      if (dx * dx + dz * dz > 30 ** 2) continue
      const gap = dx * Math.sin(car.yaw) - dz * Math.cos(car.yaw)
      if (gap < 0 || Math.abs(dx * Math.cos(car.yaw) + dz * Math.sin(car.yaw)) > car.radius + other.radius + 0.06) continue
      const angle = other.yaw - car.yaw
      const extent = other.halfLength * Math.abs(Math.cos(angle)) + other.radius * Math.abs(Math.sin(angle))
      const space = gap - car.halfLength - extent - 1.85
      speed = Math.min(speed, Math.max(0, space) * 1.24)
    }
    return speed
  }

  // Own the turn until the rear wheels pass the far crosswalk. Intersecting
  // approaches otherwise inch into the box and wait on one another's bumpers.
  private yieldAtJunction(d: Driver, left: number, speed: number, time: number) {
    if (!d.next || left > junctionRange(d) || this.traversing.has(d.car) || d.street.name === 'The Embarcadero') return speed
    const junction = d.street.sample(end(d))
    const control = d.street.controls[d.sign > 0 ? 1 : 0]
    const gap = Math.max(0, left - stopDistance(d, control))
    const stop = Math.min(speed, Math.sqrt(7.2 * gap), gap * 1.85)
    for (const occupied of this.traversing.values()) {
      // A following car in the same lane can clear the light on this cycle.
      // The normal following distance still applies.
      if (occupied.from === d.street && occupied.into === d.next.street) continue
      if (distance(occupied.node, junction) < 2) return stop
    }
    // Reserve both crosswalks for the whole walk, including the first steps
    // off a wide sidewalk before a turning driver sees someone in the lane.
    for (const leg of [d, d.next]) {
      const atStart = leg === d ? leg.sign < 0 : leg.sign > 0
      const light = leg.street.controls[atStart ? 0 : 1]
      if (light && this.crossing.some(walker => walker.light === light)) return stop
    }
    if (gap < 1.5 && speed > 0.2 && (!control || d.cleared ||
      (control.phase >= 0 && signalColor(control.phase, time) === 'green'))) {
      this.traversing.set(d.car, { node: junction, from: d.street, into: d.next.street })
    }
    return speed
  }

  private approachSpeed(d: Driver, left: number, time: number, target: number) {
    if (left < 38 && left > d.car.halfLength + 7 && d.street.name !== 'The Embarcadero') {
      const junction = d.street.sample(end(d))
      for (const body of this.collision.objects) {
        if (!(body instanceof Railcar) || body.line.electric || distance(body, junction) > 48) continue
        const cross = body.line.track.closest(junction)
        const ahead = cross.s - body.s
        if (cross.distance > 9 || ahead < -body.halfLength - 3 || ahead > body.halfLength + 15 + body.speed * 3) continue
        // A long vehicle needs the entire crossing clear before it can enter.
        const gap = Math.max(0, left - d.car.halfLength - 11)
        return Math.min(target, Math.sqrt(7.2 * gap), gap * 1.9)
      }
    }
    const control = d.street.controls[d.sign > 0 ? 1 : 0]
    if (!control || d.cleared) return target
    const gap = left - stopDistance(d, control)
    const stop = control.phase < 0
    const color = signalColor(control.phase, time)
    // Once committed, clear the crossing even when the signal changes.
    if (gap < 0 || (stop && gap < 0.45 && d.wait >= 0.95)
      || (!stop && color === 'amber' && gap < d.car.speed ** 2 / 9)) {
      d.cleared = true
      return target
    }
    if (!stop && color === 'green') return target
    if (gap < 0.16) return 0
    return Math.min(target, Math.sqrt(7.2 * gap), gap * 2)
  }

  carry(trip: Trip, dt: number, time: number) {
    this.drive(trip, undefined, dt, time, false, trip)
    return trip.street === trip.route.at(-1)!.street && Math.abs(trip.s - trip.dropoff) < 0.08 && trip.car.speed < 0.18
  }

  release(car: Vehicle) {
    this.hide(car)
    this.dropoff = undefined
  }

  private cautiousSpeed(d: Driver, player: Point, speed: number, dt: number) {
    const scan = d.scan!
    const car = d.car
    let early = speed
    for (const person of [player, ...this.crossing.map(walker => walker.position)]) {
      early = robotaxiYieldSpeed(lidarDistance(car, person, car.radius + 1.8), car.halfLength, early)
    }
    for (const other of this.collision.objects) {
      if (!(other instanceof Vehicle) || other === car || Math.cos(other.yaw - car.yaw) < -0.65) continue
      early = robotaxiYieldSpeed(lidarDistance(car, other, car.radius + other.radius + 0.3),
        car.halfLength + other.halfLength, early)
    }
    return updateLidarYield(scan, early, speed, car.speed, dt)
  }

  private trafficHorn(d: Driver, player: Point, yaw: number, time: number, active?: Vehicle, honked = false) {
    const car = d.car
    const span = distance(player, car)
    if (span > 34 || time < (d.nextHorn ?? 0)) return
    const behindTaxi = car.speed < 2 && this.moving.some(taxi =>
      taxi.scan?.yielding && taxi.car !== car && taxi.car.root.visible && taxi.car.speed < 1.3
      && Math.cos(taxi.car.yaw - car.yaw) > 0.6 && lidarDistance(car, taxi.car, 2.1) < 15)
    const replying = !!d.scan && honked && active && lidarDistance(active, car, 3.4) < 22
    if (!behindTaxi && !replying && !(d.scan?.yielding && car.speed < 1 && d.scan.hold < 1.45)) return
    this.horn(d, player, yaw, time, span)
  }

  private horn(d: Driver, player: Point, yaw: number, time: number, span: number) {
    const { car } = d
    d.nextHorn = time + (d.scan ? 5.8 : 7.2)
    const pan = Math.sin(bearing(player, car) - yaw) * 0.84
    const volume = (1 - span / 38) * 0.47
    this.sound.play('horn', volume, d.scan ? 1.24 : 0.91, false, pan)
  }

  nearbyDriver(weight: (car: Vehicle) => number) {
    let nearest: Driver | undefined, best = Infinity
    for (const d of this.moving) {
      if (!d.car.root.visible) continue
      const score = weight(d.car)
      if (score < best) {
        nearest = d
        best = score
      }
    }
    return nearest
  }

  warningHorn(driver: Driver, player: Point, yaw: number, time: number) {
    if (time >= (driver.nextHorn ?? 0)) this.horn(driver, player, yaw, time, distance(player, driver.car))
  }

  nearestRobotaxi(vehicle: Vehicle): { gap: number, moving: boolean } | undefined {
    const reach = vehicle.halfLength - vehicle.radius
    const front = offset(vehicle, vehicle.yaw, reach)
    const rear = offset(vehicle, vehicle.yaw, -reach)
    const bodyGap = (other: Vehicle) =>
      Math.min(clearance(vehicle, other, 8), clearance(front, other, 8), clearance(rear, other, 8)) - vehicle.radius
    let best = Infinity
    let moving = false
    for (const d of this.moving) {
      if (!d.scan || !d.car.root.visible || d.car === vehicle) continue
      const gap = bodyGap(d.car)
      if (gap < best) {
        best = gap
        moving = true
      }
    }
    for (const car of this.parked) {
      if (car.kind !== 'car' || !car.root.visible || car === vehicle) continue
      const gap = bodyGap(car)
      if (gap < best) {
        best = gap
        moving = false
      }
    }
    return best < Infinity ? { gap: best, moving } : undefined
  }

  private drive(d: Driver, player: Point | undefined, dt: number, time: number, opening: boolean, trip?: Trip, active?: Vehicle) {
    const car = d.car
    const left = (end(d) - d.s) * d.sign
    const median = d.street.name === 'The Embarcadero'
    const nearJunction = left < (median ? 70 : junctionRange(d) + 4)
    if (nearJunction && !d.next) {
      d.next = trip ? trip.route[trip.route.findIndex(leg => leg.street === d.street) + 1] : this.choose(d, opening)
    }
    let target = d.cruise
    const finalBlock = trip && d.street === trip.route.at(-1)!.street
    if (finalBlock) {
      const gap = Math.max(0, (trip.dropoff - d.s) * d.sign)
      target = Math.min(target, Math.sqrt(5 * gap), 1.7 * gap)
    } else if (!d.next && nearJunction && (median || this.city.nearTracks(d.street.sample(end(d)), 11))) {
      target *= clamp((left - (median ? 36 : 17)) / 11, 0, 1)
    } else if (left < 23 && (!d.next || d.next.street === d.street || d.next.street.name !== d.street.name)) {
      target = mix(d.next ? 4.4 : 0, target, clamp((left - 7) / 16, 0, 1))
    }
    const limit = this.approachSpeed(d, left, time, target)
    const cautious = d.scan && player && !opening ? this.cautiousSpeed(d, player, limit, dt) : limit
    const safe = car.stunned ? 0 : this.yieldAtJunction(d, left, this.avoid(d, player, cautious), time)
    car.brake(car.speed > safe + 0.4 || safe < 0.8)
    car.speed = approach(car.speed, safe, (safe < car.speed ? 10.8 : 2.6) * dt)
    const step = car.speed * dt
    const s = d.s + step * d.sign
    const crossing = d.next && left - step < interval(d, d.next)
    const pose = crossing ? cross(d, d.next!, step - left) : trip ? tripPose(trip, s) : driveLane(d, s)
    const yaw = turn(car.yaw, pose.yaw, 15, dt)
    const front = offset(pose, yaw, car.halfLength - car.radius)
    const body = { ...pose, yaw, radius: car.radius, halfLength: car.halfLength }
    if (this.overlapsRails(car, pose, yaw)
      || (player && touches(player, body, 0.55)) || this.crossing.some(walker => touches(walker.position, body, 0.28))
      || (active && overlaps(active, body) && !overlaps(active, car))
      || this.collision.blocked(front, car.radius * 0.94, car) || this.city.ground(pose) < 0.28) {
      car.speed = 0
      car.brake(true)
    } else {
      d.s = s
      car.roll(distance(car, pose), clamp(angleDelta(car.yaw, pose.yaw) * 1.8, -0.41, 0.41))
      car.place(this.city, pose, yaw)
      if (d.next && step - left >= interval(d, d.next)) {
        this.traversing.delete(car)
        const next = d.next
        d.street = next.street
        d.sign = next.sign
        d.s = (d.sign > 0 ? 0 : d.street.length) + (step - left) * d.sign
        d.next = undefined
        d.cleared = false
      }
    }
    d.wait = car.speed < 0.05 ? d.wait + dt : 0
  }

  update(player: Point, yaw: number, dt: number, time: number, opening: boolean, active?: Vehicle,
    crossing: readonly Crossing[] = [], honked = false, indoors = false) {
    this.crossing = crossing
    const initial = !Number.isFinite(this.last.x)
    if (distance(player, this.last) > 48) {
      this.last = { x: player.x, z: player.z }
      this.streets = streetSet(this.city, player, 178).filter(localStreet)
    }
    this.cooldown -= dt
    this.pass -= dt
    this.relief -= dt
    if (!opening && this.relief <= 0) this.clearJam(player, yaw)
    if (this.cooldown <= 0) {
      for (let i = 0; i < (initial ? 4 : 1); i++) this.populate(player, initial, opening)
      this.cooldown = 0.81
    }
    for (const car of this.parked) {
      if (active === car || !car.root.visible) continue
      const span = distance(player, car)
      if (span > 176) this.hide(car)
      else {
        car.detail(span < 44)
        this.shove(car, dt)
        car.settle(dt)
      }
    }
    let spare = this.light ? this.moving.filter(d => d.car.root.visible).length - lightTraffic : 0
    const audible: Vehicle[] = []
    for (const d of this.moving) {
      const car = d.car
      if (!car.root.visible) continue
      const span = distance(player, car)
      if (span > 239 || (d.wait > 19 || d.wait > 1 && !d.next && Math.abs(end(d) - d.s) < 10) && span > 56) {
        this.hide(car)
        continue
      }
      if (spare > 0 && span > 40 && Math.abs(angleDelta(yaw, bearing(player, car))) > 1.2) {
        this.hide(car)
        spare--
        continue
      }
      car.detail(span < 48)
      if (dt > 0) {
        if ((d.retreat ?? 0) > 0) this.backOff(d, dt)
        else this.drive(d, player, dt, time, opening, undefined, active)
      }
      car.settle(dt)
      if (d.scan && span < 48) car.scan(dt, d.scan.yielding)
      if (!opening) this.trafficHorn(d, player, yaw, time, active, honked)
      audible.push(car)
      d.motorist?.update(span < 34 ? car : undefined, dt)
      if (!d.passed && span < 8 && car.speed > 4 && this.pass < 0) {
        this.pass = 1.7
        d.passed = true
        const pan = Math.sin(bearing(player, car) - yaw)
        this.sound.play('passby', 0.23, 0.78 + car.speed * 0.024, false, pan * 0.78)
      }
    }
    for (const [i, { car, gain, pan, doppler }] of this.ears.update(audible, player, yaw, dt).entries()) {
      const volume = gain * (indoors ? .22 : 1)
      const speed = car?.speed ?? 0
      this.sound.loop('trafficEngine' + i, volume * (car?.kind === 'car' ? .04 : .11), (.65 + speed * .052) * doppler, pan)
      this.sound.loop('trafficTire' + i, volume * Math.min(.2, speed * .016), (.68 + speed * .045) * doppler, pan)
    }
  }
}
