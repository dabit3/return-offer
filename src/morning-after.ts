import * as T from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import type { Job } from './career'
import { atPlaza, buildEvidence, carts, couriers, entrance, evidence, ownerBoard, pickup, plaza, type Evidence } from './ferry-evidence'
import { bearing, clamp, distance } from './math'
import { printAspect, viewfinderSize } from './viewfinder'
import { spoken } from './voice'

export const morningAfterJob: Job = {
  id: 'morningafter', name: 'The Morning After', area: 'Ferry Plaza', type: 'story',
  ...plaza, payout: 0, result: 'Customer timeline reconstructed',
  brief: 'Photograph three clues at Ferry Plaza that contradict the recovery dashboard.',
}

const lines = [
  spoken('Priya', 'The dashboard says we’re fine. Photograph the dates, both robots and the owner board. Any order.'),
  spoken('Priya', 'Two robots. No owner. You’re running the next handoff, Miles. Meet Carmen in South Park.'),
]

const aperture = .52 / printAspect
const fov = (tan: number) => T.MathUtils.radToDeg(2 * Math.atan(tan))

export class MorningAfter extends Assignment {
  private phase: 'walk' | 'aim' | 'snap' | 'review' = 'walk'
  private scene?: ReturnType<typeof buildEvidence>
  private shots = new Map<Evidence, HTMLCanvasElement>()
  private subject = evidence[0]
  private lens = new T.PerspectiveCamera(fov(aperture), printAspect, .1, 20)
  private pan = 0
  private tilt = 0
  private walkYaw = 0
  private hint = ''

  constructor(crew: Crew) {
    super(crew, morningAfterJob, 'priya', lines, 'valley', ['take', 'flash', 'decline', 'ding'])
  }

  override get spawn() { return entrance }

  protected begin() {
    this.phase = 'walk'
    this.hint = ''
    this.shots.clear()
    if (!this.scene) {
      this.scene = buildEvidence(this.crew.assets, this.crew.city.ground(plaza))
      this.set.add(this.scene.root)
    } else this.scene.update()
    this.block(plaza, .34)
    for (const item of evidence) {
      if (item === couriers) continue
      this.block(atPlaza(item.center.x, -.08), 1.5, .3, plaza.yaw).height = 2.3
    }
    const middle = pickup.getCenter(new T.Vector3()), size = pickup.getSize(new T.Vector3())
    this.block(atPlaza(middle.x, middle.z), size.x / 2, size.z / 2, plaza.yaw).height = size.y
    for (const cart of carts) this.block(atPlaza(cart.x, cart.z), .4, .55, plaza.yaw - cart.yaw).height = 1.4
    this.say(1)
  }

  private get closest() {
    const p = this.crew.runner.position
    let near: Evidence | undefined
    let range = Infinity
    for (const item of evidence) {
      if (this.shots.has(item)) continue
      const d = distance(p, atPlaza(item.center.x, item.center.z))
      if (d < range) {
        near = item
        range = d
      }
    }
    return { near, range }
  }

  protected override get interactive() {
    return this.phase === 'walk' || this.phase === 'aim'
  }

  protected get task(): Objective {
    const title = this.job.name
    if (this.phase === 'review') return { title, goal: '', dialogue: true }
    const goal = 'Find the lie   ·   ' + this.shots.size + '/' + evidence.length + ' photos'
    const progress = this.shots.size / evidence.length
    if (this.phase === 'walk') {
      const { near, range } = this.closest
      const detail = evidence.filter(item => !this.shots.has(item)).map(item => item.name).join('   /   ')
      const ready = near && range <= 5.4
      return {
        title, goal, progress, detail: near === this.subject && this.hint || 'Find: ' + detail,
        prompt: ready ? 'Frame ' + near.name.toLowerCase() : undefined,
        destination: near?.approach, direct: true, lift: 1,
      }
    }
    const snapped = this.phase === 'snap'
    const item = this.subject
    return {
      title, goal, progress, detail: item.clue,
      viewfinder: this.hint ? 'aim' : 'locked', actionOnly: true,
      prompt: snapped ? undefined : 'Take photo',
      cue: this.hint ? { text: this.hint, warning: true } : snapped ? { text: item.time + '  /  ' + item.finding } : undefined,
      snapshot: snapped && this.clock === 0 ? this.shots.get(item) : undefined,
      flash: snapped && this.clock > 0 ? Math.max(0, 1 - this.clock * 5) : 0,
    }
  }

  private get localPosition() {
    return this.scene!.root.worldToLocal(this.crew.runner.position.clone())
  }

  private frame(p: T.Vector3) {
    const { center, corners } = this.subject
    const yaw = bearing(p, center) + this.pan
    const eye = this.lens.position.copy(p)
    eye.y += 1.42
    eye.x += .4 * Math.sin(yaw)
    eye.z -= .4 * Math.cos(yaw)
    const pitch = Math.atan2(center.y - eye.y, distance(eye, center)) + this.tilt
    this.lens.rotation.set(pitch, -yaw, 0, 'YXZ')
    this.lens.updateMatrixWorld()
    this.lens.focus = eye.distanceTo(center)

    if (eye.z <= center.z || Math.abs(eye.x - center.x) > (eye.z - center.z) * 1.1) return 'Move in front of the subject'
    if (this.subject === couriers) {
      const ray = new T.Ray(eye), hit = new T.Vector3()
      for (const point of corners) {
        ray.lookAt(point)
        if (ray.intersectBox(pickup, hit) && eye.distanceTo(hit) < eye.distanceTo(point)) return 'Move right past the striped stall'
      }
    }
    if (this.lens.focus > 4.35) return 'Step closer for a clear shot'
    for (const point of corners) {
      const { x, y, z } = point.clone().project(this.lens)
      if (Math.abs(x) > 1 || Math.abs(y) > 1 || Math.abs(z) > 1) {
        return Math.abs(this.pan) + Math.abs(this.tilt) > .08 ? 'Center the shot' : 'Step back to fit both'
      }
    }
    return ''
  }

  protected play(dt: number) {
    const { runner, controls, sound } = this.crew
    for (const robot of this.scene!.robots) robot.animate(this.elapsed, 0, 0)
    this.contact.pose(sound.speaking ? 'talk' : 'idle')
    if (this.phase === 'review') {
      this.face(dt, this.job, 'idle')
      if (this.clock > 3.5 && !sound.speaking) this.finish()
      return
    }
    if (this.phase === 'walk') {
      this.walk(dt)
      if (this.clock > 2.8) this.hint = ''
      if (!this.use) return
      const { near, range } = this.closest
      if (!near || range > 5.4) return
      this.subject = near
      this.walkYaw = runner.yawView
      this.pan = this.tilt = 0
      this.phase = 'aim'
      this.hint = this.frame(this.localPosition)
      sound.play('take')
      return
    }
    const target = atPlaza(this.subject.center.x, this.subject.center.z)
    if (this.phase === 'aim') {
      this.pan = clamp(this.pan + controls.lookX + controls.turn * dt * 1.3, -.65, .65)
      this.tilt = clamp(this.tilt - controls.lookY, -.4, .4)
      runner.yawView = bearing(runner.position, target) + this.pan
      runner.move(dt, controls)
      this.hint = this.frame(this.localPosition)
      if (!this.use) return
      this.phase = 'snap'
      this.clock = 0
      sound.play('flash', .85)
      if (this.hint) {
        this.mistake()
        sound.play('decline', .5)
      } else this.shots.set(this.subject, document.createElement('canvas'))
      return
    }
    this.face(dt, target, 'idle')
    if (this.clock < .9) return
    runner.yawView = this.walkYaw
    this.clock = 0
    if (this.shots.size < evidence.length) {
      this.phase = 'walk'
      return
    }
    this.phase = 'review'
    this.scene!.update(this.shots)
    sound.play('ding')
    this.say(2)
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running' || this.phase === 'walk') return false
    const root = this.scene!.root
    if (this.phase === 'review') {
      const board = ownerBoard.center
      const y = root.position.y + board.y
      return frameShot(cam, atPlaza(board.x, 2), y, atPlaza(board.x, 0), y, fov(Math.max(.72, .92 / cam.aspect)))
    }
    cam.position.copy(this.lens.position).applyMatrix4(root.matrixWorld)
    cam.quaternion.copy(root.quaternion).multiply(this.lens.quaternion)
    cam.focus = this.lens.focus
    cam.fov = fov(aperture / viewfinderSize(cam.aspect, 1).h)
    cam.updateProjectionMatrix()
    return true
  }
}
