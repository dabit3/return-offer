import * as T from 'three'
import type { Actor } from './actors'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import { alignment } from './dialogue'
import { bearing, clamp, offset, smoothstep } from './math'
import { cableRig, evalScreens, photoSpot, weightRig } from './release-props'
import { aisle, CableRun, cableZone, EvalWatch, loadingLine, photoMark, sneakPace, track, WeightDrop } from './release-trials'
import { lab, researchFloor } from './research-floor'
import { label } from './scenery'

const title = 'Alignment Problem'
const decision = ['Deploy', 'Roll back']
const shutterDelay = 0.35
const deadline = 45
const trials = ['weights', 'evals', 'relays']
const praise = ['Weights loaded.', 'Caught it cheating on the test.', 'Relays online.']

function spot(x: number, z: number) {
  return { x: lab.x + x, z: lab.z + z }
}

export class Release extends Assignment {
  private lab: ReturnType<typeof researchFloor>
  private blake: Actor
  private casey: Actor
  private badge: T.Mesh<T.BoxGeometry, T.MeshBasicMaterial>
  private phase: 'brief' | 'weights' | 'sneak' | 'photo' | 'cable' | 'cleared' | 'result' | 'choose' | 'aftermath' = 'brief'
  private weights = weightRig()
  private screens = evalScreens()
  private photoSpot = photoSpot()
  private cable = cableRig()
  private drop = new WeightDrop()
  private watch = new EvalWatch()
  private run = new CableRun()
  private online = 0
  private remaining = deadline
  private blurry = false
  private fired = false

  constructor(crew: Crew) {
    super(crew, {
      id: 'alignment', name: title, area: 'SoMa', type: 'story', ...spot(1.95, 5), yaw: 0,
      payout: 48000, promotion: 'Head of AI', alternative: 'Head of AI safety', result: 'PXL-5 live',
      brief: 'Ship Parallax’s new model at the all-hands. The CEO has a special request.',
    }, 'priya', alignment, 'incident', ['relay', 'decline', 'fans', 'click', 'gate', 'ding', 'take', 'flash'])
    this.lab = researchFloor(crew.assets)
    this.blake = this.character('blake')
    this.casey = this.character('casey')
    const badge = label(0.108, 0.139, 224, (c, w, h) => {
      c.fillStyle = '#f4f4ee'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#111926'
      c.fillRect(0, 0, w, 65)
      c.font = 'bold 42px Inter'
      c.fillStyle = '#70ffe0'
      c.fillText('Parallax', 13, 47)
      c.fillStyle = '#111926'
      c.font = '800 76px "Barlow Condensed"'
      c.fillText('BLAKE', 18, 155)
      c.font = '500 39px "IBM Plex Mono"'
      c.fillText('CEO', 21, 201)
    })
    this.badge = new T.Mesh(new T.BoxGeometry(0.11, 0.038, 0.011), new T.MeshBasicMaterial())
    this.badge.position.set(0, -0.054, 0.002)
    badge.add(this.badge)
    const chest = this.blake.model.getObjectByName('Spine02')!
    const scale = 1 / chest.getWorldScale(new T.Vector3()).y
    badge.position.set(-0.085, 0.217, 0.19).multiplyScalar(scale)
    badge.scale.setScalar(scale)
    badge.rotation.y = -0.21
    chest.add(badge)
    this.photoSpot.position.z = photoMark
    this.lab.room.add(this.weights.root, ...this.screens.boards, this.photoSpot, this.cable.root)
    for (const board of this.screens.boards) board.position.copy(this.lab.boards[0].position)
    this.set.add(this.lab.room, this.blake.root, this.casey.root)
  }

  override get spawn() {
    return { ...spot(0.1, 6.6), yaw: 0 }
  }

  protected begin() {
    const { runner, city } = this.crew
    this.phase = 'brief'
    this.online = 0
    this.fired = false
    this.setUp()
    this.badge.material.color.set('#54ffb2')
    this.blake.place(city, spot(2.6, -7.35), Math.PI + 0.36)
    this.casey.place(city, spot(-2.32, 6.08), Math.PI * 0.52)
    this.contact.place(city, spot(2.32, 6.12), -Math.PI * 0.54)
    for (const person of [this.blake, this.casey, this.contact]) {
      person.terrain = undefined
      person.position.y = lab.y
      this.block(person.position, 0.34)
    }
    runner.terrain = undefined
    runner.position.y = lab.y
    for (const side of [-1, 1]) this.block(spot(side * 4.03, 0), 0.65, 10.8)
    this.block(spot(0, -8.63), 4.1, 0.27)
    this.block(spot(0, 8.8), 4.1, 0.3)
    this.say(1, 2)
    this.board(0)
  }

  override leave() {
    super.leave()
    const { runner, city } = this.crew
    runner.terrain = city
    runner.position.y = city.ground(runner.position)
  }

  private board(index: number) {
    this.lab.boards.forEach((board, i) => { board.visible = i === index })
    this.screens.show()
  }

  private showEye() {
    this.board(-1)
    this.screens.show(this.watch.gaze)
  }

  private get testing() {
    return this.phase === 'weights' || this.phase === 'sneak' || this.phase === 'photo' || this.phase === 'cable'
  }

  protected override get interactive() {
    return this.testing || this.phase === 'choose'
  }

  override get objective() {
    const task = super.objective
    if (this.status !== 'failed' || !task) return task
    return { ...task, prompt: 'Retry ' + trials[this.online] }
  }

  // Finished tests stay finished. Only the failed one starts over.
  override retryCheckpoint() {
    if (this.status !== 'failed') return false
    this.status = 'running'
    this.failure = ''
    this.crew.sound.clear()
    this.crew.sound.play('click')
    if (this.online === 1) this.crew.runner.travel(spot(0, loadingLine), 0)
    this.approach()
    return true
  }

  private get steer() {
    const { touch, gamepad } = this.crew.controls
    return touch || gamepad ? 'Stick' : ''
  }

  protected get task(): Objective {
    const task: Objective = { title, goal: 'Brief the release team.' }
    const { phase, steer, online } = this
    if (phase === 'brief') task.prompt = this.introPrompt
    if (this.testing) {
      task.seconds = this.remaining
      task.progress = online / trials.length
    }
    if (phase === 'weights') {
      const { loaded, goal, feedback } = this.drop
      task.goal = 'Catch ' + goal + 'T of weights. Dodge the red NaNs.'
      task.detail = (steer || 'A/D or ←/→') + ' to a green ring   ·   ' + loaded + ' / ' + goal + 'T'
      task.feedback = feedback
      task.progress = Math.min(1, loaded / goal) / trials.length
    } else if (phase === 'sneak') {
      const { gaze, knocked } = this.watch
      task.goal = 'Sneak to the photo spot. Stop while the eye is open.'
      task.detail = (steer ? 'Stick forward' : 'W or ↑') + ' to sneak'
      if (knocked) task.feedback = 'It saw you move.'
      task.cue = gaze === 'away' ? { text: 'GO' } : { text: 'STOP', warning: true }
      task.progress = (1 + 0.8 * this.sneaked) / trials.length
    } else if (phase === 'photo') {
      const cheating = this.watch.gaze === 'away'
      task.goal = 'Photograph the model cheating.'
      task.detail = 'It only cheats with its eye closed.'
      if (this.blurry) task.feedback = 'It looks innocent. Wait for the eye to close.'
      task.viewfinder = true
      task.actionOnly = true
      if (this.clock >= shutterDelay) task.prompt = 'Take photo'
      task.cue = cheating ? { text: 'CHEATING' } : { text: 'ACTING NICE', warning: true }
      task.progress = 1.8 / trials.length
    } else if (phase === 'cable') {
      const { attached, linked, feedback } = this.run
      task.goal = attached ? 'Pull the cable to relay ' + (linked + 1) + '.' : 'Walk to the yellow plug to grab the cable.'
      task.detail = linked === 2
        ? 'Your cable is in the way. Go around the yellow plug.' : 'Never cross your own cable.'
      task.feedback = feedback
      task.progress = (2 + linked / 3) / trials.length
    } else if (phase === 'cleared') {
      task.goal = praise[online]
      task.detail = (online + 1) + ' / ' + trials.length + ' tests passed'
      task.progress = (online + 1) / trials.length
      if (online === 1) {
        task.viewfinder = true
        task.flash = Math.max(0, 1 - this.clock * 4.8)
      }
    } else if (phase === 'result') task.goal = 'Review the model output.'
    else if (phase === 'choose') {
      task.goal = 'Remove the CEO from payroll?'
      task.prompt = 'Confirm decision'
      task.choices = { items: decision, selected: this.selected }
    } else if (phase === 'aftermath') task.goal = 'Check the deployment.'
    return task
  }

  private get place() {
    const { x, z } = this.crew.runner.position
    return { x: x - lab.x, z: z - lab.z }
  }

  private get sneaked() {
    return clamp((loadingLine - this.place.z) / (loadingLine - photoMark), 0, 1)
  }

  private setUp() {
    this.remaining = deadline
    this.drop = new WeightDrop()
    this.watch = new EvalWatch()
    this.run = new CableRun()
    this.blurry = false
    this.cable.reset()
    this.photoSpot.visible = this.weights.root.visible = this.cable.root.visible = false
  }

  private approach() {
    this.setUp()
    this.phase = (['weights', 'sneak', 'cable'] as const)[this.online]
    this.clock = 0
    this.weights.root.visible = this.online === 0
    this.photoSpot.visible = this.online === 1
    this.cable.root.visible = this.online === 2
    if (this.online === 1) this.showEye()
    else this.board(0)
    this.crew.runner.yawView = 0
    this.crew.runner.lastLook = 2
  }

  private roam(dt: number, bounds: { x: number, near: number, far: number }, pace?: number) {
    const { runner, controls } = this.crew
    const from = this.place.z
    runner.move(dt, controls, {
      fixedYaw: 0,
      constrain: (x, z) => {
        const p = track(from, { x: x - lab.x, z: z - lab.z }, dt, bounds)
        return spot(p.x, p.z)
      },
    }, 1, pace)
  }

  private clear() {
    this.phase = 'cleared'
    this.clock = 0
    this.crew.sound.play('gate', 0.55)
  }

  private test(dt: number) {
    const { sound, runner } = this.crew
    this.remaining -= dt
    if (this.remaining <= 0) {
      sound.loop('fans', 0)
      return this.fail('The all-hands started without ' + trials[this.online] + '.')
    }
    if (this.phase === 'weights') {
      this.roam(dt, { x: aisle, near: loadingLine, far: loadingLine })
      const event = this.drop.step(dt, this.place.x)
      if (event === 'caught') sound.play('relay', 0.6, 0.85 + 0.4 * this.drop.loaded / this.drop.goal)
      else if (event) {
        this.mistake()
        sound.play('decline', 0.7)
      }
      if (this.drop.complete) this.clear()
    } else if (this.phase === 'sneak') {
      const { watch } = this
      const before = watch.gaze
      if (watch.knocked) {
        // Shuffle back, facing the screen, without losing the whole aisle.
        const z = Math.min(loadingLine, this.place.z + dt * 1.7)
        Object.assign(runner.position, { z: lab.z + z })
        runner.freeze(0, dt)
        runner.pose('scratch')
      } else {
        // The lane narrows onto the photo spot.
        const x = 0.5 + (aisle - 0.5) * (1 - this.sneaked)
        this.roam(dt, { x, near: loadingLine, far: photoMark }, sneakPace)
      }
      if (watch.step(dt, runner.speed)) {
        this.mistake()
        sound.play('decline')
      }
      if (watch.gaze !== before) {
        this.showEye()
        if (watch.gaze === 'waking') sound.play('click', 0.8)
      }
      if (!watch.knocked && this.place.z <= photoMark + 0.05) {
        this.phase = 'photo'
        this.clock = 0
        this.photoSpot.visible = false
        sound.play('take')
      }
    } else if (this.phase === 'photo') {
      this.face(dt, spot(0, -8.6), 'idle')
      this.watch.step(dt, 0)
      this.showEye()
      if (this.watch.gaze === 'away') this.blurry = false
      // Don't let a press left over from the aisle spend the shot.
      if (!this.use || this.clock < shutterDelay) return
      sound.play('flash', 0.85)
      if (this.watch.gaze === 'away') return this.clear()
      this.mistake()
      this.blurry = true
      sound.play('decline', 0.6)
    } else {
      this.roam(dt, { x: aisle, ...cableZone })
      const event = this.run.step(this.place)
      if (event === 'attached') sound.play('click')
      else if (event === 'linked') sound.play('relay', 0.71, 0.85 + 0.15 * this.run.linked)
      else if (event === 'short') {
        this.mistake()
        sound.play('decline')
      }
      if (this.run.complete) this.clear()
    }
  }

  private advance(dt: number) {
    const { runner } = this.crew
    runner.freeze(0, dt)
    runner.pose('idle')
    if (this.clock < 1.3) return
    this.online++
    if (this.online < trials.length) return this.approach()
    this.phase = 'result'
    this.clock = 0
    this.weights.root.visible = this.cable.root.visible = false
    this.say(3, 6)
    this.board(1)
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    const voice = sound.line?.speaker
    const cue = sound.line?.audio
    this.contact.pose(voice === 'Priya' ? 'talk' : 'idle')
    this.casey.pose(voice === 'Casey' ? 'talk' : 'idle')
    this.casey.animate(dt, sound, voice === 'Blake' ? this.blake.position : runner.position)
    this.blake.pose(this.fired ? 'panic' : voice === 'Blake' ? 'explain' : 'listen')
    this.blake.animate(dt, sound, runner.position)
    for (const [i, { lamp }] of this.lab.terminals.entries()) {
      if (i === this.online) lamp.material.color.setRGB(2, 0.49 + 0.27 * Math.sin(this.elapsed * 11), 0.04)
      else lamp.material.color.set(i < this.online ? 0x3effc1 : 0x43495a)
    }
    sound.loop('fans', this.testing ? 0.24 : 0.13)
    if (this.phase === 'brief') {
      this.face(dt, voice === 'Casey' ? this.casey.position : this.contact.position, 'listen')
      if (this.skipIntro() || !sound.speaking) this.approach()
    } else if (this.testing) this.test(dt)
    else if (this.phase === 'cleared') this.advance(dt)
    else {
      this.face(dt, this.blake.position, voice === 'Miles' ? 'shrug' : 'hip')
      if (this.phase === 'result') {
        if (cue === 'alignment05') this.board(2)
        if (!sound.speaking) this.phase = 'choose'
      } else if (this.phase === 'choose' && this.select(decision.length)) {
        this.alternate = this.selected === 1
        this.phase = 'aftermath'
        this.clock = 0
        sound.play('click')
        if (this.alternate) this.say(12, 15)
        else this.say(7, 11)
        this.board(this.alternate ? 4 : 3)
      } else if (this.phase === 'aftermath') {
        if (!this.alternate && this.clock > 2.7 && !this.fired) {
          this.fired = true
          this.badge.material.color.setRGB(4.2, 0.01, 0.004)
          sound.play('decline', 0.58)
        }
        if (!sound.speaking) {
          sound.loop('fans', 0)
          this.finish()
        }
      }
    }
    runner.position.y = lab.y + runner.lift
    if (this.online === 0) this.weights.update(dt, this.drop, this.place.x, this.phase === 'weights')
    if (this.online === 2) this.cable.update(dt, this.elapsed, this.run, this.place)
  }

  override camera(cam: T.PerspectiveCamera) {
    const { runner, sound } = this.crew
    const pos = runner.position
    const speaker = sound.line?.speaker
    if (this.phase === 'brief') {
      const eye = spot(-0.75 + smoothstep(0, 7, this.clock) * 1.4, 9.87)
      return frameShot(cam, eye, lab.y + 2.12, spot(0, 4), lab.y + 1.27, 57)
    }
    if (this.testing || this.phase === 'cleared' || this.status === 'failed') {
      const { x, z } = this.place
      // Phones held upright need a taller view to keep both walls in frame.
      const fov = (base: number, width: number) =>
        2 * Math.atan(Math.max(Math.tan(base * Math.PI / 360), width / cam.aspect)) * 180 / Math.PI
      if (this.online === 0) {
        // Hold still, so the landing rings do too.
        return frameShot(cam, spot(0, 8.6), lab.y + 2.45, spot(0, 2), lab.y + 1.45, fov(56, 0.6))
      }
      // Step back on a failure, or the player's head fills the lens.
      if ((this.phase === 'photo' && this.status !== 'failed') || (this.phase === 'cleared' && this.online === 1)) {
        return frameShot(cam, spot(x, z - 0.2), lab.y + 1.66, spot(0, -8.6), lab.y + 2.2, fov(40, 0.5))
      }
      if (this.online === 1) {
        return frameShot(cam, spot(x * 0.5 + 0.75, z + 3.1), lab.y + 2.05, spot(0, -8.6), lab.y + 2, fov(50, 0.52))
      }
      return frameShot(cam, spot(0, 3.7), lab.y + 3.85, spot(0, -3.1), lab.y, fov(56, 0.58))
    }
    if (speaker === 'Blake') {
      const eye = spot(0.58, -4.34)
      return frameShot(cam, eye, lab.y + 1.46, this.blake.position, lab.y + 1.28, 41)
    }
    if (speaker === 'Priya') {
      return frameShot(cam, spot(0.2, 6.98), lab.y + 1.42, this.contact.position, lab.y + 1.3, 39)
    }
    if (speaker === 'Miles') {
      const eye = offset(pos, bearing(pos, this.blake.position), 2.53, -0.53)
      eye.x = clamp(eye.x, lab.x - 3, lab.x + 3)
      eye.z = Math.max(lab.z - 8.2, eye.z)
      return frameShot(cam, eye, lab.y + 1.5, pos, lab.y + 1.32, 37)
    }
    return frameShot(cam, spot(0.17, -2.05), lab.y + 1.89, spot(0, -8.6), lab.y + 1.96, 41)
  }
}
