import type * as T from 'three'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import { podcast } from './dialogue'
import { clamp, distance } from './math'
import type { Residence } from './residence'
import { seatZ } from './studio'

const title = 'In Residence'
type Phase = 'approach' | 'intro' | 'product' | 'followup' | 'story' |
  'customer' | 'edit' | 'playback' | 'publish' | 'reply'

// Word boundaries of the uncut answer, in seconds. Both ends snap to the
// corresponding cut in the recorded playback, even on a slow phone.
const answerDuration = podcast[19].duration
const start = 1.23 / answerDuration
const end = 2.52 / answerDuration

export class Podcast extends Assignment {
  private house: Residence
  private phase: Phase = 'approach'
  private peaks: Float32Array = new Float32Array()
  private editHint = ''
  private clip = ''
  private aisle

  constructor(crew: Crew, house: Residence) {
    super(crew, {
      id: 'podcast', name: title, type: 'story', area: 'Meridian House',
      keywords: 'podcast Shotwell St Mission District hacker house Toni recording live interview',
      ...house.point(1.13, -6.21), yaw: house.yaw,
      payout: 0, result: 'Pitch booked at Pier 39',
      brief: 'Record a podcast with your roommate. Mei needs a link before she’ll hear your pitch.',
    }, 'toni', podcast, 'valley', ['click', 'ding', 'decline'])
    this.house = house
    this.aisle = house.point(-0.85, -6.52)
  }

  override get spawn() {
    return { ...this.house.point(0, 1.37), yaw: this.house.yaw }
  }

  protected begin() {
    this.phase = 'approach'
    this.editHint = ''
    this.clip = ''
    this.say(1, 3)
    this.peaks = this.crew.sound.waveform('podcast20', 111)
    this.block(this.job, 0.31)
  }

  private get near() {
    return distance(this.crew.runner.position, this.aisle) < 1.52
  }

  private get cursor() {
    return clamp(((this.clock % 3.6) - 0.54) / answerDuration, 0, 1)
  }

  protected override get interactive() {
    return ['approach', 'product', 'story', 'edit', 'publish'].includes(this.phase)
  }

  protected get task(): Objective {
    const task: Objective = { title, goal: 'Take the guest mic.', dialogue: true }
    switch (this.phase) {
      case 'approach':
        task.dialogue = false
        task.destination = this.aisle
        task.direct = true
        task.lift = 1.22
        if (this.near && !this.crew.sound.speaking) task.prompt = 'Sit down and record'
        break
      case 'product':
        task.choices = {
          items: ['We’re still in stealth.', 'We’re disrupting meetings.'], selected: this.selected,
          recording: { question: 'What are you building?' },
        }
        task.prompt = 'Answer'
        break
      case 'story':
        task.choices = {
          items: ['Burning Man changed my life.', 'I did a ten-day silent retreat.'], selected: this.selected,
          recording: { question: 'When did you know you had to quit?' },
        }
        task.prompt = 'Answer'
        break
      case 'edit':
        task.choices = {
          items: [], selected: 0, recording: {
            question: this.editHint || 'Bleep the name when the line hits green.',
            waveform: { cursor: this.cursor, start, end, peaks: this.peaks },
          },
        }
        task.prompt = 'Bleep name'
        break
      case 'publish':
        task.choices = {
          items: ['Publish and send to Mei', 'Listen to the edit again'], selected: this.selected,
          recording: { question: this.clip },
        }
        task.prompt = 'Confirm'
        break
    }
    return task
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
    this.phase = 'intro'
    this.clock = 0
    sound.play('click')
    this.say(4, 5)
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    if (this.phase === 'approach') {
      this.walk(dt, this.aisle)
      if (this.near && !sound.speaking && this.use) this.record()
      return
    }
    runner.attention = this.contact
    if (sound.speaking) return
    switch (this.phase) {
      case 'intro':
        this.phase = 'product'
        break
      case 'product':
        if (this.select(2)) {
          this.clip = this.selected ? '“We’re disrupting meetings”' : '“We’re still in stealth”'
          if (this.selected) this.say(9, 11)
          else this.say(6, 8)
          this.say(12)
          this.phase = 'followup'
          this.selected = 0
        }
        break
      case 'followup':
        this.phase = 'story'
        break
      case 'story':
        if (this.select(2)) {
          if (this.selected) this.say(16, 18)
          else this.say(13, 15)
          this.say(19, 23)
          this.phase = 'customer'
          this.selected = 0
        }
        break
      case 'customer':
        this.house.studio.live(false)
        sound.play('click')
        this.phase = 'edit'
        this.clock = 0
        break
      case 'edit':
        if (this.use) {
          if (this.cursor >= start && this.cursor <= end) {
            this.playEdit()
          } else {
            this.mistake()
            this.editHint = this.cursor < start ? 'Too early. Keep “customer is”.' : 'Too late. The name is still in.'
            sound.play('decline', 0.62)
            this.clock = 0
          }
        }
        break
      case 'playback':
        this.phase = 'publish'
        break
      case 'publish':
        if (this.select(2)) {
          if (this.selected) this.playEdit()
          else {
            sound.play('ding')
            this.say(24, 26)
            this.phase = 'reply'
          }
        }
        break
      case 'reply':
        this.stand()
        this.finish()
        break
    }
  }

  private playEdit() {
    this.crew.sound.play('click')
    this.phase = 'playback'
    this.selected = 0
    this.say(27)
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
    if (this.status === 'running' && this.phase !== 'approach') this.stand()
    super.leave()
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running' || this.phase === 'approach') return false
    const line = this.crew.sound.line
    const floor = this.house.floor
    const sway = Math.sin(this.elapsed * 0.37)
    const portrait = cam.aspect < 1
    const wide = !line || line.audio === 'podcast04' || line.audio === 'podcast19' ||
      line.audio === 'podcast23' || line.speaker === 'Playback'
    if (wide) {
      const eye = this.house.point(0.21 * sway, seatZ + (portrait ? 4.58 : 3.58) - 0.07 * sway)
      return frameShot(cam, eye, floor + 1.448, this.house.point(0, seatZ), floor + 1.105, portrait ? 80 : 37)
    }
    const side = line.speaker === 'Miles' ? -1 : 1
    const eye = this.house.point(-side * (0.319 + 0.04 * sway), seatZ + 1.172)
    const focus = this.house.point(side * 0.874, seatZ)
    return frameShot(cam, eye, floor + 1.309 + 0.019 * sway, focus, floor + 1.193, portrait ? 44 : 28)
  }

  override photoFrame(camera: T.PerspectiveCamera) {
    if (this.status !== 'running' || this.phase === 'approach') return false
    const { house } = this
    return frameShot(camera, house.point(.15, seatZ + 2.65), house.floor + 1.47,
      house.seat(-1), house.floor + 1.18, camera.aspect < 1 ? 60 : 44)
  }
}
