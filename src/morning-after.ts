import * as T from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import type { Job } from './career'
import { atPlaza, boards, buildEvidence, carts, couriers, decoys, deliveredCart, entrance, evidence, ownerBoard, pickup, plaza, type Evidence, type Subject } from './ferry-evidence'
import { bearing, clamp, distance } from './math'
import { inFrame, printAspect, viewfinderSize } from './viewfinder'
import { spoken } from './voice'

export const morningAfterJob: Job = {
  id: 'morningafter', name: 'The Morning After', area: 'Ferry Plaza', type: 'story',
  ...plaza, payout: 0, result: 'Customer timeline reconstructed',
  brief: 'A customer got yesterday’s lunch, twice, and no reply. Photograph what caused each problem.',
}

const lines = [
  spoken('Priya', 'The dashboard says we’re fine. A customer got yesterday’s lunch, twice, and nobody replied. He’s either poisoned or a power user. We got three things wrong. Get me a photo of what caused each one.'),
  spoken('Priya', 'There were two robots, and nobody was in charge of either one. So we’re a normal company. You’re in charge now, Miles. Meet Carmen in South Park.'),
]

const subjects: Subject[] = [...evidence, ...decoys]
const reach = 5.4
const isEvidence = (item: Subject): item is Evidence => 'complaint' in item

const aperture = .52 / printAspect
const fov = (tan: number) => T.MathUtils.radToDeg(2 * Math.atan(tan))

export class MorningAfter extends Assignment {
  private phase: 'walk' | 'aim' | 'snap' | 'review' = 'walk'
  private scene?: ReturnType<typeof buildEvidence>
  private shots = new Map<Evidence, HTMLCanvasElement>()
  private ruledOut = new Set<Subject>()
  private subject: Subject = evidence[0]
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
    this.ruledOut.clear()
    if (!this.scene) {
      this.scene = buildEvidence(this.crew.assets, this.crew.city.ground(plaza))
      this.set.add(this.scene.root)
    } else this.scene.update()
    this.block(plaza, .34)
    for (const { x, z } of boards) this.block(atPlaza(x, z - .08), 1.5, .3, plaza.yaw).height = 2.3
    const middle = pickup.getCenter(new T.Vector3()), size = pickup.getSize(new T.Vector3())
    this.block(atPlaza(middle.x, middle.z), size.x / 2, size.z / 2, plaza.yaw).height = size.y
    for (const cart of [...carts, deliveredCart]) this.block(atPlaza(cart.x, cart.z), .4, .55, plaza.yaw - cart.yaw).height = 1.4
    this.say(1)
  }

  private get closest() {
    const p = this.crew.runner.position
    let near: Subject | undefined
    let range = Infinity
    for (const item of subjects) {
      if (isEvidence(item) && this.shots.has(item) || this.ruledOut.has(item)) continue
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
    const goal = 'Photograph the causes   ·   ' + this.shots.size + '/' + evidence.length
    const progress = this.shots.size / evidence.length
    if (this.phase === 'walk') {
      const complaints = evidence.filter(item => !this.shots.has(item)).map(item => item.complaint).join('   /   ')
      const lost = distance(this.crew.runner.position, plaza) > 20
      return {
        title, goal, progress, detail: this.hint || complaints,
        prompt: this.closest.range <= reach ? 'Raise camera' : undefined,
        destination: lost ? entrance : undefined, direct: true, lift: 1,
      }
    }
    const snapped = this.phase === 'snap'
    const item = this.subject
    return {
      title, goal, progress, detail: 'Is this a cause? If not, back away.',
      viewfinder: this.hint ? 'aim' : 'locked', actionOnly: true,
      prompt: snapped ? undefined : 'Take photo',
      cue: this.hint ? { text: this.hint, warning: true } : !snapped ? undefined
        : isEvidence(item) ? { text: item.time + '  /  ' + item.finding } : { text: item.finding, warning: true },
      snapshot: snapped && this.clock === 0 && isEvidence(item) ? this.shots.get(item) : undefined,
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
    const ahead = new T.Ray(eye.clone(), new T.Vector3(Math.sin(yaw), 0, -Math.cos(yaw)))
    const wall = ahead.intersectBox(pickup.clone().expandByScalar(.12), new T.Vector3())
    ahead.at(Math.min(.4, wall?.distanceTo(eye) ?? .4), eye)
    const pitch = Math.atan2(center.y - eye.y, distance(eye, center)) + this.tilt
    this.lens.rotation.set(pitch, -yaw, 0, 'YXZ')
    this.lens.updateMatrixWorld()
    this.lens.focus = eye.distanceTo(center)

    if (eye.z <= center.z || Math.abs(eye.x - center.x) > (eye.z - center.z) * 1.1) return 'Move in front of the subject'
    if (this.subject === couriers) {
      const ray = new T.Ray(eye), hit = new T.Vector3()
      for (const point of corners) {
        ray.lookAt(point)
        if (ray.intersectBox(pickup, hit) && eye.distanceTo(hit) < eye.distanceTo(point)) return 'The stall is in the way'
      }
    }
    if (this.lens.focus > 4.35) return 'Step closer for a clear shot'
    for (const point of corners) {
      const { x, y, z } = point.clone().project(this.lens)
      if (!inFrame(x, y, z)) {
        return Math.abs(this.pan) + Math.abs(this.tilt) > .08 ? 'Center the shot' : 'Step back to fit it all in'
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
      if (!near || range > reach) return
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
      if (distance(runner.position, target) > reach) {
        this.phase = 'walk'
        this.hint = ''
        return
      }
      this.hint = this.frame(this.localPosition)
      if (!this.use) return
      this.phase = 'snap'
      this.clock = 0
      sound.play('flash', .85)
      if (this.hint || !isEvidence(this.subject)) {
        this.mistake()
        if (!this.hint) this.ruledOut.add(this.subject)
        sound.play('decline', .5)
      } else this.shots.set(this.subject, document.createElement('canvas'))
      return
    }
    this.face(dt, target, 'idle')
    const ruledOut = this.ruledOut.has(this.subject)
    if (this.clock < (ruledOut ? 1.4 : .9)) return
    if (ruledOut) this.hint = this.subject.finding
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
