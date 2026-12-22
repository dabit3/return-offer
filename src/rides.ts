import * as T from 'three'
import { Actor, type Vehicle } from './actors'
import type { Assets } from './assets'
import type { Objective } from './assignment'
import { roadPose, type City, type Street } from './city'
import type { Collision } from './collision'
import { localStreet, Route, type Directions } from './directions'
import type { Place } from './locations'
import { bearing, clamp, distance, offset, type Point } from './math'
import { Motorist } from './motorist'
import { riders, type Rider } from './riders'
import { streetSet } from './traffic'

const stopReach = 9
const zone = 18
const bumpGap = 1.2
const bumpSpeed = 5
const maxStreak = 5
const round = (value: number) => Math.round(value / 5) * 5

export interface Perks { tips: boolean, black: boolean }

export function quote(meters: number, black = false) {
  return { fare: round((40 + meters * .18) * (black ? 1.5 : 1)), seconds: Math.round(25 + meters / 8) }
}

// Every second saved raises the tip and every bump cuts what is left of it.
// Running out of time still pays the fare, but no tip.
export function settle(fare: number, left: number, seconds: number, bumps: number, streak: number, moreTips = false) {
  const pace = clamp(left / seconds, 0, 1)
  const tip = round(fare * 1.5 * pace * .85 ** bumps * (moreTips ? 1.25 : 1))
  const bonus = round((fare + tip) * .1 * Math.min(maxStreak, streak))
  return { tip, bonus, total: fare + tip + bonus }
}

interface Trip {
  rider: Rider
  pickup: Point
  place: Place
  dropoff: Point
  fare: number
  limit: number
}

const dollars = (value: number) => '$' + value.toLocaleString('en-US')
const count = (bumps: number) => bumps + (bumps === 1 ? ' bump' : ' bumps')

export class Rides {
  onDuty = false
  commentary?: { speaker: string, text: string, remaining: number }
  result?: { headline: string, text: string, failed: boolean, remaining: number }
  streak = 0
  private trip?: Trip
  private aboard?: { left: number, bumps: number, since: number, tips: boolean }
  private standing = new Map<Rider, Actor>()
  private seated = new Map<Rider, Motorist>()
  private leaving?: Actor
  private ring?: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  private ringed?: Point
  private wait = 0
  private skipped = 0
  private next = 0
  private recent: string[] = []
  private wasDriving = false

  constructor(private scene: T.Scene, private assets: Assets, private city: City, private directions: Directions,
    private collision: Pick<Collision, 'blocked'>, private places: readonly Place[], private random = Math.random) {}

  get riding() { return !!this.aboard }
  get booking(): object | undefined { return this.trip }
  get engaged() { return this.onDuty || this.riding }

  toggle() {
    if (this.engaged) this.stop()
    else {
      this.onDuty = true
      this.wait = 0
    }
    return this.onDuty
  }

  canceled(text = 'No fare') { this.finish('RIDE CANCELED', text, true) }

  private stop() {
    if (this.aboard) this.canceled('No fare  ·  Tap Rides on your phone to drive again')
    this.onDuty = false
    this.streak = 0
    this.dismiss()
  }

  clear() {
    this.dismiss()
    this.onDuty = this.wasDriving = false
    this.streak = this.wait = 0
    this.result = this.commentary = undefined
    if (this.leaving) this.leaving.root.visible = false
    this.leaving = undefined
  }

  private dismiss() {
    if (this.trip) {
      this.seated.get(this.trip.rider)?.update(undefined, 0)
      const actor = this.standing.get(this.trip.rider)
      if (actor && actor !== this.leaving) actor.root.visible = false
    }
    this.trip = this.aboard = undefined
    this.mark()
  }

  private finish(headline: string, text: string, failed: boolean) {
    this.result = { headline, text, failed, remaining: 4.5 }
  }

  private speak(rider: Rider, text: string) {
    this.commentary = { speaker: rider.name, text, remaining: 4 }
  }

  private stand(rider: Rider, p: Point, yaw: number) {
    let actor = this.standing.get(rider)
    if (!actor) {
      actor = new Actor(this.assets, rider.character, undefined, rider.name)
      this.standing.set(rider, actor)
      this.scene.add(actor.root)
    }
    actor.place(this.city, p, yaw)
    actor.pose('text')
    actor.root.visible = true
    return actor
  }

  private curb(street: Street, s: number, sign: number) {
    const low = street.crosswalk(0) + 6, high = street.crosswalk(1) - 6
    if (high < low) return
    const at = clamp(s, low, high)
    const road = roadPose(street, at)
    return { at, lane: road, side: { ...offset(road, road.yaw, 0, sign * (street.halfWidth + .85)), yaw: road.yaw - sign * Math.PI / 2 } }
  }

  // On ride duty the pickup zone matches the drop-off. Off duty it stays small,
  // so a passing rider doesn't take the button from another activity.
  private get pickupReach() { return this.onDuty ? zone : stopReach }

  // Paints the stopping zone on the ground, following the slope.
  private mark(center?: Point) {
    if (center === this.ringed) return
    this.ringed = center
    if (!center) {
      if (this.ring) this.ring.visible = false
      return
    }
    if (!this.ring) {
      this.ring = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({
        color: 0x8ff5c9, transparent: true, opacity: .8, depthWrite: false, side: T.DoubleSide, toneMapped: false,
      }))
      this.ring.frustumCulled = false
      this.scene.add(this.ring)
    }
    const points: number[] = [], faces: number[] = []
    const segments = 96
    for (let i = 0; i <= segments; i++) {
      const angle = i / segments * Math.PI * 2
      for (const radius of [zone - .55, zone]) {
        const p = { x: center.x + Math.sin(angle) * radius, z: center.z + Math.cos(angle) * radius }
        points.push(p.x, this.city.ground(p) + .14, p.z)
      }
      if (i < segments) faces.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    this.ring.geometry.dispose()
    this.ring.geometry = new T.BufferGeometry()
      .setAttribute('position', new T.Float32BufferAttribute(points, 3)).setIndex(faces)
    this.ring.visible = true
  }

  // Try one candidate per call so a route search never piles up in a frame.
  private plan(car: Point & { yaw: number }, black: boolean): Trip | undefined {
    const streets = streetSet(this.city, car, 170)
      .filter(street => localStreet(street) && !street.reserved && street.sidewalk > 1.2 && street.grade > 1)
    const street = streets[Math.floor(this.random() * streets.length)]
    if (!street) return
    const near = street.closest(car)
    const pickup = this.curb(street, near.s + (this.random() - .5) * 240, street.oneWay || this.random() < .5 ? 1 : -1)
    if (!pickup) return
    const span = distance(car, pickup.side)
    if (span < 45 || span > 190 || this.collision.blocked(pickup.side, .4)) return
    // A curb across a freeway can be close by and a long drive away. Where
    // nothing better turns up, take it anyway.
    const reach = new Route(this.directions.find(car, pickup.lane, true), pickup.lane).length
    if (reach > span * 2.2 + 120 && this.skipped++ < 20) return
    const [least, most] = black ? [800, 2000] : [300, 1000]
    // Outer neighborhoods have few places in range, so offer the nearest three.
    const options = this.places.filter(place => !this.recent.includes(place.id))
      .map(place => ({ place, span: distance(place, pickup.side) })).filter(({ span }) => span > least)
      .sort((a, b) => a.span - b.span).filter(({ span }, i) => span < most || i < 3)
    const choice = options[Math.floor(this.random() * options.length)]
    if (!choice) return
    const { place } = choice
    const goal = this.city.closestStreet(place, street => localStreet(street) && !street.reserved, 60)
    if (!goal) return
    const legs = this.directions.find(pickup.lane, goal.street.sample(goal.s), true)
    const last = legs.at(-1)
    if (!last || last.street !== goal.street) return
    const dropoff = this.curb(goal.street, goal.s, last.to >= last.from ? 1 : -1)
    if (!dropoff) return
    const { length } = new Route([...legs.slice(0, -1), { ...last, to: dropoff.at }], dropoff.lane)
    if (length > choice.span * 2.5) return
    const { fare, seconds } = quote(length, black)
    const rider = riders[this.next++ % riders.length]
    this.stand(rider, pickup.side, pickup.side.yaw)
    this.skipped = 0
    return { rider, pickup: pickup.side, place, dropoff: dropoff.side, fare, limit: seconds }
  }

  private tip(trip: Trip, { left, bumps, tips }: NonNullable<Rides['aboard']>) {
    return settle(trip.fare, left, trip.limit, bumps, 0, tips).tip
  }

  // Returns the payout on the tick when a ride is completed.
  update(dt: number, car: Vehicle | undefined, accept: boolean, impact: number, busy: boolean, perks: Perks) {
    const event = this.advance(dt, car, accept, impact, busy, perks)
    this.mark(this.aboard ? this.trip!.dropoff : this.onDuty && !busy ? this.trip?.pickup : undefined)
    return event
  }

  private advance(dt: number, car: Vehicle | undefined, accept: boolean, impact: number, busy: boolean, perks: Perks) {
    if (this.result && (this.result.remaining -= dt) <= 0) this.result = undefined
    if (this.commentary && (this.commentary.remaining -= dt) <= 0) this.commentary = undefined
    if (this.leaving) {
      this.leaving.animate(dt, this.assets.speech?.remark)
      if (car && distance(this.leaving.position, car) > 70) {
        this.leaving.root.visible = false
        this.leaving = undefined
      }
    }
    if (!car) {
      if (this.wasDriving) {
        this.stop()
        this.wasDriving = false
      }
      return
    }
    this.wasDriving = true
    if (busy) {
      if (!this.engaged) this.dismiss()
      return
    }
    if (!this.trip) {
      if ((this.wait -= dt) > 0) return
      this.trip = this.plan(car, perks.black)
      this.wait = this.trip ? 0 : .1
      return
    }
    const { trip } = this
    const stopped = Math.abs(car.speed) < 1.2
    if (!this.aboard) {
      const actor = this.standing.get(trip.rider)!
      const span = distance(car, trip.pickup)
      actor.animate(dt)
      if (span < 25) actor.yaw = bearing(actor.position, car)
      // Once the driver has a pickup, the rider waits through any detour.
      if (span > (this.onDuty ? 700 : 260)) {
        this.dismiss()
        return this.onDuty ? { kind: 'lost', name: trip.rider.name } as const : undefined
      }
      if (span < this.pickupReach && stopped && (this.onDuty || accept)) {
        this.onDuty = true
        actor.root.visible = false
        this.aboard = { left: trip.limit, bumps: 0, since: bumpGap, tips: perks.tips }
        this.result = undefined
        this.speak(trip.rider, trip.rider.hello)
        return { kind: 'pickup' } as const
      }
      return
    }
    const { aboard } = this
    let seat = this.seated.get(trip.rider)
    if (!seat) this.seated.set(trip.rider, seat = new Motorist(this.assets, trip.rider.character, trip.rider.name))
    seat.update(car, dt, true)
    aboard.left = Math.max(0, aboard.left - dt)
    // Leaning on the same bumper is one bump, not a new one every second, and
    // contact at queue or parking speed is free.
    const bumped = impact >= bumpSpeed && aboard.since >= bumpGap
    if (impact) {
      if (bumped && !aboard.bumps++) this.speak(trip.rider, trip.rider.bump)
      aboard.since = 0
    } else aboard.since += dt
    if (distance(car, trip.dropoff) >= zone || !stopped) {
      return bumped ? { kind: 'bump', tip: this.tip(trip, aboard) } as const : undefined
    }
    const { left, bumps } = aboard
    const clean = left > 0 && !bumps
    const pay = settle(trip.fare, left, trip.limit, bumps, this.streak, perks.tips)
    this.streak = clean ? this.streak + 1 : 0
    this.recent = [...this.recent, trip.place.id].slice(-6)
    this.finish('+' + dollars(pay.total), trip.place.name + ' · ' + dollars(trip.fare) + ' fare' + (pay.tip ? ' + ' + dollars(pay.tip) + ' tip' : '') +
      (pay.bonus ? ' + ' + dollars(pay.bonus) + ' streak' : '') +
      (left <= 0 ? '  ·  Late, no tip' : !bumps ? '' : pay.tip ? '  ·  ' + count(bumps) + ' cut the tip' : '  ·  No tip after ' + count(bumps)), false)
    this.speak(trip.rider, left > 0 && bumps < 3 ? trip.rider.happy : trip.rider.late)
    if (this.leaving) this.leaving.root.visible = false
    this.leaving = this.stand(trip.rider, trip.dropoff, bearing(trip.dropoff, trip.place))
    this.dismiss()
    this.wait = 2.5
    return { kind: 'finish', pay: pay.total } as const
  }

  objective(car: Vehicle | undefined, touch: boolean): Objective | undefined {
    if (!car) return this.onDuty ? { title: 'Founder Rides', goal: 'Get in a car to start driving.' } : undefined
    const { trip, aboard } = this
    if (!trip) return this.engaged ? { title: 'Founder Rides', goal: 'Finding a rider nearby…' } : undefined
    const offer = dollars(trip.fare) + ' + tip'
    if (aboard) {
      const tip = this.tip(trip, aboard)
      const near = distance(car, trip.dropoff) < 40
      return {
        title: trip.rider.name,
        goal: (near ? 'Stop inside the ring' : trip.place.name) + ' · ' + dollars(trip.fare) +
          (tip ? ' + ' + dollars(tip) + ' tip' : ' · no tip') + (aboard.bumps ? ' · ' + count(aboard.bumps) : ''),
        detail: trip.limit - aboard.left < 12 ? 'The tip shrinks with time and every bump.' : undefined,
        destination: trip.dropoff, beeline: true, lift: 1.6, seconds: aboard.left, progress: aboard.left / trip.limit,
      }
    }
    const near = distance(car, trip.pickup)
    if (this.onDuty) return {
      title: 'Pick up ' + trip.rider.name, goal: near < 40 ? 'Stop inside the ring.' : 'To ' + trip.place.name + ' · ' + offer,
      destination: trip.pickup, beeline: true, lift: 2.1,
    }
    if (near > 32) return
    const ready = near < stopReach && Math.abs(car.speed) < 1.2
    return {
      title: trip.rider.name + ' needs a ride', goal: 'To ' + trip.place.name + ' · ' + offer +
        (ready ? touch ? ' · Tap Horn' : '' : ' · Stop beside them'),
      prompt: ready && !touch ? 'Offer a ride' : undefined,
      destination: trip.pickup, lift: 2.1,
    }
  }
}
