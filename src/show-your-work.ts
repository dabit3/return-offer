import * as T from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import type { Collision, Obstacle } from './collision'
import { FounderStation } from './founder-station'
import { angleDelta, distance, mix, offset, smoothstep } from './math'
import { Railcar } from './railcar'
import { backup, deadline, ReceiptReview } from './receipt-review'

const goals = {
  mask: 'Cover the private details. Leave the proof showing.',
  trace: 'Check every copy at day 30.',
  rewind: 'Trace the surviving copy to its source.',
  verify: 'Watch every copy get deleted.',
}

export class ShowYourWork extends FounderStation {
  private review?: ReceiptReview
  private projector = new T.Group()
  private lens = new T.Vector3()
  // Streetcars wait up both lines, or one could cross the shot and hide the desk.
  // They check the city's collisions; a verified run swaps the crew's for its own.
  private streets: Collision
  private railStops: Obstacle[]

  protected get intro() {
    return 'A customer’s compliance guy wants to inspect order H-204. He has no hobbies. Cover the private details, then prove every copy is gone after thirty days.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'showyourwork', name: 'Show Your Work', area: 'Ferry Plaza', type: 'story',
      x: 4944, z: -3897, yaw: Math.PI / 4, payout: 0, result: 'Enterprise readiness verified',
      brief: 'Cover the private details on order H-204. Prove every copy is gone after 30 days.',
    }, 'toni', 'incident', '#96dbed', 'ENTERPRISE REVIEW')
    this.streets = crew.collision
    this.railStops = [[-0.72, -19.5], [-2.36, 19.9]].map(([forward, side]) =>
      ({ ...offset(this.job, this.job.yaw!, forward, side), yaw: 0, radius: 0.4, halfLength: 0.4 }))
    const body = new T.Mesh(new T.BoxGeometry(0.4, 0.16, 0.22), new T.MeshStandardMaterial({ color: 0x182329 }))
    const lamp = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.05, 24), new T.MeshBasicMaterial({ color: 0x96edff }))
    lamp.rotation.x = Math.PI / 2
    lamp.position.z = 0.13
    this.projector.add(body, lamp)
    this.set.add(this.projector)
  }

  // Stand left of centre, so Miles's head doesn't cover the title on the way in.
  protected override get approach() { return offset(super.approach, this.job.yaw!, 0, -1.15) }

  protected reset() {
    this.review = undefined
    const yaw = this.job.yaw!
    const { objects, railStops } = this.streets
    for (const car of objects) {
      if (!(car instanceof Railcar) || distance(car, this.job) > 40) continue
      car.root.visible = false
      objects.delete(car)
    }
    for (const stop of this.railStops) railStops.add(stop)
    const mount = offset(this.job, yaw, -0.22, -0.6)
    this.projector.position.set(mount.x, this.crew.city.ground(mount) + 2.15, mount.z)
    this.projector.rotation.y = -yaw
    this.projector.localToWorld(this.lens.set(0, 0, 0.16))
  }

  override leave() {
    for (const stop of this.railStops) this.streets.railStops.delete(stop)
    super.leave()
  }

  protected open() {
    this.review = new ReceiptReview()
    this.updateScreen('H-204  /  PRIVATE PREVIEW')
  }

  protected override get working() {
    return this.review?.stage !== 'verify'
  }

  protected get work(): Omit<Objective, 'title'> {
    const review = this.review!
    const { stage, day } = review
    const canStamp = stage === 'rewind' && day === backup.start
    return {
      goal: canStamp ? 'Set the backup to expire on day 30.' : goals[stage], actionOnly: true, feedback: this.hint,
      progress: stage === 'mask' ? 0 : stage === 'trace' ? 0.5 + 0.25 * day / deadline
        : stage === 'rewind' ? 0.75 : 0.75 + 0.25 * (day - backup.start) / (deadline - backup.start),
      receipt: { review, lens: this.lens },
      prompt: stage === 'mask' ? 'Project proof' : canStamp ? 'Stamp expiry' : undefined,
    }
  }

  protected interact(dt: number) {
    const review = this.review!
    const { controls, sound } = this.crew
    if (review.stage === 'mask') {
      const repeating = review.repeating
      const feedback = review.slide(dt, controls)
      if (feedback !== undefined) {
        if (feedback) {
          // A drag previews the blocked square every frame; judge it on release.
          if (controls.swipe && !controls.swipe.ended) this.hint = feedback
          else this.rejectMove(feedback, repeating)
        } else {
          this.hint = ''
          sound.play('turn', 0.45)
        }
      }
      if (!this.use) return
      const [leak] = review.exposed, [covered] = review.hiddenProof
      if (leak || covered) return this.reject('Not sent · ' + [leak && leak.label + ' exposed',
        covered && covered.label + ' hidden'].filter(Boolean).join(' · '))
      this.hint = ''
      controls.swipe = undefined
      review.stage = 'trace'
      sound.play('ding')
      this.updateScreen('ACCESS PROOF  /  SENT')
      return
    }
    if (review.stage === 'verify') {
      review.verify(this.clock)
      if (this.clock >= 2.6) this.succeed('DAY 30  /  0 COPIES LEFT',
        'They signed off. The compliance guy asked to keep a copy. I said that’s the one thing he can’t have, and he teared up. Go meet the Series A investors.')
      return
    }
    const { stage, day } = review
    review.scrub(dt, controls)
    if (review.day !== day) this.hint = ''
    if (review.stage !== stage) {
      sound.play('decline', 0.65)
      this.updateScreen('DAY 30  /  1 COPY LEFT')
      return
    }
    if (!this.use) return
    if (review.stage === 'trace') return this.reject('Check day 30 first')
    if (review.day !== backup.start) return this.reject(review.day > backup.start
      ? 'Rewind to the backup’s first day' : 'Scrub forward to the backup’s first day')
    this.hint = ''
    this.clock = 0
    review.verify(0)
    sound.play('click')
    this.updateScreen('EXPIRY SET  /  REPLAYING')
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running') return false
    if (this.phase === 'walk') return this.arrival(cam)
    if (!this.review) return false
    const yaw = this.job.yaw!
    const floor = this.crew.city.ground(this.job)
    if (this.crew.sound.speaking) {
      if (cam.aspect >= 1.35)
        return frameShot(cam, offset(this.job, yaw, -2.2, 0.42), floor + 1.56, offset(this.job, yaw, 0, -0.76), floor + 1.47, 39)
      // Step back until the whole screen and Toni fit across a narrower view.
      const fov = cam.aspect < 1 ? 56 : 43
      const back = 1.6 / (Math.tan(fov * Math.PI / 360) * cam.aspect) + 0.2
      return frameShot(cam, offset(this.job, yaw, -back, -0.8), floor + 1.56, offset(this.job, yaw, 0, -0.95), floor + 1.3, fov)
    }
    const center = offset(this.job, yaw, -0.62, -0.65)
    const focus = offset(center, yaw - 0.94, 0, cam.aspect > 1.35 ? cam.aspect * 0.94 : 0)
    const eye = offset(focus, yaw - 0.94, -4.4)
    return frameShot(cam, eye, floor + 1.71, focus, floor + 1.28, 43)
  }

  // A phone's shoulder view is too narrow for the title, so it eases back to fit the desk as Miles arrives.
  // Turning the camera hands back the normal view, because walking always follows that heading.
  private arrival(cam: T.PerspectiveCamera) {
    const { runner, city } = this.crew
    if (this.phase !== 'walk' || cam.aspect >= 1 || runner.firstPerson) return false
    const near = (1 - smoothstep(0.85, 2.8, distance(runner.position, this.approach)))
      * (1 - smoothstep(0.1, 0.5, Math.abs(angleDelta(runner.yawView, this.job.yaw!))))
    if (!near) return false
    runner.camera(cam, 1 / 60, false)
    const { position, quaternion, fov } = cam
    const from = position.clone(), facing = quaternion.clone()
    const yaw = this.job.yaw!, floor = city.ground(this.job)
    frameShot(cam, offset(this.job, yaw, -7.2, -1.3), floor + 1.75, offset(this.job, yaw, 0, -1.55), floor + 1.1, 60)
    position.lerpVectors(from, position.clone(), near)
    quaternion.slerpQuaternions(facing, quaternion.clone(), near)
    cam.fov = mix(fov, 60, near)
    cam.updateProjectionMatrix()
    return true
  }
}
