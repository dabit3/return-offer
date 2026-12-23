import type * as T from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import { dinner } from './dialogue'
import { distance } from './math'
import { tableZ, Trattoria } from './trattoria'

const title = 'Table for Two'
// The HUD hides a marker this close, so the prompt has to take over here.
const seatReach = 3.3
type Phase = 'call' | 'reservation' | 'confirm' | 'patio' | 'dinner' | 'topic' |
  'thursday' | 'send' | 'request' | 'access' | 'answer'

export class Dinner extends Assignment {
  private patio: Trattoria
  private phase: Phase = 'call'
  private hint = ''

  constructor(crew: Crew, patio = new Trattoria(crew)) {
    super(crew, {
      id: 'dinner', name: title, type: 'gig', area: 'North Beach',
      keywords: 'date dinner Kim restaurant Trattoria Lina Green St spreadsheet p(doom)',
      ...patio.point(0, 0.7), yaw: patio.yaw,
      payout: 0, result: 'Dinner at Lina',
      brief: 'Find your reservation and meet Kim on Green Street. She wants to talk about the future.',
    }, 'kim', dinner, 'supper', ['patio', 'tableware', 'buzz', 'click', 'ding', 'decline'])
    this.patio = patio
  }

  override get spawn() {
    return { ...this.patio.point(-0.29, 2.79), yaw: this.patio.yaw }
  }

  override get result() {
    return this.alternate ? 'Leah still has access' : 'Second date on Thursday'
  }

  override show(available: boolean, dt: number) {
    this.patio.update(this.crew.runner.position, dt)
    if (this.status === 'ready') this.contact.root.visible = false
    super.show(available, dt)
  }

  protected begin() {
    this.contact.root.visible = false
    this.crew.runner.pose('phone', 0)
    this.phase = 'call'
    this.hint = ''
    this.say(1, 2)
  }

  private get near() {
    return distance(this.crew.runner.position, this.patio.aisle) < seatReach
  }

  protected override get interactive() {
    return this.phase === 'patio' ||
      (!this.crew.sound.speaking && ['reservation', 'send', 'topic', 'access'].includes(this.phase))
  }

  protected get task(): Objective {
    if (this.phase === 'patio') {
      return {
        title, goal: 'Meet Kim at table 6.', destination: this.patio.aisle,
        lift: 1.15, direct: true, prompt: this.near ? 'Sit down at table 6' : undefined,
      }
    }
    const task: Objective = { title, goal: '', dialogue: true }
    if (this.crew.sound.speaking) return task
    const selected = this.selected
    if (this.phase === 'reservation' || this.phase === 'send') {
      const reserve = this.phase === 'reservation'
      task.choices = {
        items: ['Leah', 'Kim', 'Sasha'], selected,
        sheet: {
          question: this.hint || (reserve ? 'Which table did you book for Kim?' : 'Send Kim the place for Thursday.'),
          rows: [
            ['Fri', 'Li Po', 'Table 4'],
            reserve ? ['Today', 'Lina', 'Table 6'] : ['Thu', 'Golden Boy', 'Sister got married'],
            ['Sat', 'Vesuvio', 'Table 8'],
          ],
        },
      }
      task.prompt = reserve ? 'Tell Kim' : 'Send link to cell'
    } else if (this.phase === 'topic') {
      task.choices = {
        items: ['Double-click on two', 'Ask about her sister’s wedding'], selected,
        sheet: { question: 'What do you ask her?' },
      }
      task.prompt = 'Ask'
    } else if (this.phase === 'access') {
      task.choices = {
        items: ['Make Kim an editor', 'Remove Kim’s access'], selected,
        sheet: { question: 'Kim requested edit access.', shared: true },
      }
      task.prompt = 'Save'
    }
    return task
  }

  private sit() {
    const { runner, assets, city, sound } = this.crew
    const miles = this.patio.seat(-1)
    runner.travel(miles, miles.yaw)
    runner.sitAtTable(assets, 0.81)
    const kim = this.patio.seat(1)
    this.contact.place(city, kim, kim.yaw)
    this.contact.sitAtTable(assets)
    this.contact.root.visible = true
    this.phase = 'dinner'
    sound.play('tableware', 0.54)
    this.say(6, 18)
  }

  private stand() {
    const { runner } = this.crew
    runner.travel(this.patio.aisle, this.patio.yaw + Math.PI)
    runner.pose('idle', 0)
    this.contact.root.visible = false
  }

  private pickCell() {
    if (!this.select(3)) return
    const reserve = this.phase === 'reservation'
    const { runner, sound } = this.crew
    if (this.selected !== 1) {
      this.hint = reserve ? 'Find Kim’s reservation for tonight.' : 'Find Kim’s plans for Thursday.'
      this.mistake()
      sound.play('decline', 0.36)
      if (reserve) this.say(this.selected ? 37 : 3)
      return
    }
    this.hint = ''
    this.selected = 0
    if (reserve) {
      runner.pose('phone')
      this.phase = 'confirm'
      this.say(4, 5)
    } else {
      sound.play('buzz', 0.73)
      this.phase = 'request'
      this.contact.phoneAtTable(true)
      this.say(27, 29)
    }
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    sound.loop('patio', this.contact.root.visible ? 0.27 : 0.146)
    if (this.phase === 'patio') {
      this.walk(dt, this.patio.aisle)
      if (this.near && this.use) this.sit()
      return
    }
    if (this.contact.root.visible) runner.attention = this.contact
    const line = sound.line?.audio
    if (this.phase === 'thursday' && line === 'dinner26') runner.phoneAtTable(true)
    if (this.phase === 'request') this.contact.phoneAtTable(line !== 'dinner29')
    if (this.phase === 'answer') {
      this.contact.phoneAtTable(line === 'dinner30' || line === 'dinner31' || line === 'dinner33')
      runner.phoneAtTable(line === 'dinner30' || line === 'dinner33' || line === 'dinner34')
    }
    if (sound.speaking) return
    switch (this.phase) {
      case 'call':
        runner.pose('text')
        this.phase = 'reservation'
        break
      case 'reservation':
      case 'send':
        this.pickCell()
        break
      case 'confirm':
        runner.pose('idle')
        this.phase = 'patio'
        break
      case 'dinner':
        this.phase = 'topic'
        break
      case 'topic':
        if (this.select(2)) {
          if (this.selected) this.say(22, 24)
          else this.say(19, 21)
          this.say(25, 26)
          this.selected = 0
          this.phase = 'thursday'
        }
        break
      case 'thursday':
        runner.phoneAtTable(true)
        this.phase = 'send'
        break
      case 'request':
        this.phase = 'access'
        sound.play('ding', 0.46)
        break
      case 'access':
        if (this.select(2)) {
          sound.play('click')
          this.alternate = this.selected === 1
          if (this.alternate) this.say(33, 36)
          else this.say(30, 32)
          this.phase = 'answer'
        }
        break
      case 'answer':
        this.stand()
        sound.loop('patio', 0)
        this.finish()
        break
    }
  }

  override leave() {
    if (this.status === 'running' && this.contact.root.visible) this.stand()
    super.leave()
    this.contact.root.visible = false
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running' || this.phase === 'patio') return false
    const { sound, runner } = this.crew
    const { floor } = this.patio
    const sway = Math.sin(this.elapsed * 0.42)
    const portrait = cam.aspect < 1
    const point = (x: number, z: number) => this.patio.point(x, z)
    const line = sound.line
    if (!this.contact.root.visible) {
      if (this.phase === 'call' && line?.audio !== 'dinner02') {
        return frameShot(cam, point(1.34 + sway * 0.29, 6.72), floor + 2.17, point(0, -1.52), floor + 1.689, portrait ? 67 : 39)
      }
      const eye = point(1.12 + sway * 0.08, 1.28)
      const focus = this.phase === 'reservation' && !portrait ? point(-0.65, 2.48) : runner.position
      return frameShot(cam, eye, floor + 1.578, focus, floor + (portrait ? 1.16 : 1.45), portrait ? 56 : 31)
    }
    if (!line || ['dinner06', 'dinner10', 'dinner16', 'dinner25', 'dinner30', 'dinner32'].includes(line.audio)) {
      const eye = point(0.228 * sway, tableZ + (portrait ? 3.43 : 2.816) + sway * 0.09)
      return frameShot(cam, eye, floor + 1.372, point(0, tableZ), floor + (line ? 1.02 : 0.83), portrait ? 82 : 37)
    }
    const side = line.speaker === 'Miles' ? -1 : 1
    const eye = point(-side * 0.427, tableZ + 1.054 + sway * 0.06)
    const focus = point(side * 0.813, tableZ)
    return frameShot(cam, eye, floor + 1.304 + 0.014 * sway, focus, floor + 1.148, portrait ? 52 : 31)
  }
}
