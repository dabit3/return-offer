import * as T from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { FounderStation } from './founder-station'
import { angleDelta, bearing, clamp, distance, mix, offset, smoothstep, type Point } from './math'
import { ReceiptReview } from './receipt-review'
import { CopyChase, halfDepth, halfWidth, pace } from './copy-chase'
import { ChaseFloor } from './chase-floor'

const yaw = Math.PI / 4
const site = { x: 4944, z: -3897 }
// Open paving between the streetcar tracks and the bay-side roadway.
const middle = offset(site, yaw, -13)
const onFloor = (x: number, y: number) => offset(middle, yaw, -y, x)
const fromFloor = (p: Point) => {
  const dx = p.x - middle.x, dz = p.z - middle.z
  return { x: dx * Math.cos(yaw) + dz * Math.sin(yaw), y: dz * Math.cos(yaw) - dx * Math.sin(yaw) }
}
const orders = [
  'Stray copies of H-204 got out. Run them down.',
  'Backups keep printing more. Unplug them.',
  'Last backups. Clear the floor by day 30.',
]

export class ShowYourWork extends FounderStation {
  private review?: ReceiptReview
  private chase?: CopyChase
  private floor?: ChaseFloor
  private projector = new T.Group()
  private lens = new T.Vector3()

  protected get intro() {
    return 'The buyer pulled sample H-204 at random. No slide deck. Trace the record and show them the controls doing their job.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'showyourwork', name: 'Show Your Work', area: 'Ferry Plaza', type: 'story',
      ...site, yaw, payout: 0, result: 'Enterprise readiness verified',
      brief: 'Mask the private fields on H-204 and test its 30-day expiry.',
    }, 'toni', 'incident', '#96dbed', 'ENTERPRISE REVIEW')
    this.closedDriveway = { ...middle, yaw, radius: halfWidth + 3, halfLength: halfDepth + 2.5 }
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
    this.review = this.chase = undefined
    if (this.floor) this.floor.root.visible = false
    // Streetcars wait up the line, or one could pass in front of the camera and hide the desk.
    this.block(offset(this.job, yaw, -0.72, -19.5), 0.4)
    const mount = offset(this.job, yaw, -0.22, -0.6)
    this.projector.position.set(mount.x, this.crew.city.ground(mount) + 2.15, mount.z)
    this.projector.rotation.y = -yaw
    this.projector.localToWorld(this.lens.set(0, 0, 0.16))
  }

  protected open() {
    this.review = new ReceiptReview()
    this.updateScreen('H-204  /  PRIVATE PREVIEW')
  }

  protected override get working() { return !this.chase?.finished }

  protected get work(): Omit<Objective, 'title'> {
    const { review, chase } = this
    if (!chase) return {
      goal: 'Prove access without sharing personal details.', actionOnly: true, feedback: this.hint,
      progress: 0, receipt: { review: review!, lens: this.lens }, prompt: 'Project proof',
    }
    const { controls } = this.crew
    const fresh = !chase.wave && !chase.shredded && !chase.finished
    const text = chase.leaked ? 'TOO MANY COPIES. IT LEAKED.' : chase.frozen ? 'LEGAL HOLD! GO AROUND'
      : fresh ? controls.gamepad ? 'STICK TO RUN' : controls.touch ? 'WALK STICK TO RUN' : 'WASD / ARROWS TO RUN' : ''
    return {
      goal: chase.finished ? 'Day 30. Nothing left to find.' : orders[chase.wave], actionOnly: true, fixedView: true, feedback: this.hint,
      progress: 0.4 + 0.6 * chase.day / 30,
      cue: text ? { text, warning: chase.frozen, footer: controls.touch && controls.compactTouchLayout, stickHint: fresh && controls.touch } : undefined,
    }
  }

  // Miles leaves the desk for the floor, so he stops facing the console.
  protected override play(dt: number) {
    if (this.phase === 'work' && this.chase) this.run(dt, this.chase)
    else super.play(dt)
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (this.chase && this.floor) this.floor.update(this.chase, dt, this.elapsed)
  }

  private enterFloor() {
    const { runner, city } = this.crew
    this.floor ??= new ChaseFloor()
    this.floor.root.position.set(middle.x, city.ground(middle), middle.z)
    this.floor.root.rotation.y = -yaw
    this.floor.root.visible = true
    this.set.add(this.floor.root)
    this.chase = new CopyChase()
    runner.travel(onFloor(0, 0), yaw)
  }

  private run(dt: number, chase: CopyChase) {
    const { runner, controls, sound } = this.crew
    if (chase.finished) {
      runner.freeze(yaw + Math.PI, dt)
      runner.pose('fist', 0.2)
      if (this.clock < 1.4) return
      runner.travel(this.approach, bearing(this.approach, this.consolePoint))
      this.succeed('DAY 30  /  0 COPIES LEFT',
        'The buyer signed off. Bring the renewal data and this review to the Series A room. They’ll want to see what scales.')
      this.chase = undefined
      this.floor!.root.visible = false
      return
    }
    const wasFrozen = chase.frozen
    if (wasFrozen) runner.freeze(runner.yaw, dt)
    else runner.move(dt, controls, { fixedYaw: yaw, constrain: (x, z) => {
      const p = fromFloor({ x, z })
      const inside = chase.constrain(p.x, p.y)
      return onFloor(inside.x, inside.y)
    } }, 1, pace)
    const { x, y } = fromFloor(runner.position)
    const events = chase.step(dt, x, y)
    if (wasFrozen) {
      const p = onFloor(chase.position.x, chase.position.y)
      runner.position.x = p.x
      runner.position.z = p.z
    }
    for (const event of events) {
      if (event === 'bump' || event === 'leak') {
        this.reject(event === 'bump' ? 'You ran into a legal hold. Those stay.' : 'Nine copies got loose. Unplug the backups first.')
        sound.play('bump', 0.8)
        runner.pose('scratch')
      } else if (event === 'shred') { this.hint = ''; sound.play('turn', 0.7) }
      else if (event === 'split' || event === 'print') sound.play('decline', 0.3)
      else if (event === 'kill') { this.hint = ''; sound.play('click', 0.9); sound.play('ding', 0.5) }
      else if (event === 'wave') sound.play('ding', 0.6)
      else if (event === 'done') { this.clock = 0; sound.play('sting', 0.5) }
    }
  }

  protected interact(dt: number) {
    const review = this.review!
    const { controls, sound } = this.crew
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
    sound.play('ding')
    this.updateScreen('ACCESS PROOF  /  SENT')
    this.enterFloor()
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running') return false
    if (this.phase === 'walk') return this.arrival(cam)
    if (!this.review) return false
    if (this.chase) return this.floorCamera(cam, this.chase)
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

  private floorCamera(cam: T.PerspectiveCamera, chase: CopyChase) {
    const ground = this.crew.city.ground(middle)
    const reach = halfWidth + 2.8
    // Fit the whole floor where the screen is wide enough; otherwise follow Miles along it.
    // Fit the width about 13.5 m from the lens, the middle of the floor.
    const fov = clamp(Math.atan(reach / 13.5 / cam.aspect) * 360 / Math.PI, 40, 60)
    const seen = Math.tan(fov * Math.PI / 360) * cam.aspect * 13.5
    const span = Math.max(0, reach - seen)
    const x = clamp(chase.position.x, -span, span)
    frameShot(cam, onFloor(x, 10.6), ground + 9.4, onFloor(x, -2.2), ground, fov)
    return true
  }
}
