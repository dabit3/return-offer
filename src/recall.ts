import * as T from 'three'
import type { Vehicle } from './actors'
import type { Objective } from './assignment'
import type { Assets } from './assets'
import type { City, Street } from './city'
import { touches } from './collision'
import { Courier } from './courier'
import { recallLines } from './dialogue'
import { angleDelta, approach, clamp, damp, distance } from './math'
import type { Runner } from './runner'
import type { Sound } from './sound'
import { roadPose } from './streets'

type Phase = 'parked' | 'overtake' | 'aim' | 'lock' | 'sweep' | 'reset' | 'retired'

const lead = 15
const lastStop = 14
const lastScan = 36
const laneHalf = 1.3
// Mark the middle of the pavement a player can use.
const roomy = 1.1
const beam = { near: 2.5, far: 25 }
const seconds = { aim: .55, lock: 1.35, sweep: .44, reset: .4 }
const next = { aim: 'lock', lock: 'sweep', sweep: 'reset', reset: 'aim' } as const
const crossings = [{ at: 21, from: 1 }, { at: 40, from: -1 }, { at: 67, from: 1 }]
const reach = 3.7
// Space the scans by distance, so a slower player faces the same number.
const spacing = 15

const red = new T.Color(0xff2f1f)
const amber = new T.Color(0xffb52e)

// Two edges of a strip painted along the road, updated in place.
function ribbon(rows: number, opacity: number) {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(rows * 6), 3))
  geometry.setIndex(Array.from({ length: rows - 1 }, (_, i) => [0, 1, 2, 2, 1, 3].map(j => i * 2 + j)).flat())
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({
    color: red, transparent: true, opacity, depthWrite: false, side: T.DoubleSide, toneMapped: false,
  }))
  mesh.frustumCulled = false
  return mesh
}

// After the laptop leaves the trunk, the robotaxi reverses past the player and
// scans one lane at a time. Carts then cut across the plaza it can't enter.
// A hit counts as an error and slows the player, but never fails the delivery.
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
  private swept = false
  private nextScan = 0
  private clear = 0
  private lane = ribbon(16, .4)
  private pulse = ribbon(4, .9)
  private carts

  constructor(assets: Assets, private city: City, private road: Street, private plaza: Street,
    private taxi: Vehicle, private runner: Runner, private sound: Sound,
    private hit: () => void) {
    this.carts = crossings.map(crossing => ({ ...crossing, robot: new Courier(assets), travel: 0, warned: false, moving: false, hit: false }))
    this.root.add(this.lane, this.pulse, ...this.carts.map(cart => cart.robot.root))
    this.reset()
  }

  reset() {
    this.enter('parked')
    this.speed = this.slowed = this.sweeps = this.nextScan = 0
    this.lane.visible = this.pulse.visible = false
    for (const cart of this.carts) {
      cart.travel = 0
      cart.warned = cart.moving = cart.hit = false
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
    if (this.slowed > 0) return { text: '+1 ERROR   /   SLOWED', warning: true }
    if (this.phase === 'lock' || this.phase === 'sweep') {
      // Keep steering a little past the edge, so nobody is told they're clear when it's close.
      if (!this.near(.6)) return { text: 'CLEAR OF THE RED LANE' }
      return { text: 'RED LANE   /   GO ' + this.turnFor(this.road, -this.clear), warning: true }
    }
    const { s } = this.plaza.closest(this.runner.position)
    const cart = this.carts.find(cart => cart.warned && !cart.hit && cart.travel < reach * 1.4 && s < cart.at + 1)
    if (cart) {
      // Stop steering once they're clear, or the last cart sends them into the store.
      if (this.plazaSide * cart.from > 1.9) return { text: 'CLEAR OF THE CART' }
      return { text: 'PASS BEHIND THE CART   /   GO ' + this.turnFor(this.plaza, cart.from), warning: true }
    }
  }

  // Both the painted lane and the player are measured across the road, so a
  // locked lane stays put however the taxi turns.
  private get player() {
    const { s } = this.road.closest(this.runner.position)
    const pose = roadPose(this.road, s, 0)
    const { x, z } = this.runner.position
    return { s, across: (x - pose.x) * Math.cos(pose.yaw) + (z - pose.z) * Math.sin(pose.yaw) }
  }

  // Steering follows the camera, so name the side as the player sees it now.
  private turnFor(street: Street, side: number) {
    const { yaw } = street.sample(street.closest(this.runner.position).s)
    return side * Math.cos(yaw - this.runner.yawView) > 0 ? 'RIGHT' : 'LEFT'
  }

  private get plazaSide() {
    const { x, z, yaw } = this.plaza.sample(this.plaza.closest(this.runner.position).s)
    const { position } = this.runner
    return (position.x - x) * Math.cos(yaw) + (position.z - z) * Math.sin(yaw)
  }

  private near(margin: number) { return Math.abs(this.player.across - this.side) < laneHalf + margin }

  private paint({ geometry }: T.Mesh, near: number, far: number, lift: number) {
    const { position } = geometry.attributes
    const rows = position.count / 2
    for (let i = 0; i < rows; i++) {
      for (const [j, side] of [-laneHalf, laneHalf].entries()) {
        const p = roadPose(this.road, this.at + near + (far - near) * i / (rows - 1), this.side + side)
        position.setXYZ(i * 2 + j, p.x, this.city.ground(p) + lift, p.z)
      }
    }
    position.needsUpdate = true
  }

  private enter(phase: Phase) {
    this.phase = phase
    this.clock = 0
  }

  private tag(sound: string) {
    this.slowed = 1.2
    this.hit()
    this.sound.play('bump', .75)
    this.sound.play(sound, .5)
  }

  update(dt: number) {
    this.clock += dt
    this.slowed = Math.max(0, this.slowed - dt)
    this.drive(dt)
    this.scan()
    for (const cart of this.carts) this.cross(cart, dt)
  }

  private drive(dt: number) {
    const { runner, road } = this
    const player = this.player
    const { across } = player
    const gap = this.at - player.s
    let pace = 0
    let side = this.side
    if (this.phase === 'parked') {
      if (this.clock > .5 && gap > 7) {
        this.enter('overtake')
        this.sound.play('screech', .36)
        this.sound.play('horn', .4)
      }
    } else if (this.phase === 'overtake') {
      if (gap > 6 || this.speed < 1.5) side = across > 1.2 ? -2.7 : 5
      // Change lanes before reaching a slow or stopped player.
      const blocked = gap > 0 && Math.abs(side - this.side) > .6
      pace = blocked ? clamp((gap - 5.5) * 3, 1, 22) : 22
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

  private scan() {
    const { phase, lane, pulse } = this
    const active = phase === 'aim' || phase === 'lock' || phase === 'sweep' || phase === 'reset'
    lane.visible = active && phase !== 'reset'
    pulse.visible = phase === 'sweep'
    if (!active) return
    const locked = phase !== 'aim'
    this.paint(lane, beam.near, beam.far, .06)
    lane.material.color.copy(locked ? red : amber)
    lane.material.opacity = locked ? .42 + .16 * Math.sin(this.clock * 24) : .2
    if (phase === 'sweep') {
      const range = beam.far - beam.near
      const now = beam.near + range * Math.min(1, this.clock / seconds.sweep)
      this.paint(pulse, Math.max(beam.near, now - 3), now, .08)
      const along = this.player.s - this.at
      if (!this.swept && along >= beam.near && along < now) {
        this.swept = true
        if (this.near(.15)) this.tag('pager')
        else this.sound.play('whoosh', .6)
      }
    }
    // Give a first-time player longer to read the first lane.
    if (this.clock < seconds[phase] + (phase === 'lock' && !this.sweeps ? .4 : 0)) return
    if (phase === 'reset' && this.at > this.nextScan) return
    // Lock onto the player's own lane, not one they were already clear of.
    if (phase === 'aim' && !this.near(.3 - laneHalf) && this.clock < 1.6) return
    if (phase === 'aim') this.nextScan = this.at - spacing
    if (phase === 'sweep') this.sweeps++
    this.enter(next[phase])
    if (this.phase === 'lock') {
      this.swept = false
      this.sound.play('turn', .7, 1.5)
      // The player faces down the road's distance axis, so their right is its left.
      const off = this.player.across - this.side
      this.clear = Math.abs(off) > .4 ? -Math.sign(off) : this.side > roomy ? 1 : -1
    }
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
      const near = player.distance < 5 && player.s > 0 && gap > 0
      if (!cart.warned && near && gap < Math.min(18, runner.speed * 2.8)) {
        cart.warned = true
        cart.robot.signal('escape')
        this.sound.play('bell', .55, 1.3)
      }
      if (near && gap < Math.min(11, runner.speed * 1.4)) cart.moving = true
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
