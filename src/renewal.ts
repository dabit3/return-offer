import type { PerspectiveCamera } from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import type { Progress } from './career'
import { FounderStation } from './founder-station'
import { clamp, offset, type Point } from './math'
import { floorRing, phoneKiosk } from './phone-kiosk'
import { spoken } from './voice'

function caller(id: 'dispatch' | 'billing' | 'shift', label: string, seconds: number, work: number) {
  return { id, label, seconds, work, progress: 0 }
}

// Miles can only answer one phone at a time. Every open line keeps counting down.
export class SupportLine {
  readonly calls = [
    caller('dispatch', 'DISPATCH', 8, 3.2),
    caller('billing', 'INVOICE', 6.5, 1.05),
    caller('shift', 'SHIFT', 9, 3.6),
  ]
  readonly bonus = 4
  phase: 'ready' | 'live' | 'offer' | 'risk' = 'ready'
  first?: 'dispatch' | 'shift'
  paused = false
  // Reading time for a player who reaches the phones already running.
  countdown = 0
  connected?: SupportLine['calls'][number]

  get pending() {
    return this.first && this.calls.find(call => call.id !== 'billing' && call.id !== this.first)
  }

  // Copy the board at the offer, with the waiting crew’s patience restored.
  snapshot() {
    const board = new SupportLine()
    board.first = this.first
    board.phase = 'offer'
    board.paused = true
    for (const call of board.calls) {
      const { seconds, progress } = this.calls.find(({ id }) => id === call.id)!
      call.progress = progress
      if (call !== board.pending) call.seconds = seconds
    }
    return board
  }

  risk() {
    this.phase = 'risk'
    this.paused = false
  }

  step(dt: number, at: string | undefined, moving: boolean) {
    if (this.phase === 'ready') {
      if (this.countdown > 0) {
        this.countdown -= dt
        return
      }
      const waiting = !this.calls.some(call => call.id === at)
      if (!moving && waiting) return
      this.phase = 'live'
    }
    // Leave time to read the offer. The clock restarts when Miles leaves the first phone.
    if (at !== this.first) this.paused = false
    const { pending } = this
    this.connected = this.calls.find(call => call.id === at && call.seconds > 0 && call.progress < 1 &&
      !(this.phase === 'offer' && call === pending))
    if (this.paused) return
    const active = this.connected
    let dropped = false
    for (const call of this.calls) {
      if (call.seconds <= 0 || call.progress === 1) continue
      if (call === active) call.progress = Math.min(1, call.progress + Math.min(dt, call.seconds) / call.work)
      call.seconds = Math.max(0, call.seconds - dt)
      // The invoice is optional, so missing it is not an error.
      if (!call.seconds && call.progress < 1 && call.id !== 'billing') dropped = true
    }
    if (this.phase === 'offer' && !pending!.seconds) return 'bridge'
    if (active?.progress === 1) {
      this.connected = undefined
      if (active.id === 'billing') {
        for (const call of this.calls) {
          if (call.seconds && call.progress < 1) call.seconds += this.bonus
        }
        return 'invoice'
      }
      if (this.first) return 'quarter'
      this.first = active.id
      if (!this.pending!.seconds) return 'bridge'
      this.phase = 'offer'
      this.paused = true
      return 'offer'
    }
    if (!this.calls.some(call => call.id !== 'billing' && call.seconds && call.progress < 1)) return 'lost'
    if (dropped) return 'dropped'
  }
}

const yaw = -.461
const job = { x: 5402.78, z: -1985.24 }
const desk = offset(job, yaw, 0, -1.3)
// The desk and phones share one straight lane, 1.5 m in front of them.
const lane = -1.5
// Half the gap between the closest phones, so only side to side aim matters.
const reach = 1.2
const kiosks = ([['dispatch', -5], ['billing', -2.5], ['shift', 5]] as const).map(([id, right]) => ({
  id, right, point: offset(desk, yaw, 0, right), pad: offset(desk, yaw, lane, right),
}))
const view = {
  fixedYaw: yaw,
  constrain(x: number, z: number) {
    const { forward, right } = local({ x, z })
    return offset(desk, yaw, clamp(forward, -3.4, lane + .3), clamp(right, -5.6, 5.6))
  },
}

function local(p: Point) {
  const dx = p.x - desk.x, dz = p.z - desk.z
  return { forward: dx * Math.sin(yaw) - dz * Math.cos(yaw), right: dx * Math.cos(yaw) + dz * Math.sin(yaw) }
}

export class Renewal extends FounderStation {
  private board = new SupportLine()
  private phones?: ReturnType<Renewal['buildPhones']>
  protected get intro() { return 'Both crews want to cancel. We promised them a whole support team, so do different voices. Stay on one crew’s phone until they calm down, and they’ll renew for a month. The invoice phone buys you time.' }
  override get result() {
    if (!this.venture.renewal) return super.result
    return this.venture.renewal.days === 90 ? 'Quarterly renewal agreed' : '30-day bridge agreed'
  }
  protected override readonly retryPrompt = 'Retry at the phones'
  protected override get approach() { return offset(this.consolePoint, yaw, lane) }

  override get objective() {
    const task = super.objective
    if (this.status !== 'failed' || !task) return task
    if (this.board.first) return {
      ...task, goal: 'The second crew hung up.', detail: 'You turned down 30 days to try for 90.',
    }
    return { ...task, goal: 'Both crews hung up.', detail: 'Stay in one crew’s ring until its bar fills.' }
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'renewal', name: 'The Renewal', area: 'McCovey Cove', type: 'story',
      ...job, yaw, payout: 0, result: 'Pilot renewal negotiated',
      brief: 'Run the support phones. Save one crew or risk the deal for both.',
    }, 'toni', 'incident', '#92d7ff', 'SUPPORT LINE')
  }

  private buildPhones() {
    const { city } = this.crew
    const booths = kiosks.map(({ id, point, pad }) => {
      const booth = phoneKiosk(id.toUpperCase())
      booth.root.position.set(point.x, city.ground(point), point.z)
      booth.root.rotation.y = -yaw
      booth.target.position.set(0, city.ground(pad) - city.ground(point) + .08, -lane)
      this.set.add(booth.root)
      return booth
    })
    const bank = floorRing('#65f3bb')
    bank.position.set(this.approach.x, city.ground(this.approach) + .08, this.approach.z)
    this.set.add(bank)
    return { booths, bank }
  }

  protected reset() {
    this.phones ??= this.buildPhones()
    this.board = new SupportLine()
  }

  protected override begin(progress: Progress) {
    super.begin(progress)
    for (const { point } of kiosks) this.block(point, .36, .6, yaw + Math.PI / 2)
  }

  protected override resume(progress: Progress) {
    super.resume(progress)
    // Beside a phone the calls would start by themselves. At the desk they wait for Miles to move.
    this.crew.runner.travel(this.approach, yaw)
    this.board.countdown = 3
  }

  private saveOffer() {
    const saved = this.board.snapshot()
    this.saveStage('Retry second crew', () => {
      this.board = saved.snapshot()
      this.crew.runner.travel(kiosks.find(({ id }) => id === saved.first)!.pad, yaw)
      this.updateScreen('BANK 30  /  RISK 90')
    })
  }

  protected open() {
    this.updateScreen('3 PHONES  /  1 INTERN')
    this.crew.sound.play('pager')
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (!this.set.visible || !this.phones) return
    const { board } = this
    const running = this.status === 'running' && this.phase !== 'outro'
    for (const [i, { id }] of kiosks.entries()) {
      const call = board.calls.find(call => call.id === id)!
      const open = running && call.seconds > 0 && call.progress < 1
      this.phones.booths[i].animate(this.elapsed, !open ? 'closed' : board.connected === call ? 'connected' :
        call === board.pending ? 'risk' : 'ringing')
    }
    this.phones.bank.visible = running && board.phase === 'offer'
  }

  override camera(cam: PerspectiveCamera) {
    if (this.phase === 'walk') return false
    const ground = this.crew.city.ground(desk)
    const fov = Math.min(56, 2 * Math.atan(.62 / cam.aspect) * 180 / Math.PI)
    // Show the whole row when it fits. On a tall phone, follow Miles along it.
    const visible = Math.tan(fov * Math.PI / 360) * cam.aspect * 10.8
    const slack = Math.max(0, 6.6 - visible)
    const pan = clamp(local(this.crew.runner.position).right, -slack, slack)
    return frameShot(cam, offset(desk, yaw, -11.6, pan), ground + 4.7, offset(desk, yaw, -.6, pan), ground + 1.35, fov)
  }

  protected override drawScreen(ctx: CanvasRenderingContext2D, status: string) {
    const [dispatch, , shift] = this.board.calls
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

  private get at() {
    const { position } = this.crew.runner
    const { right } = local(position)
    if (Math.abs(right) <= reach) return 'desk'
    return kiosks.find(kiosk => Math.abs(right - kiosk.right) <= reach)?.id
  }

  private get tags() {
    const { board } = this
    const offer = board.phase === 'offer'
    const tags: NonNullable<Objective['phones']> = board.calls.map(call => {
      const { point } = kiosks.find(({ id }) => id === call.id)!
      const done = call.progress === 1, out = !done && !call.seconds
      const risky = offer && call === board.pending
      return {
        point, label: risky ? 'RISK 90 DAYS' : call.id === 'billing' ? 'INVOICE +' + board.bonus + 's' : call.label,
        status: done ? 'FIXED' : out ? 'HUNG UP' : call.seconds.toFixed(1) + 's',
        progress: call.progress, active: call === board.connected,
        tone: done ? 'good' : out ? 'off' : risky || call.seconds < 4 ? 'bad' : 'open',
      }
    })
    if (offer) tags.splice(2, 0, {
      point: desk, label: 'BANK 30 DAYS', status: 'TONI', progress: 0, active: this.at === 'desk', tone: 'good',
    })
    return tags
  }

  protected get work(): Omit<Objective, 'title'> {
    const { board, at } = this
    const { controls } = this.crew
    const base = { actionOnly: true, fixedView: true, phones: this.tags }
    const footer = controls.touch && controls.compactTouchLayout
    if (board.phase === 'ready') {
      const input = controls.gamepad ? 'LEFT STICK' : 'A / D OR ← / →'
      return {
        ...base, goal: 'Run to a crew’s phone and stay in its ring.',
        detail: 'Fill Dispatch or Shift to earn 30 days. ' +
          (board.countdown > 0 ? 'The clock starts in ' + Math.ceil(board.countdown) + '.' : 'The clock starts when you move.'),
        cue: { text: controls.touch ? 'HOLD LEFT SIDE · SLIDE TO RUN' : input + ' TO RUN', footer, stickHint: controls.touch },
      }
    }
    if (board.phase === 'offer') {
      const { id, label, work, seconds, progress } = board.pending!
      const need = work * (1 - progress)
      const late = seconds < need
      const choosing = at === 'desk' || at === id
      return {
        ...base, goal: 'You’ve earned 30 days. Bank it, or risk it for 90?',
        detail: (board.paused ? 'The clock is paused until you move. ' : 'The 30 days are safe until you answer. ') +
          label + ' needs ' + need.toFixed(1) + 's on the line.',
        prompt: at === 'desk' ? 'Bank 30 days' : choosing ? 'Risk it for 90 days' : undefined,
        cue: late ? { text: 'TOO LATE FOR ' + label + ' · BANK 30', footer, warning: true } :
          choosing ? undefined : { text: 'TONI: BANK 30  /  ' + label + ': RISK 90', footer },
      }
    }
    const risk = board.phase === 'risk'
    return {
      ...base, goal: risk ? 'Save the other crew or lose the deal.' : 'Stay on one crew’s line until its bar fills.',
      detail: risk ? 'The 30-day offer is gone.' : 'The invoice is optional. It adds ' + board.bonus + ' seconds to both crews.',
      cue: {
        text: board.connected ? 'ON THE LINE · STAY IN THE RING' : 'RUN TO ' + (risk ? board.pending!.label : 'A CREW') + '’S PHONE',
        footer, warning: risk && !board.connected,
      },
    }
  }

  private sign(days: 30 | 90) {
    this.venture.renewal = { days, first: this.board.first! }
    this.succeed(days === 90 ? 'RENEWED  /  ONE QUARTER' : '30-DAY BRIDGE AGREED',
      'They signed. Now a much bigger buyer wants in. He loves the product. He’d just like it to be a different product.')
  }

  // Walking up to the phones is enough to pick them up. No need to find the workstation first.
  protected override play(dt: number) {
    const { controls, runner, sound } = this.crew
    if (this.phase === 'walk') {
      const { forward, right } = local(runner.position)
      if (forward > lane - 1.2 && Math.abs(right) < 6.2) {
        this.phase = 'brief'
        // Hear Toni out at the desk, off the clock, so nobody gets a head start on a phone.
        if (sound.speaking) runner.travel(this.approach, yaw)
        sound.play('click')
        this.clock = 0
        this.open()
      }
    }
    if (this.phase === 'brief' && !sound.speaking) {
      this.phase = 'work'
      if (Math.hypot(controls.forward, controls.side) > .05) this.board.countdown = 3
    }
    if (this.phase === 'work') this.interact(dt)
    else super.play(dt)
  }

  protected interact(dt: number) {
    const { controls, runner, sound } = this.crew
    const { board } = this
    const moving = Math.hypot(controls.forward, controls.side) > .05
    const phone = kiosks.find(({ id }) => id === board.connected?.id)
    if (phone && !moving) this.face(dt, phone.point, 'phone')
    else runner.move(dt, controls, view)
    const { at } = this
    if (board.phase === 'offer' && this.use) {
      if (at === 'desk') return this.sign(30)
      if (at === board.pending!.id) {
        board.risk()
        this.updateScreen('90 DAYS OR NOTHING')
        sound.play('pager')
      }
    }
    switch (board.step(dt, at, moving)) {
      case 'offer':
        this.saveOffer()
        this.updateScreen('BANK 30  /  RISK 90')
        sound.play('ding')
        break
      case 'bridge': return this.sign(30)
      case 'quarter': return this.sign(90)
      case 'invoice':
        this.updateScreen('INVOICE SENT  /  +' + board.bonus + 's')
        sound.play('ding')
        break
      case 'dropped':
        this.mistake()
        sound.play('decline')
        break
      case 'lost':
        this.updateScreen('RENEWAL CANCELED')
        this.fail('You ran out of time. Stay in one ring until its bar fills.')
        sound.say(spoken('Pilot support line', 'We’re done waiting. Cancel the renewal. We’re going back to paper.'),
          spoken('Toni', 'Good news. We’ve never had fewer complaints.'))
    }
  }
}
