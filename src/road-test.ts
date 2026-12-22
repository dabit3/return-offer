import * as T from 'three'
import { type Actor, Vehicle } from './actors'
import { Assignment, frameShot, stageClock } from './assignment'
import type { Crew, Objective } from './assignment'
import type { Street } from './city'
import { driver, offer } from './dialogue'
import { mix, offset, smoothstep, type Point } from './math'
import { label, Scenery } from './scenery'
import { roadPose } from './streets'

const title = 'Human in the Loop'
const stops = [163, 373]
const deadline = 34
const box = 11
const roadside = 8.4

function laneMarkings() {
  const geometry = new T.PlaneGeometry(8, 22)
  const material = new T.MeshBasicMaterial({
    color: 0x49ffae, transparent: true, opacity: 0.26, depthWrite: false,
  })
  const zone = new T.Mesh(geometry, material)
  zone.rotation.x = -Math.PI / 2
  zone.position.y = 0.085
  const bars = new Scenery()
  for (const side of [-1, 1]) {
    bars.box([4 * side, 0.08, 0], [0.16, 0.038, 22], '#fff2b1')
    bars.box([0, 0.08, 10.92 * side], [8, 0.038, 0.2], '#fff2b1')
  }
  const marking = bars.build(undefined, false)
  marking.add(zone)
  return marking
}

function billboard() {
  const frame = new Scenery()
  for (const side of [-1, 1]) frame.cylinder([side * 1.04, 1.35, 0], 0.043, 2.7, '#343c47')
  frame.box([0, 1.98, 0], [3.4, 1.88, 0.15], '#1a2028')
  const root = frame.build()
  const sign = label(3.35, 1.83, 1024, (c, w, h) => {
    c.fillStyle = '#121c29'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#a7fdec'
    c.font = '700 62px "Inter"'
    c.fillText('Parallax Research', 54, 113)
    c.fillRect(54, 160, w - 108, 4)
    c.fillStyle = '#fff'
    c.font = '800 103px "Barlow Condensed"'
    c.fillText('WELCOME, ACQUIHIRES.', 52, 309, w - 105)
    c.fillStyle = '#a7fdec'
    c.font = '500 41px "IBM Plex Mono"'
    c.fillText('50,003 GPUs    /    NOW HIRING', 54, 457)
  })
  sign.position.set(0, 1.98, 0.08)
  root.add(sign)
  return root
}

export class RoadTest extends Assignment {
  private road: Street
  private taxi: Vehicle
  private robot: T.Group
  private blake: Actor
  private zones: T.Group[] = []
  private stop = 0
  private phase: 'brief' | 'ready' | 'drive' | 'yield' | 'park' | 'offer' | 'sign' | 'hired' = 'brief'
  private at = 0
  private remaining = deadline
  private warning = false
  private side = 0
  private strayed = 0
  private astray = 0
  private offRoad = 0

  constructor(crew: Crew) {
    const { city, assets } = crew
    const road = city.streets.get('12556202')!
    super(crew, {
      id: 'driver', name: title, area: 'The Embarcadero', type: 'story', ...roadPose(road, 48, 4.5),
      payout: 26500, promotion: 'Parallax research engineer', result: 'Offer accepted',
      brief: 'Give an investor a fully autonomous ride. You’re driving.',
    }, 'priya', [...driver, ...offer], 'chase', ['gate', 'ding', 'valley'])
    this.road = road
    this.closedStreet = road.id
    this.taxi = new Vehicle(assets, 'car', true)
    this.robot = assets.object('cart', 0.91)
    this.blake = this.character('blake')
    this.set.add(this.taxi.root, this.blake.root, this.robot)
    for (const s of stops) {
      const p = roadPose(road, s)
      const zone = laneMarkings()
      zone.position.set(p.x, city.ground(p), p.z)
      zone.rotation.y = -p.yaw
      for (const side of [-1, 1]) {
        for (const step of [-10, 0, 10]) {
          const cone = assets.object('cone', 0.72, true)
          cone.position.set(side * 4.64, 0, step)
          zone.add(cone)
        }
      }
      this.zones.push(zone)
      this.set.add(zone)
    }
    const sign = billboard()
    const point = roadPose(road, 374.6, 13.3)
    sign.position.set(point.x, city.ground(point), point.z)
    sign.rotation.y = -point.yaw - Math.PI / 2
    this.set.add(sign)
  }

  protected begin() {
    this.phase = 'brief'
    this.at = 48
    this.stop = 0
    this.warning = false
    this.astray = this.offRoad = 0
    this.remaining = deadline
    this.zones.forEach(zone => { zone.visible = true })
    const { city, collision } = this.crew
    const start = roadPose(this.road, this.at)
    // Keep the sidewalk clear of through traffic during the offer scene.
    const meeting = roadPose(this.road, 374.6, 11.5)
    this.block(meeting, 4.4, 5.7, meeting.yaw)
    this.taxi.place(city, start, start.yaw)
    this.taxi.speed = 0
    this.taxi.root.visible = true
    collision.objects.add(this.taxi)
    this.blake.place(city, roadPose(this.road, 49, 2.1), start.yaw + 2.41)
    this.blake.root.visible = true
    this.robotAt(6.2)
    this.say(1, 3)
  }

  private robotAt(side: number) {
    const p = roadPose(this.road, stops[0] + 16, side)
    this.robot.position.set(p.x, this.crew.city.ground(p), p.z)
    this.robot.rotation.y = Math.PI - p.yaw
  }

  override leave() {
    const { driving, collision } = this.crew
    if (driving.active === this.taxi) driving.clear()
    collision.objects.delete(this.taxi)
    super.leave()
  }

  private get brakeNow() {
    const speed = this.taxi.speed
    return stops[this.stop] - this.at < speed * speed / 36 + 0.24 * speed + 1
  }

  // A stop counts once the front of the car is well inside the box.
  private get reach() {
    return box + this.taxi.halfLength * 0.65
  }

  protected override get interactive() {
    return this.phase === 'ready' || this.phase === 'drive' || this.phase === 'sign'
  }

  protected get task(): Objective {
    const task: Objective = { title, goal: 'Meet the safety team.' }
    switch (this.phase) {
      case 'brief': task.prompt = this.introPrompt; break
      case 'ready':
        task.goal = 'Start the driverless demo.'
        task.prompt = 'Get behind the wheel'
        break
      case 'drive': {
        const { controls } = this.crew
        const brake = controls.touch ? 'BRAKE' : 'Space'
        const way = this.side > 0 ? 'left' : 'right'
        const steer = controls.touch ? 'Drag ' + way : controls.gamepad ? 'Left stick ' + way : way === 'left' ? 'A' : 'D'
        if (this.astray) task.cue = { text: 'BACK ON THE ROAD', warning: true, footer: false }
        task.goal = this.astray ? steer + ' to steer back onto the road, or the test ends.' :
          this.warning ? 'Hold ' + brake + ' to stop in the box.' :
          controls.touch ? 'Drive to the green box.' : 'W to drive. Stop in the green box.'
        task.destination = this.road.sample(stops[this.stop])
        task.direct = true
        task.seconds = this.remaining
        task.progress = (this.at - 48) / (stops[1] - 48)
        break
      }
      case 'yield': task.goal = 'Yield to the other autonomous vehicle.'; break
      case 'park': task.goal = 'Wait for the investor’s verdict.'; break
      case 'offer': task.goal = 'Hear Priya’s offer.'; break
      case 'sign':
        task.goal = 'Join the AI lab as a research engineer.'
        task.prompt = 'Sign Parallax offer'
        break
      case 'hired': task.goal = 'Pick up your lab badge.'; break
    }
    return task
  }

  private change(phase: RoadTest['phase']) {
    this.clock = 0
    this.phase = phase
  }

  private startLeg() {
    const { driving, city } = this.crew
    const { x, z, yaw } = this.taxi
    const start = this.stop ? stops[0] : 48
    const share = (stops[1] - start) / (stops[1] - 48)
    const remaining = stageClock(this.remaining, deadline, share)
    this.change('drive')
    this.saveStage(this.stop ? 'Retry second stop' : 'Retry first stop', () => {
      this.remaining = remaining
      this.warning = false
      this.astray = this.offRoad = 0
      this.at = start
      this.taxi.speed = 0
      this.taxi.place(city, { x, z }, yaw)
      driving.enter(this.taxi)
      this.change('drive')
    })
  }

  private drive(dt: number) {
    const { driving, controls, sound } = this.crew
    driving.update(dt, controls)
    const course = this.road.closest(this.taxi)
    this.at = course.s
    this.remaining -= dt
    const delta = stops[this.stop] - course.s
    const center = this.road.sample(course.s)
    // Which side of the road the car is on, as the driver sees it: flipped when it faces back along the route.
    const facing = Math.cos(this.taxi.yaw - center.yaw) < 0 ? -1 : 1
    this.side = facing * ((this.taxi.x - center.x) * Math.cos(center.yaw) + (this.taxi.z - center.z) * Math.sin(center.yaw))
    // The grace period pauses while the player steers back or the car is on its way,
    // but not for long: a car stuck on the sidewalk still fails.
    const returning = course.distance < this.strayed || controls.side * this.side < 0
    this.strayed = course.distance
    this.offRoad = course.distance > roadside ? this.offRoad + dt : 0
    if (!this.offRoad) this.astray = 0
    else if (!returning || !this.astray) this.astray += dt
    if (this.remaining <= 0 || delta < -box || this.astray > 2.5 || this.offRoad > 8 || this.at < 27) {
      driving.disembark(this.taxi)
      driving.clear()
      this.fail(this.remaining <= 0 ? 'The investor called another car.' :
        delta < -box ? 'You missed the stop. Brake at the signal.' : 'Stay on the test route.', 10)
      return
    }
    if (this.brakeNow && !this.warning) {
      this.warning = true
      sound.play('pager', 0.68)
    }
    if (delta > this.reach && this.taxi.speed < 1.5) this.warning = false
    if (delta > this.reach || course.distance > 4 || Math.abs(this.taxi.speed) > 0.48) return
    this.taxi.speed = 0
    this.taxi.brake(true)
    sound.play('gate', 0.67)
    this.zones[this.stop].visible = false
    if (this.stop === 0) {
      this.change('yield')
      this.say(5, 6)
    } else {
      this.change('park')
      sound.score('valley')
      this.say(7, 9)
    }
  }

  protected play(dt: number) {
    const { sound, runner, driving, city } = this.crew
    const voice = sound.line?.speaker
    this.blake.pose(voice === 'Blake' ? 'explain' : 'idle')
    this.blake.animate(dt, sound, runner.position)
    this.contact.pose(voice === 'Priya' ? 'talk' : 'idle')
    if (this.phase === 'brief' || this.phase === 'ready') {
      this.face(dt, this.job, voice === 'Miles' ? 'shrug' : 'idle')
      if (this.phase === 'brief') {
        if (this.skipIntro() || !sound.speaking) this.change('ready')
      } else if (this.use || this.crew.controls.pressed('KeyF')) {
        driving.enter(this.taxi)
        this.blake.root.visible = false
        this.contact.root.visible = false
        this.startLeg()
        this.say(4)
      }
    } else if (this.phase === 'drive') {
      this.drive(dt)
    } else if (this.phase === 'yield') {
      this.robotAt(6.2 - 16 * smoothstep(0, 3.72, this.clock))
      if (this.clock > 3.8) {
        this.stop++
        this.warning = false
        this.startLeg()
        sound.play('ding')
      }
    } else if (this.phase === 'park') {
      if (!sound.speaking || sound.line?.audio === 'driver09') {
        driving.clear()
        const meeting = roadPose(this.road, 376, 10)
        runner.travel(meeting, meeting.yaw + Math.PI)
        this.contact.place(city, roadPose(this.road, 373, 10.6), meeting.yaw)
        this.contact.root.visible = true
        this.change('offer')
        this.say(11, 13)
      }
    } else {
      this.face(dt, this.contact.position, voice === 'Miles' ? 'talk' : this.phase === 'hired' ? 'nod' : 'idle')
      if (this.phase === 'offer' && !sound.speaking) this.change('sign')
      else if (this.phase === 'sign' && this.use) {
        this.change('hired')
        sound.play('ding')
        this.say(14)
      } else if (this.phase === 'hired' && !sound.speaking) this.finish()
    }
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status === 'failed') return this.failShot(cam)
    if (this.phase === 'drive') return false
    const { runner, sound } = this.crew
    const yaw = this.taxi.yaw
    const floor = this.taxi.root.position.y
    if (this.phase === 'brief' || this.phase === 'ready') {
      const pan = smoothstep(0, 5.8, this.elapsed)
      const eye = offset(this.taxi, yaw, -5.8 + pan * 1.2, 7.7 - pan * 1.9)
      return frameShot(cam, eye, floor + 2.4 - pan, offset(this.taxi, yaw, -0.6, 2.05), floor + 1.11, 48)
    }
    if (this.phase === 'yield') {
      const p = this.robot.position
      const eye = offset(p, yaw, 3.36, 3.47)
      return frameShot(cam, eye, floor + 0.77, offset(p, yaw, -1.75, -0.42), floor + 0.69, 41)
    }
    if (this.phase === 'park') {
      const eye = offset(this.taxi, yaw, 5.9 - this.clock * 0.25, 3.7)
      return frameShot(cam, eye, floor + 1.26, this.taxi, floor + 0.93, 43)
    }
    if (sound.line?.speaker === 'Miles') {
      const eye = offset(runner.position, yaw, -2.18, -1.38)
      return frameShot(cam, eye, floor + 1.43, runner.position, floor + 1.38, 37)
    }
    const eye = offset(runner.position, yaw, -1.93, -5.2)
    const aim = offset(runner.position, yaw, -1.48)
    return frameShot(cam, eye, floor + 1.41, aim, floor + 1.46, 39)
  }

  // Keeps Miles and the robotaxi clear of the result card: below it on a tall
  // screen, and on a wide one low and to the side, past the retry button.
  private failShot(cam: T.PerspectiveCamera) {
    const { runner, collision } = this.crew
    const car = this.taxi, yaw = car.yaw, p = runner.position, tall = cam.aspect < 1
    const side = Math.cos(yaw) * (p.x - car.x) + Math.sin(yaw) * (p.z - car.z) < 0 ? -1 : 1
    const focus = { x: (p.x + car.x) / 2, z: (p.z + car.z) / 2 }
    const reach = tall ? 10 : 6.9
    // The first corner puts Miles on the right of the car, the second on its left.
    const views = [-side, side].map(end => offset(focus, yaw, end * reach * (tall ? .92 : .72), side * reach * (tall ? .4 : .7)))
    const open = (eye: Point) => [.35, .5, .65, .8, 1].every(t =>
      !collision.blocked({ x: mix(focus.x, eye.x, t), z: mix(focus.z, eye.z, t) }, .25))
    const eye = views.find(open) ?? views[0]
    const left = eye !== views[0]
    // The left side needs more room on a wide screen, where the subtitle sits. Turning
    // that far lowers Miles in the frame, so that view also aims lower to keep his feet in.
    const shift = tall ? (left ? .3 : -.3) : left ? 1.6 * cam.aspect : -1.6
    const height = tall ? 2.3 : left ? 1.8 : 2.1
    const pan = shift / Math.hypot(eye.x - focus.x, eye.z - focus.z)
    const aim = { x: focus.x + (eye.z - focus.z) * pan, z: focus.z - (eye.x - focus.x) * pan }
    const floor = p.y
    return frameShot(cam, eye, floor + 2.5, aim, floor + height, tall ? 58 : 44)
  }
}
