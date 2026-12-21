import type { PerspectiveCamera } from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { FounderStation } from './founder-station'
import { liveCue, tapedDemo } from './keynote-feed'
import { offset } from './math'

const tapeSeconds = 2.8
const stages = [
  {
    label: 'FAILOVER',
    goal: 'Wi-Fi dropped. Switch to cellular.',
    center: 0.36, tolerance: 0.125, period: 2.6,
  },
  {
    label: 'BENCHMARK',
    goal: 'Heckler in row two. Run the benchmark.',
    center: 0.66, tolerance: 0.115, period: 2.25,
  },
  {
    label: 'CLUSTER',
    goal: 'GPUs spiking. Switch to standby.',
    center: 0.45, tolerance: 0.11, period: 1.95,
  },
  {
    label: 'LAUNCH',
    goal: 'Last cue. Ship to 40,000 viewers.',
    center: 0.58, tolerance: 0.105, period: 1.7,
  },
]

export class TheKeynote extends FounderStation {
  private stage = 0
  private misses = 0
  private stutter = false
  private tape: 'ready' | 'playing' | 'spent' = 'ready'
  private recorded = ''

  protected get intro() {
    return 'Forty thousand people are watching the flagship demo, backstage Wi-Fi is flapping, and Parallax sent hecklers to row two. Hit each cue in the green window as the pace speeds up.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'thekeynote', name: 'The Keynote', area: 'Civic Center', type: 'story',
      x: 2848, z: -2146, yaw: -1.55, payout: 0, result: 'Flagship keynote shipped',
      brief: 'Run four live cues. Save one backup tape for the fastest cue or cover a miss.',
    }, 'dev', 'launch', '#7ce0ff', 'FLAGSHIP KEYNOTE')
  }

  protected reset() {
    this.stage = this.misses = 0
    this.stutter = false
    this.tape = 'ready'
  }

  protected open() { this.showCue() }

  override camera(camera: PerspectiveCamera) {
    if (this.status !== 'running' || this.phase !== 'work') return false
    const point = this.consolePoint
    const ground = this.crew.city.ground(point)
    const rolling = this.tape === 'playing'
    const eye = offset(point, this.job.yaw!, rolling ? -1.92 : -2.57, rolling ? 1.04 : 1.5)
    const fov = Math.max(50, 360 / Math.PI * Math.atan(0.66 / camera.aspect))
    return frameShot(camera, eye, ground + 1.78, point, ground + 1.52, fov)
  }

  private showCue() {
    const cue = 'CUE ' + (this.stage + 1) + ' / ' + stages.length
    const label = this.stutter ? 'BUFFERING' : stages[this.stage].label
    this.paintScreen(ctx => liveCue(ctx, cue, label, this.misses, this.tape === 'ready'))
  }

  private showTape() {
    this.paintScreen(ctx => tapedDemo(ctx, this.recorded, this.clock / tapeSeconds))
  }

  private cursor(clock: number) {
    const { period } = stages[this.stage]
    return (clock % period) / period
  }

  private green(cursor: number) {
    const { center, tolerance } = stages[this.stage]
    return Math.abs(cursor - center) <= tolerance
  }

  protected override get working() {
    return this.tape !== 'playing'
  }

  protected get work(): Omit<Objective, 'title'> {
    if (this.tape === 'playing') return {
      goal: this.stutter ? 'Stutter covered. One miss erased.' : 'Backup rolling. Cue covered.',
      detail: '40,000 people saw that timestamp.',
      cue: { text: 'YESTERDAY · ' + this.recorded, warning: true },
      progress: (this.stage + this.clock / tapeSeconds) / stages.length,
      monitor: true,
      actionOnly: true,
    }
    const { goal, center, tolerance } = stages[this.stage]
    const cursor = this.cursor(this.clock)
    const green = this.green(cursor)
    const ready = this.tape === 'ready'
    const key = this.crew.controls.touch ? 'TAPE' : 'Space / Pad X'
    return {
      goal,
      detail: ready ? key + (this.stutter ? ' · Erase miss & skip' : ' · Skip cue (1 tape)') : 'Tape spent · Live only',
      feedback: this.hint,
      monitor: true,
      timing: { cursor, center, tolerance, secondary: ready ? 'TAPE' : undefined },
      cue: { text: green ? 'SHIP LIVE' : 'HOLD STREAM', warning: !green },
      progress: this.stage / stages.length,
      prompt: this.crew.controls.touch ? 'Tap in green' : 'Hit green  /  Pad A',
    }
  }

  protected interact(dt: number) {
    if (this.tape === 'playing') {
      if (this.clock >= tapeSeconds) {
        this.tape = 'spent'
        this.advance()
      } else if (Math.floor(this.clock * 24) !== Math.floor((this.clock - dt) * 24)) this.showTape()
      return
    }
    if (this.tape === 'ready' && this.crew.controls.pressed('Space')) {
      if (this.stutter) this.misses--
      this.tape = 'playing'
      this.clock = 0
      const date = new Date()
      date.setDate(date.getDate() - 1)
      this.recorded = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
      this.crew.sound.play('whoosh')
      this.showTape()
      return
    }
    if (!this.use) return
    if (!this.green(this.cursor(Math.max(0, this.clock - dt)))) {
      if (++this.misses === 3) {
        this.updateScreen('STREAM OFFLINE')
        this.fail('The livestream crashed mid-demo. Retry the keynote.')
      } else {
        this.stutter = true
        const left = 3 - this.misses
        this.reject('Stutter · ' + left + (left === 1 ? ' miss' : ' misses') + ' left')
        this.showCue()
      }
      return
    }
    this.advance()
  }

  private advance() {
    this.stutter = false
    this.hint = ''
    this.clock = 0
    if (++this.stage === stages.length) return this.succeed('STANDING OVATION',
      'Forty thousand viewers. Two offers. Redwood and Harbor want in together. Apex wants the whole company.')
    this.crew.sound.play('click')
    this.showCue()
  }
}
