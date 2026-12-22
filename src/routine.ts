import * as T from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import { faceZ } from './boulders'
import type { Progress } from './career'
import { Climb } from './climbing'
import { Cyclist } from './cyclist'
import { routine } from './dialogue'
import { coffee, type BoulderingGym } from './gym'
import { bearing, damp, distance, mix, offset, smoothstep, turn, type Point } from './math'
import { gripBar } from './reach'
import type { Residence } from './residence'
import { Robotaxi } from './robotaxi'
import { Scenery } from './scenery'
import type { Traffic } from './traffic'

const title = 'Four Blocks'
const outfits = ['KubeCon Chicago', 'KubeCon Salt Lake']

type Phase = 'morning' | 'plunge' | 'coffee' | 'kitchen' | 'breakfast' | 'rack' | 'wardrobe' |
  'shoes' | 'pickup' | 'ride' | 'arrival' | 'gym' | 'handoff' | 'desk' | 'scan' | 'wall' | 'climb'

interface Stop {
  point: Point
  goal: string
  prompt: string
  radius: number
}

export class Routine extends Assignment {
  private house: Residence
  private gym: BoulderingGym
  private taxi: Robotaxi
  private cyclist: Cyclist
  private climb: Climb
  private phase: Phase = 'morning'
  private stops: Partial<Record<Phase, Stop>>
  private bag: T.Group
  private handle = new T.Object3D()
  private bottle: T.Group
  private cup = coffee()
  private sip
  private carry
  private holdCoffee
  private takeBag
  private original?: Progress['outfit']
  private previousView = false
  private joyAtGym: Point
  private poured = false

  constructor(crew: Crew, house: Residence, gym: BoulderingGym, traffic?: Traffic) {
    super(crew, {
      id: 'routine', name: title, type: 'gig', area: 'Meridian House',
      keywords: 'morning routine cold plunge Orbit Bouldering climbing gym robotaxi Shotwell St Joy Mission',
      ...house.point(0.44, -1.62), yaw: house.yaw,
      payout: 0, result: 'V1 sent at Orbit',
      brief: 'Get ready at the hacker house. Bring Joy her shoes and meet your friends at Orbit Bouldering.',
    }, 'joy', routine, 'valley', ['chiller', 'blend', 'zipper', 'climb', 'ding', 'motor', 'wind'])
    this.house = house
    this.gym = gym
    this.taxi = new Robotaxi(crew, traffic)
    this.cyclist = new Cyclist(crew)
    this.climb = new Climb(crew, gym)
    this.joyAtGym = gym.point(1.34, -3.88)
    this.stops = {
      plunge: { point: house.point(-2.58, -2.19), radius: 1.25, goal: 'Check the cold plunge.', prompt: 'Start chiller' },
      kitchen: { point: house.point(-3.02, -4.39), radius: 1.17, goal: 'Make breakfast.', prompt: 'Blend breakfast' },
      rack: { point: house.point(2.97, -1.64), radius: 1.19, goal: 'Get dressed.', prompt: 'Open wardrobe' },
      pickup: { point: this.taxi.door, radius: 1.76, goal: 'Bring Joy’s shoes to the robotaxi.', prompt: 'Get in' },
      gym: { point: gym.point(0.36, -3.46), radius: 2.3, goal: 'Find Joy inside Orbit.', prompt: 'Give Joy her shoes' },
      desk: { point: gym.point(-3.875, -1.38), radius: 1.04, goal: 'Check in at the front desk.', prompt: 'Scan membership' },
      wall: { point: gym.point(0, faceZ + 1.29), radius: 1.45, goal: 'Find the yellow V1.', prompt: 'Start climbing' },
    }
    const { assets, runner } = crew
    this.bottle = assets.object('shake', 0.214, true)
    this.bag = assets.object('gymbag', 0.326, true)
    const webbing = new Scenery()
    for (const side of [-1, 1]) {
      for (const z of [-1, 1]) {
        webbing.beam([0.147 * side, 0.215, z * 0.134], [0.104 * side, 0.404, 0], 0.03, '#213336', 0.009)
      }
      webbing.tube([side * 0.097, 0.404, 0], [side * 0.11, 0.404, 0], 0.02, '#e8ac49')
    }
    webbing.tube([-0.11, 0.404, 0], [0.11, 0.404, 0], 0.017, '#303c39')
    // Each person holds their end of the padded grip, facing the other.
    this.handle.position.y = 0.404
    this.handle.rotation.y = Math.PI
    this.bag.add(webbing.build(), this.handle)
    this.set.add(this.taxi.car.root, this.cyclist.root, this.bag, this.bottle, this.cup)
    this.sip = gripBar(runner.model, 'Left', new T.Vector3(0, 0.097, 0), true)
    this.carry = gripBar(runner.model, 'Right', new T.Vector3(0.046, 0.404, 0))
    this.holdCoffee = gripBar(this.contact.model, 'Left', new T.Vector3(0, 0.08, 0), true)
    this.takeBag = gripBar(this.contact.model, 'Right', new T.Vector3(0.046, 0, 0))
  }

  override get spawn() {
    const spot = this.house.point(-0.79, -3.58)
    return { ...spot, yaw: bearing(spot, this.job) }
  }

  protected begin(progress: Progress) {
    this.original = progress.outfit
    this.phase = 'morning'
    this.poured = false
    this.bottle.visible = this.cup.visible = false
    this.putBag(this.house, 3.18, -3.42)
    this.taxi.reserve()
    this.block(this.job, 0.32)
    this.block(this.joyAtGym, 0.32)
    this.say(1, 7)
  }

  private get nearby() {
    const stop = this.stops[this.phase]
    return stop && distance(this.crew.runner.position, stop.point) < stop.radius
  }

  protected override get interactive() {
    return !!this.stops[this.phase] || this.phase === 'wardrobe' || this.phase === 'climb' ||
      (this.phase === 'arrival' && !this.cyclist.passing && !this.crew.sound.speaking)
  }

  protected get task(): Objective {
    const stop = this.stops[this.phase]
    if (stop) return {
      title, goal: stop.goal, destination: stop.point, direct: true, lift: 1.16,
      prompt: this.nearby ? stop.prompt : undefined,
    }
    switch (this.phase) {
      case 'wardrobe':
        return { title, goal: 'Pick a vest.', prompt: 'Wear and grab the bag', choices: { items: outfits, selected: this.selected } }
      case 'ride':
        return {
          title, goal: this.taxi.street + '   /   Orbit Bouldering', progress: this.taxi.progress,
          prompt: this.clock > 4.5 ? 'Skip ride' : undefined,
        }
      case 'arrival':
        return {
          title, goal: this.cyclist.passing ? 'Wait for the cyclist to pass.' : 'Orbit Bouldering',
          prompt: this.cyclist.passing || this.crew.sound.speaking ? undefined : 'Exit on the curb side',
        }
      case 'climb': return this.climb.task
      default: return { title, goal: '', dialogue: true }
    }
  }

  private go(phase: Phase) {
    this.phase = phase
    this.clock = 0
    const stop = this.stops[phase]
    const { runner } = this.crew
    if (stop) {
      runner.yawView = bearing(runner.position, stop.point)
      runner.pitch = -0.18
    }
  }

  private putBag(room: Residence | BoulderingGym, x: number, z: number) {
    const point = room.point(x, z)
    this.bag.position.set(point.x, room.floor + 0.018, point.z)
    this.bag.rotation.set(0, -room.yaw + 0.397, 0)
  }

  private pickUp() {
    const { runner } = this.crew
    runner.rightGrip = () => {
      const swing = Math.sin(runner.mixer.time * 8) * Math.min(0.091, runner.speed * 0.022)
      this.bag.position.set(0.444, 0.414 - swing * 0.38, 0.015 + swing).applyMatrix4(runner.root.matrixWorld)
      this.bag.rotation.set(swing, -runner.yaw, -0.09, 'YXZ')
      this.bag.updateMatrixWorld()
      this.carry(this.bag)
    }
  }

  private handOver() {
    const { runner } = this.crew
    const joy = this.contact
    const angle = bearing(runner.position, joy.position)
    const reach = smoothstep(3.28, 4.62, this.clock)
    const take = smoothstep(4.94, 6.24, this.clock)
    const p = offset(runner.position, angle, distance(runner.position, joy.position) * (reach + take) / 2,
      0.444 * (1 - reach - take))
    this.bag.position.set(p.x, this.gym.floor + 0.414 + 0.357 * (reach - take), p.z)
    this.bag.rotation.set(0, -angle, -0.09 * (1 - reach - take), 'YXZ')
    this.bag.updateMatrixWorld()
    if (this.clock > 3.41 && this.clock < 5.6) runner.attention = joy.attention = this.bag.position
    if (this.clock >= 4.01 && !joy.rightGrip) {
      joy.rightGrip = () => this.takeBag(this.handle, this.phase === 'handoff' ? smoothstep(4.01, 4.58, this.clock) : 1)
    }
    if (this.clock >= 5.29) runner.rightGrip = undefined
  }

  private drink() {
    const { runner } = this.crew
    this.house.breakfast.visible = false
    this.bottle.visible = true
    runner.pose('drink', 0.16, 1.27, 1.51)
    const head = runner.model.getObjectByName('Head')!
    const mouth = new T.Vector3(), rim = new T.Vector3()
    runner.leftGrip = () => {
      const up = smoothstep(0.37, 1.48, this.clock) * (1 - smoothstep(2.62, 3.72, this.clock))
      const pos = this.bottle.position
      pos.set(-0.223, 1.112, -0.341).applyMatrix4(runner.root.matrixWorld)
      const tilt = up * 1.63
      this.bottle.rotation.set(tilt, -runner.yaw, -up * 0.17, 'YXZ')
      this.bottle.rotateY(-2.11)
      // Miles's lip line in head-bone centimetres follows the drinking clip.
      head.localToWorld(mouth.set(1.3, 5.12, 14.21))
      rim.set(0, 0.211, 0).applyQuaternion(this.bottle.quaternion)
      pos.lerp(mouth.sub(rim), up)
      this.bottle.updateMatrixWorld()
      this.sip(this.bottle)
    }
  }

  private enter(stop: Stop) {
    const { runner, sound } = this.crew
    switch (this.phase) {
      case 'plunge':
        runner.travel(stop.point, this.house.yaw - Math.PI / 2)
        sound.play('chiller', 0.47)
        this.say(8, 12)
        this.go('coffee')
        break
      case 'kitchen':
        runner.travel(stop.point, this.house.yaw - 1.21)
        sound.play('blend', 0.45)
        this.say(13, 16)
        this.go('breakfast')
        break
      case 'rack':
        runner.travel(stop.point, this.house.yaw + Math.PI / 2)
        runner.pose('idle', 0)
        this.go('wardrobe')
        break
      case 'pickup':
        this.previousView = runner.firstPerson
        this.bag.visible = false
        runner.rightGrip = undefined
        this.contact.root.visible = false
        this.ride = this.taxi.car
        this.taxi.board()
        this.say(22)
        this.go('ride')
        break
      case 'gym':
        runner.travel(stop.point, bearing(stop.point, this.joyAtGym))
        runner.rightGrip = () => this.carry(this.bag, 1 - smoothstep(4.87, 5.29, this.clock))
        this.say(24, 29)
        this.go('handoff')
        this.handOver()
        break
      case 'desk':
        runner.travel(stop.point, this.gym.yaw)
        runner.showPass(this.gym.pass)
        this.go('scan')
        break
      case 'wall':
        this.climb.start()
        this.go('climb')
        break
    }
  }

  private waitForRide() {
    this.go('pickup')
    const { runner } = this.crew
    const { x, z } = runner.position
    this.saveStage('Call another ride', () => {
      this.contact.root.visible = this.bag.visible = true
      this.pickUp()
      this.taxi.reserve()
      runner.travel({ x, z }, runner.yaw)
      this.go('pickup')
    })
  }

  private exitCar() {
    const { runner, city } = this.crew
    this.ride = undefined
    this.taxi.exit(this.gym.yaw)
    runner.firstPerson = this.previousView
    this.bag.visible = this.cup.visible = true
    this.pickUp()
    const joy = this.contact
    joy.root.visible = true
    joy.place(city, this.joyAtGym, bearing(this.joyAtGym, runner.position))
    joy.pose('idle', 0)
    joy.leftGrip = () => {
      this.cup.position.set(-0.316, 1.176, -0.277).applyMatrix4(joy.root.matrixWorld)
      this.cup.rotation.y = -joy.yaw - 2.11
      this.cup.updateMatrixWorld()
      this.holdCoffee(this.cup)
    }
    this.go('gym')
  }

  protected play(dt: number, cityTime: number) {
    const { runner, sound } = this.crew
    const speaking = sound.line?.speaker
    const joy = this.contact
    this.cyclist.update(dt)
    joy.yaw = turn(joy.yaw, bearing(joy.position, runner.position), 6, dt)
    joy.pose(speaking === 'Joy' ? 'talk' : 'idle')
    const stop = this.stops[this.phase]
    if (stop) {
      this.walk(dt, stop.point)
      if (this.nearby && this.use) this.enter(stop)
      return
    }
    switch (this.phase) {
      case 'morning':
        this.face(dt, joy.position, this.clock < 2.62 ? 'text' : speaking === 'Miles' ? 'talk' : 'idle')
        if (!sound.speaking) this.go('plunge')
        break
      case 'coffee':
        this.face(dt, joy.position, speaking === 'Miles' ? 'talk' : 'idle')
        if (!sound.speaking) this.go('kitchen')
        break
      case 'breakfast':
        if (!this.poured) {
          this.house.blender.rotation.y = 1.27 + Math.sin(105 * this.clock) * 0.017 * (1 - smoothstep(1.8, 2.33, this.clock))
          runner.pose('idle')
          if (sound.line?.audio === 'routine15') {
            this.poured = true
            this.clock = 0
            this.drink()
          }
        }
        if (!sound.speaking) {
          runner.leftGrip = undefined
          this.bottle.visible = false
          runner.pose('idle')
          this.go('rack')
        }
        break
      case 'wardrobe': {
        const wear = this.select(2)
        this.alternate = this.selected === 1
        runner.wear(this.alternate ? 'saltlake' : 'chicago')
        if (wear) {
          sound.play('zipper', 0.58)
          this.say(17)
          this.say(this.alternate ? 19 : 18)
          this.say(20, 21)
          this.go('shoes')
        }
        break
      }
      case 'shoes':
        this.face(dt, joy.position, speaking === 'Miles' ? 'talk' : 'idle')
        if (this.clock > 4.37 && !runner.rightGrip) this.pickUp()
        if (!sound.speaking) this.waitForRide()
        break
      case 'ride':
        if (this.taxi.advance(dt, this.crew.sound.storyClock ? this.elapsed : cityTime, this.use && this.clock > 4.5)) {
          this.cyclist.start(this.taxi.car)
          this.say(23)
          this.go('arrival')
        } else if (this.clock > 180) {
          this.ride = undefined
          runner.firstPerson = this.previousView
          this.taxi.clear()
          this.fail('The car couldn’t get through to Folsom Street.')
        }
        break
      case 'arrival':
        runner.look(dt, this.crew.controls)
        if (runner.lastLook > 1.5) {
          // Follow the passing rider unless the player is looking around.
          const turnToDoor = smoothstep(0.95, 3.73, this.clock)
          const pan = runner.firstPerson ? 1.5 : -1.02
          runner.yawView = turn(runner.yawView, this.taxi.car.yaw + pan * turnToDoor, 6, dt)
          runner.pitch = damp(runner.pitch, runner.firstPerson ? -0.09 : -0.185, 4, dt)
        }
        if (!sound.speaking && !this.cyclist.passing && this.use) this.exitCar()
        break
      case 'handoff':
        this.face(dt, joy.position, speaking === 'Miles' ? 'talk' : 'idle')
        this.handOver()
        if (!sound.speaking) this.go('desk')
        break
      case 'scan':
        if (this.clock >= 0.85 && this.clock - dt < 0.85) {
          sound.play('ding', 0.69)
          this.gym.setCheckedIn(true)
        }
        if (this.clock >= 3.32) {
          this.gym.setCheckedIn(false)
          runner.pose('idle')
          this.go('wall')
        }
        break
      case 'climb': {
        sound.loop('climb', 0.4)
        const result = this.climb.update(dt, this.use)
        if (!result) break
        sound.loop('climb', 0)
        if (result === 'retry') {
          this.mistake()
          this.go('wall')
        } else {
          runner.yawView = this.gym.yaw
          this.finish()
        }
        break
      }
    }
  }

  override leave() {
    const { runner } = this.crew
    this.gym.setCheckedIn(false)
    this.climb.detach()
    this.contact.leftGrip = this.contact.rightGrip = undefined
    this.cyclist.clear()
    if (this.ride) runner.firstPerson = this.previousView
    this.ride = undefined
    this.taxi.clear()
    if (this.status !== 'done') runner.wear(this.original)
    if (this.phase === 'climb') runner.travel(this.gym.point(0, faceZ + 1.29), this.gym.yaw)
    this.house.breakfast.visible = true
    this.house.blender.rotation.y = 1.27
    super.leave()
  }

  override photoFrame(camera: T.PerspectiveCamera) {
    return this.status === 'running' && this.phase === 'climb' && this.climb.camera(camera)
  }

  override camera(camera: T.PerspectiveCamera) {
    if (this.status !== 'running') return false
    const { sound, runner } = this.crew
    const line = sound.line
    const narrow = camera.aspect < 1
    const sway = Math.sin(this.elapsed * 0.57)
    const h = this.house
    const insert = (x: number, z: number, y: number, tx: number, tz: number, ty: number, fov: number) =>
      frameShot(camera, h.point(x, z), h.floor + y, h.point(tx, tz), h.floor + ty, fov + (narrow ? 19 : 0))
    switch (this.phase) {
      case 'coffee':
        if (this.clock < 2.67) return insert(-1.52, -3.71 + 0.12 * sway, 1.94, -3.52, -2.27, 0.59, 38)
        break
      case 'breakfast':
        if (!this.poured && this.clock < 2.6) return insert(-2.83, -3.39, 1.43, -3.78, -4.37, 1.12, 41)
        if (this.poured && this.clock < 1.39) return insert(-3.12, -5.31, 1.48, -3.742, -5.155, 0.96, 33)
        return insert(-3.47, -5.881 + sway * 0.08, 1.54, -3.084, -4.424, 1.421, 36)
      case 'wardrobe':
      case 'shoes':
        if (this.phase === 'wardrobe' || this.clock < 4.4) {
          return insert(1.02, -3.13, 1.36, 3.07, -1.64, 1.089, 46)
        }
        break
      case 'climb': return this.climb.camera(camera)
      case 'scan': {
        const gym = this.gym
        const push = smoothstep(0.53, 1.47, this.clock)
        const startX = narrow ? -3.958 : -3.845
        return frameShot(camera, gym.point(-3.606, -1.373 - push * 0.321), gym.floor + 1.579 - push * 0.058,
          gym.point(mix(startX, -3.73, push), -1.853 - push * 0.24), gym.floor + 1.256 - push * 0.072,
          narrow ? 71 : 41 - 8 * push)
      }
      case 'handoff':
        if (this.clock < 6.31) {
          const gym = this.gym
          return frameShot(camera, gym.point(2.32, -0.75), gym.floor + 1.33,
            gym.point(0.64, -3.61), gym.floor + 1.16, narrow ? 71 : 38)
        }
        break
      case 'morning': break
      default: return false
    }
    const other = this.contact
    const miles = line?.speaker === 'Miles'
    const focus = miles ? runner : other
    const scale = this.phase === 'coffee' ? 0.49 : 0.74
    const pos = focus.position, reverse = miles ? other.position : runner.position
    const eye = { x: mix(pos.x, reverse.x, scale), z: mix(pos.z, reverse.z, scale) }
    const axis = bearing(runner.position, other.position)
    eye.x += Math.cos(axis) * (0.85 + sway * 0.075)
    eye.z += Math.sin(axis) * (0.85 + sway * 0.075)
    return frameShot(camera, eye, pos.y + 1.57 + 0.021 * sway, pos, focus.eyePosition.y - 0.096, narrow ? 49 : 31)
  }
}
