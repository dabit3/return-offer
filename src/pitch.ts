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
import { MeetingDemo } from './meeting-demo'

const title = 'The Lead Investor'
const keyboardHint = 'A/D or ←/→   Switch choice'
const limit = 60

type Phase = 'approach' | 'intro' | 'warmup' | 'demo' | 'marketplace' | 'invitation' | 'waiting' |
  'bids' | 'quote' | 'terms' | 'seat' | 'wire' | 'hire'

export class Pitch extends Assignment {
  private phase: Phase = 'approach'
  private marina: Marina
  private event: ReturnType<typeof demoDay>
  private casey: Actor
  private agent: MeetingAgent
  private company = ''
  private remaining = limit
  private demo = new MeetingDemo()
  private barked = false
  private raise!: Fundraiser
  private terms: string[] = []

  get funding() {
    return this.phase === 'waiting' || (this.phase === 'seat' && !this.crew.sound.speaking) ? this.raise : undefined
  }

  constructor(crew: Crew, marina: Marina) {
    super(crew, {
      id: 'pitch', name: title, area: 'Pier 39', type: 'story', ...host,
      payout: 0, promotion: 'Seed-funded founder', result: 'Seed round closed',
      brief: 'Slide both bots into seats, then take the most cash after fees.',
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
    this.demo = new MeetingDemo()
    this.barked = false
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

  protected override get interactive() {
    return this.phase === 'approach' || (this.phase === 'demo' && this.demo.game.seated < 2) ||
      this.phase === 'invitation' || this.phase === 'bids' || this.phase === 'terms'
  }

  protected get task(): Objective {
    const task: Objective = { title, goal: 'Pitch ' + this.company + ' to Mei.' }
    switch (this.phase) {
      case 'intro': task.prompt = this.introPrompt; break
      case 'approach':
        task.destination = stage
        task.direct = true
        task.lift = 1.19
        if (this.near) task.prompt = 'Start one-minute pitch'
        break
      case 'warmup':
        task.goal = 'Warm-up: seat both bots'
        task.meeting = this.demo
        task.actionOnly = true
        break
      case 'demo':
      case 'marketplace':
        task.goal = this.phase === 'demo' ? 'Seat both bots' : 'Seat both bots. You can bill for both.'
        task.meeting = this.demo
        task.actionOnly = true
        if (this.phase === 'demo') task.seconds = this.remaining
        break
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
        task.choices = { items: bid.quotes.map(quote => quote.label), selected: this.selected, keyboardHint }
        task.prompt = task.progress ? 'Take offer  ·  Speed bonus live' : 'Take offer'
        break
      }
      case 'quote': task.goal = 'Compare the final terms.'; break
      case 'terms':
        task.goal = 'Choose how much to raise for the company.'
        task.choices = { items: this.terms, selected: this.selected, keyboardHint }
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
    this.agent.update(this.elapsed, agent, this.phase === 'intro' || this.phase === 'warmup' || this.phase === 'demo')
    if (this.phase === 'approach') {
      this.walk(dt, stage)
      return
    }
    const point = this.phase === 'hire' ? partner : agent || investor ? attention : host
    const pose = speaking === 'Miles' ? 'debate' : this.phase === 'warmup' || this.phase === 'demo' ? 'text' : 'nod'
    this.face(dt, point, pose)
  }

  protected play(dt: number) {
    const { sound } = this.crew
    const phase = this.phase
    // Studying the board is free of the deadline, though it still counts toward the score.
    if (phase === 'demo' && this.demo.game.moves && this.demo.game.seated < 2) {
      this.remaining -= dt
      if (this.remaining <= 0) return this.fail('Time’s up. Park one bot against a wall to seat both.', 28)
    }
    this.present(dt)
    if (phase === 'approach' && this.near && this.use) {
      this.raise = new Fundraiser(this.company)
      this.change('intro')
      this.say(1, 3)
    } else if (phase === 'intro' && (this.skipIntro() || !sound.speaking)) {
      this.saveStage('Retry seating', () => {
        this.raise = new Fundraiser(this.company)
        this.remaining = limit
        this.demo = new MeetingDemo({ patience: 6 })
        this.change('demo')
      })
      // Only the board can fail this mission, so a retry has already done the warm-up.
      this.demo = new MeetingDemo(this.failedBefore ? { patience: 6 } : { warmup: true })
      this.change(this.failedBefore ? 'demo' : 'warmup')
    } else if (phase === 'warmup') {
      const result = this.demo.update(dt, this.crew.controls)
      if (result) sound.play(result === 'blocked' ? 'decline' : 'click', .5)
      if (this.demo.game.seated === 2 && this.demo.idle > 1.6) {
        this.demo = this.demo.graduate()
        this.change('demo')
        sound.play('ding')
      }
    } else if (phase === 'demo' || phase === 'marketplace') {
      const result = this.demo.update(dt, this.crew.controls)
      if (result === 'blocked') {
        this.mistake()
        sound.play('decline', .5)
      } else if (result) {
        sound.play(result === 'traction' ? 'ding' : 'click')
        if (result !== 'moved') this.raise.play(result, this.demo.game.moves)
      }
      if (phase === 'demo' && this.demo.motion === 1 && this.demo.game.seated === 2) {
        sound.play('ding')
        this.change('marketplace')
        this.say(17, 18)
      } else if (phase === 'marketplace' && !sound.speaking) {
        this.change('invitation')
        this.event.show(this.company, 'FOMO ROUND', '4 bids   /   Up to $50k extra per fast win')
      }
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
      if (!sound.speaking && !this.raise.pending) {
        this.venture.receipt = this.raise.receipt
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
    } else if (phase === 'hire' && !sound.speaking) {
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
    if (phase === 'warmup' || phase === 'demo' || phase === 'marketplace') {
      const height = this.crew.city.ground(screen) + 2.08
      return frameShot(cam, offset(screen, .5, -4.8), height, screen, height, 37 * format)
    }
    if (['terms', 'wire', 'invitation', 'waiting', 'bids', 'quote'].includes(phase)) {
      const eye = offset(screen, 0.51, -4.8 + push * 0.18, -0.43)
      return frameShot(cam, eye, floor + 3.02, screen, floor + (phase === 'terms' ? 1.7 : 2.09), 40 * format)
    }
    if (line?.speaker === 'Agent') {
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
