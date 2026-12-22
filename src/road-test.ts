import * as T from 'three'
import { type Actor, Vehicle } from './actors'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import type { Street } from './city'
import { driver, offer } from './dialogue'
import { offset, type Point, smoothstep } from './math'
import { label, Scenery } from './scenery'
import { roadPose } from './streets'

const title = 'Human in the Loop'
const stops = [163, 373]
const deadline = 40
// A delivery robot waits at the curb after the first stop, and another one cuts
// in on the way to the second.
const crossings = [stops[0] + 16, 280]
const curb = 6.2
const box = 11
// Overshooting by less than this leaves room to back up while the clock runs.
const overshoot = 24

const colors = { clear: 0x49ffae, fast: 0xffb52e, brake: 0xff4f38 }
type Pace = keyof typeof colors

// The emergency brake sheds 18 m/s every second. "fast" leaves time to read the
// warning and react; "brake" is the last moment that still stops near the middle.
export function brakingPace(speed: number, distance: number, previous: Pace = 'clear'): Pace {
  const stopping = speed * speed / 36 + 1
  // A car that is creeping up to the box can stop whenever it likes.
  if (speed < 10 && distance > -box / 2) return 'clear'
  if (distance < stopping + 0.24 * speed) return 'brake'
  const notice = previous === 'clear' ? 1.4 : 1.65
  return distance < stopping + notice * speed ? 'fast' : 'clear'
}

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
  return { marking, material }
}

// Crossing this line is the last moment to brake for the box.
function brakingLine() {
  const line = new T.Mesh(new T.PlaneGeometry(8, 2), new T.MeshBasicMaterial({ color: '#ffe000', toneMapped: false }))
  line.rotation.x = -Math.PI / 2
  line.position.y = 0.1
  const root = new T.Group()
  root.add(line)
  return root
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
  private paint: T.MeshBasicMaterial[] = []
  private stop = 0
  private phase: 'brief' | 'ready' | 'drive' | 'yield' | 'park' | 'offer' | 'sign' | 'hired' = 'brief'
  private at = 0
  private remaining = deadline
  private warning = false
  private pace: Pace = 'clear'
  private beep = 0
  private miss = 0
  private line = brakingLine()
  private cut = -1
  private dodged = -1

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
    this.set.add(this.taxi.root, this.blake.root, this.robot, this.line)
    for (const s of stops) {
      const p = roadPose(road, s)
      const { marking: zone, material } = laneMarkings()
      this.paint.push(material)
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
    this.resetLeg()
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
    this.say(1, 3)
  }

  private robotAt(side: number) {
    const p = roadPose(this.road, crossings[this.stop], side)
    this.robot.position.set(p.x, this.crew.city.ground(p), p.z)
    this.robot.rotation.y = Math.PI - p.yaw
  }

  override leave() {
    const { driving, collision } = this.crew
    if (driving.active === this.taxi) driving.clear()
    collision.objects.delete(this.taxi)
    super.leave()
  }

  private resetLeg() {
    this.cut = this.dodged = -1
    this.robotAt(curb)
    this.line.visible = false
    this.warning = false
    this.pace = 'clear'
    this.beep = 0
    this.paint.forEach(material => this.tint(material))
  }

  private tint(material: T.MeshBasicMaterial) {
    material.color.set(colors[this.pace])
    material.opacity = this.pace === 'clear' ? 0.26 : 0.6
  }

  private watchPace(dt: number, delta: number) {
    const { sound } = this.crew
    const { speed } = this.taxi
    if (delta > box && speed < 1.5) this.warning = false
    const pace = brakingPace(speed, delta, this.pace)
    if (pace === 'brake' && !this.warning) {
      this.warning = true
      sound.play('pager', 0.68)
    }
    this.pace = this.warning ? 'brake' : pace
    this.tint(this.paint[this.stop])
    this.line.visible = this.pace === 'fast'
    if (this.line.visible) {
      const p = roadPose(this.road, this.at + this.untilBrake)
      this.line.position.set(p.x, this.crew.city.ground(p), p.z)
      this.line.rotation.y = -p.yaw
    }
    this.beep -= dt
    if (this.pace !== 'fast') this.beep = 0
    else if (this.beep <= 0) {
      this.beep = 0.28
      sound.play('turn', 0.7, 1.5)
    }
  }

  private get untilBrake() {
    const { speed } = this.taxi
    return Math.max(0, stops[this.stop] - this.at - speed * speed / 36 - 0.24 * speed - 1)
  }

  // The robot rolls out early enough to stop for, whatever the speed. It blocks
  // the middle of the road, so steering around it works too.
  private cutIn(dt: number) {
    if (this.stop !== 1) return
    const { speed } = this.taxi
    const gap = crossings[1] - this.at
    if (this.dodged >= 0) this.dodged += dt
    if (this.cut < 0) {
      if (gap > speed * speed / 36 + 0.9 * speed + 7) return
      this.cut = 0
      this.crew.sound.play('pager', 0.68)
    }
    const before = this.cut
    this.cut += dt
    this.robotAt(this.cut < 2.4 ? curb * (1 - smoothstep(0, 1.1, this.cut)) : -10.5 * smoothstep(2.4, 4.2, this.cut))
    if (this.dodged < 0 && (gap < -4 || (before < 4.2 && this.cut >= 4.2))) this.dodged = 0
  }

  private get blocked() {
    return this.cut >= 0 && this.dodged < 0
  }

  private get hitRobot() {
    const { taxi, robot } = this
    const dx = robot.position.x - taxi.x
    const dz = robot.position.z - taxi.z
    const along = dx * Math.sin(taxi.yaw) - dz * Math.cos(taxi.yaw)
    const across = dx * Math.cos(taxi.yaw) + dz * Math.sin(taxi.yaw)
    return Math.abs(along) < taxi.halfLength + 0.4 && Math.abs(across) < taxi.radius + 0.55
  }

  private get passed() {
    return stops[this.stop] - this.at < -box && this.taxi.speed < 3
  }

  private get crooked() {
    return Math.abs(stops[this.stop] - this.at) < box && Math.abs(this.taxi.speed) < 3 &&
      this.road.closest(this.taxi).distance > 4
  }

  protected override get interactive() {
    return this.phase === 'ready' || this.phase === 'drive' || this.phase === 'sign'
  }

  protected get task(): Objective {
    const task: Objective = { title, goal: 'Meet the safety team.' }
    switch (this.phase) {
      case 'brief': task.prompt = this.introPrompt; break
      case 'ready':
        task.goal = 'Start the driverless demo. You have ' + deadline + ' seconds.'
        task.prompt = 'Get behind the wheel'
        break
      case 'drive': {
        const { controls } = this.crew
        const brake = controls.label('Space', 'BRAKE')
        const go = controls.touch ? 'Drag up' : controls.gamepad ? 'RT' : 'W'
        const delta = stops[this.stop] - this.at
        const inside = Math.abs(delta) < box
        // Measure to the near edge: stopping anywhere inside counts.
        let target: Point = this.road.sample(stops[this.stop] - (delta > box ? box : 0))
        if (this.blocked) {
          task.goal = 'Hold ' + brake + ' to stop, or steer around the robot.'
          target = this.robot.position
          task.cue = { text: 'ROBOT CUTTING IN', warning: true }
        } else if (this.passed) {
          task.goal = (controls.touch ? 'Drag down' : 'Hold ' + (controls.gamepad ? 'LT' : 'S')) + ' to back into the box.'
          task.cue = { text: 'TOO FAR · BACK UP', warning: true }
        } else if (this.crooked) {
          task.goal = 'Steer between the cones, then stop.'
          task.cue = { text: 'LINE UP WITH THE BOX', warning: true }
        } else if (this.warning) {
          task.goal = 'Hold ' + brake + ' to stop in the box.'
          task.cue = { text: 'BRAKE NOW', warning: true }
        } else if (this.pace === 'fast') {
          task.goal = (controls.touch ? 'Let go of the stick' : 'Let go of ' + go) + '. Hold ' + brake + ' at the yellow line.'
          task.cue = { text: 'TOO FAST · BRAKE IN ' + Math.round(this.untilBrake) + ' M', warning: true }
        } else if (this.dodged >= 0 && this.dodged < 1.8) {
          task.goal = go + ' to drive, ' + brake + ' to stop in the green box.'
          task.cue = { text: 'INTERVENTION LOGGED' }
        } else if (inside) {
          task.goal = 'Hold ' + brake + ' to stop here.'
          task.cue = { text: 'IN THE BOX · STOP' }
        } else {
          task.goal = go + ' to drive, ' + brake + ' to stop in the green box.'
          task.cue = { text: 'BOX IN ' + Math.round(delta - box) + ' M' }
        }
        // On phones, keep the warning under the goal, clear of the area banner.
        task.cue.footer = false
        task.destination = target
        task.direct = true
        task.seconds = this.remaining
        task.progress = (this.at - 48) / (stops[1] - 48)
        break
      }
      case 'yield':
        task.goal = 'Yield to the other autonomous vehicle. The taxi is holding for you.'
        task.cue = this.verdict
        break
      case 'park':
        task.goal = 'Wait for the investor’s verdict.'
        task.cue = this.verdict
        break
      case 'offer': task.goal = 'Hear Priya’s offer.'; break
      case 'sign':
        task.goal = 'Join the AI lab as a research engineer.'
        task.prompt = 'Sign Parallax offer'
        break
      case 'hired': task.goal = 'Pick up your lab badge.'; break
    }
    return task
  }

  private get verdict() {
    if (this.clock > 2.4) return
    return { text: this.miss < 2.5 ? 'PERFECT STOP' : 'IN THE BOX · ' + this.miss.toFixed(1) + ' M OFF CENTER', footer: false }
  }

  private change(phase: RoadTest['phase']) {
    this.clock = 0
    this.phase = phase
  }

  private drive(dt: number) {
    const { driving, controls, sound } = this.crew
    driving.update(dt, controls)
    const course = this.road.closest(this.taxi)
    this.at = course.s
    this.remaining -= dt
    const delta = stops[this.stop] - course.s
    if (this.remaining <= 0 || delta < -overshoot || course.distance > 8.4 || this.at < 27) {
      driving.clear()
      this.fail(this.remaining <= 0 ? 'The investor called another car.' :
        delta < -overshoot ? 'You missed the stop. Brake when the box turns red.' : 'Stay on the test route.', 10)
      return
    }
    this.cutIn(dt)
    if (this.stop === 1 && this.hitRobot) {
      driving.clear()
      this.fail('You hit the delivery robot. Brake or steer when it cuts in.', 10)
      return
    }
    this.watchPace(dt, delta)
    if (Math.abs(delta) > box || course.distance > 4 || Math.abs(this.taxi.speed) > 0.48) return
    this.miss = Math.abs(delta)
    this.taxi.speed = 0
    this.taxi.brake(true)
    sound.play('gate', 0.67)
    this.zones[this.stop].visible = this.line.visible = false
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
        this.change('drive')
        this.say(4)
      }
    } else if (this.phase === 'drive') {
      this.drive(dt)
    } else if (this.phase === 'yield') {
      this.robotAt(curb - 16 * smoothstep(0, 3.72, this.clock))
      if (this.clock > 3.8) {
        this.stop++
        this.resetLeg()
        this.change('drive')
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
    if (this.status === 'failed' || this.phase === 'drive') return false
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
}
