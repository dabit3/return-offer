import type { PerspectiveCamera } from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import { HandProp } from './budget-windows'
import type { Obstacle } from './collision'
import { dealReceipt, dealSplit, dealTotal, type DealOutcome, type DealTerms } from './deal'
import { dollars } from './fundraising'
import { approach, bearing, clamp, distance, offset, type Point } from './math'
import { extensionStand, folder, lawyerMark, lawyerRoute, offerBoard } from './term-sheet-stage'
import { spoken } from './voice'

// The lawn east of the rotunda, clear of the big oak by the path.
const site = { x: 256.2, z: -4807.5, yaw: -1.44 }
const center = offset(site, site.yaw, -2.3)
// Lawn coordinates: side runs left to right on screen, depth toward the lagoon.
const lawn = (side: number, depth = 0) => offset(center, site.yaw, depth, side)
function local(p: Point) {
  const dx = p.x - center.x, dz = p.z - center.z
  const s = Math.sin(site.yaw), c = Math.cos(site.yaw)
  return { side: dx * c + dz * s, depth: dx * s - dz * c }
}

const edge = 18, near = -4.3, far = 1.5

const seat = 6.6
const table = .8
const reach = 1.9
const desk = 2.8
const extensions: { terms: DealTerms, side: number }[] = [{ terms: 'founder', side: -2.3 }, { terms: 'team', side: 2.3 }]
const lane = 3.6
// Lawyers walk the full depth of the lawn and turn around, so there is always a gap behind them.
const guard = { near: -3.9, far: 1.1, radius: .85, pace: [1.5, 2.1], rest: .5 }
const billed = 1
const raises = 2
const shares = [.6, .8, 1]
const patience = [20, 16]
const closing = 16
const stroll = .25

const intro = spoken('Mei', 'Redwood and Harbor went in together. Apex wants the whole company. One extension, Miles. A bigger cut for you, or cash for the team today.')
const outros = {
  independent: spoken('Mei', 'You kept the company independent on clean Series B terms with the whole crew intact. Meet Priya near the Golden Gate where this whole summer started.'),
  founder: spoken('Mei', 'Apex signed. You got the premium. The team gets a calendar invite for ninety days from now. Priya’s by the Golden Gate.'),
  team: spoken('Mei', 'Full liquidity, every engineer vested, and your product shipping to millions. Meet Priya near the Golden Gate where this whole summer started.'),
}

type Phase = 'extension' | 'bids' | 'papers' | 'close' | 'missed' | 'outro'

export class TermSheetWar extends Assignment {
  private phase: Phase = 'extension'
  private missed: 'bids' | 'close' = 'bids'
  private terms?: DealTerms
  private next?: number
  private stun = 0
  private feedback = ''
  private stands
  private standBlocks: Obstacle[] = []
  private papers
  private hand = new HandProp()
  // Miles pulls up at each bidder instead of running past them.
  private view = {
    fixedYaw: site.yaw,
    constrain: (x: number, z: number) => {
      const p = local({ x, z })
      const [left, right] = this.bidders.map(bidder => bidder.side + .9)
      return lawn(clamp(p.side, -left, right), clamp(p.depth, near, far))
    },
  }
  private bidders
  private lawyers

  constructor(crew: Crew) {
    super(crew, {
      id: 'termsheetwar', name: 'Term Sheet War', area: 'Palace of Fine Arts', type: 'story',
      ...site, payout: 0, result: 'Final deal signed',
      brief: 'Run bids between Redwood and Apex, then sign one.',
    }, 'mei', [intro, ...Object.values(outros)], 'equity', ['click', 'ding', 'decline', 'turn'])
    const put = (root: { position: { set(x: number, y: number, z: number): unknown }, rotation: { y: number } }, p: Point) => {
      root.position.set(p.x, crew.city.ground(p), p.z)
      root.rotation.y = -site.yaw
    }
    this.stands = extensions.map(({ terms, side }) => {
      const stand = extensionStand(terms)
      put(stand.root, lawn(side, table))
      this.set.add(stand.root)
      return stand
    })
    this.papers = { founder: folder('founder'), team: folder('team') }
    this.bidders = (['independent', 'acquired'] as const).map((outcome, i) => {
      const sign = i ? 1 : -1
      const board = offerBoard(outcome)
      put(board.root, lawn(sign * (seat + .8), 2.9))
      const actor = this.character(i ? 'kyle' : 'isaac')
      this.set.add(board.root, board.pad, actor.root)
      return { outcome, sign, board, actor, name: i ? 'Apex' : 'Series B', raised: 0, side: seat }
    })
    this.lawyers = (['otto', 'nik'] as const).map((name, i) => {
      const actor = this.character(name)
      const mark = lawyerMark()
      mark.root.rotation.y = -site.yaw
      const side = i ? lane : -lane
      const route = lawyerRoute(guard.near, guard.far, depth => {
        const p = lawn(side, depth)
        return { x: p.x, y: crew.city.ground(p), z: p.z }
      })
      this.set.add(actor.root, mark.root, route)
      return { actor, mark, route, side, depth: 0, heading: 1, rest: 0, idle: false }
    })
  }

  override get spawn() { return { ...lawn(0, -2.8), yaw: site.yaw } }

  override get result() {
    return this.venture.terms ? dealReceipt(this.alternate ? 'acquired' : 'independent', this.venture.terms) : this.job.result
  }

  protected override get interactive() {
    return this.phase === 'extension' || this.phase === 'bids' || this.phase === 'papers' || this.phase === 'close'
  }

  protected begin() {
    this.phase = 'extension'
    this.terms = this.next = undefined
    this.stun = 0
    this.feedback = ''
    this.closedDriveway = { ...center, yaw: site.yaw, radius: edge, halfLength: 5 }
    this.block(this.job, .36)
    this.standBlocks = extensions.map(({ side }) => this.block(lawn(side, table), .3))
    for (const stand of this.stands) stand.root.visible = true
    for (const bidder of this.bidders) {
      bidder.raised = 0
      bidder.side = seat
      bidder.board.paint(shares[0])
      this.stand(bidder)
    }
    for (const lawyer of this.lawyers) {
      lawyer.heading = lawyer.side < 0 ? 1 : -1
      lawyer.depth = lawyer.side < 0 ? guard.near : guard.far
      lawyer.rest = 0
      lawyer.idle = false
      this.patrol(lawyer, 0)
    }
    this.crew.sound.say(intro)
  }

  override leave() {
    this.hand.remove(this.crew.runner)
    super.leave()
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (!this.set.visible) return
    for (const { actor } of this.bidders) actor.animate(dt, this.crew.sound, this.crew.runner)
    for (const { actor } of this.lawyers) actor.animate(dt, undefined, this.crew.runner)
  }

  private at(bidder: TermSheetWar['bidders'][number]) { return lawn(bidder.sign * bidder.side, table) }

  private stand(bidder: TermSheetWar['bidders'][number]) {
    const { actor, board, sign } = bidder
    const p = this.at(bidder)
    actor.place(this.crew.city, p, site.yaw - sign * Math.PI / 2)
    actor.pose('idle')
    board.pad.position.set(p.x, actor.position.y + .06, p.z)
  }

  // Bidders stroll toward the street while Miles is away and come back once he answers.
  private wait(bidder: TermSheetWar['bidders'][number], leaving: boolean, dt: number) {
    const before = bidder.side
    bidder.side = leaving ? before + stroll * dt : approach(before, seat, 3 * dt)
    this.stand(bidder)
    if (bidder.side === before) return
    const { actor, sign } = bidder
    actor.yaw = site.yaw + (leaving ? sign : -sign) * Math.PI / 2
    actor.root.rotation.y = -actor.yaw
    actor.locomotion(leaving ? stroll : 3)
  }

  private get late() { return this.phase === 'close' || this.bidders.some(bidder => bidder.raised === raises) }

  private patrol(lawyer: TermSheetWar['lawyers'][number], dt: number) {
    const { actor, mark, route } = lawyer
    const off = this.phase === 'papers'
    const pace = guard.pace[this.late ? 1 : 0]
    const moving = dt > 0 && !lawyer.idle && !off && !lawyer.rest
    lawyer.rest = Math.max(0, lawyer.rest - dt)
    if (moving) {
      const end = lawyer.heading > 0 ? guard.far : guard.near
      lawyer.depth = approach(lawyer.depth, end, pace * dt)
      if (lawyer.depth === end) {
        lawyer.heading *= -1
        lawyer.rest = guard.rest
      }
    }
    const p = lawn(lawyer.side, lawyer.depth)
    const watching = lawyer.idle || off
    actor.place(this.crew.city, p, watching ? bearing(p, this.crew.runner.position) : site.yaw + (lawyer.heading > 0 ? 0 : Math.PI))
    if (moving) actor.locomotion(pace)
    else actor.pose('idle')
    mark.root.position.copy(actor.position)
    mark.arrow.rotation.y = lawyer.heading > 0 ? 0 : Math.PI
    mark.root.visible = !watching
    route.visible = !off
  }

  private get target() { return this.next === undefined ? undefined : this.bidders[this.next] }

  private get nearby() {
    const { position } = this.crew.runner
    return this.bidders.find(bidder => distance(position, this.at(bidder)) < reach)
  }

  private get nearExtension() {
    const { position } = this.crew.runner
    return extensions.find(({ side }) => distance(position, lawn(side, table)) < 1.55)
  }

  private get left() {
    return (this.phase === 'close' ? closing : patience[this.late ? 1 : 0]) - this.clock
  }

  private split({ outcome }: { outcome: DealOutcome }, terms = this.terms!) {
    const { founder, team, teamDays } = dealSplit(outcome, terms)
    return 'You ' + dollars(founder) + ' · Team ' + dollars(team) + (teamDays ? ' in ' + teamDays + ' days' : ' today')
  }

  protected get task(): Objective {
    const title = this.job.name
    const { controls } = this.crew
    if (this.phase === 'outro') return { title, goal: '', dialogue: true }
    const base = { title, actionOnly: true, fixedView: true, feedback: this.feedback || undefined }
    const footer = controls.touch && controls.compactTouchLayout
    const cue = (text: string, compact?: string, warning = false) => ({ text, compact, warning, footer })
    const input = controls.touch ? 'DRAG LEFT SIDE' : controls.gamepad ? 'LEFT STICK' : 'WASD / ARROWS'
    if (this.phase === 'extension') {
      const { terms } = this.nearExtension ?? {}
      return {
        ...base, goal: 'Pick one extension. It goes in both deals.',
        detail: !terms ? 'Left: a bigger cut for you. Right: the team gets paid today.' :
          this.bidders.map(b => b.name + ' pays you ' + dollars(dealSplit(b.outcome, terms).founder)).join('. ') +
          (terms === 'founder' ? '. Team waits 90 days.' : '. Team paid today.'),
        prompt: terms && (terms === 'founder' ? 'Take the bigger cut' : 'Pay the team today'),
        cue: terms ? undefined : cue(input + ' TO A FOLDER', 'WALK TO A FOLDER'),
      }
    }
    if (this.phase === 'missed') return {
      ...base, feedback: undefined, prompt: 'Call them back',
      goal: this.missed === 'close' ? 'Both bidders walked out.' : this.target!.name + ' walked out.',
      detail: this.missed === 'close' ? 'The payouts still stand. Try signing again.' : 'Earlier bids still stand. Run this one again.',
    }
    if (this.stun) return {
      ...base, goal: 'A lawyer stopped you.', detail: 'Wait for him to walk off, then cross behind him.',
      seconds: this.phase === 'papers' ? undefined : this.left, cue: cue('BILLED FOR ONE HOUR', undefined, true),
    }
    if (this.phase === 'papers') {
      const ready = distance(this.crew.runner.position, this.job) < desk
      return {
        ...base, goal: 'Both payouts are final. Get the papers from Mei.',
        detail: 'The lawyers are done. Read both boards. You can only sign one.', destination: this.job, direct: true, lift: 2.1,
        prompt: ready ? 'Take final papers' : undefined, cue: ready ? undefined : cue('BACK TO MEI'),
      }
    }
    const at = this.nearby
    if (this.phase === 'close') return {
      ...base, goal: 'Sign one before they both leave.',
      detail: at ? this.split(at) : 'Left: Series B, keep the company. Right: sell to Apex.',
      seconds: this.left, prompt: at && (at.outcome === 'acquired' ? 'Sell to Apex' : 'Sign Series B'),
      cue: at ? undefined : cue('← SERIES B   ·   APEX →'),
    }
    const progress = this.bidders.reduce((sum, bidder) => sum + bidder.raised, 0) / (raises * 2)
    const target = this.target
    if (!target) return {
      ...base, goal: 'Show your extension to either side.', detail: 'Lawyers follow the red dots. Cross behind them.', progress,
      prompt: at && 'Show ' + at.name + ' your terms', cue: at ? undefined : cue('← SERIES B   ·   APEX →'),
    }
    const rival = this.bidders[1 - this.next!]
    const bid = dollars(shares[rival.raised] * dealTotal(rival.outcome))
    const ready = at === target
    return {
      ...base, goal: 'Run the ' + rival.name + ' bid to ' + target.name + '.',
      detail: rival.name + ' now pays you and the team ' + bid + '. ' + target.name + ' is walking out.',
      destination: target.actor.position, direct: true, lift: 2.1, seconds: this.left, progress,
      prompt: ready ? 'Ask ' + target.name + ' for more' : undefined,
      cue: ready ? undefined : cue(target.sign < 0 ? '← RUN TO SERIES B' : 'RUN TO APEX →'),
    }
  }

  private carry() {
    this.hand.carry(this.crew.runner, [this.papers[this.terms!]])
  }

  private round(phase: 'bids' | 'close') {
    this.phase = phase
    this.clock = 0
    this.stun = 0
    this.feedback = ''
  }

  private raise(bidder: TermSheetWar['bidders'][number]) {
    bidder.raised++
    bidder.board.paint(shares[bidder.raised], this.terms)
    this.crew.sound.play('ding')
    const done = this.bidders.every(b => b.raised === raises)
    this.next = done ? undefined : 1 - this.bidders.indexOf(bidder)
    this.round('bids')
    if (done) {
      this.phase = 'papers'
      this.hand.remove(this.crew.runner)
    }
  }

  private sign(bidder: TermSheetWar['bidders'][number]) {
    const { runner, sound, city } = this.crew
    this.alternate = bidder.outcome === 'acquired'
    this.venture.terms = this.terms
    this.next = this.bidders.indexOf(bidder)
    this.phase = 'outro'
    this.clock = 0
    this.hand.remove(runner)
    sound.clear()
    sound.play('ding')
    const p = this.at(bidder)
    const miles = lawn(bidder.sign * (bidder.side - 1.3), table)
    runner.travel(miles, bearing(miles, p))
    const mei = lawn(bidder.sign * (bidder.side - .65), table + .95)
    this.contact.place(city, mei, bearing(mei, miles))
    this.contact.pose('talk')
    this.stand(bidder)
    bidder.actor.pose('talk')
    sound.say(this.alternate ? outros[this.terms!] : outros.independent)
  }

  protected play(dt: number) {
    const { runner, controls, sound } = this.crew
    if (this.phase === 'outro') {
      this.face(dt, this.contact.position, 'idle')
      if (!sound.speaking) this.finish()
      return
    }
    if (this.phase === 'missed') {
      this.face(dt, this.job, 'scratch')
      if (!this.use) return
      sound.play('click')
      runner.travel(lawn(0, -2.8), site.yaw)
      for (const bidder of this.bidders) {
        bidder.side = seat
        this.stand(bidder)
      }
      this.round(this.missed)
      return
    }
    const leaving = this.phase === 'close' ? this.bidders : this.phase === 'bids' && this.target ? [this.target] : []
    for (const bidder of this.bidders) {
      // They stop to hear him out once he is close enough to talk.
      const talking = leaving.includes(bidder) && bidder === this.nearby
      if (talking) this.stand(bidder)
      else this.wait(bidder, leaving.includes(bidder), dt)
    }
    if (leaving.length && this.left <= 0) {
      this.mistake()
      this.missed = this.phase as 'bids' | 'close'
      this.phase = 'missed'
      sound.play('decline')
      return
    }
    if (this.stun) {
      this.stun = Math.max(0, this.stun - dt)
      this.face(dt, this.lawyers.find(lawyer => lawyer.idle)!.actor.position, 'scratch')
      return
    }
    runner.move(dt, controls, this.view)
    for (const lawyer of this.lawyers) {
      const gap = distance(runner.position, lawn(lawyer.side, lawyer.depth))
      if (lawyer.idle && Math.abs(local(runner.position).side - lawyer.side) > 2.4) lawyer.idle = false
      this.patrol(lawyer, dt)
      if (lawyer.idle || gap > guard.radius || this.phase === 'extension' || this.phase === 'papers') continue
      lawyer.idle = true
      this.stun = billed
      this.mistake()
      sound.play('decline', .7)
      return
    }
    if (!this.use) return
    if (this.phase === 'extension') {
      const choice = this.nearExtension
      if (!choice) return
      this.terms = choice.terms
      for (const stand of this.stands) stand.root.visible = false
      for (const body of this.standBlocks) this.crew.collision.objects.delete(body)
      this.carry()
      sound.play('click')
      this.round('bids')
      return
    }
    if (this.phase === 'papers') {
      if (distance(runner.position, this.job) >= desk) return
      sound.play('click')
      this.carry()
      this.round('close')
      return
    }
    const bidder = this.nearby
    if (!bidder) return
    if (this.phase === 'close') this.sign(bidder)
    else if (!this.target || bidder === this.target) this.raise(bidder)
  }

  override camera(cam: PerspectiveCamera) {
    if (this.status === 'ready') return false
    const ground = this.crew.city.ground(center)
    if (this.phase === 'outro') {
      const { side } = local(this.crew.runner.position)
      const middle = side + this.target!.sign * .65
      return frameShot(cam, lawn(middle, -5.4), ground + 1.9, lawn(middle, 1.2), ground + 1.25, cam.aspect < 1 ? 60 : 40)
    }
    // Keep the lawn and the rotunda in view. Narrow screens follow Miles more closely.
    const fov = cam.aspect < 1 ? 62 : 54
    const half = 8.6 * Math.tan(fov * Math.PI / 360) * cam.aspect
    const side = local(this.crew.runner.position).side * clamp(1.25 - half / 7, .3, .8)
    return frameShot(cam, lawn(side, -7.6), ground + 4.6, lawn(side, 2), ground + (cam.aspect < 1 ? .4 : 1.4), fov)
  }
}
