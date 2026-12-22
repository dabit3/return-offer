import type { PerspectiveCamera } from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { FounderStation } from './founder-station'
import { clamp, offset, smoothstep } from './math'
import { spoken } from './voice'

const lockSeconds = .95

function caller(id: 'dispatch' | 'shift' | 'billing', label: string, fixed: string,
  band: number, seconds: number, work: number) {
  return { id, label, fixed, band, seconds, work, progress: 0, hold: 0 }
}

export class Switchboard {
  readonly calls = [
    caller('dispatch', 'Duplicate dispatch', 'Duplicate stopped', .18, 8, 3.2),
    caller('shift', 'Unstaffed shift', 'Shift covered', .50, 9, 3.6),
    caller('billing', 'Send invoice', 'Invoice sent', .82, 6.5, 1.05),
  ]
  readonly tolerance = .12
  readonly bonus = 3
  readonly courtesy = 4
  phase: 'ready' | 'live' | 'offer' | 'risk' = 'ready'
  signal = 0
  holdUsed = false
  private lockTime = 0
  first?: 'dispatch' | 'shift'

  get connected() {
    return this.calls.find(call => call.seconds > 0 && call.progress < 1 &&
      Math.abs(this.signal - call.band) <= this.tolerance)
  }

  get pending() {
    return this.calls[this.first === 'dispatch' ? 1 : 0]
  }

  get lock() { return this.lockTime / lockSeconds }

  // Copy the board at the offer, with the waiting crew’s patience restored.
  snapshot() {
    const { phase, signal, holdUsed, first } = this
    const board = Object.assign(new Switchboard(), { phase, signal, holdUsed, first })
    for (const call of board.calls) {
      if (call !== board.pending) Object.assign(call, this.calls.find(({ id }) => id === call.id))
    }
    board.pending.progress = this.pending.progress
    return board
  }

  tune(dt: number, raise: boolean, hold: boolean) {
    if (this.phase === 'ready') {
      if (!raise) return
      this.phase = 'live'
    }
    const held = hold && !this.holdUsed && this.connected
    if (held) {
      held.hold = this.courtesy
      this.holdUsed = true
    }
    this.signal = clamp(this.signal + (raise ? 1 : -1) * dt * .37, 0, 1)
    const active = this.connected
    const committing = this.phase === 'offer' && active === this.pending
    if (this.phase === 'offer') {
      this.lockTime = committing || !this.signal ? Math.min(lockSeconds, this.lockTime + dt) : 0
      if (!this.signal && this.lock === 1) return 'bridge'
    }
    let dropped = false
    for (const call of this.calls) {
      if (call.seconds <= 0 || call.progress === 1) continue
      if (call === active && !committing) {
        const available = Math.min(dt, call.seconds + call.hold)
        call.progress = Math.min(1, call.progress + available / call.work)
      }
      call.seconds = Math.max(0, call.seconds - Math.max(0, dt - call.hold))
      call.hold = Math.max(0, call.hold - dt)
      if (!call.seconds && call.progress < 1) dropped = true
    }

    if (this.phase === 'offer') {
      if (!this.pending.seconds) return 'bridge'
      if (committing && this.lock === 1) {
        this.phase = 'risk'
        this.pending.progress = Math.min(1, this.pending.progress + this.lockTime / this.pending.work)
        return this.pending.progress === 1 ? 'quarter' : 'risk'
      }
    }
    if (active?.progress === 1 && active.id !== 'billing') {
      if (this.first) return 'quarter'
      this.first = active.id
      if (!this.pending.seconds) return 'bridge'
      this.phase = 'offer'
      return 'offer'
    }
    if (!this.calls.some(call => call.id !== 'billing' && call.seconds && call.progress < 1)) return 'lost'
    if (active?.progress === 1) {
      for (const call of this.calls) {
        if (call.seconds && call.progress < 1) call.seconds += this.bonus
      }
      return 'invoice'
    }
    if (dropped) return 'dropped'
    if (held) return 'held'
  }
}

export class Renewal extends FounderStation {
  private board = new Switchboard()
  protected get intro() { return 'Three callers, one line. Keep the signal on either crew to earn a month. Billing buys you time.' }
  override get result() {
    if (!this.venture.renewal) return super.result
    return this.venture.renewal.days === 90 ? 'Quarterly renewal agreed' : '30-day bridge agreed'
  }
  protected override get approach() { return offset(this.consolePoint, this.job.yaw!, -1.5, -.1) }
  protected override get stationPose() { return 'phone' }

  override get objective() {
    const task = super.objective
    if (this.status !== 'failed' || !task) return task
    if (this.board.first) return {
      ...task, goal: 'The second crew hung up.', detail: 'The red bar filled. No 30-day fallback.',
    }
    const detail = this.board.holdUsed ? 'Next try, stay on one crew until it’s fixed.' : 'Use the courtesy hold to buy time.'
    return { ...task, goal: 'Both crews hung up.', detail }
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'renewal', name: 'The Renewal', area: 'McCovey Cove', type: 'story',
      x: 5403, z: -1980.5, yaw: 1.6, payout: 0, result: 'Pilot renewal negotiated',
      brief: 'Tune the support line. Save one crew or risk the deal for both.',
    }, 'toni', 'incident', '#92d7ff', 'SUPPORT LINE')
  }

  protected reset() { this.board = new Switchboard() }
  protected open() {
    this.updateScreen('3 CALLERS  /  1 LINE')
    this.crew.sound.play('pager')
  }

  override camera(cam: PerspectiveCamera) {
    if (this.phase === 'walk') return false
    const screen = this.consolePoint, yaw = this.job.yaw!
    const ground = this.crew.runner.position.y
    const working = this.phase === 'work' && this.status === 'running'
    const portrait = cam.aspect < 1
    const shift = working && !portrait ? 1.31 : .4
    const eye = offset(screen, yaw, -4.24 + .24 * smoothstep(0, 6, this.elapsed), 3.18)
    const focus = offset(screen, yaw, 0, shift)
    return frameShot(cam, eye, ground + 2.22, focus, ground + (portrait && working ? .25 : 1.34),
      portrait ? 80 : clamp(69 / cam.aspect, 34, 60))
  }

  protected override drawScreen(ctx: CanvasRenderingContext2D, status: string) {
    const [dispatch, shift] = this.board.calls
    const ink = '#101c28', alert = '#ff8569', ok = '#83f5c0'
    ctx.fillStyle = ink
    ctx.fillRect(0, 0, 768, 384)
    ctx.textAlign = 'center'
    ctx.font = 'bold 43px monospace'
    ctx.fillStyle = '#f8faf6'
    ctx.fillText(status, 384, 68, 706)
    const truck = dispatch.progress === 1 ? ok : alert
    for (const x of dispatch.progress === 1 ? [206] : [126, 286]) {
      ctx.fillStyle = truck
      ctx.fillRect(x - 65, 143, 130, 79)
      ctx.fillRect(x - 59, 128, 118, 10)
      ctx.fillRect(x - 49, 224, 26, 18)
      ctx.fillRect(x + 23, 224, 26, 18)
      ctx.fillStyle = ink
      ctx.fillText('#17', x, 197)
    }
    ctx.fillStyle = truck
    ctx.fillText(dispatch.progress === 1 ? 'ONE JOB' : 'DUPLICATE', 206, 320)
    ctx.fillStyle = shift.progress === 1 ? ok : alert
    ctx.beginPath()
    ctx.arc(574, 151, 38, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.roundRect(500, 197, 148, 56, [45, 45, 6, 6])
    ctx.fill()
    ctx.fillText(shift.progress === 1 ? 'STAFFED' : 'NO OWNER', 574, 320)
    if (shift.progress < 1) {
      ctx.fillStyle = ink
      ctx.fillText('?', 574, 168)
    }
  }

  protected get work(): Omit<Objective, 'title'> {
    const board = this.board
    if (board.phase === 'offer') return {
      goal: 'One crew saved. Drop to zero for 30 days.',
      detail: 'Stay on the other crew to fill the red bar.',
      prompt: 'Raise signal', switchboard: board, actionOnly: true,
    }
    const risk = board.phase === 'risk'
    return {
      goal: risk ? 'Save the other crew or lose the deal.' : 'Keep the signal on either crew.',
      detail: risk ? 'The 30-day offer is gone.' : 'Fill one crew’s bar to unlock 30 days.',
      prompt: 'Raise signal', switchboard: board, actionOnly: true,
    }
  }

  // The saved crew stays saved. Risking the other one again starts at the offer.
  private saveOffer() {
    const saved = this.board.snapshot()
    this.saveStage('Retry second crew', () => {
      this.board = saved.snapshot()
      this.updateScreen('ZERO  /  BANK 30 DAYS')
    })
  }

  private sign(days: 30 | 90) {
    this.venture.renewal = { days, first: this.board.first! }
    this.succeed(days === 90 ? 'RENEWED  /  ONE QUARTER' : '30-DAY BRIDGE AGREED',
      'They signed. Now a much bigger check is on the table, if we build exactly what one buyer wants.')
  }

  protected interact(dt: number) {
    const { controls, sound } = this.crew
    const event = this.board.tune(dt, controls.down('KeyE', 'Enter'), controls.pressed('Space'))
    switch (event) {
      case 'offer':
        this.saveOffer()
        this.updateScreen('ZERO  /  BANK 30 DAYS')
        sound.play('ding')
        break
      case 'risk':
        this.updateScreen('90 DAYS OR NOTHING')
        sound.play('pager')
        break
      case 'bridge': return this.sign(30)
      case 'quarter': return this.sign(90)
      case 'invoice':
        this.updateScreen('INVOICE SENT  /  +' + this.board.bonus + 's')
        sound.play('ding')
        break
      case 'held': sound.play('click'); break
      case 'dropped':
        this.mistake()
        sound.play('decline')
        break
      case 'lost':
        this.updateScreen('AVG HANDLE TIME  /  DOWN')
        this.fail('Customer lost. Average handle time improved.')
        sound.say(spoken('Pilot support line', 'We’re done waiting. Cancel the renewal.'),
          spoken('Toni', 'Good news. Our average handle time just went down.'))
    }
  }
}
