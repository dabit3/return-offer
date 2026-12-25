import type * as T from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { FounderStation } from './founder-station'
import type { Progress } from './career'
import { clamp, offset, smoothstep } from './math'
import { seriesAStage, tableX } from './series-a-stage'

const limit = 30
const aimTolerance = 0.8
const yaw = -1.36

export class SeriesARoom extends FounderStation {
  protected override readonly usePrompt = 'Start projector'
  private stage?: ReturnType<typeof seriesAStage>
  private aim = 0
  private remaining = limit
  private readonly tables = [
    { name: 'LEFT', x: -tableX, interest: 0, raised: false },
    { name: 'RIGHT', x: tableX, interest: 0, raised: false },
  ]

  protected get intro() {
    return 'Both investors are in there, and they’re already bored. Hold the projector on a table until its paddle goes up. We need both up at once, before somebody brings up Tahoe.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'seriesaroom', name: 'Series A Room', area: 'Union Square', type: 'story',
      x: 3759, z: -3091, yaw, payout: 0, title: 'Series A founder',
      result: 'Series A term sheet signed',
      brief: 'Aim the projector. Get both paddles up at once.',
    }, 'casey', 'equity', '#ffd798', 'SERIES A ROOM')
  }

  protected override begin(progress: Progress) {
    super.begin(progress)
    for (const table of this.tables) this.block(offset(this.station.position, yaw, 4.65, table.x), 0.74, 1.19, yaw + Math.PI / 2)
    this.block(offset(this.station.position, yaw, 5.4), 0.23, 1.1, yaw + Math.PI / 2)
  }

  protected reset() {
    this.aim = 0
    this.remaining = limit
    this.stage ??= seriesAStage(this.station, this.panel, this.set, this.crew.city, yaw,
      this.character('mei'), this.character('isaac'))
    // Keep the plaza footpath clear of both beams without blocking the player's approach.
    this.closedDriveway = { ...offset(this.station.position, yaw, 2), yaw, radius: tableX + 1.2, halfLength: 3.5 }
    for (const table of this.tables) {
      table.interest = 0
      table.raised = false
    }
    this.stage.update(0, this.aim, this.tables, false)
  }

  protected open() { this.updateScreen('TWO BIDS  /  $8M TARGET') }

  private get target() {
    return this.tables.find(table => Math.abs(this.aim - table.x) <= aimTolerance)
  }

  protected get work(): Omit<Objective, 'title'> {
    const { controls } = this.crew
    const target = this.target
    const wide = Math.abs(this.aim) > tableX + aimTolerance
    const other = this.aim < 0 ? 'RIGHT' : 'LEFT'
    let text = 'BOTH PADDLES UP AT ONCE'
    if (wide) text = 'TOO FAR  /  NUDGE ' + other
    if (target?.raised) text = target.name + ' BID  /  SWING ' + other
    else if (target) text = target.name + (controls.steering || controls.lookX ? '  /  RELEASE NOW' : '  /  HOLD STEADY')
    const aim = controls.touch ? 'Drag or use the stick.' : 'A/D or stick to aim.'
    return {
      goal: this.tables.some(table => table.raised) ? 'Bids fade. Swing back to refill them.' : aim + ' Release on a table.',
      cue: { text, warning: wide }, seconds: this.remaining, actionOnly: true,
      progress: (this.tables[0].interest + this.tables[1].interest) / 2,
    }
  }

  protected interact(dt: number) {
    this.remaining -= dt
    if (this.remaining <= 0) {
      this.updateScreen('BIDDING CLOSED')
      return this.fail('Time’s up. When the second paddle rises, swing back to refill the first.')
    }

    const { controls, sound } = this.crew
    this.aim = clamp(this.aim + controls.steering * dt * 5.4 + controls.lookX * 4.5, -3.8, 3.8)
    const target = this.target
    for (const table of this.tables) {
      table.interest = clamp(table.interest + (table === target ? dt / 3 : -dt * 0.09), 0, 1)
      // A full table keeps its paddle up briefly while the beam swings away.
      const raised = table.raised ? table.interest >= 0.78 : table.interest === 1
      if (raised === table.raised) continue
      if (!raised) this.mistake()
      table.raised = raised
      if (!this.tables.every(bid => bid.raised)) {
        this.updateScreen(table.name + (raised ? ' BID  /  $4M' : ' BID DROPPED'))
        sound.play(raised ? 'ding' : 'decline', 0.6)
      }
    }
    if (this.tables.every(table => table.raised)) {
      this.clock = 0
      this.succeed('$8M  /  TERM SHEET SIGNED',
        'We got eight million dollars for twenty percent of the company. They didn’t ask one question about the product. They did ask where you got your shoes.')
    }
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (this.status === 'ready') return
    const on = this.phase === 'work' && this.status === 'running'
    this.stage?.update(dt, this.aim, this.tables, on, this.target)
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
