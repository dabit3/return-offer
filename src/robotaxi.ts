import { Vehicle } from './actors'
import type { Crew } from './assignment'
import { angleDelta, clamp, distance } from './math'
import type { Point } from './math'
import { Directions } from './directions'
import { orbitCycleway, roadPose } from './streets'
import { tripPose, Traffic, type Trip } from './traffic'

// Two right turns onto Folsom. Both addresses are on the passenger side.
const pickup = 76
const dropoff = 44

export class Robotaxi {
  readonly car: Vehicle
  readonly door: Point
  readonly curb: Point
  private crew: Crew
  private city?: Traffic
  // An empty street for verified rides, so the server can replay the same trip.
  private empty?: Traffic
  private trip: Trip

  constructor(crew: Crew, traffic?: Traffic) {
    this.crew = crew
    this.city = traffic
    const route = ['11833000', '645000', '5689000', '5690000', orbitCycleway.street].map((id, i) =>
      ({ street: crew.city.streets.get(id)!, sign: i < 2 ? -1 : 1 }))
    const first = route[0].street, last = route.at(-1)!.street
    this.car = new Vehicle(crew.assets, 'car', true)
    this.trip = {
      car: this.car, route, ...route[0], pickup, dropoff, s: pickup, cruise: 10.94,
      cleared: false, passed: false, wait: 0,
    }
    this.door = roadPose(first, pickup, -first.halfWidth - 0.77)
    this.curb = roadPose(last, dropoff, last.halfWidth + 0.87)
  }

  private get traffic() {
    const { crew } = this
    if (this.city && !crew.sound.storyClock) return this.city
    this.empty ??= new Traffic(crew.scene, crew.assets, crew.city, new Directions(crew.city), crew.collision, crew.sound, false)
    this.empty.collision = crew.collision
    return this.empty
  }

  reserve() {
    const { trip, car, crew } = this
    Object.assign(trip, trip.route[0], { s: pickup, next: undefined, cleared: false, wait: 0 })
    const pose = tripPose(trip, pickup)
    car.speed = 0
    car.place(crew.city, pose, pose.yaw)
    car.roll(0)
    car.brake(true)
    car.root.visible = true
    crew.collision.objects.add(car)
    this.traffic.dropoff = this.curb
  }

  board() {
    const { runner, sound } = this.crew
    runner.root.visible = false
    runner.travel(this.car, this.car.yaw)
    runner.pitch = runner.firstPerson ? -0.097 : -0.212
    sound.play('door', 0.58)
  }

  advance(dt: number, time: number, skip: boolean) {
    const { runner, controls, sound, city, collision } = this.crew
    const { trip, car } = this
    const heading = car.yaw
    if (skip) {
      const last = trip.route.at(-1)!
      const at = tripPose({ ...trip, ...last }, dropoff)
      // Skip to a clean shot at the curb, keeping any nearby pedestrians
      // and passing traffic clear of the parked vehicle.
      if (collision.fits(car, at, at.yaw)) {
        this.traffic.release(car)
        collision.objects.add(car)
        car.root.visible = true
        Object.assign(trip, last, { s: dropoff, next: undefined })
        car.place(city, at, at.yaw)
        runner.yawView = at.yaw
        car.speed = 0
        car.roll(0)
      }
    }
    const arrived = this.traffic.carry(trip, dt, time)
    if (runner.firstPerson && !skip) runner.yawView += angleDelta(heading, car.yaw)
    runner.look(dt, controls)
    runner.position.copy(car.root.position)
    runner.yaw = car.yaw
    sound.loop('motor', arrived ? 0 : 0.114 + car.speed * 0.012, 0.63 + car.speed * 0.045)
    sound.loop('wind', car.speed * 0.008, 0.8 + car.speed * 0.022)
    return arrived
  }

  get street() { return this.trip.street.name }

  get progress() {
    const trip = this.trip
    let position = 0
    let length = pickup - trip.route[0].street.length
    for (const leg of trip.route) {
      const from = leg.sign > 0 ? 0 : leg.street.length
      if (leg.street === trip.street) position = length + (trip.s - from) * leg.sign
      length += leg === trip.route.at(-1) ? dropoff : leg.street.length
    }
    return clamp(position / length, 0, 1)
  }

  exit(yaw: number) {
    const { runner, collision, sound } = this.crew
    const { street, s, sign } = this.trip
    const sidewalk = distance(this.curb, this.car) < 4 ? this.curb :
      roadPose(street, clamp(s, 15, street.length - 15), sign * (street.halfWidth + street.sidewalk * 0.5))
    runner.travel(collision.safePoint(sidewalk, 0.38), yaw)
    runner.root.visible = true
    runner.pose('idle', 0)
    sound.play('door', 0.55)
  }

  clear() {
    if (!this.crew.runner.root.visible) this.exit(this.car.yaw)
    this.city?.release(this.car)
    this.empty?.release(this.car)
    this.crew.collision.objects.delete(this.car)
  }
}
