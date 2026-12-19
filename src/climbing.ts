import * as T from 'three'
import type { Runner } from './runner'
import { frameShot, type Crew, type Objective } from './assignment'
import { faceZ, mat, traverse } from './boulders'
import type { BoulderingGym } from './gym'
import { mix, smoothstep } from './math'
import { gripBar, twoBone } from './reach'

// Each stance on the yellow V1 lists the root above the pad followed by
// the two footholds and two handholds, left first. Reuse jugs as footholds.
const stances = [
  { x: -0.053, y: 0.075, holds: [0, 1, 2, 3] },
  { x: 0.18, y: 0.335, holds: [5, 1, 2, 4] },
  { x: 0.31, y: 0.695, holds: [5, 7, 6, 4] },
  { x: 0.14, y: 0.886, holds: [5, 7, 8, 4] },
  { x: 0.046, y: 1.129, holds: [2, 7, 8, 9] },
  { x: 0.146, y: 1.602, holds: [10, 3, 8, 11] },
  { x: 0.102, y: 1.884, holds: [10, 4, 13, 11] },
  { x: 0.031, y: 2.23, holds: [12, 6, 13, 14] },
]

function climberFoot(runner: Runner, side: 'Left' | 'Right') {
  const joint = (suffix: string) => runner.model.getObjectByName(side + suffix)!
  const thigh = joint('UpLeg'), knee = joint('Leg'), ankle = joint('Foot')
  const solve = twoBone(thigh, knee, ankle)
  const target = new T.Vector3(), bend = new T.Vector3()
  const orientation = new T.Quaternion(), parent = new T.Quaternion()
  const sign = side === 'Left' ? -1 : 1
  return (hold: T.Vector3) => {
    ankle.getWorldQuaternion(orientation)
    bend.set(sign * 1.35, 0.1, -0.48).transformDirection(runner.root.matrixWorld)
    target.set(sign * 0.048, 0.148, 0.153).applyQuaternion(runner.root.quaternion).add(hold)
    solve(target, bend)
    ankle.quaternion.copy(knee.getWorldQuaternion(parent)).invert().multiply(orientation)
  }
}

export class Climb {
  private crew: Crew
  private gym: BoulderingGym
  private feet
  private hands
  private targets = Array.from({ length: 4 }, () => new T.Object3D())
  private step = 0
  private elapsed = 0
  private fall = 0
  private height = 0
  private slipped = false

  constructor(crew: Crew, gym: BoulderingGym) {
    this.crew = crew
    this.gym = gym
    const { runner } = crew
    const sides = ['Left', 'Right'] as const
    this.feet = sides.map(side => climberFoot(runner, side))
    this.hands = sides.map(side => gripBar(runner.model, side, new T.Vector3()))
  }

  start() {
    const { runner } = this.crew
    this.step = this.elapsed = this.fall = 0
    this.slipped = false
    runner.travel(this.gym.point(0, faceZ + 0.45), this.gym.yaw)
    runner.pose('listen', 0, 0.24)
    runner.leftGrip = () => {
      this.feet[0](this.targets[0].position)
      this.feet[1](this.targets[1].position)
      this.hands[0](this.targets[2])
    }
    runner.rightGrip = () => this.hands[1](this.targets[3])
    this.move()
  }

  private get timing() {
    const phase = Math.max(0, this.elapsed - 0.74) / (1.54 - this.step * 0.074)
    return { cursor: 1 - Math.abs(phase % 2 - 1), center: this.step % 2 ? 0.42 : 0.63, tolerance: 0.16 }
  }

  get task(): Objective {
    const task: Objective = {
      title: 'Orbit Bouldering', goal: 'Reach on green. Follow the yellow holds.',
      progress: this.step / (stances.length - 1), actionOnly: true,
    }
    if (!this.fall && this.step < stances.length - 1 && this.elapsed >= 0.74) {
      task.timing = this.timing
      task.prompt = 'Reach'
    }
    if (this.slipped) task.goal = 'Lost your grip. Try again from the mat.'
    return task
  }

  private move() {
    const { gym, step, targets, crew: { runner } } = this
    const before = stances[Math.max(0, step - 1)]
    const next = stances[step]
    const t = smoothstep(0.09, 0.7, this.elapsed)
    // Push from the foot, transfer weight, then reach. Stationary hands
    // and shoes stay planted in wall space as the hips change position.
    const x = mix(before.x, next.x, t)
    const z = faceZ + 0.391 + Math.sin(this.elapsed * 2.86) * 0.016
    const p = gym.point(x, z)
    runner.lift = mat + mix(before.y, next.y, t)
    runner.position.set(p.x, gym.floor + runner.lift, p.z)
    for (const [i, target] of targets.entries()) {
      const [ax, ay] = traverse[before.holds[i]]
      const [bx, by] = traverse[next.holds[i]]
      const amount = i < 2 ? smoothstep(0, 0.43, this.elapsed) : smoothstep(0.21, 0.72, this.elapsed)
      const arc = before.holds[i] === next.holds[i] ? 0 : 0.121 * Math.sin(Math.PI * amount)
      const depth = next.holds[i] === 14 ? 0.13 : 0.081
      const point = gym.point(mix(ax, bx, amount), faceZ + depth + arc)
      target.position.set(point.x, gym.floor + mat + mix(ay, by, amount) + (i < 2 ? 0 : 0.046), point.z)
      target.rotation.y = -gym.yaw
      target.updateMatrixWorld()
    }
    runner.attention = targets[step % 2 ? 3 : 2].position
  }

  update(dt: number, reach: boolean) {
    const { runner, sound } = this.crew
    this.elapsed += dt
    if (!this.fall) {
      this.move()
      if (this.step === stances.length - 1) {
        if (this.elapsed < 1.38) return
      } else {
        if (!reach || this.elapsed < 0.74) return
        const { cursor, center, tolerance } = this.timing
        if (Math.abs(cursor - center) <= tolerance) {
          this.step++
          this.elapsed = 0
          sound.play('grip', 0.29, 0.92 + this.step * 0.046)
          return
        }
        this.slipped = true
      }
      this.detach()
      this.height = runner.lift
      runner.pose('jump', 0.11, 1, 0.49)
    }
    const duration = Math.sqrt(2 * this.height / 9.81)
    this.fall += dt
    const point = this.gym.point(0, faceZ + 0.4 + smoothstep(0, duration, this.fall) * 0.86)
    runner.lift = Math.max(0, this.height - 4.905 * this.fall ** 2)
    runner.position.set(point.x, this.gym.floor + runner.lift, point.z)
    if (this.fall < duration) return
    if (this.fall - dt < duration) {
      sound.play('foley', 0.8, 0.76)
      runner.pose('idle', 0.19)
    }
    if (this.fall > duration + 0.55) return this.slipped ? 'retry' : 'done'
  }

  detach() {
    this.crew.runner.leftGrip = this.crew.runner.rightGrip = undefined
  }

  camera(camera: T.PerspectiveCamera) {
    const { gym, crew: { runner } } = this
    const eye = gym.point(1.24 - 0.33 * runner.lift, faceZ + 4.45)
    return frameShot(camera, eye, gym.floor + 1.23 + runner.lift * 0.64,
      gym.point(0, faceZ + 0.22), gym.floor + runner.lift + 1.03, camera.aspect < 1 ? 57 : 43)
  }
}
