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

const edge = 18, near = -3.4, far = 1.5

const seat = 6.6
const table = .8
// Where the marker sits, below the prices on the boards.
const front = -.6
const reach = 1.9
const desk = 1.6
const meet = 1.2
const apart = .9
const extensions: { terms: DealTerms, side: number }[] = [{ terms: 'founder', side: -2.3 }, { terms: 'team', side: 2.3 }]
const lane = 3.6
// Lawyers walk the full depth of the lawn and turn around, so there is always a gap behind them.
const guard = { near: -3.1, far: 1.1, radius: .85, pace: 1.5, rest: .5 }
// On the way back they aim, then run a straight line at where Miles was standing.
const charge = { range: 6.5, aim: .9, pace: 6, length: 5.5, rest: 1.4 }
// For the last crossing they stand by the bidders, then both charge once at the same time.
const flank = 5.6
const billed = 1
const raises = 2
const shares = [.6, .8, 1]
const patience = [20, 16]
const closing = 10
// They back off while Miles gets the final papers, then leave as he comes out of the last charge.
const bolt = { from: 7, wait: 1.4, pace: 1.8, limit: 10.4 }
const past = 'He has billed you. Now run right past him.'
const stroll = .1

const intro = spoken('Mei', 'Redwood and Harbor want to invest. Apex wants the whole company. You can add one thing to the deal, Miles. Take a bigger cut, or get the team paid today. Founders skip this part on podcasts.')
const outros = {
  independent: spoken('Mei', 'You took the investment and kept the company, so you still have to go to the meetings. Priya’s by the Golden Gate.'),
  founder: spoken('Mei', 'Apex signed. You got the bigger cut. The team gets paid in ninety days. We sent them a calendar invite. Priya’s by the Golden Gate.'),
  team: spoken('Mei', 'Sold, and the team gets paid today. Nobody knew what to do with that. One of the lawyers asked if it was legal. Priya’s by the Golden Gate.'),
}

type Phase = 'extension' | 'bids' | 'papers' | 'close' | 'missed' | 'outro'

export class TermSheetWar extends Assignment {
  private phase: Phase = 'extension'
  private missed: 'bids' | 'close' = 'bids'
  private terms?: DealTerms
  private next?: number
  private reading = 0
  private narrow = false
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
      return { actor, mark, route, post: side, side, depth: 0, heading: 1, rest: 0, idle: false, aim: { side: 0, depth: 1 }, windup: 0, run: 0 }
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
    this.postLawyers()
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

  // Bidders edge toward the street until Miles is past their lawyer, and come back once he answers.
  private wait(bidder: TermSheetWar['bidders'][number], leaving: boolean, dt: number) {
    const before = bidder.side
    const pace = this.phase === 'close' ? bolt.pace : leaving ? stroll : 3
    bidder.side = approach(before, leaving ? bolt.limit : this.agreed ? bolt.from : seat, pace * dt)
    this.stand(bidder)
    if (bidder.side === before) return
    const { actor, sign } = bidder
    actor.yaw = site.yaw + (bidder.side > before ? sign : -sign) * Math.PI / 2
    actor.root.rotation.y = -actor.yaw
    actor.locomotion(pace)
  }

  private get late() { return this.bidders.some(bidder => bidder.raised === raises) }
  private get agreed() { return this.bidders.every(bidder => bidder.raised === raises) }

  private ahead(lawyer: TermSheetWar['lawyers'][number]) {
    return (lawyer.side - local(this.crew.runner.position).side) * (this.target?.sign ?? 0)
  }

  private spotted(lawyer: TermSheetWar['lawyers'][number]) {
    const ahead = this.ahead(lawyer)
    // One who has not reached his place by the bidder yet sits the last charge out.
    if (this.phase === 'close') return Math.abs(lawyer.side) === flank
    return ahead > .8 && ahead < charge.range
  }

  private get charging() { return this.phase === 'close' || this.phase === 'bids' && this.late }

  private postLawyers() {
    for (const lawyer of this.lawyers) {
      lawyer.side = this.agreed ? Math.sign(lawyer.post) * flank : lawyer.post
      lawyer.heading = lawyer.side < 0 ? 1 : -1
      lawyer.depth = lawyer.side < 0 ? guard.near : guard.far
      lawyer.rest = lawyer.windup = lawyer.run = 0
      lawyer.idle = false
      this.patrol(lawyer, 0)
    }
  }

  private charge(lawyer: TermSheetWar['lawyers'][number], dt: number) {
    const { actor, mark, route, aim } = lawyer
    const miles = local(this.crew.runner.position)
    const running = lawyer.run > 0
    if (running) {
      const step = Math.min(lawyer.run, charge.pace * dt)
      lawyer.run -= step
      const side = lawyer.side + aim.side * step, depth = lawyer.depth + aim.depth * step
      const spot = lawn(clamp(side, -seat, seat), clamp(depth, near, far))
      const met = this.phase === 'close' && this.lawyers.some(other => other !== lawyer && distance(spot, lawn(other.side, other.depth)) < apart)
      if (met) lawyer.run = 0
      else {
        lawyer.side = clamp(side, -seat, seat)
        lawyer.depth = clamp(depth, near, far)
        if (side !== lawyer.side || depth !== lawyer.depth) lawyer.run = 0
        if (this.bidders.some(bidder => distance(spot, this.at(bidder)) < .8)) lawyer.run = 0
      }
      if (lawyer.run <= 0) lawyer.rest = this.phase === 'close' ? closing : charge.rest
    } else if (lawyer.windup > 0) {
      lawyer.windup -= dt
      if (lawyer.windup <= 0) lawyer.run = charge.length
    } else {
      lawyer.rest = Math.max(0, lawyer.rest - dt)
      if (!lawyer.idle && !lawyer.rest && this.spotted(lawyer)) {
        const side = miles.side - lawyer.side, depth = miles.depth - lawyer.depth
        const length = Math.hypot(side, depth)
        lawyer.aim = { side: side / length, depth: depth / length }
        lawyer.windup = charge.aim
        this.crew.sound.play('turn', .5)
      }
    }
    const live = lawyer.windup > 0 || lawyer.run > 0
    const p = lawn(lawyer.side, lawyer.depth)
    actor.place(this.crew.city, p, live ? site.yaw + Math.atan2(lawyer.aim.side, lawyer.aim.depth) : bearing(p, this.crew.runner.position))
    if (running) actor.locomotion(charge.pace)
    else actor.pose('idle')
    mark.root.position.copy(actor.position)
    mark.arrow.rotation.y = Math.atan2(-lawyer.aim.side, lawyer.aim.depth)
    mark.root.visible = live
    mark.strip.visible = live
    mark.strip.scale.z = running ? lawyer.run / charge.length : 1
    route.visible = false
  }

  private patrol(lawyer: TermSheetWar['lawyers'][number], dt: number) {
    const { actor, mark, route } = lawyer
    const off = this.agreed
    const { pace } = guard
    const moving = dt > 0 && !lawyer.idle && !off && !lawyer.rest
    const before = lawyer.side
    if (off) {
      lawyer.side = approach(lawyer.side, Math.sign(lawyer.post) * flank, charge.pace * dt)
      lawyer.depth = approach(lawyer.depth, 0, charge.pace * dt)
    }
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
    else if (lawyer.side !== before) actor.locomotion(charge.pace)
    else actor.pose('idle')
    mark.root.position.copy(actor.position)
    mark.arrow.rotation.y = lawyer.heading > 0 ? 0 : Math.PI
    mark.root.visible = !watching
    mark.strip.visible = false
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
        ...base, goal: 'Pick one thing to add. It goes in both deals.',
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
      ...base, goal: 'A lawyer stopped you.', detail: past,
      seconds: this.left, cue: cue('BILLED FOR ONE HOUR', undefined, true),
    }
    if (this.phase === 'papers') {
      const ready = distance(this.crew.runner.position, this.contact.position) < desk
      // On a narrow screen this tag would cover the price on the board Miles is reading.
      const reading = this.narrow && Math.abs(local(this.crew.runner.position).side) > 3
      return {
        ...base, goal: 'Compare both deals, then meet Mei.',
        detail: this.narrow ? this.bidders.map(bidder => bidder.name + ': ' + this.split(bidder)).join('. ') + '.' : 'Payouts are final. You can only sign one.', destination: this.contact.position, direct: true, staged: true, lift: 2.1,
        prompt: ready ? 'Take final papers' : undefined, cue: ready || reading ? undefined : cue('MEET MEI'),
      }
    }
    const at = this.nearby
    if (this.phase === 'close') return {
      ...base, goal: 'Sign one before they both leave.',
      detail: at ? this.split(at) : this.lawyers.some(lawyer => lawyer.idle) ? past :
        this.lawyers.some(lawyer => lawyer.windup > 0 || lawyer.run > 0) ? 'Both lawyers charge at once. Step up or down, out of the red, then chase.' :
        'Chase one down. Left: Series B, keep the company. Right: sell to Apex.',
      seconds: this.left, prompt: at && (at.outcome === 'acquired' ? 'Sell to Apex' : 'Sign Series B'),
      cue: at ? undefined : cue('← SERIES B   ·   APEX →'),
    }
    const progress = this.bidders.reduce((sum, bidder) => sum + bidder.raised, 0) / (raises * 2)
    const target = this.target
    if (!target) return {
      ...base, goal: 'Show what you added to either side.', detail: 'Lawyers follow the red dots. Cross behind them.', progress,
      prompt: at && 'Show ' + at.name + ' your terms', cue: at ? undefined : cue('← SERIES B   ·   APEX →'),
    }
    const rival = this.bidders[1 - this.next!]
    const bid = dollars(shares[rival.raised] * dealTotal(rival.outcome))
    const ready = at === target
    return {
      ...base, goal: 'Run the ' + rival.name + ' bid to ' + target.name + '.',
      detail: this.lawyers.some(lawyer => lawyer.idle) ? past :
        this.late ? this.lawyers.some(lawyer => this.ahead(lawyer) > .8) ? 'The lawyers charge now. Step out of the red strip, then run past.' :
          'You are past the lawyers. Get to ' + target.name + '.' :
        rival.name + ' now pays you and the team ' + bid + '. ' + target.name + ' is walking out.',
      destination: lawn(target.sign * target.side, front), direct: true, staged: true, lift: .3, seconds: this.left, progress,
      prompt: ready ? 'Ask ' + target.name + ' for more' : undefined,
      cue: ready ? undefined : cue(target.sign < 0 ? '← RUN TO SERIES B' : 'RUN TO APEX →'),
    }
  }

  private carry() {
    this.hand.carry(this.crew.runner, [this.papers[this.terms!]])
  }

  // Mei runs out to meet Miles with the papers, then gets clear of the lawyers.
  private bring(dt: number) {
    const from = local(this.contact.position)
    const miles = local(this.crew.runner.position)
    const depth = this.phase === 'close' ? far + 1 : Math.min(miles.depth, table)
    const p = lawn(approach(from.side, clamp(miles.side, -meet, meet), 4 * dt), approach(from.depth, depth, 4 * dt))
    const moving = distance(p, this.contact.position) > .001
    this.contact.place(this.crew.city, p, bearing(p, this.crew.runner.position))
    if (moving) this.contact.locomotion(4)
    else this.contact.pose('idle')
  }

  private round(phase: 'bids' | 'close') {
    this.phase = phase
    this.clock = 0
    this.stun = 0
    this.feedback = ''
  }

  private raise(bidder: TermSheetWar['bidders'][number]) {
    bidder.raised = this.target ? raises : 1
    bidder.board.paint(shares[bidder.raised], this.terms)
    this.crew.sound.play('ding')
    const done = this.bidders.every(b => b.raised === raises)
    this.next = done ? undefined : 1 - this.bidders.indexOf(bidder)
    this.round('bids')
    if (done) {
      this.phase = 'papers'
      for (const lawyer of this.lawyers) lawyer.windup = lawyer.run = 0
      this.hand.remove(this.crew.runner)
    } else if (this.late) for (const lawyer of this.lawyers) {
      lawyer.idle = false
      lawyer.rest = lawyer.post * this.target!.sign < 0 ? .2 : .8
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
    bidder.side = seat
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
        bidder.side = this.agreed ? bolt.from : seat
        this.stand(bidder)
      }
      this.postLawyers()
      this.round(this.missed)
      return
    }
    const leaving = this.phase === 'close' ? this.clock > bolt.wait ? this.bidders : [] : this.phase === 'bids' && this.target ? [this.target] : []
    for (const bidder of this.bidders) {
      // They stop to hear him out once he is past the lawyer.
      const talking = bidder === this.nearby && (this.phase === 'close' || leaving.includes(bidder)) ||
        this.phase === 'bids' && leaving.includes(bidder) && local(runner.position).side * bidder.sign > lane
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
    if (this.phase === 'papers' || this.phase === 'close') this.bring(dt)
    this.reading = approach(this.reading, this.phase === 'papers' ? 1 : 0, dt * 2)
    for (const lawyer of this.lawyers) {
      const gap = distance(runner.position, lawn(lawyer.side, lawyer.depth))
      if (lawyer.idle && Math.abs(local(runner.position).side - lawyer.side) > 2.4) lawyer.idle = false
      const { charging } = this
      if (charging) this.charge(lawyer, dt)
      else this.patrol(lawyer, dt)
      if (charging && lawyer.windup <= 0 && lawyer.run <= 0) continue
      if (lawyer.idle || gap > guard.radius || this.phase === 'extension' || this.phase === 'papers') continue
      lawyer.idle = true
      lawyer.windup = lawyer.run = 0
      this.stun = billed
      if (this.phase === 'close') for (const other of this.lawyers) {
        other.windup = other.run = 0
        other.rest = closing
      }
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
      if (distance(runner.position, this.contact.position) >= desk) return
      for (const lawyer of this.lawyers) {
        lawyer.idle = false
        lawyer.rest = .2
      }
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
    // Keep the lawn and the rotunda in view. Narrow screens follow Miles more closely, from in front of the trees.
    this.narrow = cam.aspect < 1
    const [back, height, low, lens, clear] = this.narrow ? [5.8, 4.4, .4, 74, 8] : [8.4, 5, 1.4, 54, 4]
    // Fit both boards while Miles reads them. A narrow screen only has room for the nearer one.
    const { reading } = this
    const both = this.narrow ? lens : Math.max(lens, 2 * Math.atan(.9 / cam.aspect) * 180 / Math.PI)
    const fov = lens + (both - lens) * reading
    const target = low + (this.narrow ? .65 : cam.aspect > 2 ? .6 : 0) * reading
    const spread = Math.tan(fov * Math.PI / 360) * cam.aspect
    const miles = local(this.crew.runner.position)
    const room = (miles.depth + back) * spread * (.8 + .15 * reading)
    const follow = miles.side * clamp(1.25 - (back + 1) * spread / 7, .3, .8)
    // Stop short of a tree on the left and a street sign on the right, unless Miles would leave the frame.
    const board = this.narrow ? Math.sign(miles.side) * 6.7 * clamp((Math.abs(miles.side) - 1) / 3.5, 0, 1) : 0
    const view = clamp(follow, -clear, clear)
    const side = clamp(view + (board - view) * reading, miles.side - room, miles.side + room)
    return frameShot(cam, lawn(side, -back), ground + height, lawn(side, 2), ground + target, fov)
  }
}
