import type * as T from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { FounderStation } from './founder-station'
import { clamp, offset, smoothstep } from './math'
import { seriesAStage, tableX, type Bid } from './series-a-stage'

// Each round adds one demand: swing, follow a moving frame, then keep both bids alive.
// The banner coaches every move in the first. Later it names the problem and leaves the move to the player.
const rounds = [
  { bid: 2, seconds: 25, fill: 1.4, drain: 12, reach: 0.8, drift: 0, sign: 0 },
  { bid: 3, seconds: 22, fill: 2.6, drain: 7, reach: 0.6, drift: 0.7, sign: 0 },
  { bid: 4, seconds: 26, fill: 1.5, drain: 6, reach: 0.8, drift: 0.45, sign: 8 },
]
const raiseBeat = 1.5
const fading = 0.45
// Seconds of signing at which the table without the beam picks up a phone, once both bids are healthy.
const calls = [1.5, 4, 6.2]
const phoneDrain = 3.6
const winBack = 0.5
// Longer than a slow reaction plus a full swing.
const lost = 1.8
const yaw = -1.36

type Table = Bid & { name: 'LEFT' | 'RIGHT', side: number, attention: number }

export class SeriesARoom extends FounderStation {
  protected override readonly usePrompt = 'Start projector'
  private stage?: ReturnType<typeof seriesAStage>
  private aim = 0
  private index = 0
  private remaining = rounds[0].seconds
  private signed = 0
  private raise = 0
  private moved = 0
  private answered = 0
  private away = 0
  private coach = true
  private readonly tables: Table[] = [
    { name: 'LEFT', side: -1, x: -tableX, interest: 0, raised: false, phone: false, attention: 0 },
    { name: 'RIGHT', side: 1, x: tableX, interest: 0, raised: false, phone: false, attention: 0 },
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
    this.stage.update(0, this.aim, this.tables, this.round, false)
  }

  private get round() { return rounds[this.index] }
  private get target() { return '$' + this.round.bid * 2 + 'M' }

  private startRound(index: number) {
    this.index = index
    this.remaining = this.round.seconds
    this.signed = this.raise = this.moved = this.answered = this.away = 0
    this.coach = !index
    for (const table of this.tables) {
      table.x = table.side * tableX
      table.interest = 0
      table.raised = table.phone = false
    }
  }

  protected open() { this.updateScreen('ASK 1/3  /  ' + this.target) }

  override retryCheckpoint() {
    if (this.status !== 'failed') return false
    this.status = 'running'
    this.failure = ''
    this.aim = 0
    this.startRound(this.index)
    this.coach = true
    this.updateScreen('ASK ' + (this.index + 1) + '/3  /  ' + this.target)
    this.crew.sound.play('click')
    return true
  }

  override get objective() {
    const objective = super.objective
    return objective && this.status === 'failed'
      ? { ...objective, prompt: 'Retry the ' + this.target + ' ask' } : objective
  }

  private get lit() {
    return this.tables.find(table => Math.abs(this.aim - table.x) <= this.round.reach)
  }

  // The table that needs the beam next, so the cue always names one move.
  private get next() {
    const [left, right] = this.tables
    const caller = this.tables.find(table => table.phone)
    if (caller) return caller
    if (left.raised !== right.raised) {
      const up = left.raised ? left : right
      // Only the final ask drains fast enough for a lone bid to need saving.
      return this.round.sign && up.interest < 0.3 ? up : left.raised ? right : left
    }
    if (!left.raised) {
      if (this.lit) return this.lit
      const { steering } = this.crew.controls
      const direction = Math.sign(this.aim) || Math.sign(steering)
      return direction ? direction < 0 ? left : right : undefined
    }
    const lit = this.lit
    if (!lit) return left.interest < right.interest ? left : right
    const other = lit === left ? right : left
    return other.interest < fading || lit.interest === 1 ? other : lit
  }

  private get steady() {
    const { next } = this
    return !!next && this.tables.every(table => table.raised) && !next.phone && next.interest >= fading
  }

  private get cue(): NonNullable<Objective['cue']> {
    if (this.raise > 0) return { text: 'BOTH IN  /  NOW ASK FOR $' + rounds[this.index + 1].bid * 2 + 'M' }
    const { steering, lookX } = this.crew.controls
    const moving = steering || lookX
    const { lit, next } = this
    if (!next) return { text: 'SWING LEFT OR RIGHT' }
    const arriving = lit === next && moving * (next.x - this.aim) > 0
    if (this.steady && !arriving && !this.coach) return { text: 'SIGNING  /  KEEP BOTH UP' }
    if (lit === next) {
      const text = moving ? 'STOP HERE' : next.phone ? 'WINNING THEM BACK' : this.round.drift ? 'STAY IN THE FRAME' : 'HOLD STEADY'
      return { text: next.name + '  /  ' + text, warning: false }
    }
    const direction = next.x < this.aim ? 'LEFT' : 'RIGHT'
    const wide = Math.abs(this.aim) > Math.abs(next.x) && this.aim * next.side > 0
    if (wide || !moving && Math.abs(next.x - this.aim) < 1.6) {
      return { text: (wide ? 'TOO FAR' : 'ALMOST') + '  /  NUDGE ' + direction, warning: true }
    }
    if (this.tables.some(table => table.raised) && !this.coach && this.away < lost) {
      if (next.phone) return { text: next.name + ' IS ON THE PHONE', warning: true }
      if (next.raised) return { text: next.name + ' IS FADING', warning: true }
      return { text: (next.side < 0 ? 'RIGHT' : 'LEFT') + ' BID  /  NOW THE ' + next.name }
    }
    const trouble = next.phone ? ' ON PHONE' : next.raised && next.interest < fading ? ' FADING' : ''
    if (trouble) return { text: next.name + trouble + '  /  SWING ' + direction, warning: true }
    return { text: (lit?.raised ? lit.name + ' BID  /  ' : '') + 'SWING ' + direction, warning: false }
  }

  protected get work(): Omit<Objective, 'title'> {
    const { touch } = this.crew.controls
    const { sign, fill } = this.round
    const aim = touch ? 'Drag or use the stick.' : 'A/D, arrows or stick to aim.'
    const goal = this.raise > 0 ? 'The ask goes up. You get a fresh clock.'
      : this.tables.some(table => table.phone) ? 'A call paused the signing. Aim at whoever’s on the phone.'
        : sign ? 'Keep both paddles up. ' + Math.ceil(sign - this.signed) + 's left to sign.'
          : this.round.drift ? 'The frames move. Follow them.' : aim + ' Stop on a table.'
    const filled = this.tables.reduce((sum, table) => sum + (table.raised ? 1 : table.interest), 0) / 2
    const part = this.raise > 0 ? 1 : sign ? (filled * fill * 2 + this.signed) / (fill * 2 + sign) : filled
    return {
      goal: 'Ask ' + (this.index + 1) + '/3 · ' + this.target + '. ' + goal,
      cue: this.cue, seconds: this.remaining, actionOnly: true,
      progress: (this.index + part) / rounds.length,
    }
  }

  protected interact(dt: number) {
    const { controls, sound } = this.crew
    // Slow the beam on the table it needs, leaving time to react to the release cue.
    const grip = this.lit && this.lit === this.next ? 0.45 : 1
    this.aim = clamp(this.aim + (controls.steering * dt * 5.4 + controls.lookX * 4.5) * grip, -3.8, 3.8)
    if (this.raise > 0) {
      this.raise -= dt
      if (this.raise > 0) return
      this.startRound(this.index + 1)
      return this.updateScreen('ASK ' + (this.index + 1) + '/3  /  ' + this.target)
    }

    this.remaining -= dt
    if (this.remaining <= 0) {
      this.updateScreen('BIDDING CLOSED')
      return this.fail(this.round.sign
        ? 'Time’s up. Swing to a red bar before it runs out, and win back anyone on a phone.'
        : this.round.drift ? 'Time’s up. Keep the beam inside the moving frame.'
          : 'Time’s up. Fill one bar, then swing to the other table.')
    }

    const { bid, fill, drain, drift, sign } = this.round
    this.moved += dt
    for (const table of this.tables) table.x = table.side * tableX + Math.sin(this.moved * 1.6) * drift
    const { lit, next } = this
    this.away = !next || lit === next || this.steady ? 0 : this.away + dt
    for (const table of this.tables) {
      if (table.phone && table === lit) {
        table.attention += dt
        table.phone = table.attention < winBack
      }
      table.interest = clamp(table.interest + (table === lit ? dt / fill : -dt / (table.phone ? phoneDrain : drain)), 0, 1)
      const raised = table.raised ? table.interest > 0 : table.interest === 1
      if (raised === table.raised) continue
      if (!raised) {
        this.mistake()
        table.phone = false
        this.coach = true
      }
      table.raised = raised
      this.updateScreen(table.name + (raised ? ' BID  /  $' + bid + 'M' : ' BID DROPPED'))
      sound.play(raised ? 'ding' : 'decline', 0.6, 1 + this.index * 0.12)
    }
    if (!this.tables.every(table => table.raised)) return
    if (sign) {
      // Nobody signs while an investor is on the phone.
      if (!this.tables.some(table => table.phone)) this.signed = Math.min(sign, this.signed + dt)
      const caller = this.tables.find(table => table !== lit && table.interest >= 0.7)
      if (this.signed >= calls[this.answered] && caller && lit && lit.interest >= 0.5) {
        this.answered++
        caller.phone = true
        caller.attention = 0
        sound.play('buzz', 0.7)
      }
      const busy = this.tables.find(table => table.phone)
      this.updateScreen(busy ? busy.name + '  /  ON THE PHONE' : 'SIGNING  /  $8M')
      if (this.signed < sign) return
      this.clock = 0
      for (const table of this.tables) {
        table.interest = 1
        table.phone = false
      }
      return this.succeed('$8M  /  TERM SHEET SIGNED',
        'Eight million for twenty percent. The term sheet is signed, and the roadmap is still yours. Tell the team before you tell the press.')
    }
    this.raise = raiseBeat
    this.updateScreen(this.target + ' IN  /  ASK FOR $' + rounds[this.index + 1].bid * 2 + 'M')
  }

  protected override drawScreen(ctx: CanvasRenderingContext2D, status: string) {
    super.drawScreen(ctx, status)
    if (!this.signed) return
    ctx.fillStyle = '#34515e'
    ctx.fillRect(43, 356, 682, 3)
    ctx.fillStyle = '#61ffbe'
    const strokes = 480 * this.signed / rounds[2].sign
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
    this.stage?.update(dt, this.aim, this.tables, this.round, on, this.lit, this.phase === 'outro' ? this.clock : undefined)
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
