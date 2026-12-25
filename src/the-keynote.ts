import { MathUtils, type PerspectiveCamera } from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import type { Obstacle } from './collision'
import { FounderStation } from './founder-station'
import { tapedDemo } from './keynote-feed'
import { handheld, KeynoteShot, lensTan, screenAt, shots, square, starts, type Spot } from './keynote-shot'
import { keynoteStage } from './keynote-stage'
import { bearing, clamp, offset, smoothstep } from './math'
import { printAspect, viewfinderSize } from './viewfinder'

const tapeSeconds = 3.2
const dodgeRearm = .5
const yaw = -1.55
const podium: Spot = { forward: 10.5, side: -1.6 }

export class TheKeynote extends FounderStation {
  protected override readonly usePrompt = 'Direct the broadcast'
  private shot = new KeynoteShot(0)
  private misses = 0
  private missedHere = false
  private sinceDodge = Infinity
  private tape: 'ready' | 'playing' | 'spent' = 'ready'
  private recorded = ''
  private sign = ''
  private stage?: ReturnType<typeof keynoteStage>
  private bodies?: Record<'gold' | 'copy', Obstacle>

  protected get intro() {
    return 'We told everyone we built one robot. We built two. Keep the camera on the gold one, and keep its copy out of the shot. Legal says it isn’t lying if nobody asks. If it all goes wrong, we’ve got one backup tape.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'thekeynote', name: 'The Keynote', area: 'Civic Center', type: 'story',
      x: 2848, z: -2131, yaw, payout: 0, result: 'Flagship keynote shipped',
      brief: 'Film four live shots of the gold robot. Keep its copy out of the shot.',
    }, 'dev', 'launch', '#7ce0ff', 'FLAGSHIP KEYNOTE', ['relay'])
  }

  protected override get consolePoint() { return offset(this.job, yaw, 0, -2.2) }

  private world({ forward, side }: Spot) { return offset(this.consolePoint, yaw, forward, side) }

  private get miles(): Spot {
    const { x, z } = this.crew.runner.position, desk = this.consolePoint
    const dx = x - desk.x, dz = z - desk.z
    return { forward: dx * Math.sin(yaw) - dz * Math.cos(yaw), side: dx * Math.cos(yaw) + dz * Math.sin(yaw) }
  }

  protected reset() {
    this.stage ??= keynoteStage(this.station, this.panel, this.crew.assets, this.crew.city, yaw, spot => this.world(spot))
    this.misses = 0
    this.missedHere = false
    this.tape = 'ready'
    this.sign = ''
    this.shot = new KeynoteShot(0)
    this.bodies = {
      gold: this.block(this.world(this.shot.gold), .5),
      copy: this.block(this.world(this.shot.copy), .5),
    }
    this.block(this.world({ forward: screenAt.forward, side: 0 }), screenAt.halfWidth + .2, .3, yaw).height = 4
    const middle = this.world({ forward: square.forward, side: 0 })
    this.closedDriveway = { ...middle, yaw, radius: 10, halfLength: 7 }
    this.take(0)
  }

  protected open() {
    this.take(0)
    this.contact.pose('idle')
  }

  private take(index: number) {
    const { runner, city } = this.crew
    this.shot = new KeynoteShot(index)
    this.sinceDodge = Infinity
    this.stage?.snap(this.shot)
    this.moveBodies()
    if (this.phase !== 'work' && this.phase !== 'brief') return
    const { kind } = this.shot
    if (kind === 'block' || kind === 'walk') runner.travel(this.world(starts[kind]), yaw)
    else runner.travel(this.approach, yaw)
    if (kind === 'cut') this.contact.place(city, this.world(podium), bearing(this.world(podium), this.approach))
    this.showSign()
    // A fresh set of misses on the shot that failed. A spent tape stays spent.
    this.saveStage('Retry shot ' + (index + 1), () => {
      this.misses = 0
      this.missedHere = false
      this.hint = this.sign = ''
      this.contact.pose('idle')
      this.take(index)
    })
  }

  private moveBodies() {
    for (const name of ['gold', 'copy'] as const) Object.assign(this.bodies![name], this.world(this.shot[name]))
  }

  private showSign() {
    const { shot } = this
    const sign = (shot.live && !shot.issue ? 'LIVE  ' : 'CAM ' + (shot.index + 1) + '  ') + shots[shot.index].name
    if (sign === this.sign) return
    this.sign = sign
    this.updateScreen(sign)
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (!this.stage || this.status === 'ready') return
    const lens = this.status === 'running' && this.phase === 'work' && this.tape !== 'playing' && this.shot.kind === 'pan'
    // Once the stream ends, the copy finally gets its moment.
    const encore = this.phase === 'outro' ? { forward: 9.1, side: 7 - 4.9 * smoothstep(1, 2.6, this.clock) } : undefined
    this.stage.update(dt, this.elapsed, this.shot, lens, encore)
  }

  override camera(camera: PerspectiveCamera) {
    if (this.status === 'running' && this.phase === 'brief') {
      // The broadcast display is across the lawn, so step back far enough to hold all of it beside Miles.
      const floor = this.station.position.y
      return frameShot(camera, this.world({ forward: -5.2, side: -2 }), floor + 2.1,
        this.world({ forward: screenAt.forward, side: 2.1 }), floor + 1.8, clamp(MathUtils.radToDeg(2 * Math.atan(.42 / camera.aspect)), 34, 84))
    }
    if (this.status !== 'running' || (this.phase !== 'work' && this.phase !== 'outro')) return super.camera(camera)
    const ground = this.crew.city.ground(this.consolePoint)
    const wide = (tan: number, max: number) => clamp(MathUtils.radToDeg(2 * Math.atan(tan / camera.aspect)), 34, max)
    if (this.phase === 'outro') {
      const push = smoothstep(0, 5, this.clock)
      return frameShot(camera, this.world({ forward: 3.8 + push, side: .7 }), ground + 1.8,
        this.world({ forward: 10, side: -.1 }), ground + 1.55, wide(.52, 62))
    }
    if (this.tape === 'playing') {
      // Wide screens leave room for the mission card beside the tape.
      const wide = camera.aspect > 1.5, side = wide ? -1.2 : 0
      const forward = screenAt.forward - (wide ? 7.2 : Math.max(5.6, 6.4 / camera.aspect))
      return frameShot(camera, this.world({ forward, side }), ground + 1.9,
        this.world({ forward: screenAt.forward, side }), ground + 2.35, 40)
    }
    const { shot } = this
    if (shot.kind === 'block' || shot.kind === 'walk') {
      const middle = shot.kind === 'block' ? square.forward : handheld.forward
      // Wide screens slide left with the copy so it never passes under the mission card.
      const side = camera.aspect < 1.3 ? this.miles.side * .7 : this.miles.side * .1 - 2.7 * smoothstep(0, 4.5, -shot.copy.side)
      return frameShot(camera, this.world({ forward: middle - 7.2, side }), ground + 7.4,
        this.world({ forward: middle + .6, side }), ground, wide(.72, 64))
    }
    if (shot.kind === 'cut') {
      const side = camera.aspect < 1 ? .4 : .95
      return frameShot(camera, this.world({ forward: -4.1, side }), ground + 2.65,
        this.world({ forward: 9, side: .5 }), ground + 1.05, wide(.6, 58))
    }
    const eye = this.world(shot.eye)
    camera.position.set(eye.x, this.stage!.lensHeight(shot.eye), eye.z)
    camera.rotation.set(-.05, -yaw - shot.yaw, 0, 'YXZ')
    camera.focus = Math.hypot(shot.gold.forward - shot.eye.forward, shot.gold.side - shot.eye.side)
    const aperture = lensTan.pan / printAspect
    camera.fov = MathUtils.radToDeg(2 * Math.atan(aperture / viewfinderSize(camera.aspect, 1).h))
    camera.updateProjectionMatrix()
    return true
  }

  protected override get working() { return this.tape !== 'playing' }

  protected override get roaming() {
    return this.tape !== 'playing' && (this.shot.kind === 'block' || this.shot.kind === 'walk')
  }

  private get instruction() {
    const { controls } = this.crew
    const { touch, gamepad } = controls
    const stick = touch ? 'Stick' : gamepad ? 'Left stick' : ''
    switch (this.shot.kind) {
      case 'pan': return (touch ? 'Stick or drag' : stick || 'A/D or ←/→') + ' turns the camera. Follow gold.'
      case 'block': return (stick || 'WASD or arrows') + ': run and block the copy. Keep it out of the square.'
      case 'walk': return (stick || 'A/D or ←/→') + ' circles gold. Keep the copy out of your camera cone.'
      case 'cut': return 'Hold ' + controls.actionLabel + ' while gold is alone. Let go when the copy barges in.'
    }
  }

  private get caption() {
    const { shot } = this
    const { kind, issue, live, guide } = shot
    const clock = 'LIVE  ' + shot.air.toFixed(1) + ' / ' + shot.target + 's'
    if (kind === 'block' && live && !issue) return clock + '  ·  ' + guide
    if (kind === 'cut' && !issue && shot.incoming) return clock + '  ·  HERE COMES THE COPY'
    if (kind === 'cut' && !issue || live && !issue) return clock
    if (guide === 'HOLD') return 'HOLD ' + this.crew.controls.actionLabel + ' TO GO LIVE'
    if (kind === 'block' && issue) return 'TWO ROBOTS  ·  CHASE IT OUT'
    return (live && kind !== 'cut' ? issue.toUpperCase() + '  ·  ' : '') + guide
  }

  protected get work(): Omit<Objective, 'title'> {
    const { shot, tape } = this
    const base = { monitor: true, tape, actionOnly: true }
    if (tape === 'playing') return {
      ...base, goal: this.missedHere ? 'Backup rolling. One miss erased.' : 'Backup rolling. Shot covered.',
      detail: '40,000 people saw that.',
      cue: { text: 'YESTERDAY · ' + this.recorded, warning: true },
      progress: (shot.index + this.clock / tapeSeconds) / shots.length,
    }
    const { controls } = this.crew
    const lens = shot.kind === 'pan'
    const key = controls.touch ? 'TAPE' : controls.label('Space')
    const spare = tape === 'ready'
      ? 'One backup tape (' + key + '): skips this shot' + (this.missedHere ? ' and a miss' : '') +
        ', but scores it as the full ' + shot.limit + 's and airs yesterday’s date.'
      : 'Backup tape used.'
    return {
      ...base, goal: 'Shot ' + (shot.index + 1) + '/' + shots.length + '  ' + this.instruction,
      detail: spare + (this.misses && !this.hint ? ' Misses ' + this.misses + '/3.' : ''),
      feedback: this.hint,
      viewfinder: lens ? shot.issue ? 'aim' : 'locked' : undefined,
      useAct: shot.kind === 'cut',
      seconds: shot.live ? shot.limit - shot.seconds : undefined,
      cue: {
        text: this.caption, stickHint: shot.kind !== 'cut' && !shot.live,
        warning: shot.live && (shot.kind === 'cut' ? shot.trespass : !!shot.issue),
      },
      progress: (shot.index + Math.min(1, shot.air / shot.target)) / shots.length,
    }
  }

  protected interact(dt: number) {
    const { controls, sound, runner } = this.crew
    if (this.tape === 'playing') {
      if (this.clock >= tapeSeconds) {
        this.tape = 'spent'
        this.advance()
      } else if (Math.floor(this.clock * 30) !== Math.floor((this.clock - dt) * 30)) this.showTape()
      return
    }
    if (this.tape === 'ready' && controls.pressed('Space')) {
      if (this.missedHere) this.misses--
      // The tape runs out the shot's clock, so filming it cleanly always scores better.
      this.attempt.activeMs += (this.shot.limit - this.shot.seconds) * 1000
      this.tape = 'playing'
      this.clock = 0
      const date = new Date()
      date.setDate(date.getDate() - 1)
      this.recorded = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
      sound.play('whoosh')
      this.showTape()
      return
    }

    const { shot } = this
    if (this.roaming) {
      if (shot.kind === 'walk') {
        // A steady lap of gold: sprinting must not fling Miles off the circle.
        const gold = this.world(shot.gold)
        runner.move(dt, controls, {
          fixedYaw: bearing(runner.position, gold),
          constrain: (x, z) => {
            const range = Math.hypot(x - gold.x, z - gold.z) || 1, reach = clamp(range, 2.2, 3.4) / range
            return { x: gold.x + (x - gold.x) * reach, z: gold.z + (z - gold.z) * reach }
          },
        }, 1, 4.32)
      } else {
        runner.yawView = yaw
        runner.move(dt, controls)
      }
    }
    const wasLive = shot.live, wasDodging = shot.dodging, before: string = shot.issue
    shot.step(dt, {
      turn: controls.steering, look: controls.lookX, cue: this.use, hold: controls.down('KeyE', 'Enter'), miles: this.miles,
    })
    this.moveBodies()
    if (shot.live) this.hint = ''
    if (shot.live && !wasLive) sound.play('click')
    else if (shot.dodging && !wasDodging) {
      // The copy hovers at the edge of Miles' reach, so one standoff flips this every step.
      if (this.sinceDodge >= dodgeRearm) sound.play('relay', .4)
    }
    else if (shot.live && !before && shot.issue === 'Two robots') sound.play('decline', .4)
    this.sinceDodge = shot.dodging ? 0 : this.sinceDodge + dt
    if (shot.done) return this.advance()
    if (shot.missed) {
      if (++this.misses === 3) {
        this.updateScreen('STREAM OFFLINE')
        return this.fail(shot.miss + '. Three misses. Keep gold H-204 on air alone.')
      }
      this.missedHere = true
      const left = 3 - this.misses
      this.reject(shot.miss + ' · ' + left + (left === 1 ? ' miss' : ' misses') + ' left')
      return this.take(shot.index)
    }
    this.showSign()
  }

  private showTape() {
    this.paintScreen(ctx => tapedDemo(ctx, this.recorded, this.clock / tapeSeconds))
  }

  private advance() {
    this.missedHere = false
    this.hint = ''
    this.clock = 0
    this.sign = ''
    const next = this.shot.index + 1
    if (next === shots.length) {
      this.contact.pose('talk')
      return this.succeed('STANDING OVATION',
        'Forty thousand people watched, and only half were bots. We got two offers. Redwood and Harbor want to invest. Apex wants to buy the whole company.')
    }
    this.take(next)
    this.crew.sound.play('ding', .6)
  }
}
