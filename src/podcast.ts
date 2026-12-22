import type * as T from 'three'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import { podcast } from './dialogue'
import { clamp, distance } from './math'
import type { Residence } from './residence'
import { Shuffle } from './shuffle'
import { micX, pickupRadius, seatZ } from './studio'
import { VoiceDirector, type Take } from './voice'

const title = 'In Residence'
type Phase = 'brief' | 'approach' | 'cue' | 'rehearsal' | 'live' | 'playback' | 'reply'
const exchanges = [[5, 9, 10, 11], [5, 6, 7, 8], [12, 16, 17, 18], [12, 13, 14, 15]]

// The name is the last phrase of podcast20. The return swing catches Toni's reply.
const nameStart = 1.3
const nameEnd = 2.6
const minimumPickup = .55
const swingAt = nameStart * minimumPickup

// How fast the boom answers the stick, coasts to a stop, and settles on a mouth.
const response = 14
const drag = 9
const settle = 10
const settleRadius = pickupRadius - .001

export interface BoomCue {
  target: keyof typeof micX
  direction: number
  caption: string
  next: string
  hint: string
  live: boolean
  rehearsal: boolean
  progress: number
  number: number
  total: number
  waveform?: { peaks: Float32Array, start: number, end: number }
}

export class Podcast extends Assignment {
  private house: Residence
  private phase: Phase = 'brief'
  private peaks: Float32Array = new Float32Array()
  private director = new VoiceDirector()
  private episodes = Shuffle.pitch(exchanges.length)
  private script: Take[] = []
  private index = 0
  private aim = 0
  private swing = 0
  private time = 0
  private voice = 0
  private leftMilesEarly = false
  private masked = false
  private hint = ''
  private aisle

  constructor(crew: Crew, house: Residence) {
    super(crew, {
      id: 'podcast', name: title, type: 'story', area: 'Meridian House',
      keywords: 'podcast Shotwell St Mission District hacker house Toni recording live interview mic',
      ...house.point(1.13, -6.21), yaw: house.yaw,
      payout: 0, result: 'Pitch booked at Pier 39',
      brief: 'Steer the boom mic between speakers. Cover the customer’s name with the coffee grinder.',
    }, 'toni', podcast, 'valley', ['click', 'ding', 'decline', 'blend'])
    this.house = house
    this.aisle = house.point(-0.85, -6.52)
  }

  override get spawn() {
    return { ...this.house.point(0, 1.37), yaw: this.house.yaw }
  }

  protected begin() {
    this.phase = 'brief'
    this.say(1, 3)
    this.peaks = this.crew.sound.waveform('podcast20', 111)
    this.block(this.job, 0.31)
  }

  private get near() {
    return distance(this.crew.runner.position, this.aisle) < 1.52
  }

  private get line() { return this.script[this.index].line }

  private get customer() { return this.line.audio === 'podcast20' }

  private get target(): BoomCue['target'] {
    if (this.customer && this.time >= swingAt) return this.time < nameEnd ? 'Grinder' : 'Toni'
    return this.line.speaker === 'Miles' ? 'Miles' : 'Toni'
  }

  private get direction() {
    const offset = micX[this.target] - this.aim
    return Math.abs(offset) <= pickupRadius ? 0 : Math.sign(offset)
  }

  private get cue(): BoomCue {
    const { line, target } = this
    const next = this.script[this.index + 1]?.line
    return {
      target, direction: this.direction, caption: line.text, hint: this.hint,
      next: line.audio === 'podcast19' ? 'Practice  /  Miles → grinder on the name → Toni'
        : next ? next.speaker + '  /  ' + next.text : 'Playback  /  Send the cut to Mei',
      live: this.onAir, rehearsal: this.phase === 'rehearsal', progress: this.time / line.duration,
      number: this.index + 1, total: this.script.length,
      waveform: this.customer ? { peaks: this.peaks, start: nameStart / line.duration, end: nameEnd / line.duration } : undefined,
    }
  }

  private get onFoot() {
    return this.phase === 'brief' || this.phase === 'approach'
  }

  private get onAir() {
    return this.phase === 'live' && !!this.crew.sound.line
  }

  protected override get interactive() {
    return (this.phase === 'brief' && !this.near) || this.phase === 'approach' ||
      this.phase === 'cue' || this.onAir
  }

  protected get task(): Objective {
    if (this.onFoot) {
      return {
        title, goal: 'Take the guest mic.', destination: this.aisle, direct: true, lift: 1.22,
        prompt: this.near && !this.crew.sound.speaking ? 'Sit down and record' : undefined,
      }
    }
    const recording = !this.onFoot && this.phase !== 'playback' && this.phase !== 'reply'
    return { title, goal: 'Follow the speaker.', dialogue: true, boom: recording ? this.cue : undefined }
  }

  private record() {
    const { runner, city, sound } = this.crew
    const guest = this.house.seat(-1)
    const host = this.house.seat(1)
    runner.travel(guest, guest.yaw)
    runner.sitAtTable(this.crew.assets)
    runner.attention = this.contact
    this.contact.place(city, host, host.yaw)
    this.contact.sitAtTable(this.crew.assets, 4.41)
    this.house.studio.live(true)
    sound.play('click')
    // Verified takes must use the same script and clock on both machines.
    const exchange = exchanges[sound.storyClock ? this.attempt.errors % exchanges.length : this.episodes.next()]
    const lines = [...exchange, 19, 20, 21].map(i => podcast[i - 1])
    this.script = sound.storyClock ? lines.map(line => ({ line, sample: line.audio })) : this.director.cast(lines)
    this.index = this.aim = this.swing = 0
    this.prepareLine()
  }

  private prepareLine(hint = '') {
    this.phase = 'cue'
    this.hint = hint
    this.clock = this.time = this.voice = 0
    this.leftMilesEarly = false
    this.masked = false
    this.pointMic()
  }

  private pointMic() {
    this.house.studio.pointMic(this.aim, micX[this.target], !this.direction, this.elapsed)
  }

  private steer(dt: number) {
    const { steering, lookX } = this.crew.controls
    const { target, swing } = this
    if (!steering && !this.direction) {
      // Let go inside the ring and the boom's momentum settles on the speaker.
      const offset = this.aim - micX[target]
      const pull = (swing + settle * offset) * dt
      const decay = Math.exp(-settle * dt)
      this.aim = micX[target] + clamp((offset + pull) * decay, -settleRadius, settleRadius)
      this.swing = (swing - settle * pull) * decay
    } else {
      // Brake on Miles. The throws on and off the grinder have to beat the recording.
      const speed = target === 'Grinder' && steering < 0 ? 16
        : target === 'Miles' && !this.direction ? .8
        : target === 'Toni' && this.index >= this.script.length - 2 ? 6 : 3.8
      const goal = steering * speed
      const grip = !steering ? drag : target === 'Grinder' ? 2 * response : response
      this.swing = goal + (swing - goal) * Math.exp(-grip * dt)
      this.aim += goal * dt + (swing - this.swing) / grip
    }
    const aim = this.aim + lookX * 2.5
    this.aim = clamp(aim, micX.Grinder, micX.Toni)
    if (lookX || aim !== this.aim) this.swing = 0
  }

  // The tape waits for each move, so the order is learned before a miss can cost anything.
  private rehearse(dt: number) {
    this.steer(dt)
    const { target } = this
    const locked = !this.direction
    if (target === 'Toni') {
      if (!locked) this.clock = 0
      else if (this.clock > .4) return this.prepareLine()
    } else if (locked) this.time = Math.min(this.time + dt, nameEnd)
    else if (target === 'Grinder' && this.time < nameStart) this.time = Math.min(this.time + dt, nameStart)
    this.crew.sound.loop('blend', target === 'Grinder' && locked && this.time >= nameStart ? .58 : 0, 1.23, -.4)
    this.pointMic()
  }

  private operate(dt: number) {
    const { sound } = this.crew
    if (this.interactive) this.steer(dt)
    if (this.phase === 'cue') {
      this.pointMic()
      const delay = this.hint ? 1.35 : this.line.audio === 'podcast21' ? .2 : .72
      // No line goes live, so none can be missed, until the mic is on its speaker.
      if (this.clock < delay || this.direction) return
      this.phase = 'live'
      this.hint = ''
      sound.sayTakes(this.script[this.index])
      return
    }

    if (sound.speaking && !sound.line) return
    const { duration, speaker } = this.line
    const until = this.customer ? nameStart : duration
    const previous = this.time
    if (sound.storyClock) this.time = sound.speaking ? Math.min(previous + dt, duration) : duration
    else this.time = sound.line ? clamp(sound.lineTime, previous, duration) : duration
    // Integrate overlap on the actual take's clock, including frames straddling a word boundary.
    const heard = Math.abs(this.aim - (speaker === 'Miles' ? micX.Miles : micX.Toni)) <= pickupRadius
    if (heard) this.voice += Math.min(this.time, until) - Math.min(previous, until)
    if (this.customer && previous < swingAt && this.voice > 0 && this.aim < micX.Miles - pickupRadius) {
      this.leftMilesEarly = true
    }
    // Lock before the first syllable and stay on the grinder through both words.
    const grinding = this.customer && this.time < nameEnd &&
      Math.abs(this.aim - micX.Grinder) <= pickupRadius
    if (this.time < nameStart) this.masked = grinding
    else if (this.time < nameEnd && !grinding) this.masked = false
    sound.loop('blend', grinding && this.time >= nameStart ? .58 : 0, 1.23, -.4)
    sound.setVoicePickup(heard ? 1 : .5, grinding ? nameStart : undefined)
    this.pointMic()
    if (sound.speaking) return

    const missed = this.voice < until * minimumPickup
    if (missed || (this.customer && !this.masked)) {
      this.mistake()
      sound.play('decline', .56)
      if (!this.customer) this.prepareLine('Missed ' + speaker + '. Let go when the ring turns green.')
      else if (!missed) this.prepareLine('Name leaked. Grind through both words.')
      else if (this.leftMilesEarly) this.prepareLine('Too early. Keep “Our first customer is”.')
      else this.prepareLine('Missed Miles. Aim at him first.')
    } else if (++this.index < this.script.length) {
      this.prepareLine()
      if (this.customer) this.phase = 'rehearsal'
    } else {
      this.house.studio.live(false)
      sound.play('click')
      this.phase = 'playback'
      this.say(27)
    }
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    if (this.onFoot) {
      this.walk(dt, this.aisle)
      if (!sound.speaking) {
        this.phase = 'approach'
        if (this.near && this.use) this.record()
      }
      return
    }
    runner.attention = this.contact
    if (this.phase === 'rehearsal') return this.rehearse(dt)
    if (this.phase === 'cue' || this.phase === 'live') return this.operate(dt)
    if (sound.speaking) return
    if (this.phase === 'playback') {
      sound.play('ding')
      this.say(24, 26)
      this.phase = 'reply'
    } else {
      this.stand()
      this.finish()
    }
  }

  private stand() {
    const { runner, city } = this.crew
    runner.travel(this.aisle, this.house.yaw)
    runner.pose('idle', 0)
    this.contact.place(city, this.job, this.house.yaw + Math.PI)
    this.contact.pose('idle', 0)
    this.house.studio.live(false)
  }

  override leave() {
    if (this.status === 'running' && !this.onFoot) this.stand()
    super.leave()
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running' || this.onFoot) return false
    const line = this.crew.sound.line
    const floor = this.house.floor
    const sway = Math.sin(this.elapsed * 0.37)
    if (this.phase === 'cue' || this.phase === 'rehearsal' || this.phase === 'live') {
      const fov = Math.max(36, 2 * Math.atan(.565 / cam.aspect) * 180 / Math.PI)
      return frameShot(cam, this.house.point(-.55, seatZ + 4.28), floor + 1.61,
        this.house.point(-.55, seatZ), floor + 1.12, fov)
    }
    const portrait = cam.aspect < 1
    if (!line || line.speaker === 'Playback') {
      const eye = this.house.point(0.21 * sway, seatZ + (portrait ? 4.58 : 3.58) - 0.07 * sway)
      return frameShot(cam, eye, floor + 1.448, this.house.point(0, seatZ), floor + 1.105, portrait ? 80 : 37)
    }
    const side = line.speaker === 'Miles' ? -1 : 1
    const eye = this.house.point(-side * (0.319 + 0.04 * sway), seatZ + 1.172)
    const focus = this.house.point(side * 0.874, seatZ)
    return frameShot(cam, eye, floor + 1.309 + 0.019 * sway, focus, floor + 1.193, portrait ? 44 : 28)
  }

  override photoFrame(camera: T.PerspectiveCamera) {
    if (this.status !== 'running' || this.onFoot) return false
    const { house } = this
    return frameShot(camera, house.point(.15, seatZ + 2.65), house.floor + 1.47,
      house.seat(-1), house.floor + 1.18, camera.aspect < 1 ? 60 : 44)
  }
}
