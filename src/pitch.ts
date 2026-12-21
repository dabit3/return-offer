import * as T from 'three'
import type { Actor } from './actors'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import { companies, dollars, funds, maxBonus, offers, speedBonus, termSheet } from './fundraising'
import { Fundraiser } from './fundraiser'
import type { Progress } from './career'
import { booth, demoDay, host, partner, screen, stage } from './demo-day'
import { pitch } from './dialogue'
import type { Marina } from './marina'
import { bearing, distance, offset, smoothstep, turn } from './math'
import { MeetingAgent } from './meeting-agent'

const title = 'The Lead Investor'
const metrics = ['$30 MRR', '30× growth']
const models = ['More volume', 'Bill both agents']
const limit = 60

type Phase = 'approach' | 'intro' | 'demo' | 'product' | 'traction' | 'margins' | 'scale' |
  'pass' | 'marketplace' | 'invitation' | 'waiting' | 'bids' | 'quote' | 'terms' | 'seat' | 'wire' | 'hire'

export class Pitch extends Assignment {
  private phase: Phase = 'approach'
  private marina: Marina
  private event: ReturnType<typeof demoDay>
  private casey: Actor
  private agent: MeetingAgent
  private company = ''
  private remaining = limit
  private retry = false
  private barked = false
  private raise!: Fundraiser
  private terms: string[] = []

  constructor(crew: Crew, marina: Marina) {
    super(crew, {
      id: 'pitch', name: title, area: 'Pier 39', type: 'story', ...host,
      payout: 0, promotion: 'Seed-funded founder', result: 'Seed round closed',
      brief: 'Win the pitch. Take the most cash after fees. Your seed round is your score.',
    }, 'mei', pitch, 'launch', ['wire', 'applause', 'bark', 'click', 'decline', 'ding'])
    this.marina = marina
    this.event = demoDay(crew.assets, crew.city)
    this.agent = new MeetingAgent(crew.assets)
    this.casey = this.character('casey')
    this.set.add(this.event.root, this.agent.root, this.casey.root)
  }

  override get spawn() {
    return { ...offset(stage, host.yaw, -13.5), yaw: host.yaw }
  }

  protected begin(progress: Progress) {
    this.phase = 'approach'
    this.company = progress.company ?? companies[0]
    this.remaining = limit
    this.retry = this.barked = false
    this.event.show(this.company, 'MILES', 'Your AI stand-in for meetings')
    this.agent.place(this.crew.city, booth, Math.PI - 0.18)
    this.agent.update(0, false, true)
    this.casey.place(this.crew.city, partner, bearing(partner, host))
    this.block(this.job, 0.38)
    this.block(partner, 0.34)
    this.block(booth, 0.41)
    this.block(screen, 2.7, 0.59, 0.5)
    for (const x of [3446.3, 3464.5]) this.block({ x, z: -5417.3 }, 1.41, 0.64)
    this.crew.sound.play('gull', 0.48)
  }

  private get near() {
    return distance(this.crew.runner.position, stage) < 1.32
  }

  private get sync() {
    return { center: 0.67, tolerance: 0.16, cursor: 0.5 - 0.5 * Math.cos(this.clock * 2.57) }
  }

  private get timed() {
    return this.phase === 'intro' || this.phase === 'demo' || this.phase === 'product' ||
      this.phase === 'traction' || this.phase === 'margins' || this.phase === 'scale'
  }

  protected override get interactive() {
    return ['approach', 'demo', 'traction', 'scale', 'invitation', 'bids', 'terms'].includes(this.phase)
  }

  protected get task(): Objective {
    const task: Objective = { title, goal: 'Pitch ' + this.company + ' to Mei.' }
    if (this.timed) task.seconds = this.remaining
    switch (this.phase) {
      case 'intro': task.prompt = this.introPrompt; break
      case 'approach':
        task.destination = stage
        task.direct = true
        task.lift = 1.19
        if (this.near) task.prompt = 'Start one-minute pitch'
        break
      case 'demo':
        task.goal = this.retry ? 'Wrong tab. Try again in green.' : 'Share your screen in the green zone.'
        task.prompt = 'Share screen'
        task.timing = this.sync
        break
      case 'product': task.goal = 'Give a live demo.'; break
      case 'traction':
        task.goal = 'How much revenue do you have?'
        task.choices = { items: metrics, selected: this.selected }
        task.prompt = 'Show traction'
        break
      case 'margins': task.goal = 'Explain your unit economics.'; break
      case 'scale':
        task.goal = 'Turn a $10 loss per user into a profit.'
        task.choices = { items: models, selected: this.selected }
        task.prompt = 'Pitch business model'
        break
      case 'marketplace': task.goal = 'Bring in the other investors.'; break
      case 'invitation':
        task.goal = 'Take the most cash after fees.'
        task.prompt = 'Start the bidding'
        break
      case 'waiting': task.goal = 'Waiting for the next offer…'; break
      case 'bids': {
        const bid = this.raise.book.bid!
        task.title = 'FOMO round   ' + (bid.index + 1) + ' / ' + funds.length
        task.goal = 'Take the most cash after fees.'
        task.progress = speedBonus(this.raise.elapsed) / maxBonus
        task.choices = { items: bid.quotes.map(quote => quote.label), selected: this.selected }
        task.prompt = task.progress ? 'Take offer  ·  Speed bonus live' : 'Take offer'
        break
      }
      case 'quote': task.goal = 'Compare the final terms.'; break
      case 'terms':
        task.goal = 'Dollars raised = your score.'
        task.choices = { items: this.terms, selected: this.selected }
        task.prompt = 'Sign term sheet'
        break
      case 'seat': task.goal = 'Meet your lead investor.'; break
      case 'wire':
      case 'hire': {
        const offer = offers[this.venture.round!]
        task.goal = dollars(this.venture.raised!) + ' raised   ·   ' + (100 - offer.equity) + '% retained'
        break
      }
    }
    return task
  }

  private change(phase: Phase) {
    this.phase = phase
    this.clock = this.selected = 0
  }

  private showTerms() {
    const { cash, equity } = termSheet(this.selected, this.raise.book.extra)
    this.event.show(this.company, dollars(cash),
      (100 - equity) + '% founders   /   ' + dollars(cash * 100 / equity) + ' post-money')
  }

  private nextBid() {
    const { bid, extra, bonus } = this.raise.book
    if (bid) {
      this.change('bids')
      this.event.show(this.company, dollars(extra), funds[bid.index] + '   /   New bid')
      this.crew.sound.play('ding', 0.55)
    } else {
      this.change('quote')
      this.event.show(this.company, '+' + dollars(extra), 'Includes ' + dollars(bonus) + ' in speed bonuses')
      this.terms = offers.map((offer, i) => dollars(termSheet(i, extra).cash) + ' for ' + offer.equity + '%')
      this.say(21)
    }
  }

  private present(dt: number) {
    const { runner, sound } = this.crew
    const speaking = sound.line?.speaker
    const agent = speaking === 'Agent'
    const investor = this.phase === 'seat' && sound.line?.audio !== 'pitch22'
    const attention = investor ? this.marina.investor.parent!.position : agent ? booth : runner.position
    this.contact.yaw = turn(this.contact.yaw, bearing(host, attention), 6, dt)
    this.contact.pose(speaking === 'Mei' ? 'explain' : this.phase === 'hire' ? 'wave' : 'idle')
    this.casey.yaw = turn(this.casey.yaw, bearing(partner, speaking === 'Casey' ? runner.position :
      speaking === 'Mei' ? host : attention), 6, dt)
    this.casey.pose(speaking === 'Casey' ? 'talk' : this.phase === 'wire' ? 'cheer' : 'idle')
    this.casey.animate(dt, sound, speaking === 'Mei' ? host : attention)
    this.agent.update(this.elapsed, agent, this.phase === 'intro' || this.phase === 'demo')
    if (this.phase === 'approach') {
      this.walk(dt, stage)
      return
    }
    const point = this.phase === 'hire' ? partner : agent || investor ? attention : host
    const pose = speaking === 'Miles' ? 'debate' : this.phase === 'demo' ? 'text' : 'nod'
    this.face(dt, point, pose)
  }

  protected play(dt: number) {
    const { sound } = this.crew
    const phase = this.phase
    if (this.timed) {
      this.remaining -= dt
      if (this.remaining <= 0) return this.fail('The pitch ran over. Mei has a hard stop.', 28)
    }
    this.present(dt)
    if (phase === 'approach' && this.near && this.use) {
      this.raise = new Fundraiser(this.company)
      this.change('intro')
      this.say(1, 3)
    } else if (phase === 'intro' && (this.skipIntro() || !sound.speaking)) {
      this.change('demo')
    } else if (phase === 'demo' && this.use) {
      const { cursor, center, tolerance } = this.sync
      if (Math.abs(cursor - center) > tolerance) {
        this.mistake()
        sound.play('decline')
        this.retry = true
        this.remaining -= 3
        return
      }
      sound.play('click')
      this.raise.play('demo')
      this.change('product')
      this.say(4, 8)
    } else if (phase === 'product' && !sound.speaking) {
      this.change('traction')
    } else if (phase === 'traction' && this.select(metrics.length)) {
      sound.play('click')
      this.raise.play('traction', this.selected)
      if (this.selected) this.event.show(this.company, '30× revenue', 'From $1 to $30 in one month')
      else this.event.show(this.company, '$30 MRR', '1 paying user   /   $40 inference cost')
      if (this.selected === 0) this.say(9, 10)
      else this.say(11, 13)
      this.change('margins')
      this.say(14, 16)
    } else if (phase === 'margins' && !sound.speaking) {
      this.change('scale')
    } else if (phase === 'scale' && this.select(models.length)) {
      this.raise.play('model', this.selected)
      if (this.selected === 0) {
        this.change('pass')
        this.say(19, 20)
      } else {
        this.change('marketplace')
        this.event.show(this.company, '2 billable seats', 'One meeting. Zero people.')
        this.say(17, 18)
      }
    } else if (phase === 'pass' && !sound.speaking) {
      this.fail('More volume means bigger losses. Try a different business model.')
    } else if (phase === 'marketplace' && !sound.speaking) {
      this.change('invitation')
      this.event.show(this.company, 'FOMO ROUND', '4 bids   /   Up to $50k extra per fast win')
    } else if (phase === 'invitation' && this.use) {
      this.raise.play('open')
      this.change('waiting')
    } else if (phase === 'waiting' && !this.raise.pending) {
      this.nextBid()
    } else if (phase === 'bids' && this.select(2)) {
      const { index, quotes } = this.raise.book.bid!
      if (quotes[this.selected].cash < quotes[1 - this.selected].cash) this.mistake()
      this.raise.play(index, this.selected)
      this.change('waiting')
      sound.play('click')
    } else if (phase === 'quote' && !sound.speaking) {
      this.change('terms')
      this.showTerms()
      sound.play('ding')
    } else if (phase === 'terms') {
      const previous = this.selected
      const signed = this.select(this.terms.length)
      if (previous !== this.selected) this.showTerms()
      if (signed) {
        this.raise.play('sign', this.selected)
        this.venture.round = this.selected
        this.venture.raised = termSheet(this.selected, this.raise.book.extra).cash
        sound.play('click')
        this.change('seat')
        this.say(22, 24)
      }
    } else if (phase === 'seat') {
      if (!this.barked && sound.line?.audio === 'pitch23') {
        this.barked = true
        sound.play('bark', 0.52)
      }
      if (!sound.speaking) {
        this.event.show(this.company, dollars(this.venture.raised!),
          'Wire received   /   ' + (100 - offers[this.venture.round!].equity) + '% founder ownership', true)
        this.change('wire')
        sound.play('wire')
        this.say(25)
      }
    } else if (phase === 'wire' && !sound.speaking) {
      this.change('hire')
      this.say(26, 27)
      sound.play('applause', 0.39)
    } else if (phase === 'hire' && !sound.speaking && !this.raise.pending) {
      this.venture.receipt = this.raise.receipt
      this.finish()
    }
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.phase === 'approach' || this.status === 'failed') return false
    const { runner, sound } = this.crew
    const { phase } = this
    const floor = runner.position.y
    const line = sound.line
    const format = Math.min(1.64, Math.max(1, 1.24 / cam.aspect))
    const push = smoothstep(0, 4.5, this.clock)
    if (phase === 'seat' && line?.audio !== 'pitch22') {
      const lion = this.marina.investor.getWorldPosition(new T.Vector3())
      const eye = offset(lion, 0, -5.83 + push * 0.64, -1.26 + 0.6 * push)
      return frameShot(cam, eye, 1.65, lion, lion.y + 0.84, 18 * format)
    }
    if (['terms', 'wire', 'marketplace', 'invitation', 'waiting', 'bids', 'quote'].includes(phase) ||
      phase === 'margins' && this.clock < 2.5) {
      const eye = offset(screen, 0.51, -4.8 + push * 0.18, -0.43)
      return frameShot(cam, eye, floor + 3.02, screen, floor + (phase === 'terms' ? 1.7 : 2.09), 40 * format)
    }
    if (phase === 'demo' || line?.speaker === 'Agent') {
      const eye = offset(booth, Math.PI - 0.18, 2.2, 0.63 - 0.26 * push)
      return frameShot(cam, eye, floor + 1.39, booth, floor + 1, 35 * format)
    }
    if (phase === 'hire' && this.status !== 'done') {
      const target = line?.speaker === 'Casey' ? partner : runner.position
      const eye = offset(target, bearing(target, target === partner ? runner.position : partner), 2.4, target === partner ? 1.47 : -1.57)
      return frameShot(cam, eye, floor + 1.59, target, floor + 1.27, 33 * format)
    }
    if (line?.speaker === 'Mei') {
      const eye = offset(host, bearing(host, runner.position), 1.89, -0.91)
      return frameShot(cam, eye, floor + 1.35, host, floor + 1.12, 36 * format)
    }
    if (line?.speaker === 'Miles') {
      const eye = offset(runner.position, bearing(runner.position, host), 2.16, 1.28)
      return frameShot(cam, eye, floor + 1.43, runner.position, floor + 1.32, 36 * format)
    }
    const target = { x: 3454.36, z: -5421.76 }
    const eye = offset(target, 0.16, -6.83 + 0.63 * push)
    return frameShot(cam, eye, floor + 1.91, target, floor + 1.14, 41 * format)
  }
}
