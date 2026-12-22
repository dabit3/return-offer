import { Vector3, type PerspectiveCamera } from 'three'
import type { City } from './city'
import type { Collision, Obstacle } from './collision'
import { angleDelta, damp, mix, offset, type Point } from './math'

export interface Follow {
  city: City
  collision: Collision
  position: Vector3
  floor: number
  chest: number
  head: number
  // Point the shoulder is measured from, a little ahead of Miles at speed.
  center: Point
  shoulder: number
  radius: number
  yaw: number
  pitch: number
  roll: number
}

// Where the camera stands: which shoulder, how far it swings around Miles,
// and whether it climbs over him when there is no room behind.
interface Perch { shoulder: number, swing: number, above?: boolean, cost: number }

const home: Perch = { shoulder: 1, swing: 0, cost: 0 }
const perches: Perch[] = [
  home,
  { shoulder: -1, swing: 0, cost: .15 },
  ...[.35, -.35, .7, -.7].flatMap(swing =>
    [1, -1].map(shoulder => ({ shoulder, swing, cost: .2 + 1.3 * Math.abs(swing) }))),
  { shoulder: 0, swing: 0, above: true, cost: .9 },
]
const tight = .55, crowded = 1.15, roomy = 1.7
const far = 10

export class FollowCamera {
  private perch = home
  private distance = far
  private settled = 0
  private inside = false
  private stuck = false
  private shift = new Vector3()
  private shiftYaw = 0
  private shiftPitch = 0
  private spot = new Vector3()
  private bodies: Obstacle[] = []
  // Last frame's view, measured from Miles.
  private seen = { at: new Vector3(), yaw: 0, pitch: 0 }

  reset() {
    this.perch = home
    this.distance = far
    this.settled = 1
    this.inside = this.stuck = false
    this.shift.setScalar(0)
    this.shiftYaw = this.shiftPitch = 0
  }

  // Cast from inside the player capsule. Near a parked car the shoulder
  // offset alone can put the start of a parallel camera ray inside the car.
  private frame(view: Follow, perch: Perch, nudge = 0) {
    const { position, chest, head, city } = view
    const yaw = view.yaw + perch.swing + nudge
    const behind = perch.above ? .06 : view.radius * Math.cos(view.pitch)
    const eye = offset(perch.above ? position : offset(view.center, yaw, 0, view.shoulder * perch.shoulder), yaw, -behind)
    const height = perch.above ? head + 1.6
      : Math.max(chest - view.radius * Math.sin(view.pitch), city.ground(eye, view.floor) + .36)
    const length = Math.max(.001, Math.hypot(eye.x - position.x, eye.z - position.z, height - head))
    const steps = Math.max(1, Math.ceil(length / .24))
    let clear = length
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      if (!this.blocked(view, mix(position.x, eye.x, t), mix(head, height, t), mix(position.z, eye.z, t))) continue
      clear = length * (i - 1) / steps
      break
    }
    return { perch, eye, height, yaw, behind, length, clear }
  }

  private blocked(view: Follow, x: number, y: number, z: number) {
    const p = { x, z }
    return view.collision.cameraBlocked(p, y - view.city.ground(p), undefined, this.bodies)
  }

  private place(view: Follow, { perch, eye, height, yaw, behind, length }: ReturnType<FollowCamera['frame']>, distance: number) {
    const t = distance / length
    const at = new Vector3(mix(view.position.x, eye.x, t), mix(view.head, height, t), mix(view.position.z, eye.z, t))
    const pitch = perch.above ? Math.atan2(view.chest - at.y, 1) + view.pitch * .5
      : view.pitch > 0 ? view.pitch : Math.atan2(view.chest - height, behind)
    return { at, yaw, pitch }
  }

  // The room left after a small turn either way, to pass over a gap the next step would close.
  private steady(view: Follow, perch: Perch) {
    return perch.above ? Infinity : Math.min(this.frame(view, perch, -.15).clear, this.frame(view, perch, .15).clear)
  }

  private choose(view: Follow, now: ReturnType<FollowCamera['frame']>) {
    if (this.perch !== home) {
      const back = this.frame(view, home), enough = Math.min(roomy, back.length * .95)
      if (back.clear > enough && this.steady(view, home) > enough) return back
    }
    if (now.clear > Math.min(crowded, now.length * .9)) return now
    let best = now, score = Math.min(now.clear, roomy) - now.perch.cost + (now.clear < tight ? -.3 : .3)
    for (const perch of perches) {
      const shot = this.frame(view, perch)
      let value = Math.min(shot.clear, roomy) - perch.cost
      if (value <= score) continue
      value = Math.min(value, this.steady(view, perch) - perch.cost)
      if (value <= score) continue
      best = shot
      score = value
    }
    return best
  }

  // False when there is no room anywhere for a camera outside Miles.
  update(cam: PerspectiveCamera, view: Follow, dt: number) {
    const fresh = this.distance === far
    this.bodies = view.collision.around(view.position, view.radius + 2)
    let shot = this.frame(view, this.perch)
    // Pull in immediately at an obstacle, then settle back over the shoulder.
    this.distance = Math.min(shot.clear, damp(this.distance, shot.clear, 7.5, dt))
    this.settled += dt
    // Hold each choice for a moment, so the view never flicks between two.
    if (this.settled > .3 || shot.clear < tight && !this.stuck) {
      const crowdedOut = shot.clear < crowded
      const next = this.choose(view, shot)
      if (next.perch !== this.perch) {
        // Glide from the last frame's view, not from the spot against the obstacle.
        const to = this.place(view, next, next.clear)
        if (!fresh) {
          this.shift.copy(view.position).add(this.seen.at).sub(to.at)
          this.shiftYaw = angleDelta(to.yaw, this.seen.yaw)
          this.shiftPitch = this.seen.pitch - to.pitch
          this.settled = 0
        }
        this.perch = next.perch
        this.stuck = false
        this.distance = next.clear
        shot = next
      } else if (crowdedOut) {
        // Nothing better yet, so look again shortly.
        this.settled = .2
        this.stuck = true
      }
    }
    const { at, yaw, pitch } = this.place(view, shot, this.distance)
    this.shift.multiplyScalar(Math.exp(-7 * dt))
    this.shiftYaw = damp(this.shiftYaw, 0, 7, dt)
    this.shiftPitch = damp(this.shiftPitch, 0, 7, dt)
    this.spot.copy(at).add(this.shift)
    // A wall in the way of the glide makes it one clean cut.
    if (this.blocked(view, this.spot.x, this.spot.y, this.spot.z)) this.shift.setScalar(this.shiftYaw = this.shiftPitch = 0)
    cam.position.copy(at).add(this.shift)
    this.seen.at.copy(cam.position).sub(view.position)
    this.seen.yaw = yaw + this.shiftYaw
    this.seen.pitch = pitch + this.shiftPitch
    cam.rotation.set(this.seen.pitch, -this.seen.yaw, view.roll, 'YXZ')
    this.inside = this.distance < (this.inside ? .8 : tight)
    return !this.inside
  }
}
