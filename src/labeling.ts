import * as T from 'three'
import type { Actor } from './actors'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import { labels } from './dialogue'
import type { Marina } from './marina'
import { bearing, clamp, distance, offset, smoothstep, turn } from './math'

const title = 'Board Members'
const pier = { x: 3420.5, z: -5421, yaw: Math.PI / 2 }
const viewpoints = [
  { x: 3433, z: -5421.2 },
  { x: 3443.8, z: -5421.2 },
  { x: 3455, z: -5421.2 },
]
const options = ['Sea lion', 'Venture capitalist']

export class Labeling extends Assignment {
  private marina: Marina
  private blake: Actor
  private shot = 0
  private errors = 0
  private retry = 0
  private phase: 'brief' | 'walk' | 'focus' | 'snap' | 'review' = 'brief'

  constructor(crew: Crew, marina: Marina) {
    super(crew, {
      id: 'labels', name: title, type: 'story', area: 'Pier 39', ...pier,
      promotion: 'AI engineer', payout: 8500, result: 'Training set delivered',
      brief: 'Help Casey sort out a problem with the training data at Pier 39.',
    }, 'casey', labels, 'valley', ['flash', 'bark', 'decline'])
    this.marina = marina
    this.blake = this.character('blake')
    this.blake.place(crew.city, { x: 3444.4, z: -5423.62 }, Math.PI + 0.15)
    this.set.add(this.blake.root)
  }

  protected begin() {
    this.phase = 'brief'
    this.shot = this.errors = this.retry = 0
    this.block(this.blake.position, 0.34)
    this.say(1, 4)
    this.crew.sound.play('gull', 0.24)
  }

  private get close() {
    return distance(this.crew.runner.position, viewpoints[this.shot]) < 2.7
  }

  protected override get interactive() {
    return this.phase === 'walk' || (this.phase === 'focus' && this.retry <= 0)
  }

  protected get task(): Objective {
    const task: Objective = { title, goal: 'Meet Casey at the pier.', dialogue: this.phase === 'brief' }
    if (this.phase === 'brief') return { ...task, prompt: this.introPrompt }
    task.progress = (this.shot + Number(this.phase === 'snap' || this.phase === 'review')) / 3
    if (this.phase === 'walk') {
      task.destination = viewpoints[this.shot]
      task.goal = 'Reach photo spot ' + (this.shot + 1) + ' of 3.'
      task.lift = 1.24
      task.direct = true
      if (this.close) task.prompt = 'Raise camera'
    } else if (this.phase === 'focus') {
      task.viewfinder = true
      task.goal = this.retry > 0 ? 'Wrong label. One more try.' : 'Label the subject   ·   ' + (this.shot + 1) + ' / 3'
      task.choices = { items: options, selected: this.selected }
      task.prompt = 'Take photo'
    } else {
      task.viewfinder = this.phase === 'snap'
      task.flash = Math.max(0, 1 - this.clock * 4.8)
      task.goal = this.phase === 'snap' ? 'Label accepted.' : 'Check the evaluation results.'
    }
    return task
  }

  private advance() {
    const { runner } = this.crew
    this.phase = 'walk'
    this.clock = 0
    this.retry = 0
    runner.lastLook = 2
    runner.yawView = bearing(runner.position, viewpoints[this.shot])
  }

  private photograph() {
    const { sound } = this.crew
    if (!this.select(options.length) || this.retry > 0) return
    if (this.selected !== Number(this.shot === 1)) {
      this.errors++
      if (this.errors >= 2) return this.fail('The board voted to keep the sea lion.', 11)
      this.mistake()
      this.retry = 1.7
      sound.play('decline')
      this.say(11)
      return
    }
    sound.play('flash', 0.85)
    if (this.shot !== 1) sound.play('bark', 0.54)
    this.phase = 'snap'
    this.clock = 0
    if (this.shot === 1) this.say(5)
    if (this.shot === 2) this.say(6, 7)
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    const blake = this.blake
    const speaking = sound.line?.speaker
    blake.pose(speaking === 'Blake' ? 'talk' : 'idle')
    const posing = this.shot === 1 && (this.phase === 'focus' || this.phase === 'snap')
    blake.yaw = turn(blake.yaw, posing ? Math.PI + 0.15 : bearing(blake.position, runner.position), 9, dt)
    blake.animate(dt, sound, runner.position)
    this.contact.pose(speaking === 'Casey' ? 'talk' : 'listen')
    if (this.phase === 'brief') {
      this.face(dt, this.job, speaking === 'Miles' ? 'shrug' : 'listen')
      if (this.skipIntro() || this.clock > 8.84) this.advance()
    } else if (this.phase === 'walk') {
      this.walk(dt, viewpoints[this.shot])
      if (this.close && this.use) {
        this.phase = 'focus'
        this.clock = 0
        this.selected = 0
        sound.play('take')
        this.saveStage('Retry photo ' + (this.shot + 1), () => { this.selected = this.errors = this.retry = 0 })
      }
    } else {
      const focus = this.shot === 1 ? blake.position : this.subject()
      const reviewPose = speaking === 'Miles' ? 'shrug' : 'idle'
      this.face(dt, focus, this.phase === 'review' ? reviewPose : 'text')
      if (this.phase === 'focus') {
        this.retry = Math.max(0, this.retry - dt)
        this.photograph()
      } else if (this.phase === 'snap' && this.clock > (this.shot === 2 ? 2.3 : 0.72)) {
        if (this.shot === 2) {
          this.clock = 0
          this.phase = 'review'
          this.say(8, 10)
        } else {
          this.shot++
          this.advance()
        }
      } else if (this.phase === 'review' && !sound.speaking) this.finish()
    }
  }

  private subject() {
    const animal = this.shot === 0 ? this.marina.lion : this.marina.investor
    return animal.getWorldPosition(new T.Vector3())
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running') return false
    const { runner, sound } = this.crew
    if (this.phase === 'brief') {
      const format = clamp(1.12 / cam.aspect, 1, 1.94)
      if (sound.line?.audio === 'labels03') {
        const lion = this.subject()
        const eye = offset(lion, 0, -4.5 + 0.19 * (this.clock - 6), -0.82)
        return frameShot(cam, eye, 1.34, lion, 1.15, 30 * format)
      }
      if (sound.line?.audio === 'labels02') {
        const eye = offset(runner.position, pier.yaw, 1.38, 0.43)
        const focus = offset(runner.position, pier.yaw, 0.07, -0.11 / format)
        return frameShot(cam, eye, runner.position.y + 1.53, focus, runner.position.y + 1.525, 25 * format)
      }
      const eye = offset(pier, pier.yaw, -1.52 + this.clock * 0.06, 0.53)
      return frameShot(cam, eye, runner.position.y + 1.57, offset(pier, pier.yaw, -0.1, -0.13 / format),
        this.contact.position.y + 1.409, 24 * format)
    }
    if (this.phase === 'walk') return false
    if (this.phase === 'review' && sound.line?.audio === 'labels08') {
      const eye = offset(this.contact.position, pier.yaw, -2.9 + 0.064 * this.clock, 1.36)
      return frameShot(cam, eye, this.contact.position.y + 1.45, this.contact.position, this.contact.position.y + 1.28, 41)
    }
    if (this.phase === 'review' && sound.line?.audio !== 'labels10' && sound.line?.audio !== 'labels07') {
      const eye = offset(runner.position, runner.yaw, 2.27, 1.2)
      return frameShot(cam, eye, runner.position.y + 1.46, runner.position, runner.position.y + 1.23, 36)
    }
    const zoom = smoothstep(0, 0.46, this.clock)
    const format = Math.min(1.7, Math.max(1, 1 / cam.aspect))
    if (this.shot === 1) {
      const who = this.blake.position
      const eye = offset(who, 0, -2.62, -0.4)
      return frameShot(cam, eye, who.y + 1.49, who, who.y + 1.18, (this.phase === 'focus' ? 44 - 9 * zoom : 35) * format)
    }
    const target = this.subject()
    const eye = offset(target, 0, -6.95, -1.02)
    const closeup = this.phase === 'review' && sound.line?.audio === 'labels10'
    const fov = closeup ? 14 : this.phase === 'focus' ? 27 - 5 * zoom : 22
    return frameShot(cam, eye, 2.54, target, target.y + (closeup ? 0.99 : 0.59), fov * format)
  }
}
