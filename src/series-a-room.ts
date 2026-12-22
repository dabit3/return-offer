import type * as T from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { FounderStation } from './founder-station'
import { clamp, offset, smoothstep } from './math'
import { seriesAStage, tableX, type Bid } from './series-a-stage'

// Slide shown on the big screen. ACT moves to the next one.
export const slides = [
  { name: 'GROWTH', color: '#ffce66' },
  { name: 'MOAT', color: '#6fc3ff' },
  { name: 'TEAM', color: '#ff9ed8' },
]
// Investor, slide they want, seconds after the previous question in the wave.
type Question = [table: number, slide: number, delay?: number]
// First swing the beam, then learn the slides one question at a time, then juggle both investors.
const rounds: { bid: number, patience: number, waves: Question[][] }[] = [
  { bid: 2, patience: 12, waves: [] },
  { bid: 3, patience: 11, waves: [[[0, 1]], [[1, 2]], [[1, 0]], [[0, 2]]] },
  { bid: 4, patience: 5.5, waves: [
    [[1, 0]],
    [[0, 1], [1, 1, 0.8]],
    [[1, 2], [0, 0, 0.7]],
    [[0, 2], [1, 0, 0.5]],
    [[1, 1], [0, 0, 0.3], [1, 2, 0.6]],
  ] },
]
const seconds = 25
const fill = 1.4
const reach = 0.8
const hold = 0.6
const refill = 1.7
const raiseBeat = 1.5
const waveBeat = 0.5
const exitBeat = 1.3
const fading = 0.45
const yaw = -1.36

type Table = Bid & { name: 'LEFT' | 'RIGHT', side: number, held: number }

export class SeriesARoom extends FounderStation {
  protected override readonly usePrompt = 'Start projector'
  private stage?: ReturnType<typeof seriesAStage>
  private aim = 0
  private index = 0
  private slide = 0
  private wave = 0
  private queue: Question[] = []
  private wait = 0
  private answered = 0
  private remaining = seconds
  private raise = 0
  private leaving = 0
  private readonly tables: Table[] = [
    { name: 'LEFT', side: -1, x: -tableX, interest: 0, raised: false, wants: undefined, held: 0 },
    { name: 'RIGHT', side: 1, x: tableX, interest: 0, raised: false, wants: undefined, held: 0 },
  ]

  protected get intro() {
    return 'Two tables, one projector. Hold the beam on a table to get a bid. We need both paddles up before somebody checks their email.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'seriesaroom', name: 'Series A Room', area: 'Union Square', type: 'story',
      x: 3759, z: -3091, yaw, payout: 0, result: 'Series A term sheet signed',
      brief: 'Aim the projector. Get both paddles up at once.',
    }, 'casey', 'equity', '#ffd798', 'SERIES A ROOM', ['buzz'])
  }

  protected reset() {
    this.aim = 0
    this.startRound(0)
    this.stage ??= seriesAStage(this.station, this.panel, this.set, this.crew.city, yaw,
      this.character('mei'), this.character('isaac'))
    // Keep the plaza footpath clear of both beams without blocking the player's approach.
    this.closedDriveway = { ...offset(this.station.position, yaw, 2), yaw, radius: tableX + 1.2, halfLength: 3.5 }
    for (const table of this.tables) {
      this.block(offset(this.station.position, yaw, 4.65, table.side * tableX), 0.74, 1.19, yaw + Math.PI / 2)
    }
    this.block(offset(this.station.position, yaw, 5.4), 0.23, 1.1, yaw + Math.PI / 2)
    this.stage.update(0, this.aim, this.tables, this.round.bid, this.beam, false)
  }

  private get round() { return rounds[this.index] }
  private get target() { return '$' + this.round.bid * 2 + 'M' }

  private get total() { return this.round.waves.flat().length }
  private get beam() { return this.index ? slides[this.slide].color : '#ffce66' }

  private startRound(index: number) {
    this.index = index
    this.remaining = seconds
    this.raise = this.leaving = this.answered = this.wave = this.slide = 0
    this.wait = 1
    this.queue = [...this.round.waves[0] ?? []]
    for (const table of this.tables) {
      table.interest = index ? 1 : 0
      table.raised = false
      table.wants = undefined
      table.held = 0
    }
  }

  protected open() { this.updateScreen('ASK 1/3  /  ' + this.target) }

  override retryCheckpoint() {
    if (this.status !== 'failed') return false
    this.status = 'running'
    this.failure = ''
    this.aim = 0
    this.startRound(this.index)
    this.updateScreen(this.index ? '' : 'ASK 1/3  /  ' + this.target)
    this.crew.sound.play('click')
    return true
  }

  override get objective() {
    const objective = super.objective
    return objective && this.status === 'failed'
      ? { ...objective, prompt: 'Retry the ' + this.target + ' ask' } : objective
  }

  private get lit() {
    return this.tables.find(table => Math.abs(this.aim - table.x) <= reach)
  }

  private get asking() { return this.tables.filter(table => table.wants !== undefined) }

  // The table the banner steers to. With two questions open the player may take either first.
  private get next() {
    const { asking, lit } = this
    if (this.index) {
      const [first, second] = asking
      if (!second) return first
      if (lit?.wants === this.slide) return lit
      return first.interest <= second.interest ? first : second
    }
    const [left, right] = this.tables
    if (left.raised !== right.raised) return left.raised ? right : left
    if (lit) return lit
    const direction = Math.sign(this.aim) || Math.sign(this.crew.controls.steering)
    return direction ? direction < 0 ? left : right : undefined
  }

  private get cue(): NonNullable<Objective['cue']> {
    if (this.raise > 0) return { text: 'BOTH IN  /  NOW ASK FOR $' + rounds[this.index + 1].bid * 2 + 'M' }
    const { lit, next, asking } = this
    const gone = this.leaving > 0 && this.tables.find(table => table.interest === 0)
    if (gone) return { text: gone.name + ' WALKED OUT', warning: true }
    if (!next) return { text: this.index ? this.answered ? 'GOOD ANSWER' : 'QUESTIONS COMING' : 'SWING LEFT OR RIGHT' }
    const wanted = next.wants === undefined ? '' : slides[next.wants].name
    if (this.index && next.wants !== this.slide) {
      if (next.interest < fading) return { text: next.name + ' IS LEAVING  /  SHOW ' + wanted, warning: true }
      // The first ask with questions spells out the button. After that the sign on the desk is enough.
      return { text: next.name + ' WANTS ' + wanted + (this.index === 1 ? '  /  CHANGE SLIDE' : '') }
    }
    const { steering, lookX } = this.crew.controls
    const moving = steering || lookX
    if (lit === next) return { text: next.name + '  /  ' + (moving ? 'STOP HERE' : 'HOLD STEADY') }
    const direction = next.x < this.aim ? 'LEFT' : 'RIGHT'
    const wide = Math.abs(this.aim) > tableX && this.aim * next.side > 0
    if (wide || !moving && Math.abs(next.x - this.aim) < 1.6) {
      return { text: (wide ? 'TOO FAR' : 'ALMOST') + '  /  NUDGE ' + direction, warning: true }
    }
    if (this.index && next.interest < fading) return { text: next.name + ' IS LEAVING  /  SWING ' + direction, warning: true }
    if (!this.index) return { text: (lit?.raised ? lit.name + ' BID  /  ' : '') + 'SWING ' + direction }
    if (this.index === 1 || asking.length === 1) return { text: wanted + ' IS UP  /  SWING ' + direction }
    return { text: 'BOTH ASKING  /  SWING ' + direction }
  }

  protected get work(): Omit<Objective, 'title'> {
    const { touch } = this.crew.controls
    const goal = this.raise > 0 ? 'They’re in. Ask for more.'
      : !this.index ? (touch ? 'Drag or use the stick.' : 'A/D, arrows or stick to aim.') + ' Stop on a table.'
        : (this.index === 1 ? 'Show each investor the slide they ask for.' : 'Don’t let a bar run out, or they walk.')
          + ' ' + this.answered + '/' + this.total + ' answered.'
    const part = this.raise > 0 ? 1 : this.index ? this.answered / this.total
      : this.tables.reduce((sum, table) => sum + (table.raised ? 1 : table.interest), 0) / 2
    return {
      goal: 'Ask ' + (this.index + 1) + '/3 · ' + this.target + '. ' + goal,
      cue: this.cue, actionOnly: true, progress: (this.index + part) / rounds.length,
      ...(this.index ? this.leaving > 0 || this.raise > 0 ? {} : { prompt: 'Next slide' } : { seconds: this.remaining }),
    }
  }

  protected interact(dt: number) {
    const { controls } = this.crew
    // Slow the beam on the table it needs, leaving time to react to the release cue.
    const grip = this.lit && this.lit === this.next ? 0.45 : 1
    this.aim = clamp(this.aim + (controls.steering * dt * 5.4 + controls.lookX * 4.5) * grip, -3.8, 3.8)
    if (this.raise > 0) {
      this.raise -= dt
      if (this.raise > 0) return
      this.startRound(this.index + 1)
      return this.updateScreen('')
    }
    if (this.leaving > 0) {
      this.leaving -= dt
      if (this.leaving > 0) return
      const gone = this.tables.find(table => table.interest === 0)!
      return this.fail(gone.name + ' walked out waiting for ' + slides[gone.wants!].name + '. Answer whoever has the shorter bar first.')
    }
    if (this.index) this.answer(dt)
    else this.bid(dt)
  }

  private bid(dt: number) {
    const { sound } = this.crew
    this.remaining -= dt
    if (this.remaining <= 0) {
      this.updateScreen('BIDDING CLOSED')
      return this.fail('Time’s up. Fill one bar, then swing to the other table.')
    }
    const { lit } = this
    for (const table of this.tables) {
      table.interest = clamp(table.interest + (table === lit ? dt / fill : -dt / this.round.patience), 0, 1)
      const raised = table.raised ? table.interest > 0 : table.interest === 1
      if (raised === table.raised) continue
      if (!raised) this.mistake()
      table.raised = raised
      this.updateScreen(table.name + (raised ? ' BID  /  $2M' : ' BID DROPPED'))
      sound.play(raised ? 'ding' : 'decline', 0.6)
    }
    if (this.tables.every(table => table.raised)) this.closeRound()
  }

  private answer(dt: number) {
    const { sound } = this.crew
    if (this.use) {
      this.slide = (this.slide + 1) % slides.length
      sound.play('turn', 0.6)
      this.updateScreen('')
    }
    this.wait -= dt
    // A second question for the same investor waits until the first is answered.
    if (this.wait <= 0 && this.queue.length && this.tables[this.queue[0][0]].wants === undefined) {
      const [index, slide] = this.queue.shift()!
      const table = this.tables[index]
      table.wants = slide
      table.raised = false
      table.held = 0
      this.wait = this.queue[0]?.[2] ?? 0
      sound.play('buzz', 0.6)
    }
    const { lit } = this
    for (const table of this.asking) {
      if (table === lit && table.wants === this.slide) {
        table.held += dt
        table.interest = Math.min(1, table.interest + dt / refill)
        if (table.held < hold) continue
        table.wants = undefined
        table.raised = true
        this.answered++
        sound.play('ding', 0.6, 1 + this.answered * 0.05)
        this.updateScreen('')
        continue
      }
      table.held = 0
      table.interest = Math.max(0, table.interest - dt / this.round.patience)
      if (table.interest > 0) continue
      this.leaving = exitBeat
      sound.play('decline', 0.8)
      return this.updateScreen(table.name + ' WALKED OUT')
    }
    if (this.queue.length || this.asking.length) return
    this.wave++
    if (this.wave < this.round.waves.length) {
      this.queue = [...this.round.waves[this.wave]]
      this.wait = waveBeat
      return
    }
    this.closeRound()
  }

  private closeRound() {
    if (this.index < rounds.length - 1) {
      this.raise = raiseBeat
      for (const table of this.tables) table.interest = 1
      return this.updateScreen(this.target + ' IN  /  ASK FOR $' + rounds[this.index + 1].bid * 2 + 'M')
    }
    this.clock = 0
    for (const table of this.tables) table.interest = 1
    this.succeed('$8M  /  TERM SHEET SIGNED',
      'Eight million for twenty percent. The term sheet is signed, and the roadmap is still yours. Tell the team before you tell the press.')
  }

  // Projects the current slide, with the signature drawn a stroke further for each answer in the last ask.
  protected override drawScreen(ctx: CanvasRenderingContext2D, status: string) {
    super.drawScreen(ctx, status)
    const presenting = this.index && !status
    if (presenting) {
      const { name, color } = slides[this.slide]
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 768, 384)
      ctx.fillStyle = '#101e30'
      ctx.font = '900 180px sans-serif'
      ctx.fillText(name, 34, 220, 700)
      ctx.font = 'bold 34px monospace'
      ctx.fillText(this.target + ' ASK  /  ' + this.answered + ' OF ' + this.total + ' ANSWERED', 38, 62, 692)
    }
    if (this.index !== 2 || !this.answered) return
    ctx.fillStyle = presenting ? '#101e30' : '#61ffbe'
    const strokes = 480 * this.answered / this.total
    for (let i = 0; i <= strokes; i++) {
      const t = i / 480
      const x = 60 + t * 600 + Math.sin(t * 44) * 19
      const y = 335 - Math.sin(t * 44 + 1.3) * 18 * (1 - t * 0.6)
      ctx.fillRect(x - 3, y - 3, 6, 6)
    }
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (this.status === 'ready') return
    const on = this.phase === 'work' && this.status === 'running'
    this.stage?.update(dt, this.aim, this.tables, this.round.bid, this.beam, on, this.lit, this.phase === 'outro' ? this.clock : undefined)
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.phase === 'walk' || this.status !== 'running') return false
    const origin = this.station.position
    const push = this.phase === 'outro' ? smoothstep(0.4, 3, this.clock) : 0
    if (this.phase === 'brief' && this.clock < 3.8) {
      const eye = offset(origin, yaw, -2.3 + 0.3 * smoothstep(0, 4, this.clock), 0.25)
      return frameShot(cam, eye, origin.y + 1.58, this.job, origin.y + 1.42, Math.max(30, 34 / cam.aspect))
    }
    const eye = offset(origin, yaw, -2.96 + 1.88 * push)
    const focus = offset(origin, yaw, 2.8 + push * 1.7)
    const fov = Math.max(42, 2 * Math.atan((0.53 + push * 0.18) / cam.aspect) * 180 / Math.PI)
    return frameShot(cam, eye, origin.y + 3.28 - 1.23 * push, focus, origin.y + 1.17, fov)
  }
}
