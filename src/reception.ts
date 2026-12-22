import * as T from 'three'
import type { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { DealOutcome, DealTerms } from './deal'
import type { Point } from './math'
import { bearing, offset, randomSource, smoothstep, turn } from './math'
import { Scenery, label } from './scenery'
import type { Sound } from './sound'

type Guest = 'Dev' | 'Kim' | 'Toni' | 'Mei'

// Metres past the bell and to its right. The gap in the middle is the way in.
const places: Record<Guest, [ahead: number, side: number]> = {
  Dev: [.6, -2.5], Kim: [-.7, -2.55], Toni: [1.3, 1.55], Mei: [.5, -3.6],
}
// Empty chairs line up left of the bell, outermost first, where the closing
// shot and the finish panel both leave them readable.
const chairs: [ahead: number, side: number][] = [[.9, -4.1], [.9, -3.5], [.9, -2.9], [.9, -2.25]]
const cheers: Record<Guest, [clip: string, start: number]> = {
  Dev: ['cheer', .4], Kim: ['fist', 0], Toni: ['dance', .8], Mei: ['cheer', 1.1],
}
const leavesAt: Record<Guest, number> = { Mei: 3.1, Kim: 3.7, Dev: 4.2, Toni: 5.2 }
const pieces = 150
const fall = new T.Vector3()
const flutter = new T.Quaternion()
const twist = new T.Euler()
const size = new T.Vector3(1, 1, 1)
const matrix = new T.Matrix4()

function twoSided(width: number, height: number, pixels: number, y: number, gap: number,
  paint: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const front = label(width, height, pixels, paint)
  front.position.set(0, y, gap)
  const back = front.clone()
  back.position.z *= -1
  back.rotation.y = Math.PI
  const sign = new T.Group()
  sign.add(front, back)
  return sign
}

function centred(c: CanvasRenderingContext2D, w: number, text: string, y: number, size: number, color: string) {
  c.fillStyle = color
  c.font = '800 ' + size + 'px Inter'
  c.textAlign = 'center'
  c.fillText(text, w / 2, y, w * .9)
}

function independentSign(company: string) {
  return twoSided(2.18, .5, 1024, 2.74, .07, (c, w, h) => {
    c.fillStyle = '#0f6d64'
    c.fillRect(0, 0, w, h)
    centred(c, w, company.toUpperCase(), h * .52, h * .46, '#ffffff')
    centred(c, w, 'S T I L L   I N D E P E N D E N T', h * .85, h * .21, '#ffd882')
  })
}

function apexSign(company: string) {
  const sign = twoSided(2.18, .5, 1024, 2.74, .07, (c, w, h) => {
    c.fillStyle = '#c4202f'
    c.fillRect(0, 0, w, h)
    centred(c, w, 'A P E X', h * .6, h * .56, '#ffffff')
    centred(c, w, 'formerly ' + company, h * .88, h * .2, '#ffd3d3')
  })
  const drape = twoSided(.44, 1.62, 256, 1.42, .09, (c, w, h) => {
    c.fillStyle = '#c4202f'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ffffff'
    c.beginPath()
    c.moveTo(w / 2, h * .1)
    c.lineTo(w * .84, h * .28)
    c.lineTo(w * .16, h * .28)
    c.fill()
    for (const [i, letter] of [...'APEX'].entries()) centred(c, w, letter, h * (.46 + .15 * i), w * .47, '#ffffff')
  })
  const left = drape.clone()
  drape.position.x = 1.24
  left.position.x = -1.24
  sign.add(drape, left)
  return sign
}

function paydayBoard() {
  const frame = new Scenery()
  for (const x of [-.4, .4]) frame.box([x, .56, 0], [.055, 1.12, .055], 0x203039)
  frame.box([0, 1.02, 0], [.92, 1.02, .05], 0x203039)
  const board = new T.Group()
  board.add(frame.build(), twoSided(.85, .95, 512, 1.02, .032, (c, w, h) => {
    c.fillStyle = '#fff5df'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#c4202f'
    c.fillRect(0, 0, w, h * .24)
    centred(c, w, 'TEAM PAYDAY', h * .165, h * .11, '#ffffff')
    centred(c, w, '90', h * .7, h * .48, '#132e37')
    centred(c, w, 'DAYS TO GO', h * .89, h * .11, '#132e37')
  }))
  return board
}

function reservedSeat(assets: Assets, name: Guest) {
  const seat = new T.Group()
  const card = twoSided(.4, .15, 256, 1.13, .012, (c, w, h) => {
    c.fillStyle = '#fff5df'
    c.fillRect(0, 0, w, h)
    centred(c, w, name.toUpperCase(), h * .76, h * .72, '#132e37')
  })
  seat.add(assets.object('chair', 1.04, true), card)
  return seat
}

function confetti(colors: number[]) {
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(.055, .085),
    new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .6 }), pieces)
  const random = randomSource(90)
  const paths = Array.from({ length: pieces }, (_, i) => {
    mesh.setColorAt(i, new T.Color(colors[i % colors.length]))
    return { x: (random() - .5) * 5.6, z: -random() * 2.9 + .5, top: 3.1 + random() * 1.7,
      speed: .62 + random() * .5, sway: random() * 6.3, spin: 2 + random() * 5 }
  })
  mesh.frustumCulled = false
  function drop(time: number) {
    mesh.visible = time > 0
    if (!mesh.visible) return
    for (const [i, { x, z, top, speed, sway, spin }] of paths.entries()) {
      const y = Math.max(.035, top - speed * time)
      const t = y > .035 ? time : (top - .035) / speed
      fall.set(x + .16 * Math.sin(t * 2 + sway), y, z)
      flutter.setFromEuler(y > .035 ? twist.set(t * spin, sway, t * 1.7) : twist.set(Math.PI / 2, 0, sway))
      mesh.setMatrixAt(i, matrix.compose(fall, flutter, size))
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  return { mesh, drop }
}

// The guest list, decorations and exits show what the player signed. Paid
// teammates come to the bell. Anyone waiting 90 days leaves a gap instead.
export class Reception {
  readonly decor = new T.Group()
  private present: Guest[] = []
  private outcome: DealOutcome = 'independent'
  private terms?: DealTerms
  private readonly board = paydayBoard()
  private readonly seats: Record<Guest, T.Object3D>
  private readonly confetti = {
    independent: confetti([0xffc64b, 0x27b8a2, 0xffffff]),
    acquired: confetti([0xe3324a, 0xffffff, 0xffc64b]),
  }
  private sign?: T.Group

  constructor(private assets: Assets, private guests: Record<Guest, Actor>) {
    this.seats = {
      Dev: reservedSeat(assets, 'Dev'), Kim: reservedSeat(assets, 'Kim'),
      Toni: reservedSeat(assets, 'Toni'), Mei: reservedSeat(assets, 'Mei'),
    }
    this.decor.add(...Object.values(this.seats))
    this.board.position.set(1.72, 0, .5)
    this.decor.add(this.board, this.confetti.independent.mesh, this.confetti.acquired.mesh)
  }

  // Older saves don't say who was paid, so everyone celebrates and nobody leaves.
  private get waiting() { return this.terms === 'founder' }

  private entries<V>(record: Record<Guest, V>) { return Object.entries(record) as [Guest, V][] }

  set(city: City, bell: Point, yaw: number, outcome: DealOutcome, terms: DealTerms | undefined, company: string) {
    this.outcome = outcome
    this.terms = terms
    this.present = !this.waiting ? ['Dev', 'Kim', 'Toni', 'Mei'] : outcome === 'independent' ? ['Dev', 'Kim'] : []
    this.board.visible = this.waiting
    if (this.sign) {
      this.sign.removeFromParent()
      this.sign.traverse(part => {
        if (!(part instanceof T.Mesh)) return
        part.geometry.dispose()
        part.material.map?.dispose()
        part.material.dispose()
      })
    }
    this.sign = (outcome === 'acquired' ? apexSign : independentSign)(company)
    this.decor.add(this.sign)
    for (const { drop } of Object.values(this.confetti)) drop(0)
    const absent = (['Mei', 'Toni', 'Dev', 'Kim'] as const).filter(name => !this.present.includes(name))
    for (const [name, seat] of this.entries(this.seats)) {
      seat.visible = absent.includes(name)
      const [ahead, side] = chairs[absent.indexOf(name)] ?? places[name]
      seat.position.set(side, 0, -ahead)
    }
    for (const [name, actor] of this.entries(this.guests)) {
      const [ahead, side] = places[name]
      actor.root.visible = false
      actor.place(city, offset(bell, yaw, ahead, side), yaw + Math.PI)
      actor.pose('idle', 0)
    }
  }

  // The spawn point is right beside the bell. Bring everyone in off camera.
  // Returns everything the player shouldn't walk through.
  gather(bell: Point, yaw: number) {
    for (const name of this.present) this.guests[name].root.visible = true
    const taken = this.present.map(name => offset(bell, yaw, ...places[name]))
    for (const seat of Object.values(this.seats)) if (seat.visible) taken.push(offset(bell, yaw, -seat.position.z, seat.position.x))
    if (this.board.visible) taken.push(offset(bell, yaw, -this.board.position.z, this.board.position.x))
    return taken
  }

  // `time` is seconds since the rope was pulled, or undefined before then.
  update(dt: number, sound: Sound, city: City, yaw: number, viewer: Actor, time?: number) {
    const rung = time !== undefined && time > .72
    if (rung && !this.waiting) this.confetti[this.outcome].drop(time - .72)
    for (const name of this.present) {
      const actor = this.guests[name]
      if (!actor.root.visible) continue
      const leaving = rung && this.terms === 'team' && this.outcome === 'acquired' && time > leavesAt[name]
      const talking = sound.line?.speaker === name
      if (leaving) {
        actor.yaw = turn(actor.yaw, yaw - .11, 5, dt)
        const p = offset(actor.position, actor.yaw, 1.35 * dt * smoothstep(0, .4, time - leavesAt[name]))
        actor.position.set(p.x, city.ground(p), p.z)
        actor.locomotion(1.35)
      } else {
        actor.yaw = turn(actor.yaw, bearing(actor.position, viewer.position), 5, dt)
        if (talking) actor.pose('talk')
        else if (this.waiting) {
          if (name === 'Kim') actor.borrow(this.assets, 'text')
          else actor.pose('phone')
        } else if (rung) actor.borrow(this.assets, cheers[name][0], .22, 1, cheers[name][1])
        else actor.pose('idle')
      }
      actor.animate(dt, sound, leaving ? undefined : viewer)
    }
  }
}
