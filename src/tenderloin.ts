import * as T from 'three'
import { Actor } from './actors'
import { crowd, type Assets, type Character } from './assets'
import type { City, Street } from './city'
import { roadPose } from './city'
import type { Collision } from './collision'
import { angleDelta, bearing, clamp, distance, offset, randomSource, turn, type Point } from './math'
import { neighborhoodAt } from './neighborhood-banner'
import { reachArm } from './reach'
import type { Runner } from './runner'
import { Shuffle } from './shuffle'
import type { StreetLine } from './street-banter'
import { spoken } from './voice'

export const drifterLines = {
  wake: [
    'You just stepped on my bedroom, Patagonia.',
    'Nice vest. Is the laptop in the vest or in the bag?',
    'I had a Series A once. Now I have this corner, and you’re on it.',
    'You woke me up for a product demo? Let’s see how you handle a punch.',
  ],
  hurt: [
    'Ow! Who taught you that, your executive coach?',
    'Ow! Is that what they teach at the startup gym?',
  ],
  out: [
    'Fine. Let’s circle back tomorrow.',
    'I’m taking a little sabbatical right here.',
  ],
  escaped: [
    'Yeah, run back to your WeWork!',
    'Go on! Sprint like your runway depends on it!',
  ],
  robbed: [
    'Thanks for the AirPods. Five stars.',
    'I’ll take the AirPods. Consider it a seed round.',
  ],
  mumble: [
    'Five more minutes. The board can wait.',
    'No. I’m not taking your Calendly link.',
  ],
}

export type DrifterLine = keyof typeof drifterLines
export type FightEvent = 'start' | 'swing' | 'hit' | 'landed' | 'whiff' | 'won' | 'robbed' | 'escaped'

const RANGE = 75
const SLOTS = 8
const WAKE = 4.2
const CHASE = 4.6
const REACH = 1.15
const PUNCH = 1.75
const GIVE_UP = 19
const CHASE_LIMIT = 15
const DOWN_TIME = 3.4
const LIE = 2.25
const grime = [0x7d7462, 0x6b7258, 0x8a7560, 0x5e6878, 0x7a6670, 0x8c8676]
const sleepers: Character[] = ['lou', 'isaac', 'nik', 'toni', 'kyle', 'gabe', 'lou', 'isaac']

export function inTenderloin(p: Point) {
  return neighborhoodAt(p)?.name === 'TENDERLOIN'
}

interface Spot {
  id: string
  x: number
  z: number
  y: number
  yaw: number
  wall: number
  hostile: boolean
  bedding: 'cardboard' | 'bag' | 'tent' | 'pile'
  state: 'asleep' | 'out' | 'gone'
  cooldown: number
  mumbled: number
}

interface Slot {
  actor: Actor
  bed: T.Mesh
  tent: T.Object3D
  pile: T.Object3D
  spot?: Spot
  arm: ReturnType<typeof reachArm>
}

interface Fight {
  slot: Slot
  spot: Spot
  phase: 'rise' | 'chase' | 'windup' | 'swing' | 'stagger' | 'down' | 'leave' | 'return'
  timer: number
  elapsed: number
  hp: number
  yaw: number
  hit: boolean
}

const lay = {
  a: new T.Vector3(), b: new T.Vector3(), axis: new T.Vector3(),
  turn: new T.Quaternion(), parent: new T.Quaternion(), world: new T.Quaternion(),
}

// Swing a joint about a level axis so the segment out to `end` lies flat.
function level(bone: T.Object3D, end: T.Object3D, k: number, rise = 0) {
  const { a, b, axis, turn, parent, world } = lay
  bone.getWorldPosition(a)
  end.getWorldPosition(b).sub(a)
  const flat = Math.hypot(b.x, b.z)
  if (flat < 1e-3) return
  axis.set(-b.z, 0, b.x).divideScalar(flat)
  turn.setFromAxisAngle(axis, -clamp(Math.atan2(b.y, flat) - rise, -1.2, 1.2) * k)
  bone.parent!.getWorldQuaternion(parent).invert()
  bone.getWorldQuaternion(world).premultiply(turn)
  bone.quaternion.copy(parent.multiply(world))
  bone.updateMatrixWorld(true)
}

// The fall clip ends curled up on one elbow with the knees raised, which reads as
// hovering. A held fall is laid out flat on the pavement with its shadow under it.
function sprawl(actor: Actor) {
  const bone = (name: string) => actor.model.getObjectByName(name)!
  const chains = ([
    ['Spine02', 'Head', 0], ['neck', 'head_end', 0.22],
    ['LeftArm', 'LeftForeArm'], ['LeftForeArm', 'LeftHand'], ['RightArm', 'RightForeArm'], ['RightForeArm', 'RightHand'],
    ['LeftUpLeg', 'LeftLeg'], ['LeftLeg', 'LeftFoot'], ['RightUpLeg', 'RightLeg'], ['RightLeg', 'RightFoot'],
  ] as [string, string, number?][]).map(([from, to, rise]) => [bone(from), bone(to), rise ?? 0] as const)
  const contacts = ['Hips', 'Spine', 'Head', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftHand', 'RightHand'].map(bone)
  const [head, left, right] = [bone('Head'), bone('LeftFoot'), bone('RightFoot')]
  const { shadow } = actor
  const p = new T.Vector3()
  const q = new T.Vector3()
  let k = 0
  actor.afterPose = dt => {
    const held = actor.action === 'fall' && actor.current?.timeScale === 0
    k = dt ? clamp(k + (held ? dt : -dt) / 0.35, 0, 1) : held ? 1 : 0
    shadow.scale.set(1, 1, 1)
    shadow.rotation.z = 0
    shadow.position.x = shadow.position.z = 0
    if (!k) return
    for (const [from, to, rise] of chains) level(from, to, k, rise)
    let low = Infinity
    for (const joint of contacts) low = Math.min(low, joint.getWorldPosition(p).y)
    actor.model.position.y -= (low - actor.position.y - 0.07) * k
    head.getWorldPosition(p)
    left.getWorldPosition(q).lerp(right.getWorldPosition(lay.a), 0.5)
    actor.root.worldToLocal(p)
    actor.root.worldToLocal(q)
    const length = Math.hypot(p.x - q.x, p.z - q.z)
    shadow.position.x = (p.x + q.x) / 2 * k
    shadow.position.z = (p.z + q.z) / 2 * k
    shadow.rotation.z = Math.atan2(q.z - p.z, p.x - q.x)
    shadow.scale.set(1 + (length * 1.15 / 1.01 - 1) * k, 1 + (0.7 / 0.89 - 1) * k, 1)
  }
}

export class StreetFights {
  readonly root = new T.Group()
  line?: StreetLine
  private speaker?: Actor
  hits = 0
  private slots: Slot[] = []
  private streets = new Map<string, Spot[]>()
  private fight?: Fight
  private scan = 0
  private down = 0
  private punchTimer = 0
  private playerArm?: ReturnType<typeof reachArm>
  private decks = new Map<DrifterLine, Shuffle>()
  private events: FightEvent[] = []
  private clock = 0
  private quietUntil = 0
  private readonly fist = new T.Vector3()
  private readonly bend = new T.Vector3()

  constructor(scene: T.Scene, private assets: Assets, private city: City, private collision: Collision) {
    scene.add(this.root)
    const cardboard = new T.MeshStandardMaterial({ color: 0x8b704c, roughness: 0.95 })
    const bag = new T.MeshStandardMaterial({ color: 0x3e4d5f, roughness: 0.85 })
    for (let i = 0; i < SLOTS; i++) {
      const name = sleepers[i] ?? crowd[i]
      const actor = new Actor(assets, name, grime[i % grime.length], 'drifter')
      sprawl(actor)
      actor.root.visible = false
      this.root.add(actor.root)
      const bed = new T.Mesh(new T.BoxGeometry(0.85, 0.05, 2), i % 2 ? bag : cardboard)
      bed.visible = false
      const tent = assets.object('tent', 2.3)
      const pile = new T.Group()
      const crate = assets.object('crate', 0.7)
      const sack = assets.object('trash', 0.8)
      const box = assets.object('box', 0.55)
      sack.position.set(0.75, 0, 0.1)
      box.position.set(0.1, 0, 0.75)
      box.rotation.y = 0.5
      pile.add(crate, sack, box)
      tent.visible = pile.visible = false
      this.root.add(bed, tent, pile)
      this.slots.push({ actor, bed, tent, pile, arm: reachArm(actor.model, 'Right') })
    }
  }

  get downed() {
    return this.down > 0
  }

  get fighting() {
    const phase = this.fight?.phase
    return !!phase && phase !== 'down' && phase !== 'leave' && phase !== 'return'
  }

  get attacker() {
    return this.fighting ? this.fight!.slot.actor.position : undefined
  }

  clear() {
    if (this.fight) this.settle(this.fight)
    this.fight = undefined
    this.down = this.hits = this.punchTimer = 0
    this.line = this.speaker = undefined
    this.scan = 0
  }

  punch(runner: Runner) {
    const fight = this.fight
    if (!fight || !this.fighting || this.down > 0) return false
    const them = fight.slot.actor.position
    const gap = distance(runner.position, them)
    if (gap > 3.2) return false
    if (this.punchTimer > 0) return true
    this.punchTimer = 0.34
    runner.yaw = bearing(runner.position, them)
    if (gap <= PUNCH && fight.phase !== 'stagger') {
      fight.hp--
      this.events.push('landed')
      if (fight.hp <= 0) {
        fight.phase = 'down'
        fight.timer = 0
        fight.slot.actor.borrow(this.assets, 'fall', 0.12, 1, 0)
        this.say('out', fight.slot.actor)
        this.events.push('won')
      } else {
        fight.phase = 'stagger'
        fight.timer = 0.55
        this.say('hurt', fight.slot.actor)
      }
    } else this.events.push('whiff')
    return true
  }

  update(dt: number, runner: Runner, roaming: boolean, clock: number): FightEvent[] {
    this.clock = clock
    if (this.line && clock >= this.line.until) this.line = this.speaker = undefined
    const events = this.events
    this.events = []
    const near = roaming || !!this.fight ? this.nearTenderloin(runner.position) : false
    if (!roaming && this.fight) this.clear()
    if ((this.scan -= dt) <= 0) {
      this.scan = 0.5
      this.assign(near ? runner.position : undefined)
    }
    this.updatePlayer(dt, runner)
    if (this.fight) this.updateFight(dt, runner, events)
    else if (roaming && this.down <= 0) this.wake(runner, events)
    this.frame(dt, runner)
    const remark = this.speaker && this.assets.speech?.remark
    for (const { actor } of this.slots) {
      if (actor.root.visible) actor.animate(dt, actor === this.speaker && remark?.line.text === this.line?.text ? remark : undefined)
    }
    return events
  }

  // Swing the camera off the line to the attacker so Miles doesn't hide him.
  private frame(dt: number, runner: Runner) {
    // Fleeing toward the camera drags it backward into poles and walls, so orbit it
    // round behind Miles. Only the picture turns; held keys keep him running straight.
    const fleeing = !!this.fight && !runner.firstPerson && runner.speed > 2 &&
      Math.abs(angleDelta(runner.yawView, runner.yaw)) > 1.9
    if ((fleeing || runner.swing) && runner.lastLook >= 0.6) {
      runner.swing = turn(runner.swing, angleDelta(runner.yawView, runner.yaw), 3, dt)
    }
    const them = this.attacker
    if (!them || runner.firstPerson || runner.lastLook < 0.6 || runner.speed > 0.2 || distance(runner.position, them) > 6) return
    const toward = bearing(runner.position, them)
    const side = angleDelta(toward, runner.yawView) < 0 ? -1 : 1
    // Prefer the side with room for the camera, so a wall doesn't pull it into his head.
    const aim = [side, -side].map(s => toward + s * 0.85).find(yaw => this.clearView(runner, yaw))
    if (aim !== undefined) runner.yawView = turn(runner.yawView, aim, 2.4, dt)
  }

  private clearView(runner: Runner, yaw: number) {
    for (const back of [1, 2, 3]) {
      if (runner.collision.cameraBlocked(offset(runner.position, yaw, -back), 1.3)) return false
    }
    return true
  }


  private nearTenderloin(p: Point) {
    return inTenderloin(p) || [[30, 0], [-30, 0], [0, 30], [0, -30]].some(([x, z]) => inTenderloin({ x: p.x + x, z: p.z + z }))
  }

  private say(kind: DrifterLine, actor: Actor) {
    const lines = drifterLines[kind]
    let deck = this.decks.get(kind)
    if (!deck) this.decks.set(kind, deck = new Shuffle(lines.length))
    const text = lines[deck.next()]
    const at = actor.position
    this.speaker = actor
    this.line = { kind: 'drifter', at: { x: at.x, y: at.y, z: at.z }, text, reaction: true, until: this.clock + Math.max(2.4, spoken('drifter', text).duration + 0.3) }
  }

  private spots(street: Street) {
    let spots = this.streets.get(street.id)
    if (spots) return spots
    spots = []
    if (street.area.includes('Tenderloin') && street.grade !== 7 && street.sidewalk > 1.6) {
      let seed = 0
      for (const ch of street.id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619)
      const random = randomSource(seed)
      for (let s = 8 + random() * 20; s < street.length - 8; s += 13 + random() * 22) {
        const wall = random() < 0.5 ? -1 : 1
        const side = wall * (street.halfWidth + street.sidewalk - 0.55)
        const pose = roadPose(street, s, side)
        if (!inTenderloin(pose)) continue
        const pick = random()
        const bedding = pick < 0.22 ? 'tent' : pick < 0.4 ? 'pile' : pick < 0.7 ? 'bag' : 'cardboard'
        // A canopy would hide the attacker until he's already swinging.
        const hostile = random() < 0.34 && bedding !== 'tent'
        spots.push({
          id: street.id + ':' + Math.round(s), x: pose.x, z: pose.z, y: 0, yaw: pose.yaw, wall, hostile, bedding,
          state: 'asleep', cooldown: 0, mumbled: 0,
        })
      }
    }
    this.streets.set(street.id, spots)
    return spots
  }

  private assign(center?: Point) {
    const keep = this.fight?.slot
    const candidates: Spot[] = []
    if (center) {
      const seen = new Set<string>()
      for (const block of this.city.nearby(center, RANGE)) {
        for (const street of block.streets) {
          if (seen.has(street.id)) continue
          seen.add(street.id)
          for (const spot of this.spots(street)) {
            if (spot.state !== 'gone' && distance(spot, center) < RANGE && spot !== this.fight?.spot) candidates.push(spot)
          }
        }
      }
      candidates.sort((a, b) => distance(a, center) - distance(b, center))
    }
    const wanted = new Set(candidates.slice(0, keep ? SLOTS - 1 : SLOTS))
    const free: Slot[] = []
    for (const slot of this.slots) {
      if (slot === keep) continue
      if (slot.spot && wanted.has(slot.spot)) wanted.delete(slot.spot)
      else {
        this.hide(slot)
        free.push(slot)
      }
    }
    for (const spot of wanted) {
      const slot = free.pop()
      if (!slot) break
      if (this.collision.blocked(spot, 0.35)) {
        spot.state = 'gone'
        continue
      }
      this.show(slot, spot)
    }
  }

  private hide(slot: Slot) {
    if (slot.actor === this.speaker) this.speaker = undefined
    slot.spot = undefined
    slot.actor.root.visible = slot.bed.visible = slot.tent.visible = slot.pile.visible = false
  }

  private show(slot: Slot, spot: Spot) {
    slot.spot = spot
    spot.y = this.city.ground(spot)
    const along = spot.yaw
    this.lieDown(slot.actor, spot)
    slot.actor.animate(0)
    const hips = slot.actor.model.getObjectByName('Hips')!.getWorldPosition(this.fist)
    const head = slot.actor.model.getObjectByName('Head')!.getWorldPosition(this.bend)
    const length = bearing(hips, head)
    const bed = offset(hips, length, 0.25)
    slot.bed.position.set(bed.x, spot.y + 0.03, bed.z)
    slot.bed.rotation.y = -length
    slot.bed.visible = spot.bedding !== 'tent'
    slot.tent.visible = spot.bedding === 'tent'
    if (slot.tent.visible) {
      const at = offset(spot, along, 2.9, 0)
      slot.tent.position.set(at.x, this.city.ground(at), at.z)
      slot.tent.rotation.y = -along + Math.PI / 2
    }
    slot.pile.visible = spot.bedding === 'pile'
    if (slot.pile.visible) {
      const at = offset(spot, along, -1.8, 0)
      slot.pile.position.set(at.x, this.city.ground(at), at.z)
      slot.pile.rotation.y = -along + 0.4
    }
    slot.actor.root.visible = true
  }

  private lieDown(actor: Actor, spot: Spot) {
    actor.place(this.city, { x: spot.x, z: spot.z }, spot.yaw)
    actor.position.y = spot.y + 0.04
    actor.borrow(this.assets, 'fall', 0, 0, LIE)
  }

  private holdFlat(actor: Actor) {
    actor.borrow(this.assets, 'fall', 0, 0, LIE)
    if (actor.current) actor.current.time = LIE
  }

  private settle(fight: Fight) {
    const { slot, spot } = fight
    slot.actor.rightGrip = undefined
    if (fight.phase === 'down' || fight.phase === 'leave') {
      if (fight.phase === 'leave') {
        spot.state = 'gone'
        this.hide(slot)
      } else {
        spot.state = 'out'
        this.holdFlat(slot.actor)
      }
    } else {
      spot.cooldown = this.clock + 25
      if (slot.spot === spot) this.lieDown(slot.actor, spot)
    }
  }

  private wake(runner: Runner, events: FightEvent[]) {
    let best: Slot | undefined, gap = WAKE
    for (const slot of this.slots) {
      const spot = slot.spot
      if (!spot || spot.state !== 'asleep' || !slot.actor.root.visible) continue
      const d = distance(spot, runner.position)
      if (spot.hostile && spot.cooldown <= this.clock && d < gap) {
        best = slot
        gap = d
      } else if (!spot.hostile && d < 2.2 && spot.mumbled <= this.clock && !this.line && this.clock > this.quietUntil) {
        spot.mumbled = this.clock + 60
        this.quietUntil = this.clock + 12
        this.say('mumble', slot.actor)
      }
    }
    if (!best || !inTenderloin(runner.position)) return
    const spot = best.spot!
    this.fight = { slot: best, spot, phase: 'rise', timer: 1.7, elapsed: 0, hp: 3, yaw: spot.yaw, hit: false }
    this.hits = 0
    best.actor.borrow(this.assets, 'fall', 0.05, -1.35, LIE)
    this.say('wake', best.actor)
    events.push('start')
  }

  private updatePlayer(dt: number, runner: Runner) {
    if (this.down > 0) {
      this.down -= dt
      runner.borrow(this.assets, 'fall', 0.15, this.down > DOWN_TIME - 2.2 ? 1 : 0, runner.action === 'fall' ? runner.current?.time ?? 0 : 0)
      if (this.down <= 0) {
        this.hits = 0
        runner.pose('idle', 0.4)
      }
    }
    if (this.punchTimer > 0) {
      this.punchTimer -= dt
      const arm = this.playerArm ??= reachArm(runner.model, 'Right')
      const extend = Math.sin(clamp(1 - this.punchTimer / 0.34, 0, 1) * Math.PI)
      const head = runner.position
      const scale = runner.root.scale.y
      const yaw = runner.yaw
      const front = offset(head, yaw, 0.22 + 0.5 * extend * scale, 0.14 * (1 - extend))
      this.fist.set(front.x, head.y + 1.38 * scale, front.z)
      const out = offset({ x: 0, z: 0 }, yaw, 0, 1)
      this.bend.set(out.x, -0.7, out.z).normalize()
      runner.rightGrip = () => arm(this.fist, this.bend)
      if (this.punchTimer <= 0) runner.rightGrip = undefined
    }
  }

  private updateFight(dt: number, runner: Runner, events: FightEvent[]) {
    const fight = this.fight!
    const { slot, spot } = fight
    const actor = slot.actor
    const me = runner.position
    const gap = distance(actor.position, me)
    fight.timer -= dt
    fight.elapsed += dt
    actor.rightGrip = undefined
    const step = (speed: number, goal: Point, stop = 0) => {
      const yaw = bearing(actor.position, goal)
      fight.yaw = turn(fight.yaw, yaw, 10, dt)
      const move = Math.min(speed * dt, Math.max(0, distance(actor.position, goal) - stop))
      const next = offset(actor.position, fight.yaw, move)
      if (move > 0 && !this.collision.blocked(next, 0.3)) actor.place(this.city, next, fight.yaw)
      else actor.place(this.city, actor.position, fight.yaw)
      actor.locomotion(move / dt)
      return distance(actor.position, goal) <= stop + 0.05
    }
    const escape = gap > GIVE_UP || !this.nearTenderloin(me) || fight.elapsed > CHASE_LIMIT
    switch (fight.phase) {
      case 'rise':
        actor.place(this.city, actor.position, fight.yaw = turn(fight.yaw, bearing(actor.position, me), 3, dt))
        if (fight.timer <= 0) fight.phase = 'chase'
        break
      case 'chase':
        if (escape && this.down <= 0) {
          this.say('escaped', actor)
          events.push('escaped')
          fight.phase = 'return'
          fight.timer = 8
          break
        }
        if (this.down > 0) {
          fight.phase = 'leave'
          fight.timer = 6
          break
        }
        if (step(CHASE, me, REACH * 0.85) || gap < REACH) {
          fight.phase = 'windup'
          fight.timer = 0.42
          fight.hit = false
          events.push('swing')
        }
        break
      case 'windup':
      case 'swing': {
        actor.locomotion(0)
        fight.yaw = turn(fight.yaw, bearing(actor.position, me), 12, dt)
        actor.place(this.city, actor.position, fight.yaw)
        const windup = fight.phase === 'windup'
        const t = windup ? 1 - fight.timer / 0.42 : 1 - fight.timer / 0.2
        const reach = windup ? -0.2 * t : -0.2 + 0.85 * Math.sin(t * Math.PI / 2)
        const scale = actor.root.scale.y
        const fist = offset(actor.position, fight.yaw, 0.25 + reach * scale, windup ? 0.25 : 0.12)
        const at = new T.Vector3(fist.x, actor.position.y + 1.42 * scale, fist.z)
        const side = offset({ x: 0, z: 0 }, fight.yaw, 0, 1)
        const bend = new T.Vector3(side.x, -0.6, side.z).normalize()
        actor.rightGrip = () => slot.arm(at, bend)
        if (fight.timer > 0) break
        if (windup) {
          fight.phase = 'swing'
          fight.timer = 0.2
        } else {
          if (gap < REACH + 0.45 && this.down <= 0) {
            this.hits++
            events.push('hit')
            const away = bearing(actor.position, me)
            const push = offset({ x: 0, z: 0 }, away, 0.7)
            const to = this.collision.move(me, push.x, push.z, false, me.y)
            me.x = to.x
            me.z = to.z
            if (this.hits >= 3) {
              this.down = DOWN_TIME
              events.push('robbed')
              this.say('robbed', actor)
              fight.phase = 'leave'
              fight.timer = 7
              break
            }
          }
          fight.phase = 'chase'
          fight.timer = 0
        }
        break
      }
      case 'stagger': {
        const away = bearing(me, actor.position)
        const back = offset(actor.position, away, 1.6 * dt)
        if (!this.collision.blocked(back, 0.3)) actor.place(this.city, back, fight.yaw)
        actor.locomotion(0)
        if (fight.timer <= 0) fight.phase = 'chase'
        break
      }
      case 'down':
        if (-fight.timer >= LIE) this.holdFlat(actor)
        if (fight.timer < -LIE - 0.5) {
          this.settle(fight)
          this.fight = undefined
        }
        break
      case 'leave': {
        const away = offset(spot, spot.yaw, 40)
        step(1.4, away)
        if (fight.timer <= 0) {
          this.settle(fight)
          this.fight = undefined
        }
        break
      }
      case 'return':
        if (step(1.5, spot, 0) || fight.timer <= 0) {
          this.settle(fight)
          this.fight = undefined
        }
        break
    }
  }
}
