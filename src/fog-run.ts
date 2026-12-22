import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { bearing, distance, mix, offset, smoothstep } from './math'
import type { Point } from './math'
import { ModelBatch, Scenery } from './scenery'
import type { XYZ } from './scenery'
import { plumeTexture } from './vent'

export const fogSeconds = 2
const fogRadius = 1.7
const steamRadius = 1.25
const boostTime = 2.2
const scaldTime = 0.9
const cycle = 2.7
const warning = 1.15
const burst = 1.85

interface Leg {
  from: Point
  to: Point
  side: number
  fog: Bank[]
  joints: Joint[]
}

interface Bank extends Point {
  at: number
  phase: number
  caught: boolean
  root: T.Group
  puffs: T.Sprite[]
}

interface Joint extends Point {
  phase: number
  hit: number
  root: T.Group
  glow: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  puffs: T.Sprite[]
}

// Fractions of the way along each cable. The first leg teaches the fog on its
// own; steam joints sit where the snaking cable crosses the straight line.
const layout = [
  { side: 1, fog: [0.28, 0.72], joints: [] },
  { side: -1, fog: [0.25, 0.75], joints: [0.5] },
  { side: 1, fog: [0.22, 0.5, 0.78], joints: [0.36, 0.64] },
]
const swing = 2.6

function along({ from, to, side }: Pick<Leg, 'from' | 'to' | 'side'>, t: number, drift = 0) {
  return offset(from, bearing(from, to), t * distance(from, to), side * swing * Math.sin(t * 2 * Math.PI) + drift)
}

function puffs(count: number, color: string) {
  const root = new T.Group()
  const sprites = Array.from({ length: count }, () => {
    const sprite = new T.Sprite(new T.SpriteMaterial({
      map: plumeTexture(), color, transparent: true, depthWrite: false,
    }))
    root.add(sprite)
    return sprite
  })
  return { root, puffs: sprites }
}

// The cables between the racks: fog to run through, steam to jump or dodge.
// Everything the player can touch depends only on the run clock, for replays.
export class FogRun {
  readonly root = new T.Group()
  readonly bodies: { point: Point, radius: number }[] = []
  readonly total: number
  private legs: Leg[]
  private pulses: T.InstancedMesh<T.BufferGeometry, T.MeshBasicMaterial>
  private node = new T.Object3D()
  private clock = 0
  private boost = 0
  private scald = 0

  constructor(private city: City, assets: Assets, start: Point, racks: Point[]) {
    const cables = new Scenery()
    const props = new ModelBatch()
    this.legs = layout.map(({ side, fog, joints }, i) => {
      const path = { from: i ? racks[i - 1] : start, to: racks[i], side }
      const heading = bearing(path.from, path.to)
      let previous: XYZ | undefined
      for (let j = 0; j <= 36; j++) {
        const next = this.ground(along(path, j / 36), 0.023)
        if (previous) cables.tube(previous, next, 0.033, '#d85a16')
        previous = next
      }
      return {
        ...path,
        fog: fog.map((at, n) => {
          // A gym fan on the outside of the bend pushes the bank across the cable.
          const outside = Math.sin(at * 2 * Math.PI) * side < 0 ? -1 : 1
          const fan = along(path, at, 4.4 * outside)
          props.add('gymfan', this.ground(fan), 1.35, -heading + outside * Math.PI / 2)
          this.bodies.push({ point: fan, radius: 0.55 })
          const bank = { ...puffs(9, '#d6f1ff'), ...along(path, at), at, phase: i * 1.3 + n * 2.1, caught: false }
          this.root.add(bank.root)
          return bank
        }),
        joints: joints.map((at, n) => {
          const p = along(path, at)
          const [x, y, z] = this.ground(p)
          cables.box([x, y + 0.07, z], [0.52, 0.14, 0.52], '#22282c', -heading)
          cables.box([x, y + 0.145, z], [0.4, 0.012, 0.4], '#dd9423', -heading)
          for (const edge of [-1, 1]) {
            const cone = along(path, at, 1.75 * edge)
            props.add('cone', this.ground(cone), 0.62, heading + n)
          }
          const glow = new T.Mesh(new T.CircleGeometry(steamRadius, 32), new T.MeshBasicMaterial({
            color: '#ff5a22', transparent: true, depthWrite: false,
          }))
          glow.rotation.x = -Math.PI / 2
          glow.position.y = 0.05
          const joint = { ...puffs(10, '#ff8a4a'), x: p.x, z: p.z, phase: n * 1.35, hit: 0, glow }
          joint.root.position.set(x, y, z)
          joint.root.add(glow)
          this.root.add(joint.root)
          return joint
        }),
      }
    })
    this.total = this.legs.reduce((sum, leg) => sum + leg.fog.length, 0)
    this.pulses = new T.InstancedMesh(new T.SphereGeometry(0.075, 10, 8), new T.MeshBasicMaterial({ color: '#ffd98a' }), 9)
    this.pulses.frustumCulled = false
    this.root.add(cables.build(), props.build(assets), this.pulses)
  }

  get caught() { return this.legs.reduce((sum, leg) => sum + leg.fog.filter(bank => bank.caught).length, 0) }
  get boosted() { return this.boost > 0 }
  get scalded() { return this.scald > 0 }

  steamAhead(index: number, player: Point) {
    const leg = this.legs[index]
    return leg.joints.some(joint => distance(player, leg.to) > distance(joint, leg.to) - steamRadius)
  }

  // Undefined leaves the runner's ordinary walk and sprint speeds alone.
  pace(sprint: boolean) {
    if (this.scald > 0) return 2.4
    if (this.boost > 0) return sprint ? 11.4 : 6.4
  }

  reset(leg = 0) {
    this.clock = this.boost = this.scald = 0
    for (const { fog, joints } of this.legs.slice(leg)) {
      for (const bank of fog) bank.caught = false
      for (const joint of joints) joint.hit = 0
    }
  }

  private ground(p: Point, lift = 0): XYZ { return [p.x, this.city.ground(p) + lift, p.z] }

  step(dt: number, index: number, player: Point, lift: number): 'fog' | 'steam' | undefined {
    this.clock += dt
    this.boost = Math.max(0, this.boost - dt)
    this.scald = Math.max(0, this.scald - dt)
    const leg = this.legs[index]
    for (const bank of leg.fog) Object.assign(bank, along(leg, bank.at, Math.sin(this.clock * 1.15 + bank.phase) * 1.1))
    for (const joint of leg.joints) {
      joint.hit = Math.max(0, joint.hit - dt)
      const t = (this.clock + joint.phase) % cycle
      if (t < warning || t > burst || joint.hit || lift > 0.4 || distance(player, joint) > steamRadius) continue
      joint.hit = burst - warning
      this.scald = scaldTime
      this.boost = 0
      return 'steam'
    }
    const bank = leg.fog.find(bank => !bank.caught && distance(player, bank) < fogRadius)
    if (!bank) return
    bank.caught = true
    this.boost = boostTime
    this.scald = 0
    return 'fog'
  }

  animate(time: number, dt: number, index: number, eye: Point) {
    for (const [i, leg] of this.legs.entries()) {
      for (const bank of leg.fog) {
        bank.root.position.set(...this.ground(bank))
        const fade = bank.root.userData.fade = mix(bank.root.userData.fade ?? 1, bank.caught || i < index ? 0 : 1, Math.min(1, dt * 9))
        bank.root.visible = fade > 0.02
        // Thin the bank around the camera so running through never hides the route.
        const clear = smoothstep(3, 8, distance(eye, bank))
        for (const [n, puff] of bank.puffs.entries()) {
          const angle = n * 2.4 + time * 0.35
          const ring = n ? 0.55 + 0.4 * Math.sin(n * 5.1) : 0
          puff.position.set(Math.cos(angle) * ring, 0.75 + 0.17 * n + 0.12 * Math.sin(time * 1.4 + n), Math.sin(angle) * ring)
          puff.scale.setScalar((1.35 + 0.1 * n + 0.3 * Math.sin(n * 3.3 + time)) * (1.4 - 0.4 * fade))
          puff.material.rotation = n + time * 0.2
          puff.material.opacity = 0.46 * fade * clear
        }
      }
      for (const joint of leg.joints) {
        const t = (this.clock + joint.phase) % cycle
        const active = i === index
        const venting = active && t > warning && t < burst + 0.3
        const building = active && t <= warning ? t / warning : 0
        joint.glow.material.opacity = venting ? 0.5 : building ** 2 * (0.3 + 0.12 * Math.sin(time * 26))
        for (const [n, puff] of joint.puffs.entries()) {
          const rise = (time * 1.9 + n * 0.1) % 1
          const size = venting ? 1 : 0.22 + 0.2 * building
          puff.position.set(Math.sin(n * 4.4) * 0.35 * rise, 0.15 + rise * 2.9 * size, Math.cos(n * 4.4) * 0.35 * rise)
          puff.scale.setScalar((0.35 + 1.7 * rise) * size)
          puff.material.rotation = n + time * 0.6
          puff.material.opacity = (1 - rise) * (venting ? 0.85 : active ? 0.4 : 0.12)
        }
      }
    }
    // Current flows down the live cable toward the next rack.
    const live = this.legs[index]
    this.pulses.visible = !!live
    if (!live) return
    for (let i = 0; i < this.pulses.count; i++) {
      this.node.position.set(...this.ground(along(live, (i / this.pulses.count + time * 0.16) % 1), 0.07))
      this.node.updateMatrix()
      this.pulses.setMatrixAt(i, this.node.matrix)
    }
    this.pulses.instanceMatrix.needsUpdate = true
  }
}
