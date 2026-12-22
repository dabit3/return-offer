import * as T from 'three'
import { Actor, Vehicle } from './actors'
import { frameShot } from './assignment'
import type { Objective } from './assignment'
import type { Runner } from './runner'
import type { MissionRun } from './scoring'
import type { Assets } from './assets'
import type { Street, City } from './city'
import type { Collision } from './collision'
import type { Controls } from './controls'
import { Route } from './directions'
import type { Sound } from './sound'
import { openingLines } from './dialogue'
import { bearing, clamp, damp, distance, mix, offset, segmentT, smoothstep, turn } from './math'
import type { Point } from './math'
import { roadPose } from './streets'
import { Scenery } from './scenery'
import { Liftgate } from './liftgate'
import { Recall } from './recall'

export type Stage = 'ready' | 'chase' | 'verify' | 'dance' | 'unlocked' | 'take' | 'return' | 'pitch' | 'done'

export class Opening {
  taxi: Vehicle
  priya: Actor
  gabe: Actor
  stage: Stage = 'ready'
  attempt: MissionRun = { activeMs: 0, errors: 0 }
  clock = 0
  road: Street
  private taxiAt = 47
  private gate: Liftgate
  private recall: Recall
  private scanner: T.Mesh
  private runner: Runner
  private sound: Sound
  private city: City
  private drop
  private corner
  private approach: Route
  private collision: Collision
  private props = new T.Group()

  constructor(scene: T.Scene, city: City, assets: Assets, runner: Runner, sound: Sound, collision: Collision) {
    this.city = city
    this.collision = collision
    this.runner = runner
    this.sound = sound
    this.road = city.streets.get('19507000')!
    const plaza = city.streets.get('hut-approach')!
    const entrance = city.streets.get('park-store')!
    this.drop = entrance.points.at(-1)!
    // Priya waits around the end of the store, so lead the player there first.
    this.corner = entrance.points[1]
    this.approach = new Route([
      { street: this.road, from: 30, to: 0 },
      { street: plaza, from: 0, to: plaza.length },
      { street: entrance, from: 0, to: entrance.length },
    ], this.drop)
    this.taxi = new Vehicle(assets, 'car', true)
    this.gate = new Liftgate(this.taxi)
    this.recall = new Recall(assets, city, this.road, plaza, this.taxi, runner, sound, () => this.attempt.errors++)
    this.priya = new Actor(assets, 'priya')
    this.gabe = new Actor(assets, 'gabe')
    this.priya.place(city, this.drop, .92)
    this.gabe.place(city, offset(this.drop, this.priya.yaw, .2, 1.89), -.79)
    this.gabe.pose('call', 0)
    this.scanner = new T.Mesh(new T.RingGeometry(0.91, 0.956, 72), new T.MeshBasicMaterial({
      color: 0x68ffe0, transparent: true, opacity: 0.77, side: T.DoubleSide, depthWrite: false,
    }))
    this.scanner.rotation.x = -Math.PI / 2
    this.scanner.visible = false
    const cone = roadPose(this.road, 141, 1.92)
    const stand = new Scenery()
    stand.box([cone.x, city.ground(cone) + 0.042, cone.z], [0.52, 0.081, 0.52], 0x242323)
    const obstacle = new T.Mesh(new T.CylinderGeometry(0.058, 0.22, 0.73, 18),
      new T.MeshStandardMaterial({ color: 0xfd5426 }))
    obstacle.position.set(cone.x, city.ground(cone) + 0.44, cone.z)
    obstacle.castShadow = true
    const stripe = new T.Mesh(new T.CylinderGeometry(0.1, 0.136, 0.16, 18), new T.MeshStandardMaterial({ color: 0xfcf3de }))
    stripe.position.y = 0.11
    obstacle.add(stripe)
    this.props.add(this.taxi.root, this.priya.root, this.gabe.root, this.scanner, stand.build(), obstacle, this.recall.root)
    scene.add(this.props)
    this.restart()
  }

  leave() {
    this.collision.objects.delete(this.taxi)
    this.props.visible = false
    this.runner.carry(false)
    this.runner.focusAhead = 0
    this.sound.clear()
    this.sound.loop('wind', 0)
    this.sound.score('cruise')
  }

  private enter(stage: Stage) {
    this.stage = stage
    this.clock = 0
  }

  restart() {
    this.props.visible = true
    this.collision.objects.add(this.taxi)
    this.gabe.pose('call')
    this.priya.pose('idle')
    this.sound.clear()
    this.sound.score('chase')
    this.taxiAt = 47
    this.taxi.speed = 0
    this.park()
    this.gate.reset()
    this.recall.reset()
    this.scanner.visible = false
    const start = roadPose(this.road, 35, 1.77)
    this.runner.focusAhead = 0
    this.runner.travel(start, start.yaw)
    this.runner.carry(false)
    this.runner.pose('idle', 0.1)
    this.enter('ready')
  }

  start(attempt: MissionRun = { activeMs: 0, errors: 0 }) {
    if (this.stage !== 'ready') return
    this.attempt = attempt
    this.sound.say(...openingLines.slice(0, 3))
    this.sound.play('whoosh', 0.37)
    this.enter('chase')
  }

  private park() {
    const p = roadPose(this.road, this.taxiAt, 1.83)
    this.taxi.place(this.city, p, p.yaw)
    this.taxi.brake(this.taxi.speed < 1.5)
  }

  private get trunk() { return offset(this.taxi, this.taxi.yaw, -this.taxi.halfLength) }
  private get nearTrunk() { return distance(this.runner.position, this.trunk) <= 2.9 }

  get objective(): Objective {
    const title = 'Localhost'
    const target = { title, destination: this.taxi, lift: 2.42 }
    switch (this.stage) {
      case 'ready':
      case 'chase':
        return { ...target, goal: 'Catch the robotaxi.', prompt: this.nearTrunk ? 'Open trunk' : undefined }
      case 'verify':
        return { ...target, goal: 'Pass the human verification.', prompt: this.nearTrunk ? 'Dance to prove you’re human' : undefined }
      case 'dance':
        return { title, goal: 'Verifying humanity…', progress: clamp(this.clock / 3.36, 0, 1) }
      case 'unlocked':
        if (this.locked) return { title, goal: 'Recover the demo laptop.', dialogue: true }
        return { ...target, goal: 'Recover the demo laptop.', prompt: this.nearTrunk ? 'Take laptop' : undefined }
      case 'take':
        return { title, goal: 'Recover the demo laptop.', dialogue: true }
      case 'return':
        return { title, goal: 'Bring the laptop to Priya.', ...this.delivery, lift: 2.24, cue: this.recall.cue,
          prompt: distance(this.drop, this.runner.position) < 5.5 ? 'Deliver laptop' : undefined }
      case 'pitch': return { title, goal: 'Find out if you got the job.' }
      case 'done': return { title, goal: 'Second interview secured.' }
    }
  }

  // Off the road, street directions loop back to Marine Drive and make the distance jump.
  private get delivery() {
    const { s, index, distance } = this.approach.closest(this.runner.position)
    const turn = this.approach.closest(this.corner)
    const bend = turn.s - 40
    const destination = s < bend - 6 ? this.approach.sample(bend) : s < turn.s - 3 ? this.corner : this.drop
    // Count the whole walk, not just the leg to the next marker, so it never jumps up.
    const remaining = this.approach.length - s + (s > 0 ? 0 : distance)
    if (s <= turn.s - 85) return { destination, remaining }
    return { destination, direct: true, remaining, path: this.approach.points.slice(index) }
  }

  get locked() {
    return this.stage === 'dance' || this.stage === 'take' || this.stage === 'pitch'
      || (this.stage === 'unlocked' && this.clock < 1.15)
  }

  guide() {
    if (this.stage !== 'chase' && this.stage !== 'return') return
    const nearest = this.road.closest(this.runner.position)
    if (this.stage === 'return') {
      if (nearest.s > 20) {
        // Follow the road from the player's own lane, so a sidestep isn't undone.
        const at = this.road.sample(nearest.s)
        const { x, z } = this.runner.position
        const side = (x - at.x) * Math.cos(at.yaw) + (z - at.z) * Math.sin(at.yaw)
        return nearest.distance < 9 ? roadPose(this.road, nearest.s - 8, clamp(side, -3.6, 4.6)) : undefined
      }
      const approach = this.approach.closest(this.runner.position)
      if (approach.distance > 12) return
      // Shorten the turn at walking speed to stay clear of the store sign.
      const ahead = Math.min(10, 5.6 + this.runner.speed * .55)
      return this.approach.sample(approach.s + ahead)
    }
    if (nearest.distance > 7) return
    if (nearest.s > this.taxiAt - 16) return this.trunk
    return roadPose(this.road, nearest.s + 13, 1.83)
  }

  private interact() {
    const runner = this.runner
    if (!this.objective.prompt) return
    switch (this.stage) {
      case 'chase':
        this.taxi.speed = 0
        this.taxi.brake(true)
        this.sound.play('pager', 0.65)
        this.sound.say(...openingLines.slice(3, 6))
        this.enter('verify')
        break
      case 'verify':
        runner.pose('dance', 0.16)
        this.sound.play('whoosh', 0.5)
        this.enter('dance')
        break
      case 'unlocked':
        // Cut to a consistent footing behind the bumper from either side.
        runner.travel(offset(this.taxi, this.taxi.yaw, -2.91, -.04), this.taxi.yaw)
        runner.pose('pick', 0, 0, .52)
        runner.carry(true)
        this.gate.take()
        runner.rightGrip = () => runner.tuckLaptop(this.gate.device,
          smoothstep(.53, 1.38, this.clock), smoothstep(.11, .51, this.clock))
        this.enter('take')
        break
      case 'return':
        this.sound.clear()
        this.sound.score('cruise')
        runner.carry(false)
        // Cut to the same stretch of clear pavement from any approach.
        runner.travel(offset(this.drop, this.priya.yaw, 1.95), this.priya.yaw + Math.PI)
        runner.pose('listen', 0)
        this.sound.play('take')
        this.sound.say(...openingLines.slice(7))
        this.priya.pose('explain', 0)
        this.gabe.pose('hip')
        this.enter('pitch')
        break
    }
  }

  step(dt: number, controls: Controls) {
    if (!this.locked) this.runner.look(dt, controls)
    this.update(dt, controls.pressed('KeyE'))
    if (!this.locked) this.runner.move(dt, controls, this.guide(), 1, this.stage === 'return' ? this.recall.pace : undefined)
  }

  update(dt: number, use: boolean) {
    const runner = this.runner
    if (this.stage !== 'ready' && this.stage !== 'done' && !this.locked) this.attempt.activeMs += dt * 1000
    this.clock += dt
    if (use) this.interact()
    this.scanner.visible = this.stage === 'dance'
    switch (this.stage) {
      case 'chase': {
        const before = this.taxiAt
        const speed = 7.63 * smoothstep(0, 0.79, this.clock) * smoothstep(0, 5, 136 - this.taxiAt)
        this.taxiAt = Math.min(136, this.taxiAt + dt * speed)
        if (this.taxiAt > 135.88) this.taxiAt = 136
        if (before <= 130 && this.taxiAt > 130) {
          this.sound.play('screech', 0.4)
          this.sound.play('horn', 0.33)
        }
        this.taxi.speed = speed
        this.taxi.roll(this.taxiAt - before)
        this.park()
        break
      }
      case 'dance': {
        runner.freeze(bearing(runner.position, this.taxi), dt)
        const q = this.clock / 3.36
        this.scanner.position.copy(runner.position)
        this.scanner.position.y += 0.08 + 1.62 * Math.sin(q * Math.PI) ** 2
        if (q >= 1) {
          this.sound.play('unlock', 0.74)
          runner.pose('idle')
          // Clear the arc of the powered hatch and its reveal camera.
          runner.travel(offset(this.taxi, this.taxi.yaw, -4.82), this.taxi.yaw)
          this.enter('unlocked')
        }
        break
      }
      case 'unlocked':
        this.gate.open(this.clock)
        if (this.locked) runner.freeze(bearing(runner.position, this.taxi), dt)
        break
      case 'take': {
        runner.freeze(this.taxi.yaw, dt)
        const bend = smoothstep(0, .54, this.clock) * (1 - smoothstep(.65, 1.36, this.clock))
        runner.current!.time = .52 + .458 * bend
        runner.attention = this.gate.device.getWorldPosition(this.scanner.position)
        runner.yawView = turn(runner.yawView, bearing(runner.position, this.drop), 3.5, dt)
        if (this.clock >= .53 && this.clock - dt < .53) this.sound.play('take')
        if (this.clock > 1.54) {
          runner.carry(true)
          // Step clear of the bumper, so the follow camera isn't pressed against it.
          runner.travel(offset(this.taxi, this.taxi.yaw, -7), this.taxi.yaw + Math.PI)
          runner.pose('idle', 0)
          this.sound.say(openingLines[6])
          this.recall.start(this.taxiAt, 1.83)
          this.enter('return')
        }
        break
      }
      case 'return':
        this.recall.update(dt)
        if (distance(runner.position, this.trunk) > 1.25 && this.gate.close(dt)) this.sound.play('door', .46, 1.12)
        if (distance(runner.position, this.drop) < 30) this.priya.pose('wave')
        break
      case 'pitch':
        runner.freeze(bearing(runner.position, this.drop), dt)
        runner.attention = this.priya
        runner.pose(this.sound.line?.speaker === 'Miles' ? 'talk' : 'listen', 0.2)
        if (this.sound.line?.speaker === 'Miles') this.priya.pose('talk', 0.3)
        runner.yawView = turn(runner.yawView, runner.yaw + 0.42, 3, dt)
        runner.pitch = damp(runner.pitch, -0.11, 3, dt)
        if (!this.sound.speaking) {
          this.enter('done')
          this.sound.play('sting', 0.71)
          this.gabe.pose('talk')
        }
        break
    }
    this.sound.loop('wind', this.taxi.speed * 0.022 / (1 + 0.035 * distance(this.taxi, runner.position)), 0.94)
    this.priya.animate(dt, this.sound, runner)
    this.gabe.animate(dt, this.sound, this.sound.line?.speaker === 'Priya' ? this.priya : runner)
  }

  // The founders stand still, so an overshooting player can put one in front of the camera.
  clearCamera(camera?: Point) {
    const { position } = this.runner
    for (const { root, position: p } of [this.priya, this.gabe]) {
      if (!camera) root.visible = true
      else {
        const t = segmentT(p, camera, position)
        const between = { x: mix(camera.x, position.x, t), z: mix(camera.z, position.z, t) }
        root.visible = distance(p, camera) > 1.15 && (t === 1 || distance(p, between) > .9)
      }
    }
  }

  camera(cam: T.PerspectiveCamera) {
    if (this.stage === 'dance') {
      // Watch from the open lane, or from up the curb when the taxi would stand between.
      const { taxi, runner: { position } } = this
      const angle = bearing(taxi, position) - taxi.yaw
      const beside = Math.sin(angle) > 0 && Math.cos(angle) * distance(taxi, position) > .25 - taxi.halfLength
      const move = smoothstep(0, 3.36, this.clock)
      const eye = beside
        ? offset(position, taxi.yaw, 3.2 - move * .3, 2 - move * .4)
        : offset(position, taxi.yaw, -1.5 + move * .8, -3.5 + move * .3)
      const focus = offset(position, taxi.yaw, beside ? 0 : .45)
      return frameShot(cam, eye, position.y + 1.38, focus, position.y + 1.02,
        38 * clamp(1.3 / cam.aspect, 1, 1.6))
    }
    if (this.stage === 'take' || (this.stage === 'unlocked' && this.locked)) {
      const taking = this.stage === 'take'
      const move = smoothstep(0, taking ? 1.54 : 1.15, this.clock)
      const { taxi } = this
      const eye = offset(taxi, taxi.yaw, taking ? -3.06 - move * .24 : -4.56 + move * .46,
        taking ? 1.15 + .16 * move : -1.56 + move * .7)
      const focus = offset(taxi, taxi.yaw, taking ? -2.42 - .12 * move : -2.17, taking ? .13 : 0)
      const y = taxi.root.position.y
      return frameShot(cam, eye, y + (taking ? 1.36 : 1.18 + move * .27), focus,
        y + (taking ? 1.025 + .12 * move : 1.259 + .12 * move), (taking ? 37 : 49) * clamp(1.17 / cam.aspect, 1, 1.95))
    }
    if (this.stage !== 'pitch') return false
    const miles = this.sound.line?.speaker === 'Miles'
    const actor = miles ? this.runner : this.priya
    const side = miles ? -1 : 1
    const move = smoothstep(0, 8, this.clock)
    const eye = offset(actor.position, actor.yaw, 1.35 - 0.19 * move, side * (0.48 - 0.08 * move))
    const focus = offset(actor.position, actor.yaw, miles ? 0.13 : 0.02, -side * Math.min(0.12, cam.aspect * 0.073))
    const height = actor.position.y + (miles ? 1.62 : 1.49)
    const fov = (miles ? 26 : 28) * clamp(1.08 / cam.aspect, 1, 1.86)
    return frameShot(cam, eye, actor.position.y + 1.56, focus, height - 0.1, fov)
  }
}
