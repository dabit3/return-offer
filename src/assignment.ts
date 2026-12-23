import * as T from 'three'
import { Actor } from './actors'
import type { Vehicle } from './actors'
import type { Assets, Character } from './assets'
import type { Job, Progress, Venture } from './career'
import type { City } from './city'
import type { Collision, Obstacle } from './collision'
import type { Controls } from './controls'
import type { DevinSession } from './devin'
import type { Driving } from './driving'
import { bearing, distance, offset, turn } from './math'
import type { Point } from './math'
import type { MeetingDemo } from './meeting-demo'
import type { BoomCue } from './podcast'
import type { Runner } from './runner'
import type { MissionRun } from './scoring'
import type { ReceiptReview } from './receipt-review'
import type { SprintFlight } from './sprint-flight'
import type { Line, Music, Sound } from './sound'

export interface Objective {
  title: string
  goal: string
  detail?: string
  feedback?: string
  invoiceTotal?: string
  prompt?: string
  destination?: Point
  // Measure to the marker itself, while the map still follows the road.
  beeline?: boolean
  tracking?: Point & { yaw: number }
  locator?: { point: Point, pulse: number }
  lift?: number
  // Keep the marker up when the target is already close by.
  pinned?: boolean
  progress?: number
  seconds?: number
  boom?: BoomCue
  meeting?: MeetingDemo
  phones?: {
    point: Point
    label: string
    status: string
    progress: number
    active: boolean
    tone: 'good' | 'bad' | 'open' | 'off'
  }[]
  timing?: { cursor: number, center: number, tolerance: number }
  flight?: SprintFlight
  cue?: {
    text: string
    warning?: boolean
    footer?: boolean
    stickHint?: boolean
    keys?: { caps: string[], label: string, active: boolean }[]
    caption?: { heading: string, text: string, progress: number }
  }
  choices?: {
    items: string[]
    selected: number
    keyboardHint?: string
    sheet?: { question: string, rows?: [string, string, string][], shared?: boolean }
    meetup?: { screen: 'books' | 'wire' | 'post', question: string }
    devin?: { repo: string, message: [string, string], patch?: string[] }
  }
  viewfinder?: boolean | 'aim' | 'locked'
  snapshot?: HTMLCanvasElement
  receipt?: { review: ReceiptReview, lens: T.Vector3 }
  monitor?: boolean
  tape?: Controls['tape']
  useAct?: boolean
  fixedView?: boolean
  dialogue?: boolean
  actionOnly?: boolean
  flash?: number
  direct?: boolean
  // The camera faces the stage, not the way Miles is facing. Keep the marker on the ground, clear of signs.
  staged?: boolean
  // Drawn on the minimap in place of street directions.
  path?: Point[]
  // Walking distance left, when the marker sits on a turn rather than the goal.
  remaining?: number
}

export interface Crew {
  scene: T.Scene
  groundContacts: Map<T.Object3D, number>
  assets: Assets
  controls: Controls
  city: City
  runner: Runner
  collision: Collision
  driving: Driving
  sound: Sound
}

// Sites stay in the world between visits. Props and collisions only used during a
// mission belong to the set, so aborting or replaying always restores free roam.
export abstract class Assignment {
  readonly site = new T.Group()
  private cast: Actor[] = []
  protected readonly set = new T.Group()
  // Missing only on timed runs, which nobody hosts.
  protected contact!: Actor
  private hosted: boolean
  protected crew: Crew
  protected lines: Line[]
  protected music: Music
  protected sounds: string[]
  private obstacles: Obstacle[] = []
  protected failedBefore = false
  private savedStage?: { prompt: string, restore: () => void }
  readonly job: Job
  closedStreet?: string
  ride?: Vehicle
  closedDriveway?: Obstacle
  status: 'ready' | 'running' | 'failed' | 'done' = 'ready'
  clock = 0
  failure = ''
  alternate = false
  venture: Venture = {}
  attempt: MissionRun = { activeMs: 0, errors: 0 }
  protected elapsed = 0
  protected selected = 0

  constructor(crew: Crew, job: Job, host: Character | undefined, lines: Line[], music: Music, sounds: string[] = []) {
    this.crew = crew
    this.job = job
    this.lines = lines
    this.music = music
    this.sounds = sounds
    this.hosted = !!host
    this.site.add(this.set)
    if (host) {
      this.contact = this.character(host)
      this.contact.place(crew.city, job, (job.yaw ?? 0) + Math.PI)
      this.site.add(this.contact.root)
    }
    this.set.visible = this.site.visible = false
    crew.scene.add(this.site)
  }

  protected abstract begin(progress: Progress): void
  protected abstract play(dt: number, cityTime: number): void
  protected abstract get task(): Objective
  protected get interactive() { return false }
  get playing() { return this.status === 'running' && this.interactive }

  // Set at the start of each stage. A retry rebuilds only that stage, with a
  // fair clock, and keeps the attempt's active time and errors in the score.
  protected saveStage(prompt: string, restore: () => void) {
    this.savedStage = { prompt, restore }
  }

  retryCheckpoint() {
    if (this.status !== 'failed' || !this.savedStage) return false
    const { runner, sound } = this.crew
    sound.clear()
    sound.play('click')
    runner.pose('idle')
    this.status = 'running'
    this.failure = ''
    this.clock = 0
    this.savedStage.restore()
    return true
  }

  protected character(name: Character) {
    const actor = new Actor(this.crew.assets, name)
    this.cast.push(actor)
    return actor
  }

  reserveCast(reserved: Set<Character>) {
    if (!this.site.visible || !this.hosted) return
    if (this.status === 'ready') {
      if (this.contact.root.visible) reserved.add(this.contact.name)
      return
    }
    // Reserve supporting actors before their entrance, including off-camera dialogue.
    for (const actor of this.cast) reserved.add(actor.name)
  }

  get result() { return this.job.result }

  // A verified wire is final even while the closing dialogue is playing.
  get settled() { return this.status === 'done' || !!this.venture.receipt }

  get objective(): Objective | undefined {
    if (this.status === 'done') return
    if (this.status === 'failed') return { title: this.job.name, goal: this.failure, prompt: this.savedStage?.prompt ?? 'Retry mission' }
    return this.task
  }

  get spawn() {
    const yaw = this.job.yaw ?? 0
    return { ...offset(this.job, yaw, -3.7), yaw }
  }

  preload() {
    const { sound } = this.crew
    return Promise.all([sound.load([this.music, ...this.sounds]), sound.loadMissionDialogue(this.lines)])
  }

  show(available: boolean, dt: number) {
    const player = this.crew.runner.position
    const near = available && distance(player, this.job) < 135
    this.site.visible = this.status !== 'ready' || near
    if (!this.site.visible || !this.hosted) return
    if (this.status === 'ready') {
      const close = distance(player, this.job) < 10
      const yaw = close ? bearing(this.job, player) : (this.job.yaw ?? 0) + Math.PI
      this.contact.yaw = turn(this.contact.yaw, yaw, 6, dt)
      this.contact.pose(close ? 'talk' : 'idle')
    }
    const sound = this.status === 'running' || this.status === 'failed' ? this.crew.sound : undefined
    this.contact.animate(dt, sound, this.contact.attention ?? this.crew.runner)
  }

  protected block(p: Point, radius: number, halfLength = radius, yaw = 0): Obstacle {
    const body = { x: p.x, z: p.z, yaw, radius, halfLength }
    this.crew.collision.objects.add(body)
    this.obstacles.push(body)
    return body
  }

  protected say(first: number, last = first) {
    this.crew.sound.say(...this.lines.slice(first - 1, last))
  }

  protected walk(dt: number, goal?: Point) {
    const { runner, controls } = this.crew
    runner.look(dt, controls)
    runner.move(dt, controls, goal)
  }

  protected face(dt: number, target: Point, pose: string) {
    const { runner } = this.crew
    runner.attention = target === this.job || target === this.contact.position ? this.contact : target
    runner.freeze(bearing(runner.position, target), dt)
    runner.pose(pose)
  }

  protected get use() {
    return this.crew.controls.pressed('KeyE', 'Enter')
  }

  protected get introPrompt() {
    return this.failedBefore ? 'Skip intro' : undefined
  }

  protected skipIntro() {
    if (!this.failedBefore || !this.use) return false
    this.crew.sound.clear()
    return true
  }

  protected select(count: number) {
    const { controls, sound } = this.crew
    const left = controls.pressed('KeyA', 'ArrowLeft', 'ArrowUp')
    const right = controls.pressed('KeyD', 'ArrowRight', 'ArrowDown', 'Space')
    if (controls.choice !== undefined && controls.choice < count) {
      this.selected = controls.choice
      sound.play('turn', 0.52)
    }
    if (left || right) {
      this.selected = (this.selected + (left ? -1 : 1) + count) % count
      sound.play('turn', 0.52)
    }
    return this.use
  }

  protected code(session: DevinSession) {
    this.selected = session.selected
    const confirm = this.select(session.items.length)
    session.selected = this.selected
    if (confirm) {
      this.crew.sound.play('click')
      return session.confirm()
    }
  }

  start(progress: Progress, attempt: MissionRun = { activeMs: 0, errors: 0 }) {
    const { runner, sound, city } = this.crew
    sound.clear()
    sound.score(this.music)
    runner.travel(this.spawn, this.spawn.yaw)
    runner.pose('idle')
    if (this.hosted) {
      this.contact.place(city, this.job, bearing(this.job, runner.position))
      this.contact.root.visible = true
      this.contact.pose('talk')
    }
    this.set.visible = this.site.visible = true
    this.status = 'running'
    this.failure = ''
    this.savedStage = undefined
    this.failedBefore = !!progress.failed?.includes(this.job.id)
    this.elapsed = this.clock = this.selected = 0
    this.alternate = false
    this.venture = {}
    this.attempt = attempt
    this.begin(progress)
  }

  step(dt: number, cityTime: number) {
    this.clock += dt
    this.elapsed += dt
    if (this.status !== 'running') return
    if (this.playing) this.attempt.activeMs += dt * 1000
    this.play(dt, cityTime)
  }

  protected mistake() {
    this.attempt.errors++
  }

  protected fail(reason: string, line?: number) {
    this.mistake()
    this.showFailure(reason, line)
  }

  protected showFailure(reason: string, line?: number) {
    const { runner, sound } = this.crew
    sound.clear()
    if (line) this.say(line)
    sound.play('fail')
    runner.pose('scratch')
    this.failure = reason
    this.status = 'failed'
    this.clock = 0
  }

  protected finish() {
    this.status = 'done'
    this.clock = 0
    this.crew.runner.pose('fist', 0.2)
    this.crew.sound.play('sting', 0.84)
    this.crew.sound.score('cruise')
  }

  leave() {
    const { runner, collision, sound, city } = this.crew
    this.set.visible = false
    this.status = 'ready'
    if (this.hosted) {
      this.contact.root.visible = true
      this.contact.place(city, this.job, (this.job.yaw ?? 0) + Math.PI)
      this.contact.pose('idle')
    }
    for (const body of this.obstacles) collision.objects.delete(body)
    this.obstacles.length = 0
    for (const name of this.sounds) sound.loop(name, 0)
    sound.clear()
    sound.score('cruise')
    runner.carry(false)
    runner.focusAhead = 0
    runner.pose('idle')
  }

  camera(_cam: T.PerspectiveCamera) {
    return false
  }

  photoFrame(_cam: T.PerspectiveCamera) {
    return false
  }
}

// A stage inherits any time banked earlier, but a retry never starts with less
// than the share of the mission clock its remaining stages were given.
export function stageClock(left: number, limit: number, share: number) {
  return Math.max(left, limit * share)
}

export function frameShot(camera: T.PerspectiveCamera, eye: Point, y: number, focus: Point, targetY: number, fov: number) {
  camera.position.set(eye.x, y, eye.z)
  camera.lookAt(focus.x, targetY, focus.z)
  camera.focus = Math.hypot(eye.x - focus.x, y - targetY, eye.z - focus.z)
  camera.fov = fov
  camera.updateProjectionMatrix()
  return true
}
