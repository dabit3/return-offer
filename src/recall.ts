import * as T from 'three'
import type { Vehicle } from './actors'
import type { Objective } from './assignment'
import type { Assets } from './assets'
import type { City, Street } from './city'
import { touches } from './collision'
import { Courier } from './courier'
import { recallLines } from './dialogue'
import { angleDelta, approach, clamp, damp, distance } from './math'
import type { Point } from './math'
import type { Runner } from './runner'
import type { Sound } from './sound'
import { roadPose } from './streets'

type Phase = 'parked' | 'overtake' | 'aim' | 'lock' | 'sweep' | 'reset' | 'retired'

const lead = 15
const lastStop = 14
const lastScan = 36
const laneHalf = 1.3
const beam = { near: 2.5, far: 25 }
const seconds = { aim: .55, lock: .95, sweep: .44, reset: .4 }
const next = { aim: 'lock', lock: 'sweep', sweep: 'reset', reset: 'aim' } as const
const crossings = [{ at: 21, from: 1 }, { at: 40, from: -1 }, { at: 67, from: 1 }]
const reach = 3.7
// Space the scans by distance, so a slower player faces the same number.
const spacing = 15

const red = new T.Color(0xff2f1f)
const amber = new T.Color(0xffb52e)

function glow(width: number, height: number, opacity: number) {
  return new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({
    color: red, transparent: true, opacity, depthWrite: false, side: T.DoubleSide, toneMapped: false,
  }))
}

// After the laptop leaves the trunk, the robotaxi reverses past the player and
// scans one lane at a time. Carts then cut across the plaza it can't enter.
// A hit only costs time, so the delivery can never be failed.
export class Recall {
  readonly root = new T.Group()
  private phase: Phase = 'parked'
  private clock = 0
  private at = 0
  private side = 0
  private exit = 0
  private speed = 0
  private slowed = 0
  private sweeps = 0
  private nextScan = 0
  private lane = glow(laneHalf * 2, beam.far - beam.near, .4)
  private curtain = glow(laneHalf * 2, 1.7, .6)
  private carts

  constructor(assets: Assets, private city: City, private road: Street, private plaza: Street,
    private taxi: Vehicle, private runner: Runner, private sound: Sound) {
    this.lane.rotation.x = -Math.PI / 2
    this.lane.position.set(0, .09, -(beam.near + beam.far) / 2)
    this.curtain.position.y = .9
    taxi.root.add(this.lane, this.curtain)
    this.carts = crossings.map(crossing => ({ ...crossing, robot: new Courier(assets), travel: 0, moving: false, hit: false }))
    this.root.add(...this.carts.map(cart => cart.robot.root))
    this.reset()
  }

  reset() {
    this.enter('parked')
    this.speed = this.slowed = this.sweeps = this.nextScan = 0
    this.lane.visible = this.curtain.visible = false
    for (const cart of this.carts) {
      cart.travel = 0
      cart.moving = cart.hit = false
      cart.robot.signal('ferryDispatch')
      this.placeCart(cart)
    }
  }

  start(at: number, side: number) {
    this.reset()
    this.at = at
    this.side = side
    this.sound.say(...recallLines.slice(0, 3))
  }

  get pace() { return this.slowed > 0 ? 1.3 : undefined }

  get cue(): Objective['cue'] {
    if (this.slowed > 0) return { text: 'TAGGED   /   SLOWED', warning: true }
    if (this.phase === 'lock' || this.phase === 'sweep') return { text: 'SIDESTEP THE RED LANE', warning: true }
    if (this.carts.some(cart => cart.moving && !cart.hit && cart.travel < reach * 1.4)) {
      return { text: 'DODGE THE BURRITO CART', warning: true }
    }
  }

  private enter(phase: Phase) {
    this.phase = phase
    this.clock = 0
  }

  private tag(sound: string) {
    this.slowed = 1.2
    this.sound.play('bump', .75)
    this.sound.play(sound, .5)
  }

  update(dt: number) {
    this.clock += dt
    this.slowed = Math.max(0, this.slowed - dt)
    this.drive(dt)
    this.scan(dt)
    for (const cart of this.carts) this.cross(cart, dt)
  }

  private drive(dt: number) {
    const { runner, road } = this
    const player = road.closest(runner.position)
    const pose = road.sample(player.s)
    const across = (runner.position.x - pose.x) * Math.cos(pose.yaw) + (runner.position.z - pose.z) * Math.sin(pose.yaw)
    const gap = this.at - player.s
    let pace = 0
    let side = this.side
    if (this.phase === 'parked') {
      if (this.clock > 1.2 && gap > 7) {
        this.enter('overtake')
        this.sound.play('screech', .36)
        this.sound.play('horn', .4)
      }
    } else if (this.phase === 'overtake') {
      if (gap > 6 || this.speed < 1.5) side = across > 1.2 ? -2.7 : 5
      // Change lanes before reaching a slow or stopped player.
      const blocked = gap > 0 && Math.abs(side - this.side) > .6
      pace = blocked ? clamp((gap - 5.5) * 3, 1, 18) : 18
      if (gap < -lead + 2) this.enter('aim')
    } else if (this.phase !== 'retired') {
      pace = clamp((gap + lead) * 2.4 + runner.speed, 0, 15)
      if (this.phase === 'aim') side = clamp(across, -4.2, 6.4)
      if (this.phase === 'aim' && this.at < lastScan || this.at <= lastStop) {
        this.enter('retired')
        this.exit = across > .5 ? -4.2 : 5.2
        this.sound.play('screech', .3)
        this.sound.say(recallLines[3])
      }
    } else {
      // Commit to the side the player wasn't using, so it never parks across the path to the plaza.
      pace = clamp((this.at - lastStop) * 1.8, 0, 9)
      side = this.exit
    }

    this.speed = damp(this.speed, pace, 4.5, dt)
    const at = Math.max(lastStop, this.at - this.speed * dt)
    const shifted = approach(this.side, side, 5.4 * dt)
    const p = roadPose(road, at, shifted)
    const body = { ...p, radius: this.taxi.radius, halfLength: this.taxi.halfLength }
    if (this.phase === 'parked') return
    if (touches(runner.position, body, .5)) {
      this.speed = 0
      this.taxi.speed = 0
      this.taxi.brake(true)
      return
    }
    const moved = this.at - at
    const slide = moved > .01 ? clamp((shifted - this.side) / moved, -.35, .35) : 0
    const swing = angleDelta(this.taxi.yaw, p.yaw - Math.atan(slide))
    this.at = at
    this.side = shifted
    this.taxi.speed = this.speed
    this.taxi.roll(-moved, -slide)
    this.taxi.place(this.city, p, this.taxi.yaw + swing * (1 - Math.exp(-9 * dt)))
    this.taxi.brake(this.speed < 1.5)
  }

  // Test in the taxi's own frame, exactly where the lane is drawn.
  private ahead(p: Point) {
    const { x, z, yaw } = this.taxi
    const dx = p.x - x, dz = p.z - z
    return { along: dx * Math.sin(yaw) - dz * Math.cos(yaw), across: dx * Math.cos(yaw) + dz * Math.sin(yaw) }
  }

  private scan(dt: number) {
    const { phase, lane, curtain } = this
    const active = phase === 'aim' || phase === 'lock' || phase === 'sweep' || phase === 'reset'
    lane.visible = active && phase !== 'reset'
    curtain.visible = phase === 'sweep'
    if (!active) return
    const locked = phase !== 'aim'
    lane.material.color.copy(locked ? red : amber)
    lane.material.opacity = locked ? .42 + .16 * Math.sin(this.clock * 24) : .2
    if (phase === 'sweep') {
      const range = beam.far - beam.near
      const now = beam.near + range * Math.min(1, this.clock / seconds.sweep)
      const before = beam.near + range * clamp((this.clock - dt) / seconds.sweep, 0, 1)
      curtain.position.z = -now
      const { along, across } = this.ahead(this.runner.position)
      if (along >= before && along < now) {
        if (Math.abs(across) < laneHalf + .22) this.tag('pager')
        else this.sound.play('whoosh', .6)
      }
    }
    // Give a first-time player longer to read the first lane.
    if (this.clock < seconds[phase] + (phase === 'lock' && !this.sweeps ? .4 : 0)) return
    if (phase === 'reset' && this.at > this.nextScan) return
    if (phase === 'aim') this.nextScan = this.at - spacing
    if (phase === 'sweep') this.sweeps++
    this.enter(next[phase])
    if (this.phase === 'lock') this.sound.play('turn', .7, 1.5)
  }

  private placeCart({ robot, at, from, travel }: { robot: Courier, at: number, from: number, travel: number }) {
    const p = this.plaza.sample(at, from * (reach - travel))
    robot.root.position.set(p.x, this.city.ground(p), p.z)
    robot.root.rotation.y = -(p.yaw - from * Math.PI / 2) + Math.PI
  }

  private cross(cart: typeof this.carts[number], dt: number) {
    const { runner, plaza } = this
    const travelled = cart.travel
    if (!cart.moving && !cart.travel) {
      const player = plaza.closest(runner.position)
      // Leave when the player is as far away in time as the middle of the plaza.
      const gap = cart.at - player.s
      if (player.distance < 5 && player.s > 0 && gap > 0 && gap < Math.min(11, runner.speed * 1.4)) {
        cart.moving = true
        cart.robot.signal('escape')
        this.sound.play('bell', .55, 1.3)
      }
    }
    if (cart.moving) {
      cart.travel = Math.min(reach * 2, cart.travel + 3 * dt)
      this.placeCart(cart)
      if (!cart.hit && distance(cart.robot.root.position, runner.position) < .92) {
        cart.hit = true
        this.tag('foley')
      }
      if (cart.travel === reach * 2) {
        cart.moving = false
        cart.robot.signal('ferryDispatch')
      }
    }
    cart.robot.animate(this.clock, (cart.travel - travelled) / dt, 0)
  }
}
