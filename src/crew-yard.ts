import * as T from 'three'
import { Actor } from './actors'
import type { Assets, Character } from './assets'
import { counters, helperLine, lineLimit, type CrewLines } from './crew-lines'
import { clamp } from './math'
import { Scenery } from './scenery'

// Yard coordinates: +x to the right of the camera, -z towards the counters.
export const counterX = [-4.4, 0, 4.4]
export const counterZ = -1.75
export const reach = 1.3
export const lane = { left: -5.7, right: 5.7, back: -0.85, front: 1.25 }
const slotZ = (slot: number) => counterZ - 1.05 - slot * 0.92
const mint = '#26ffb4'
const amber = '#ffc440'
const coral = '#ff5a43'
const sky = '#7bdaff'
const dark = '#142433'
const vests = [0xff7a1a, 0xffb21a, 0xd9f23a]
const faces: Character[] = ['kyle', 'joy', 'otto', 'lou', 'carmen', 'isaac', 'nik', 'casey', 'kim', 'juno', 'max', 'blake']

export function servingAt(x: number) {
  return counterX.findIndex(c => Math.abs(c - x) < reach)
}

function sign(name: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const mesh = new T.Mesh(new T.PlaneGeometry(1.86, 0.93), new T.MeshBasicMaterial({ map, toneMapped: false }))
  let last = ''
  function paint(color: string, status: string, bar: number, barColor: string, waiting: number) {
    const key = [color, status, bar.toFixed(2), barColor, waiting].join()
    if (key === last) return
    last = key
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 512, 256)
    ctx.fillStyle = dark
    ctx.fillRect(10, 10, 492, 236)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 92px "Barlow Condensed", sans-serif'
    ctx.fillStyle = '#ffffff'
    ctx.fillText(name.toUpperCase(), 256, 66, 470)
    ctx.font = '800 64px "Barlow Condensed", sans-serif'
    ctx.fillStyle = color
    ctx.fillText(status.toUpperCase(), 256, 150, 470)
    for (let i = 0; i < lineLimit; i++) {
      ctx.fillStyle = i < waiting ? color : '#2d4152'
      ctx.fillRect(242 + (i - 1) * 46, 186, 28, 28)
    }
    if (bar > 0) {
      ctx.fillStyle = barColor
      ctx.fillRect(10, 228, 492 * clamp(bar, 0, 1), 18)
    }
    map.needsUpdate = true
  }
  return { mesh, paint }
}

interface Walker { actor: Actor, line: number, slot: number, leaving: number, away: number }

export class CrewYard {
  readonly root = new T.Group()
  private signs = counters.map(sign)
  private spots: T.Mesh<T.CircleGeometry, T.MeshBasicMaterial>[] = []
  private beams: T.Mesh[] = []
  private walkers: Walker[] = []
  private queue: Walker[][] = [[], [], []]
  private lost = [0, 0, 0]
  readonly helper: Actor

  constructor(assets: Assets) {
    const frame = new Scenery()
    frame.box([0, 0.012, 0.2], [12.2, 0.024, 2.5], '#22343f')
    for (const z of [lane.back - 0.12, lane.front + 0.12]) frame.box([0, 0.03, z], [12.2, 0.02, 0.08], amber)
    for (const x of counterX) {
      frame.box([x, 0.5, counterZ], [1.86, 1, 0.62], '#2c4656')
      frame.box([x, 1.03, counterZ + 0.04], [2.02, 0.07, 0.78], dark)
      for (let s = 0; s < lineLimit; s++) frame.box([x, 0.025, slotZ(s)], [0.9, 0.02, 0.06], '#ffffff')
    }
    this.root.add(frame.build())
    for (const [i, { mesh }] of this.signs.entries()) {
      // Below the queue, so the crews stay in view over the counter.
      mesh.position.set(counterX[i], 0.53, counterZ + 0.33)
      this.root.add(mesh)
      const spot = new T.Mesh(new T.CircleGeometry(reach * 0.85, 32), new T.MeshBasicMaterial({
        color: mint, transparent: true, opacity: 0.22, depthWrite: false,
      }))
      spot.rotation.x = -Math.PI / 2
      spot.position.set(counterX[i], 0.04, 0.05)
      this.spots.push(spot)
      const beam = new T.Mesh(new T.CylinderGeometry(0.5, 0.9, 4.2, 20, 1, true), new T.MeshBasicMaterial({
        color: sky, transparent: true, opacity: 0.25, depthWrite: false, side: T.DoubleSide,
      }))
      beam.position.set(counterX[i], 2.1, slotZ(1))
      beam.visible = false
      this.beams.push(beam)
      this.root.add(spot, beam)
    }
    for (const [i, name] of faces.entries()) {
      const actor = new Actor(assets, name, vests[i % vests.length])
      actor.root.visible = false
      this.root.add(actor.root)
      this.walkers.push({ actor, line: -1, slot: 0, leaving: 0, away: 1 })
    }
    this.helper = new Actor(assets, 'dev', 0x26b98a)
    this.helper.root.visible = false
    this.root.add(this.helper.root)
  }

  reset(helper: boolean) {
    for (const walker of this.walkers) {
      walker.line = -1
      walker.leaving = 0
      walker.actor.root.visible = false
    }
    for (const line of this.queue) line.length = 0
    this.lost.fill(0)
    this.hire(helper)
  }

  hire(helper: boolean) {
    this.helper.root.visible = helper
    this.helper.root.position.set(counterX[helperLine] + 1.15, 0, counterZ - 0.95)
    this.helper.yaw = -Math.PI / 2
    this.helper.pose('talk')
  }

  private get spare() { return this.walkers.find(w => w.line < 0 && !w.leaving) }

  join(line: number) {
    const walker = this.spare
    if (!walker) return
    const slot = this.queue[line].length
    Object.assign(walker, { line, slot, leaving: 0 })
    this.queue[line].push(walker)
    // Walk in from the back of the yard.
    walker.actor.root.visible = true
    walker.actor.root.position.set(counterX[line] + (line - 1) * 1.6, 0, slotZ(lineLimit) - 1.6)
  }

  /** The counter that just lost a crew, or -1. */
  get lostLine() { return this.lost.findIndex(left => left > 0) }

  leave(line: number, happy: boolean) {
    if (!happy) this.lost[line] = 2
    const walker = this.queue[line].shift()
    if (!walker) return
    for (const [slot, w] of this.queue[line].entries()) w.slot = slot
    this.depart(walker, happy)
  }

  private depart(walker: Walker, happy: boolean) {
    walker.line = -1
    walker.leaving = 1.1
    walker.away = happy ? 1 : -1
    walker.actor.pose(happy ? 'cheer' : 'yell')
  }

  update(dt: number, time: number, run: CrewLines, at: number) {
    for (const [i, panel] of this.signs.entries()) {
      const waiting = run.lines[i].length
      const strain = run.strain(i)
      const burst = run.burst > 0 && waiting > 0
      const slow = run.slowed(i)
      const hurry = run.urgent(i)
      const lost = this.lost[i] > 0
      this.lost[i] = Math.max(0, this.lost[i] - dt)
      const color = burst ? sky : lost || hurry ? coral : waiting ? amber : mint
      const status = burst ? 'Cloud burst' : lost ? 'Crew left' : hurry && i !== at ? 'Leaving in ' + run.secondsLeft(i) : slow ? run.slow!.name : i === at && waiting ? 'Serving' :
        i === helperLine && run.helper && waiting ? 'Helper on it' : waiting ? waiting + ' waiting' : 'Clear'
      panel.paint(color, status, waiting ? (i === at || burst ? run.work[i] : strain) : 0,
        i === at || burst ? mint : coral, waiting)
      const spot = this.spots[i]
      spot.material.color.set(i === at ? mint : hurry ? coral : waiting ? amber : '#8aa0ad')
      spot.material.opacity = i === at ? 0.42 + 0.12 * Math.sin(time * 9) : waiting ? 0.3 : 0.14
      this.beams[i].visible = burst
      this.beams[i].rotation.y = time * 2
    }
    for (const walker of this.walkers) {
      const { actor } = walker
      if (!actor.root.visible) continue
      const p = actor.root.position
      if (walker.leaving) {
        walker.leaving = Math.max(0, walker.leaving - dt)
        const speed = walker.away > 0 ? 3.1 : 2.2
        p.z -= speed * dt
        p.x += walker.away * 0.9 * dt
        actor.yaw = Math.atan2(walker.away * 0.9, speed)
        if (walker.leaving < 0.8) actor.locomotion(speed)
        if (!walker.leaving) actor.root.visible = false
      } else {
        const tx = counterX[walker.line], tz = slotZ(walker.slot)
        const dx = tx - p.x, dz = tz - p.z
        const d = Math.hypot(dx, dz)
        const step = Math.min(d, 3.4 * dt)
        if (d > 0.02) {
          p.x += dx / d * step
          p.z += dz / d * step
          actor.yaw = Math.atan2(dx, -dz)
          actor.locomotion(3.4)
        } else {
          actor.yaw = Math.PI
          const front = walker.slot === 0
          actor.pose(front && at === walker.line ? 'talk' : run.urgent(walker.line) && front ? 'panic' : 'idle')
        }
      }
      actor.animate(dt)
    }
    if (this.helper.root.visible) this.helper.animate(dt)
  }
}
