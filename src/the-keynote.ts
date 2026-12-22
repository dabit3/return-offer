import type { PerspectiveCamera } from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { FounderStation } from './founder-station'
import { liveFeed, tapedDemo } from './keynote-feed'
import { airTarget, keynoteFrame, KeynoteShot, shotLimit, shots } from './keynote-shot'
import { offset } from './math'

const tapeSeconds = 3.2

export class TheKeynote extends FounderStation {
  protected override readonly usePrompt = 'Operate live camera'
  private shot = new KeynoteShot(0)
  private misses = 0
  private missedHere = false
  private tape: 'ready' | 'playing' | 'spent' = 'ready'
  private recorded = ''

  protected get intro() {
    return 'Stay on the gold package, and keep its copy off the air. It’s not lying. It’s framing. If it all goes wrong, we’ve got one backup tape.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'thekeynote', name: 'The Keynote', area: 'Civic Center', type: 'story',
      x: 2848, z: -2146, yaw: -1.55, payout: 0, result: 'Flagship keynote shipped',
      brief: 'Keep the gold H-204 in four live shots. Leave its double out.',
    }, 'dev', 'launch', '#7ce0ff', 'FLAGSHIP KEYNOTE')
  }

  protected reset() {
    this.shot = new KeynoteShot(0)
    this.misses = 0
    this.missedHere = false
    this.tape = 'ready'
  }

  protected open() {
    this.showFeed()
    this.saveShot()
  }

  // A fresh set of misses on the shot that failed. A spent tape stays spent.
  private saveShot() {
    const { index } = this.shot
    this.saveStage('Retry shot ' + (index + 1), () => {
      this.shot = new KeynoteShot(index)
      this.misses = 0
      this.missedHere = false
      this.hint = ''
      this.showFeed()
    })
  }

  override camera(camera: PerspectiveCamera) {
    if (this.status !== 'running' || this.phase !== 'work') return false
    const point = this.consolePoint
    const { rise, halfHeight } = keynoteFrame(camera.aspect, this.crew.controls)
    const y = this.crew.city.ground(point) + this.panel.position.y + rise
    const eye = offset(point, this.job.yaw!, -.96)
    return frameShot(camera, eye, y, point, y, 360 / Math.PI * Math.atan(halfHeight / (.96 - this.panel.position.z)))
  }

  private get panControl() {
    const { touch, gamepad } = this.crew.controls
    return touch ? 'Drag on WIDE' : gamepad ? 'Left stick' : 'A/D, ←/→ or drag'
  }

  private showFeed() {
    this.paintScreen(ctx => {
      if (this.tape === 'playing') tapedDemo(ctx, this.recorded, this.clock / tapeSeconds)
      else liveFeed(ctx, this.shot, {
        misses: this.misses, tape: this.tape === 'ready', retry: this.missedHere, control: this.panControl,
      })
    })
  }

  protected override get working() {
    return this.tape !== 'playing'
  }

  protected get work(): Omit<Objective, 'title'> {
    const { shot, tape } = this
    if (tape === 'playing') return {
      goal: this.missedHere ? 'Backup rolling. One miss erased.' : 'Backup rolling. Shot covered.',
      detail: '40,000 people saw that.',
      cue: { text: 'YESTERDAY · ' + this.recorded, compact: this.recorded, warning: true, footer: true },
      progress: (shot.index + this.clock / tapeSeconds) / shots.length,
      monitor: true, tape, actionOnly: true,
    }
    const { controls } = this.crew
    const key = controls.touch ? 'TAPE ×1' : controls.label('Space') + ' · TAPE ×1'
    const action = this.missedHere ? 'Retry' : 'Start'
    return {
      goal: shot.live ? this.panControl + '. Gold only, ' + airTarget + 's.'
        : action + ': ' + (controls.touch ? 'drag WIDE box to gold.' : this.panControl + ' to frame gold.'),
      detail: tape === 'ready'
        ? key + ': skip shot' + (this.missedHere ? ', erase 1 miss' : '') + '. Air both robots & old date.' : 'Tape spent.',
      feedback: this.hint,
      monitor: true, tape, actionOnly: true,
      keynote: { shot, misses: this.misses, retry: this.missedHere },
      cue: {
        text: 'SHOT ' + (shot.index + 1) + '/' + shots.length + ' · ' + shot.guide,
        compact: shot.direction, warning: !!shot.issue, footer: true,
      },
      progress: (shot.index + shot.air / airTarget) / shots.length,
    }
  }

  protected interact(dt: number) {
    const { controls, sound } = this.crew
    const redraw = Math.floor(this.clock * 30) !== Math.floor((this.clock - dt) * 30)
    if (this.tape === 'playing') {
      if (this.clock >= tapeSeconds) {
        this.tape = 'spent'
        this.advance()
      } else if (redraw) this.showFeed()
      return
    }
    if (this.tape === 'ready' && controls.pressed('Space')) {
      if (this.missedHere) this.misses--
      this.tape = 'playing'
      this.clock = 0
      const date = new Date()
      date.setDate(date.getDate() - 1)
      this.recorded = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
      sound.play('whoosh')
      this.showFeed()
      return
    }

    const { shot } = this
    shot.step(dt, controls.steering, controls.lookX, controls.swipe?.x)
    if (shot.live) this.hint = ''
    if (shot.air >= airTarget) return this.advance()
    if (shot.seconds >= shotLimit) {
      if (++this.misses === 3) {
        this.updateScreen('STREAM OFFLINE')
        return this.fail(shot.miss + '. Three misses. Keep gold H-204 in frame alone.')
      }
      this.missedHere = true
      const left = 3 - this.misses
      this.reject(shot.miss + ' · ' + left + (left === 1 ? ' miss' : ' misses') + ' left')
      controls.swipe = undefined
      this.shot = new KeynoteShot(shot.index)
      this.showFeed()
    } else if (redraw) this.showFeed()
  }

  private advance() {
    this.crew.controls.swipe = undefined
    this.missedHere = false
    this.hint = ''
    this.clock = 0
    const next = this.shot.index + 1
    if (next === shots.length) return this.succeed('STANDING OVATION',
      'Forty thousand viewers, and only half were bots. Two offers. Redwood and Harbor want in together. Apex wants the whole company.')
    this.shot = new KeynoteShot(next)
    this.saveShot()
    this.crew.sound.play('click')
    this.showFeed()
  }
}
