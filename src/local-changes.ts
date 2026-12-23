import * as T from 'three'
import { contact, laptop } from './actors'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import { BreakIn } from './break-in'
import { roadPose } from './city'
import { theft } from './dialogue'
import { bearing, damp, distance, mix, offset, smoothstep, turn } from './math'
import type { Point } from './math'

const title = 'Local Changes'
const battery = 40
type Phase = 'pose' | 'photo' | 'theft' | 'return' | 'backup' | 'lock' | 'locate' | 'offline'
  | 'search' | 'identify' | 'call'

export class LocalChanges extends Assignment {
  private phase: Phase = 'pose'
  private crime: BreakIn
  private window: Point
  private drop: Point
  private approach: number
  private bench: Point
  private casey: Point
  private laptops = [laptop(), laptop('INFRA', '#168451')]
  private resting = new T.Object3D()
  private downcast = new T.Vector3()
  private laptopShadow = contact(0.69, 0.49, 0.85)
  private lastPing = 0
  private heard = false
  private wrong = false

  constructor(crew: Crew) {
    const road = crew.city.streets.get('12125000')!
    const park = (s: number, side: number) => roadPose(road, s, -side)
    const photo = park(51, 12.7)
    super(crew, {
      id: 'theft', name: title, type: 'gig', area: 'Alamo Square',
      keywords: 'Steiner Street Painted Ladies car break-in backpack stolen laptop computer GitHub',
      ...photo, yaw: photo.yaw + Math.PI / 2, payout: 0, result: 'Work laptop recovered',
      brief: 'Take a picture of Casey in front of the Painted Ladies. You can see the car from here.',
    }, 'casey', theft, 'steiner', ['flash', 'sideglass', 'caralarm', 'locate', 'unzip', 'buzz', 'click'])
    const lot = park(46, road.halfWidth - 1.14)
    this.window = park(46.6, 6.52)
    this.casey = park(48.1, 6.81)
    this.drop = park(28, 59)
    this.approach = bearing(this.window, this.drop)
    const path = [park(44, 7.6), park(39, 17), park(31, 36), this.drop, park(21, 75), park(18, 109)]
    this.crime = new BreakIn(crew, this.set, { ...lot, yaw: lot.yaw + Math.PI }, path, this.drop)
    this.bench = offset(this.drop, this.approach, 1.31, -0.66)
    const bench = crew.assets.object('parkbench', 0.91, true)
    const place = (prop: T.Object3D, point: Point, yaw: number, depth: number, width: number, y: number) => {
      const ground = (forward: number, right: number) => crew.city.ground(offset(point, yaw, forward, right))
      const slope = Math.atan2(ground(depth, 0) - ground(-depth, 0), 2 * depth)
      const tilt = Math.atan2(ground(0, width) - ground(0, -width), 2 * width)
      prop.position.set(point.x, ground(0, 0) + y, point.z)
      prop.rotation.set(slope, -yaw, tilt, 'YXZ')
    }
    place(bench, this.bench, this.approach, 0.27, 0.86, -0.027)
    const shade = contact(2.98, 1.27, 0.63)
    shade.position.set(this.bench.x, crew.city.ground(this.bench) + 0.014, this.bench.z)
    shade.quaternion.premultiply(bench.quaternion)
    this.set.add(bench, shade, ...this.laptops)
    for (const [i, device] of this.laptops.entries()) {
      const side = i ? 1 : -1
      const point = offset(this.drop, this.approach, -0.392, side * 0.204)
      const yaw = this.approach - side * 0.068
      place(device, point, yaw, 0.15, 0.18, 0.027)
      const shadow = i === 0 ? this.laptopShadow : contact(0.69, 0.49, 0.85)
      shadow.position.y = -0.015
      device.add(shadow)
    }
    this.resting.position.copy(this.laptops[0].position)
    this.resting.quaternion.copy(this.laptops[0].quaternion)
  }

  protected begin() {
    this.phase = 'pose'
    this.heard = this.wrong = false
    this.crew.collision.objects.add(this.crime.car)
    this.block(this.bench, 0.39, 1.02, this.approach + Math.PI / 2)
    this.crime.reset()
    this.crew.groundContacts.set(this.crime.pack, 0.201)
    for (const device of this.laptops) this.crew.groundContacts.set(device, 0.225)
    for (const device of this.laptops) device.visible = false
    this.laptopShadow.visible = true
    this.laptops[0].position.copy(this.resting.position)
    this.laptops[0].quaternion.copy(this.resting.quaternion)
    this.say(1, 4)
  }

  override leave() {
    this.contact.expression.relax()
    this.crew.runner.expression.relax()
    this.crew.groundContacts.delete(this.crime.pack)
    for (const device of this.laptops) this.crew.groundContacts.delete(device)
    this.crew.collision.objects.delete(this.crime.car)
    this.crew.runner.rightGrip = undefined
    super.leave()
  }

  private get atWindow() { return distance(this.crew.runner.position, this.window) < 2.16 }
  private get range() { return distance(this.crew.runner.position, this.drop) }

  protected override get interactive() {
    return ['photo', 'return', 'locate'].includes(this.phase) ||
      (!this.crew.sound.speaking && ['lock', 'offline', 'identify'].includes(this.phase))
  }

  protected get task(): Objective {
    switch (this.phase) {
      case 'photo':
        return { title, goal: 'Get Casey and the Painted Ladies.', viewfinder: true, actionOnly: true, prompt: 'Take photo' }
      case 'theft':
        return { title, goal: '', dialogue: true, flash: Math.max(0, 1 - this.clock * 5.5) }
      case 'return':
        return { title, goal: 'Check the rear passenger window.', destination: this.window, direct: true,
          lift: 1.39, prompt: this.atWindow ? 'Check the car' : undefined }
      case 'lock':
        return { title, goal: 'Find Devices   /   Miles’s laptop   ·   PROD', actionOnly: true, prompt: 'Lock & play sound' }
      case 'locate':
        return { title, goal: 'Follow the signal to your backpack.', seconds: battery - this.clock,
          locator: { point: this.drop, pulse: this.clock - this.lastPing },
          prompt: this.range < 2.2 ? 'Open backpack' : undefined }
      case 'offline':
        if (!this.crew.sound.speaking) return { title, goal: 'Last seen in Alamo Square.', actionOnly: true, prompt: 'Reconnect' }
        break
      case 'identify':
        return { title, goal: this.wrong ? 'Look for the orange PROD sticker.' : 'Which laptop is yours?',
          choices: { items: ['PROD', 'INFRA'], selected: this.selected }, prompt: 'Pick up laptop' }
    }
    return { title, goal: '', dialogue: true }
  }

  private change(phase: Phase) {
    this.phase = phase
    this.clock = 0
  }

  private goToCar(dt: number) {
    const { city, runner } = this.crew
    const remaining = distance(this.contact.position, this.casey)
    if (remaining > 0.01) {
      const yaw = bearing(this.contact.position, this.casey)
      const p = offset(this.contact.position, yaw, Math.min(remaining, dt * 3.91))
      this.contact.place(city, p, yaw)
      this.contact.locomotion(3.91)
    } else {
      this.contact.yaw = turn(this.contact.yaw, bearing(this.casey, runner.position), 9, dt)
      this.contact.pose('idle')
    }
    this.walk(dt, this.window)
    if (this.use && this.atWindow) {
      this.contact.place(city, this.casey, bearing(this.casey, this.window))
      this.block(this.casey, 0.32)
      runner.travel(this.window, bearing(this.window, this.casey))
      this.change('backup')
      this.say(7, 11)
    }
  }

  private locate() {
    const { runner, sound } = this.crew
    this.change('locate')
    this.lastPing = -5
    runner.yawView = bearing(runner.position, this.drop)
    runner.pitch = -0.11
    runner.lastLook = 2
    sound.play('click')
  }

  private track(dt: number) {
    const { runner, sound } = this.crew
    this.walk(dt, this.drop)
    const range = this.range
    if (runner.lastLook > 1.2 && this.crew.controls.forward > 0) {
      const pitch = mix(runner.firstPerson ? -0.63 : -0.38, -0.11, smoothstep(1.7, 8, range))
      runner.pitch = damp(runner.pitch, pitch, 5, dt)
    }
    if (range < 2.2 && this.use) {
      runner.travel(offset(this.drop, this.approach, -1.06, -0.18), this.approach)
      runner.pose('retrieve', 0.16, 0)
      this.change('search')
      return
    }
    if (this.clock >= battery) {
      this.change('offline')
      this.mistake()
      runner.freeze(runner.yaw, dt)
      runner.pose('text')
      this.say(21, 22)
      return
    }
    if (this.clock - this.lastPing > 1.36 + smoothstep(2, 54, range) * 1.44) {
      this.lastPing = this.clock
      const angle = bearing(runner.position, this.drop) - runner.yawView
      sound.play('locate', 0.84 / (1 + range * 0.052), 1, false, Math.sin(angle) * 0.86)
    }
    if (!this.heard && range < 17) {
      this.heard = true
      this.say(12)
    }
  }

  private unpack(dt: number) {
    const { runner, sound } = this.crew
    // Pause at the bottom of the crouch while the player checks the stickers.
    runner.current!.time = Math.min(1.6, this.clock)
    if (this.clock >= 0.61 && this.clock - dt < 0.61) sound.play('unzip', 0.67)
    for (const device of this.laptops) device.visible = this.clock >= 1.19
    if (this.clock > 1.66 && !sound.speaking) {
      this.change('identify')
      this.selected = 1
    }
  }

  private pickup() {
    const { runner, sound } = this.crew
    if (!this.select(2) || sound.speaking) return
    if (this.selected === 1) {
      this.wrong = true
      this.mistake()
      this.say(23)
      sound.play('locate', 0.64, 1, false, -0.6)
      return
    }
    this.change('call')
    runner.expression.concern = 0
    runner.pose('retrieve', 0, 1)
    runner.rightGrip = () => runner.support(this.laptops[0])
    sound.play('take')
    this.say(13, 20)
  }

  private call() {
    const { runner, sound } = this.crew
    const device = this.laptops[0]
    const lift = smoothstep(0.025, 1, this.clock)
    const breath = Math.sin(this.clock * 2.14)
    const p = offset(runner.position, this.approach, 0.451, 0.212)
    this.laptopShadow.visible = lift < 0.02
    device.position.set(p.x, runner.position.y + 1.132 + 0.012 * breath, p.z).lerp(this.resting.position, 1 - lift)
    device.rotation.set(-0.18 + 0.03 * breath, -this.approach + 0.16, -0.12, 'YXZ')
    device.quaternion.slerp(this.resting.quaternion, 1 - lift)
    // Roll the near edge up around the far side as the fingers slip under it.
    const tip = 0.36 * smoothstep(0, 0.22, this.clock) * (1 - smoothstep(0.29, 0.82, this.clock))
    device.translateZ(-0.127)
    device.rotateX(-tip)
    device.translateZ(0.127)
    if (this.clock > 1.65 && runner.action !== 'phone') {
      sound.play('buzz', 0.56)
      runner.pose('phone')
    }
    if (this.clock > 0.79) runner.attention = this.laptops[this.clock < 6 ? 0 : 1].position
    if (!sound.speaking) {
      runner.rightGrip = undefined
      device.visible = this.laptops[1].visible = this.crime.pack.visible = false
      this.finish()
    }
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    if (this.phase !== 'pose' && this.phase !== 'photo') this.crime.advance(dt)
    switch (this.phase) {
      case 'pose':
        this.face(dt, this.contact.position, sound.line?.speaker === 'Miles' ? 'talk' : 'listen')
        this.contact.pose(sound.line?.speaker === 'Casey' ? 'talk' : 'listen')
        if (!sound.speaking) this.change('photo')
        break
      case 'photo':
        this.contact.pose('hip')
        if (this.use) {
          sound.play('flash')
          this.change('theft')
        }
        break
      case 'theft':
        if (this.clock >= 1.91 && this.clock - dt < 1.91) {
          this.say(5, 6)
          this.contact.expression.startle()
          runner.expression.startle()
          runner.pose('panic')
        }
        if (this.clock > 1.91) {
          const thief = this.crime.thief
          this.contact.yaw = turn(this.contact.yaw, bearing(this.contact.position, thief.position), 5, dt)
          this.contact.pose('idle')
          this.contact.attention = runner.attention = thief
          runner.freeze(bearing(runner.position, thief.position), dt)
          if (this.clock > 2.63) runner.pose('listen', 0.48)
        }
        if (this.clock > 5.25) {
          this.change('return')
          runner.yawView = bearing(runner.position, this.window)
        }
        break
      case 'return':
        this.goToCar(dt)
        break
      case 'backup':
        this.face(dt, this.contact.position, sound.line?.speaker === 'Miles' ? 'talk' : 'listen')
        this.contact.pose(sound.line?.speaker === 'Casey' ? 'talk' : 'listen')
        if (sound.line?.audio === this.lines[9].audio) {
          // He breaks eye contact for a moment before admitting what he pushed.
          const glance = smoothstep(0, 0.31, sound.lineTime) * (1 - smoothstep(0.89, 1.51, sound.lineTime))
          this.downcast.copy(this.contact.eyePosition)
          this.downcast.y -= glance * 0.24
          this.downcast.x += glance * 0.32
          runner.attention = this.downcast
        }
        if (!sound.speaking) {
          this.change('lock')
          runner.pose('text')
          this.contact.text(this.crew.assets)
        }
        break
      case 'lock':
      case 'offline':
        if (!sound.speaking && this.use) this.locate()
        break
      case 'locate':
        this.track(dt)
        break
      case 'search':
        this.unpack(dt)
        break
      case 'identify':
        this.pickup()
        break
      case 'call':
        this.call()
    }
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running' || this.phase === 'locate' || this.phase === 'return') return false
    const { runner, city, sound } = this.crew
    const { car, thief } = this.crime
    const portrait = cam.aspect < 1
    const shot = (eye: Point, height: number, target: Point, y: number, fov: number) =>
      frameShot(cam, eye, city.ground(eye) + height, target, city.ground(target) + y, fov)
    const time = this.clock
    const line = Number(sound.line?.audio.slice(-2))
    const drift = Math.sin(this.elapsed * 0.53) * 0.06
    if (line === 3 || (this.phase === 'theft' && time > 0.52 && time < 3.21)) {
      const close = line === 3
      const focus = offset(car, car.yaw, -0.62, close ? 0.58 : 0.92)
      const eye = offset(car, car.yaw, close ? -0.39 : 0.8 + drift, close ? 1.58 : 2.33)
      return frameShot(cam, eye, car.root.position.y + 1.54, focus,
        car.root.position.y + (close ? 1.31 : 1.356), portrait ? 58 : close ? 31 : 36)
    }
    if (this.phase === 'photo' || this.phase === 'theft') {
      if (this.phase === 'theft' && time >= 4.16) {
        const eye = offset(runner.position, bearing(runner.position, this.window), 1.24, 0.47)
        return shot(eye, 1.57, runner.position, 1.564, portrait ? 56 : 35)
      }
      if (this.phase === 'theft' && time >= 3.21) {
        const eye = offset(car, car.yaw, 5.4, 6.86)
        return shot(eye, 1.24, thief.position, 1.04, portrait ? 57 : 41)
      }
      const eye = offset(runner.position, runner.yaw, 0.35)
      return shot(eye, 1.52, this.contact.position, 1.65, portrait ? 57 : 54)
    }
    if (this.phase === 'search' && time < 1.19) {
      const eye = offset(this.drop, this.approach, -0.53, 1.14)
      return shot(eye, 0.71, this.drop, 0.26, portrait ? 55 : 31)
    }
    if (this.phase === 'search' || this.phase === 'identify' || line === 16 || line === 20) {
      const second = line === 16 || line === 20
      const focus = offset(this.drop, this.approach, -0.369, second ? 0.204 : 0)
      const eye = offset(focus, this.approach, second ? -0.49 : -0.106, 0.023 + drift * 0.25)
      const fov = second ? (portrait ? 49 : 25) : (portrait ? 92 : 43)
      return shot(eye, 0.97, focus, second ? 0.038 : -0.074, fov)
    }
    if (this.phase === 'call' && time < 0.86) {
      const eye = offset(runner.position, runner.yaw, 1.09, 0.99)
      const focus = offset(runner.position, runner.yaw, 0.53, 0.1)
      return shot(eye, 0.42, focus, this.laptops[0].position.y - city.ground(focus) + 0.09, portrait ? 50 : 34)
    }
    if (this.phase === 'call' || this.phase === 'offline' || this.phase === 'lock') {
      const eye = offset(runner.position, runner.yaw, 1.58 + drift, -0.86)
      return shot(eye, 1.51, runner.position, this.phase === 'call' ? 1.35 : 1.398, portrait ? 54 : 34)
    }
    const onCasey = sound.line?.speaker !== 'Miles'
    const subject = onCasey ? this.contact : runner
    if (this.phase === 'backup') {
      const eye = offset(subject.position, subject.yaw, 1.18 + drift, onCasey ? -0.45 : 0.45)
      return shot(eye, 1.594, subject.position, onCasey ? 1.507 : 1.572, portrait ? 48 : 30)
    }
    const eye = offset(subject.position, subject.yaw, 1.54 + drift, onCasey ? -0.84 : 0.84)
    return shot(eye, 1.59, subject.position, 1.483, portrait ? 51 : 33)
  }
}
