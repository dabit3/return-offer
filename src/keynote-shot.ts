import { angleDelta, clamp, smoothstep } from './math'

// Metres from the director's desk. Forward points at City Hall.
export interface Spot { forward: number, side: number }

export const shots = [
  { name: 'PICKUP', kind: 'pan', target: 5, limit: 9 },
  { name: 'CROSSWALK', kind: 'block', target: 9, limit: 18 },
  { name: 'DETOUR', kind: 'walk', target: 4, limit: 14 },
  { name: 'DROPOFF', kind: 'cut', target: 5, limit: 13 },
] as const

// The live square painted on the runway for the locked-off shots.
export const square = { forward: 9.5, halfWidth: 3, halfDepth: 2 }
export const screenAt = { forward: 12.7, halfWidth: 3.3 }
export const tripod: Spot = { forward: .9, side: 0 }
export const lensTan = { pan: .26, walk: .4 }
export const starts: Record<'block' | 'walk', Spot> = {
  // Just in front of gold, so Miles can run straight across it.
  block: { forward: 8.5, side: 2.4 },
  walk: { forward: 4.2, side: 0 },
}
export const handheld = { forward: 7, orbit: 5 }
export const robotHalf = .5
const personal = 1.9

type Knot = readonly [seconds: number, side: number]
const routes: Record<'pan' | 'cut', Record<'gold' | 'copy', readonly Knot[]>> = {
  pan: {
    gold: [[0, -5], [2.2, -1], [3.6, 1.2], [4.6, 1.2], [6.4, -2.5], [9, -5]],
    copy: [[0, 7.5], [3, 2.9], [3.8, 4.4], [4.6, 5], [6.4, .6], [9, -1.6]],
  },
  cut: {
    gold: [[0, 0]],
    copy: [[0, 7.2], [1.3, 7.2], [2.4, 2], [3.2, 2], [4, 7.2], [4.8, 7.2], [5.4, 4.4], [6.1, 6.2], [7, 2], [8, 2], [8.9, 7.2]],
  },
}

function follow(route: readonly Knot[], seconds: number) {
  const next = route.findIndex(([time]) => time > seconds)
  if (next < 0) return route.at(-1)![1]
  const [t0, a] = route[Math.max(0, next - 1)], [t1, b] = route[next]
  return a + (b - a) * smoothstep(t0, t1, seconds)
}

const gap = (a: Spot, b: Spot) => Math.hypot(a.forward - b.forward, a.side - b.side)

export interface Direction {
  turn: number
  look: number
  cue: boolean
  hold: boolean
  miles: Spot
}

export class KeynoteShot {
  readonly gold: Spot = { forward: square.forward, side: 0 }
  readonly copy: Spot = { forward: square.forward, side: 6.6 }
  yaw = 0
  live = false
  onAir = false
  dodging = false
  seconds = 0
  air = 0
  private doubles = 0
  private lens: Spot = tripod
  private from = 1
  private patience = 0
  private detour: Spot[] = []
  private angle = .3
  private circle = 1
  private behind?: number

  constructor(readonly index: number) {
    if (this.kind === 'walk') {
      this.lens = { ...starts.walk }
      this.gold.forward = handheld.forward
      this.orbit(0)
    } else if (this.kind !== 'block') this.move(this.kind)
  }

  get kind() { return shots[this.index].kind }
  get target() { return shots[this.index].target }
  get limit() { return shots[this.index].limit }
  get done() { return this.air >= this.target }
  get missed() {
    return this.seconds >= this.limit || this.kind === 'cut' && this.doubles >= 1
  }
  get eye(): Readonly<Spot> { return this.lens }

  private project({ forward, side }: Spot) {
    const df = forward - this.lens.forward, ds = side - this.lens.side
    const along = df * Math.cos(this.yaw) + ds * Math.sin(this.yaw)
    const across = ds * Math.cos(this.yaw) - df * Math.sin(this.yaw)
    const width = along * lensTan[this.kind === 'walk' ? 'walk' : 'pan']
    return { along, x: across / width, half: robotHalf / width }
  }

  // The copy ducks behind the screen to try the other side.
  get sneaking() { return this.detour.length > 0 }

  // Warns the director before the copy crosses into the cut.
  get incoming() {
    return this.kind === 'cut' && !this.trespass && follow(routes.cut.copy, this.seconds + .6) < square.halfWidth + robotHalf
  }

  get trespass() {
    return Math.abs(this.copy.side) < square.halfWidth + robotHalf &&
      Math.abs(this.copy.forward - square.forward) < square.halfDepth + robotHalf
  }

  get issue(): '' | 'Two robots' | 'Gold cut off' | 'Off air' {
    if (this.kind === 'cut') return !this.onAir ? 'Off air' : this.trespass ? 'Two robots' : ''
    if (this.kind === 'block') return this.trespass ? 'Two robots' : ''
    const gold = this.project(this.gold), copy = this.project(this.copy)
    if (gold.along <= 0 || Math.abs(gold.x) + gold.half > 1) return 'Gold cut off'
    if (copy.along > .4 && Math.abs(copy.x) - copy.half < 1) return 'Two robots'
    return ''
  }

  get guide() {
    if (this.kind === 'cut') {
      if (this.trespass) return this.onAir ? 'LET GO' : 'STAY OFF AIR  ·  COPY IN SHOT'
      return this.onAir ? '' : 'HOLD'
    }
    if (this.kind === 'block') return (this.sneaking ? 'CUT IT OFF ' : 'BLOCK ') + (this.from > 0 ? 'RIGHT' : 'LEFT')
    const gold = this.project(this.gold), copy = this.project(this.copy)
    if (this.kind === 'walk') {
      if (this.issue === 'Gold cut off') return 'STEP BACK'
      return this.issue || !this.live ? 'CIRCLE ' + (this.circle > 0 ? 'RIGHT' : 'LEFT') : 'KEEP CIRCLING'
    }
    const away = this.issue === 'Two robots' ? -copy.x : gold.x
    return 'TURN ' + (away < 0 ? 'LEFT' : 'RIGHT')
  }

  get miss() {
    return this.doubles ? 'Two robots on air' : this.kind === 'cut' ? 'Too little live time' : 'Gold cut off'
  }

  step(dt: number, { turn, look, cue, hold, miles }: Direction) {
    const { kind } = this
    if (kind === 'pan') this.yaw = clamp(this.yaw + turn * dt * .9 + look * .8, -.75, .75)
    if (kind === 'walk') {
      this.lens = { ...miles }
      this.yaw = Math.atan2(this.gold.side - miles.side, this.gold.forward - miles.forward)
      const { x } = this.project(this.copy)
      if (this.issue === 'Two robots' && Math.abs(x) > .1) this.circle = Math.sign(x)
    }
    // A take waits for the operator, including after a miss.
    if (!this.live) {
      this.live = kind === 'cut' ? cue : kind === 'block' ? gap(miles, starts.block) > .3 : !this.issue
      this.onAir = kind === 'cut' && this.live
      return
    }
    const delta = Math.min(dt, this.limit - this.seconds)
    this.seconds += delta
    if (kind === 'cut') this.onAir = hold
    if (kind === 'block') this.sneak(delta, miles)
    else if (kind === 'walk') this.photobomb(delta, miles)
    else this.move(kind)
    const { issue } = this
    if (!issue) this.air += delta
    else if (issue === 'Two robots') this.doubles += delta
  }

  private move(kind: 'pan' | 'cut') {
    const lane = kind === 'pan' ? [9.2, 10.5] : [square.forward, 8.6]
    this.gold.forward = lane[0]
    this.copy.forward = lane[1]
    this.gold.side = follow(routes[kind].gold, this.seconds)
    this.copy.side = follow(routes[kind].copy, this.seconds)
  }

  private drive(goal: Spot, amount: number) {
    const range = gap(this.copy, goal)
    const t = range ? Math.min(1, amount / range) : 1
    this.copy.forward += (goal.forward - this.copy.forward) * t
    this.copy.side += (goal.side - this.copy.side) * t
    return t === 1
  }

  // The copy backs away from people, then tries the other side via the back of the screen.
  private sneak(dt: number, miles: Spot) {
    const { copy } = this
    this.dodging = false
    if (this.detour.length) {
      if (this.drive(this.detour[0], dt * 4.4)) this.detour.shift()
      return
    }
    const range = gap(copy, miles)
    if (range < personal) {
      this.dodging = true
      this.patience += dt
      const step = dt * 2.6 / Math.max(range, .1)
      // It always leaves by the side it came from, never past Miles into the shot.
      copy.side = clamp(copy.side + this.from * Math.max(Math.abs(copy.side - miles.side), .8) * step, -8.5, 8.5)
      if (this.patience < .6 || this.trespass) return
      this.patience = 0
      const near = Math.sign(copy.side) || this.from
      this.from = -near
      this.detour = [{ forward: 14, side: near * 4.6 }, { forward: 14, side: -near * 4.6 }, { forward: 9.6, side: -near * 6 }]
      return
    }
    this.drive({ forward: 9.1 + Math.sin(this.seconds * 1.7) * .5, side: this.from * 1.5 }, dt * 1.9)
  }

  private orbit(behind: number) {
    const { gold, copy } = this
    copy.forward = gold.forward + handheld.orbit * Math.cos(behind + this.angle)
    copy.side = gold.side + handheld.orbit * Math.sin(behind + this.angle)
  }

  // It keeps rolling into the background behind gold, slower than Miles can walk around it.
  private photobomb(dt: number, miles: Spot) {
    const behind = Math.atan2(this.gold.side - miles.side, this.gold.forward - miles.forward)
    const before = this.angle
    this.angle -= angleDelta(this.behind ?? behind, behind)
    this.behind = behind
    this.angle -= clamp(this.angle, -dt * .45, dt * .45)
    this.orbit(behind)
    if (gap(this.copy, miles) < 1.2) {
      this.angle = before - angleDelta(this.behind, behind)
      this.orbit(behind)
    }
  }
}
