import * as T from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { FounderStation } from './founder-station'
import { copies, CopyCourse, backup, dayWidth, deadline, halfDepth, pace, type Copy, type Gate } from './copy-course'
import { CopyFloor } from './copy-floor'
import { bearing, clamp, mix, offset, type Point } from './math'
import { ReceiptReview } from './receipt-review'

const yaw = Math.PI / 4
const site = { x: 4944, z: -3897 }
// Open paving between the streetcar tracks and the bay-side roadway.
const middle = offset(site, yaw, -13)
const onFloor = (x: number, y: number) => offset(middle, yaw, -y, x - deadline * dayWidth / 2)
const fromFloor = (p: Point) => {
  const dx = p.x - middle.x, dz = p.z - middle.z
  return {
    x: dx * Math.cos(yaw) + dz * Math.sin(yaw) + deadline * dayWidth / 2,
    y: dz * Math.cos(yaw) - dx * Math.sin(yaw),
  }
}
const replaySeconds = 3.2
const gapName = ({ lane }: Gate) => lane < 0 ? 'TOP' : lane > 0 ? 'BOTTOM' : 'MIDDLE'
const probe = new T.Vector3()

export class ShowYourWork extends FounderStation {
  private review?: ReceiptReview
  private course?: CopyCourse
  private floor?: CopyFloor
  private projector = new T.Group()
  private lens = new T.Vector3()
  private gate?: Gate
  private hits = 0
  private framed?: { aspect: number, edge: number, span: number }

  protected get intro() {
    return 'The buyer pulled sample H-204 at random. No slide deck. Trace the record and show them the controls doing their job.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'showyourwork', name: 'Show Your Work', area: 'Ferry Plaza', type: 'story',
      ...site, yaw, payout: 0, result: 'Enterprise readiness verified',
      brief: 'Mask the private fields on H-204 and test its 30-day expiry.',
    }, 'toni', 'incident', '#96dbed', 'ENTERPRISE REVIEW')
    const body = new T.Mesh(new T.BoxGeometry(0.4, 0.16, 0.22), new T.MeshStandardMaterial({ color: 0x182329 }))
    const lamp = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.05, 24), new T.MeshBasicMaterial({ color: 0x96edff }))
    lamp.rotation.x = Math.PI / 2
    lamp.position.z = 0.13
    this.projector.add(body, lamp)
    this.set.add(this.projector)
    this.closedDriveway = { ...middle, yaw, radius: deadline * dayWidth / 2 + 3, halfLength: 6 }
  }

  protected reset() {
    // Streetcars wait up the line, or one could stop around the camera behind Miles.
    this.block(offset(site, yaw, -0.72, -19.5), 0.4)
    this.review = this.course = undefined
    if (this.floor) this.floor.root.visible = false
    const mount = offset(this.job, yaw, -0.22, -0.6)
    this.projector.position.set(mount.x, this.crew.city.ground(mount) + 2.15, mount.z)
    this.projector.rotation.y = -yaw
    this.projector.localToWorld(this.lens.set(0, 0, 0.16))
  }

  protected open() {
    this.review = new ReceiptReview()
    this.updateScreen('H-204  /  PRIVATE PREVIEW')
  }

  protected override get working() {
    return this.course?.stage !== 'verify'
  }

  protected get work(): Omit<Objective, 'title'> {
    const { review, course } = this
    if (!course) return {
      goal: 'Prove access without sharing personal details.', actionOnly: true, feedback: this.hint,
      progress: 0, receipt: { review: review!, lens: this.lens }, prompt: 'Project proof',
    }
    const { stage, target, origin, direction, checked } = course
    const stamping = stage === 'rewind' && origin === backup && !course.stunned
    const day = 'Day ' + (stamping ? backup.start : Math.round(course.day))
    const base = { actionOnly: true, fixedView: true, feedback: this.hint }
    if (stage === 'verify') return {
      ...base, goal: 'Backup expires on day 30. Replaying the purge.', detail: day,
      progress: mix(0.8, 1, (course.day - backup.start) / (deadline - backup.start)),
    }
    const { controls } = this.crew
    const tracing = stage === 'trace'
    const prompt = stamping ? 'Stamp expiry' : undefined
    const input = controls.gamepad ? 'STICK' : controls.touch ? 'WALK' : 'WASD / ARROWS'
    const fresh = tracing && !checked.size && course.day < 2
    const place = course.gate ? gapName(course.gate) + ' gap'
      : tracing ? target.copy.name.replace(/[“”]/g, '') + ' end' : 'start of the red copy'
    const cue = course.stunned === 'purge' ? 'CAUGHT! KEEP RUNNING'
      : course.stunned ? 'HIT!' + (course.gate ? ' ' + gapName(course.gate) + ' GAP IS OPEN' : ' GATE CLOSED')
      : (fresh ? input + ' · ' : '') + direction + ' TO ' + place.toUpperCase()
    const hits = this.hits ? '  ·  ' + this.hits + (this.hits > 1 ? ' hits' : ' hit') : ''
    return {
      ...base,
      goal: tracing ? 'Outrun the purge. Reach the end of each copy.' : 'The backup never expires. Run back to its first day.',
      detail: day + '  ·  ' + (tracing ? checked.size + ' / ' + copies.length + ' checked' : '1 copy left') + hits,
      progress: 0.4 + checked.size * 0.1 + (tracing ? 0 : 0.1), prompt,
      cue: prompt ? undefined : {
        text: cue, warning: !!course.stunned,
        footer: controls.touch && controls.compactTouchLayout, stickHint: fresh && controls.touch,
      },
    }
  }

  // Miles leaves the desk for the timeline, so he stops facing the console.
  protected override play(dt: number) {
    if (this.phase === 'work' && this.course) this.run(dt, this.course)
    else super.play(dt)
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (this.course && this.floor) this.floor.update(this.course, this.elapsed)
  }

  private enterTimeline() {
    const { runner, city } = this.crew
    this.floor ??= new CopyFloor()
    this.floor.root.position.set(middle.x, city.ground(middle), middle.z)
    this.floor.root.rotation.y = -yaw
    this.floor.root.visible = true
    this.set.add(this.floor.root)
    this.course = new CopyCourse()
    this.gate = this.course.gate
    this.hits = 0
    runner.travel(onFloor(0, 0), yaw + Math.PI / 2)
    this.floor.update(this.course, 0)
  }

  private run(dt: number, course: CopyCourse) {
    const { runner, controls, sound } = this.crew
    if (course.stage === 'verify') {
      runner.freeze(yaw + Math.PI / 2, dt)
      runner.pose('idle')
      course.verify(this.clock)
      if (this.clock < replaySeconds) return
      runner.travel(this.approach, bearing(this.approach, this.consolePoint))
      this.succeed('DAY 30  /  0 COPIES LEFT',
        'The buyer signed off. Bring the renewal data and this review to the Series A room. They’ll want to see what scales.')
      this.course = undefined
      this.floor!.root.visible = false
      return
    }
    if (course.begin(dt)) {
      const { x, y } = course.position
      const p = onFloor(x, y)
      runner.freeze(runner.yaw, dt)
      runner.position.x = p.x
      runner.position.z = p.z
      return
    }
    runner.move(dt, controls, { fixedYaw: yaw, constrain: (x, z) => {
      const p = fromFloor({ x, z })
      const inside = course.constrain(p.x, p.y)
      return onFloor(inside.x, inside.y)
    } }, 1, pace)
    const { x, y } = fromFloor(runner.position)
    const event = course.settle(x, y)
    if (event === 'gate' || event === 'purge') {
      this.hits++
      this.reject(event === 'gate' ? 'That gate was closed. Go through the green gap.' : 'The purge caught you. Keep ahead of it.')
      sound.play('bump', 0.8)
      runner.pose('scratch')
    } else if (event) this.check(event, course)
    else if (course.gate !== this.gate) {
      this.hint = ''
      sound.play('turn', 0.5)
    }
    this.gate = course.gate
    if (event || course.stage !== 'rewind' || !this.use) return
    const { origin } = course
    if (origin !== backup) return this.reject(origin ? origin.name + ' already expires. Follow the red copy.'
      : 'Stand on the first day of the red copy.')
    this.hint = ''
    this.clock = 0
    course.verify(0)
    sound.play('click')
    this.updateScreen('EXPIRY SET  /  REPLAYING')
  }

  private check(copy: Copy, course: CopyCourse) {
    const { sound } = this.crew
    this.hint = ''
    sound.play(copy === backup ? 'decline' : 'ding', 0.65)
    if (course.stage === 'rewind') this.updateScreen('DAY 30  /  1 COPY LEFT')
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
    this.enterTimeline()
  }

  override camera(cam: T.PerspectiveCamera) {
    if (!this.review || this.status !== 'running') return false
    if (this.course) return this.timelineCamera(cam, this.course)
    const floor = this.crew.city.ground(this.job)
    if (this.crew.sound.speaking) {
      const eye = offset(this.job, yaw, -2.2, 0.42)
      const focus = offset(this.job, yaw, 0, cam.aspect >= 1.35 ? -0.76 : 0)
      return frameShot(cam, eye, floor + 1.56, focus, floor + 1.47, cam.aspect < 1 ? 43 : 39)
    }
    const center = offset(this.job, yaw, -0.62, -0.65)
    const focus = offset(center, yaw - 0.94, 0, cam.aspect > 1.35 ? cam.aspect * 0.94 : 0)
    const eye = offset(focus, yaw - 0.94, -4.4)
    return frameShot(cam, eye, floor + 1.71, focus, floor + 1.28, 43)
  }

  private timelineCamera(cam: T.PerspectiveCamera, course: CopyCourse) {
    const ground = this.crew.city.ground(middle)
    const fov = clamp(Math.atan(0.62 / cam.aspect) * 360 / Math.PI, 42, 62)
    const end = deadline * dayWidth
    const shot = (x: number) => frameShot(cam, onFloor(x, 10.2), ground + 8.6, onFloor(x, -0.6), ground, fov)
    // Touch buttons sit over the bottom corners in landscape.
    const edge = this.crew.controls.touch && cam.aspect > 1 ? -0.72 : -0.97
    if (this.framed?.aspect !== cam.aspect || this.framed.edge !== edge) {
      // Widest centre offset that still keeps the floor's ends, and so the DAY 30 label, on screen.
      let lo = 0, hi = end / 2
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2
        shot(mid)
        cam.updateMatrixWorld()
        const label = onFloor(-1.6, halfDepth + 0.55)
        if (probe.set(label.x, ground, label.z).project(cam).x < edge) hi = mid
        else lo = mid
      }
      this.framed = { aspect: cam.aspect, edge, span: lo }
    }
    const { span } = this.framed
    shot(clamp(course.stage === 'verify' ? course.day * dayWidth : course.position.x, span, end - span))
    this.floor!.frameLabels(cam)
    return true
  }
}
