import type { PerspectiveCamera } from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { BudgetKit, reportBanner, serviceWindow } from './budget-windows'
import { FounderStation } from './founder-station'
import { clamp, distance, offset, type Point } from './math'

const teams = [
  { name: 'Sales', awning: '#3f8f7b', cast: ['casey', 'juno', 'otto'] },
  { name: 'Support', awning: '#c8563c', cast: ['dev', 'kyle', 'isaac'] },
  { name: 'Refunds', awning: '#3f6fa3', cast: ['blake', 'max', 'asha'] },
] as const
const hires = ['joy', 'nik', 'lou'] as const

// One idea per rush: serve by hand, then hire, then spend the reserve.
const rushes = [
  { queue: [1, 1, 1], seconds: 10 },
  { queue: [2, 7, 2], seconds: 8.5 },
  { queue: [5, 4, 8], seconds: 11.5 },
] as const
const bus = { size: 10, seconds: 3 }
const tooMany = 6
const serveSeconds = .6, staffSeconds = 1.15
const clearSeconds = 1.5, reportSeconds = 2.6
type Stage = 'rush' | 'clear' | 'hire' | 'retry' | 'report'

const yaw = -Math.PI / 2
const desk = { x: 260, z: -4772.5 }
const rack = offset(desk, yaw, 1.25)
const middle = offset(rack, yaw, 6.12, -.5)
const counters = teams.map((_, i) => offset(middle, yaw, i === 1 ? 0 : -.2, (i - 1) * 4.5))
const reach = 2.55
const pads = counters.map(counter => offset(counter, yaw, -reach))
const view = {
  fixedYaw: yaw,
  constrain(x: number, z: number) {
    return { x: clamp(x, pads[1].x, rack.x), z: clamp(z, middle.z - 5.5, middle.z + 5.5) }
  },
}

function direction(from: Point, to: Point) {
  const vertical = Math.abs(to.x - from.x) < .75 ? '' : to.x > from.x ? 'DOWN' : 'UP'
  const horizontal = Math.abs(to.z - from.z) < .75 ? '' : to.z > from.z ? 'LEFT' : 'RIGHT'
  return [vertical, horizontal].filter(Boolean).join(' + ')
}

const people = (count: number) => count + (count === 1 ? ' customer' : ' customers')

export class BoardBudget extends FounderStation {
  private stage: Stage = 'rush'
  private wave = 0
  private queue = teams.map(() => 0)
  private hired: number[] = []
  private progress = teams.map(() => 0)
  private busAt?: number
  private backup = false
  private started = false
  private remaining = 0
  private serving = 0
  private again = false
  private streak = 0
  private served = 0
  private lost = 0
  private walkedOut = 0
  private windows?: ReturnType<BoardBudget['buildWindows']>
  private kit = new BudgetKit()
  protected get intro() { return 'You’ve got three windows and nobody to run them. I brought you three credits for hiring people. I also brought a slide about why you shouldn’t.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'boardbudget', name: 'The Board Has Notes', area: 'Palace of Fine Arts', type: 'story',
      x: 260, z: -4774, yaw: Math.PI / 2, payout: 0, result: 'Operating budget approved',
      brief: 'Staff three windows and survive the lunch rush with Mei.',
    }, 'mei', 'equity', '#f3ca85', 'BOARD BUDGET', ['horn', 'applause', 'trill'])
  }

  protected override get consolePoint() { return desk }

  private buildWindows() {
    const { city } = this.crew
    const lanes = teams.map(({ name, awning, cast }, i) => {
      const customers = cast.map(id => this.character(id))
      const p = counters[i]
      for (const person of customers) {
        person.place(city, pads[i], yaw)
        this.set.add(person.root)
      }
      const booth = serviceWindow(name.toUpperCase(), awning, customers)
      booth.root.position.set(p.x, city.ground(p), p.z)
      booth.root.rotation.y = -yaw
      booth.target.position.set(0, city.ground(pads[i]) - booth.root.position.y + .08, reach)
      this.set.add(booth.root)
      return { ...booth, customers }
    })
    const staff = hires.map(id => this.character(id))
    for (const person of staff) this.set.add(person.root)
    const banner = reportBanner()
    banner.face.position.set(counters[1].x + 1.1, city.ground(pads[1]) + 2.42, middle.z)
    banner.face.rotation.y = -yaw
    this.set.add(banner.face)
    return { lanes, staff, banner }
  }

  protected reset() {
    this.windows ??= this.buildWindows()
    this.panel.visible = true
    for (const item of [...this.kit.tokens, this.kit.headset]) item.removeFromParent()
    this.wave = this.served = this.lost = 0
    this.hired = []
    this.windows.staff.forEach(person => { person.root.visible = false })
    // The approach camera starts behind the shutters. Reveal them at the desk.
    this.showWindows(false)
    this.lineUp()
    this.setStage('rush')
  }

  private showWindows(visible: boolean) {
    for (const { root, clear } of this.windows!.lanes) {
      root.visible = visible
      if (!visible) clear()
    }
  }

  protected open() {
    for (const counter of counters) this.block(counter, .55, 1.77)
    this.showWindows(true)
    this.lineUp()
    this.setStage('rush')
    this.updateScreen('3 CREDITS  /  0 STAFF')
  }

  override leave() {
    this.kit.remove(this.crew.runner)
    super.leave()
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (!this.set.visible || !this.windows) return
    const { lanes, staff } = this.windows
    const { runner } = this.crew
    const left = this.stage === 'rush' ? this.remaining / rushes[this.wave].seconds : 1
    for (const lane of lanes) {
      lane.animate(dt, left)
      for (const person of lane.customers) if (person.root.visible) person.animate(dt, undefined, runner)
    }
    for (const person of staff) if (person.root.visible) person.animate(dt, undefined, runner)
  }

  override camera(cam: PerspectiveCamera) {
    if (this.phase === 'walk' || this.phase === 'brief') return super.camera(cam)
    const ground = this.crew.city.ground(rack)
    const phone = innerHeight < 480 && cam.aspect > 1.2
    if (this.stage === 'report') {
      const fov = Math.max(46, Math.atan((phone ? .86 : .74) / cam.aspect) * 360 / Math.PI)
      if (phone) return frameShot(cam, offset(middle, yaw, -8.6), ground + 2.2, middle, ground + 2.9, fov)
      const eye = offset(middle, yaw, -6.2)
      return frameShot(cam, eye, ground + 1.6, middle, ground + 1.78, fov)
    }
    // Fit the windows between the objective, the action prompt and ACT on a landscape phone.
    if (phone) {
      return frameShot(cam, offset(middle, yaw, -11.3, .6), ground + 6.7, offset(middle, yaw, -1.2, .6), ground + 2.6, 58)
    }
    const fov = Math.max(43, Math.atan(.68 / cam.aspect) * 360 / Math.PI)
    return frameShot(cam, offset(middle, yaw, -11.3), ground + 6.7, offset(middle, yaw, -1.2), ground + 1.95, fov)
  }

  private get rush() { return rushes[this.wave] }
  private get waiting() { return this.queue.reduce((sum, count) => sum + count, 0) }
  private get total() { return this.rush.queue.reduce((sum, count) => sum + count, 0) + (this.wave === 2 ? bus.size : 0) }
  private get credits() { return this.kit.tokens.length - this.hired.length - Number(this.backup) }
  private staffed(team: number) { return this.hired.includes(team) }
  private swamped(team: number) { return this.busAt === team && !this.backup }

  override get result() {
    if (this.stage !== 'report') return this.job.result
    const count = this.served + '/' + (this.served + this.lost) + ' served'
    return this.lost ? count + ' · ' + this.lost + ' walked out' : 'No notes · ' + count
  }

  protected override get working() {
    return this.stage === 'rush' || this.stage === 'hire'
  }

  private get nearby() {
    return pads.findIndex(p => distance(this.crew.runner.position, p) <= 1.25)
  }

  // Windows where Miles is useful right now.
  private get targets() {
    return teams.map((_, i) => i).filter(i => this.stage === 'hire' ? !this.staffed(i) :
      this.staffed(i) ? this.swamped(i) : this.queue[i] > 0)
  }

  protected get work(): Omit<Objective, 'title'> {
    const { stage, wave, nearby, targets } = this
    const { controls, runner } = this.crew
    const base = { actionOnly: true, feedback: this.hint, fixedView: true }
    const untouched = wave === 0 && !this.started && !this.serving
    const footer = (stage === 'hire' || untouched || controls.touch) && controls.compactTouchLayout
    const cue = (text: string, warning = false) => ({ text, warning, footer })
    const stickHint = untouched && controls.touch
    const input = controls.gamepad ? 'LEFT STICK' : controls.touch ? 'WALK' : 'WASD / ARROWS'
    const move = stickHint && !controls.stick ? 'HOLD LEFT SIDE · SLIDE TO MOVE MILES' : input + ' TO A GOLD RING'
    const useful = targets.includes(nearby)
    if (stage === 'hire') return {
      ...base, goal: wave === 1 ? 'Hire for the longest line' : 'Hire for one more window',
      detail: useful ? teams[nearby].name + ' has ' + this.queue[nearby] + ' in line. A hire serves them for you.' :
        wave === 1 ? 'Your hire serves that window. You run the other two.' : 'You run the last window. Save 1 credit for the tour bus.',
      prompt: useful ? 'Hire for ' + teams[nearby].name : undefined,
      cue: useful ? undefined : cue(move),
    }
    if (stage === 'retry') return {
      ...base, goal: this.walkedOut + ' customers walked out', detail: wave ? 'Take your hire back and try this rush again.' :
        'Try this rush again.', prompt: 'Retry rush',
    }
    if (stage === 'clear') return {
      ...base, goal: this.walkedOut ? people(this.walkedOut) + ' walked out' : 'Everyone served',
      detail: wave === 0 ? 'A bigger rush is coming. Time to hire.' : wave === 1 ? 'The next rush is the big one.' : undefined,
      progress: Math.min(1, this.clock / clearSeconds),
    }
    if (stage === 'report') return {
      ...base, goal: this.result, detail: this.lost ? 'The board has notes.' : 'The board has none.',
    }
    const crowd = this.busAt !== undefined && !this.backup
    // Stacking the bus cue on the action prompt covers a ring here. The goal names the window.
    const short = controls.touch && innerHeight < 480 && innerWidth > innerHeight
    const clock = this.started ? { seconds: this.remaining, progress: 1 - this.remaining / this.rush.seconds } : {}
    const goal = crowd ? 'Tour bus at ' + teams[this.busAt!].name + '! Send backup' : 'Rush ' + (wave + 1) + '/3 · Serve every line'
    const detail = people(this.waiting) + ' waiting' + (this.credits && wave === 2 ? ' · 1 credit in reserve' : '')
    const covered = nearby >= 0 && this.staffed(nearby) && !useful && targets.length > 0
    const action = useful ? this.swamped(nearby) ? 'Spend reserve on ' + teams[nearby].name : 'Serve ' + teams[nearby].name :
      covered && !footer && !short ? 'Already staffed' : undefined
    let hint = 'YOUR STAFF ARE FINISHING UP'
    if (targets.length) {
      const goals = crowd ? [this.busAt!] : targets
      const nearest = goals.reduce((a, b) => distance(runner.position, pads[a]) <= distance(runner.position, pads[b]) ? a : b)
      const way = direction(runner.position, pads[nearest])
      hint = (way ? way + ' TO ' : '') + teams[nearest].name.toUpperCase()
    }
    return {
      ...base, ...clock, goal, detail, prompt: action,
      cue: useful && (nearby === this.busAt || !crowd || short) ? undefined : untouched ? { ...cue(move), stickHint } :
        cue(covered && (footer || short) ? 'STAFFED · ' + hint : hint, covered || crowd),
    }
  }

  private lineUp() {
    this.queue = [...this.rush.queue]
    for (const [i, lane] of this.windows!.lanes.entries()) lane.reset(this.queue[i])
  }

  private setStage(stage: Stage) {
    const { runner, city } = this.crew
    const { lanes, staff, banner } = this.windows!
    this.stage = stage
    this.clock = 0
    this.hint = ''
    this.serving = 0
    this.again = false
    if (stage === 'rush') {
      this.remaining = this.rush.seconds
      this.started = this.wave > 0
      this.busAt = undefined
      this.backup = false
      this.streak = 0
      this.progress.fill(0)
    }
    banner.face.visible = stage === 'report'
    if (stage === 'report') {
      banner.show(this.lost ? '100% of remaining customers served.' : 'No notes.')
      for (const lane of lanes) lane.reset(0)
      const group = [-1.15, 1.15, 2.1]
      for (const [i, person] of staff.entries()) {
        person.root.visible = i < this.hired.length + Number(this.backup)
        person.place(city, offset(middle, yaw, -1.6, group[i]), yaw + Math.PI)
        person.pose('idle')
      }
      runner.travel(offset(middle, yaw, -1.75), yaw + Math.PI)
      this.kit.remove(runner)
    }
    this.refresh()
  }

  private refresh() {
    const { targets } = this
    for (const [i, lane] of this.windows!.lanes.entries()) {
      lane.display(this.swamped(i) ? 'swamped' : this.staffed(i) ? 'staffed' : 'closed',
        (this.stage === 'hire' || this.stage === 'rush') && targets.includes(i))
    }
  }

  private post(person: number, team: number, side: number) {
    const actor = this.windows!.staff[person]
    actor.root.visible = true
    actor.place(this.crew.city, offset(counters[team], yaw, .12, side), yaw + Math.PI)
    actor.pose('talk')
    const token = this.kit.tokens[person]
    this.windows!.lanes[team].root.add(token)
    token.position.set(side * 1.9, 1.04, .3)
    this.kit.carry(this.crew.runner, this.kit.tokens.slice(person + 1))
  }

  protected override play(dt: number) {
    if (this.phase === 'work') this.interact(dt)
    else super.play(dt)
    this.panel.visible = this.phase === 'walk' || this.phase === 'brief'
  }

  private serve(team: number) {
    this.queue[team]--
    this.served++
    this.windows!.lanes[team].serve()
    this.refresh()
  }

  private runStaff(dt: number) {
    // Don't make Miles stand around once his own lines are clear.
    const pace = this.targets.length ? 1 : 4
    for (const team of this.hired) {
      if (!this.queue[team]) continue
      this.progress[team] += dt * pace * (this.backup && this.busAt === team ? 3 : 1)
      while (this.progress[team] >= staffSeconds && this.queue[team]) {
        this.progress[team] -= staffSeconds
        this.serve(team)
        this.crew.sound.play('click', .3)
      }
    }
  }

  private arrive() {
    // The bus stops at the staffed window next to the one Miles is running.
    const own = teams.findIndex((_, i) => !this.staffed(i))
    this.busAt = this.hired.reduce((a, b) => Math.abs(b - own) < Math.abs(a - own) ? b : a)
    this.queue[this.busAt] += bus.size
    this.windows!.lanes[this.busAt].join(bus.size)
    this.crew.sound.play('horn', .7)
    this.hint = ''
    this.refresh()
  }

  private close() {
    const { runner, sound } = this.crew
    this.walkedOut = this.waiting
    for (let i = 0; i < Math.min(this.walkedOut, tooMany); i++) this.mistake()
    for (const lane of this.windows!.lanes) lane.walkOut()
    this.queue.fill(0)
    runner.pose('idle')
    if (this.walkedOut >= Math.min(tooMany, this.total)) {
      this.served -= this.total - this.walkedOut
      sound.play('decline')
      this.setStage('retry')
      return
    }
    this.lost += this.walkedOut
    sound.play(this.walkedOut ? 'decline' : 'applause', .6)
    this.setStage('clear')
  }

  private prepare() {
    this.lineUp()
    this.kit.carry(this.crew.runner, this.kit.tokens.slice(this.hired.length))
    this.setStage(this.wave ? 'hire' : 'rush')
  }

  protected interact(dt: number) {
    const { runner, controls, sound } = this.crew
    if (this.stage === 'report') {
      if (this.clock < reportSeconds) return
      if (this.lost) this.succeed('BUDGET APPROVED', 'A few walked out. The board calls that churn. The customers called it something else.')
      else this.succeed('NO NOTES', 'Everyone got served. I’ll tell the board it was strategy. Catch your breath before they see you.')
      return
    }
    if (this.stage === 'clear') {
      runner.move(dt, controls, view)
      if (this.clock < clearSeconds) return
      if (this.wave === 2) {
        this.setStage('report')
        return
      }
      this.wave++
      this.prepare()
      return
    }
    if (this.stage === 'retry') {
      this.face(dt, desk, 'idle')
      if (!this.use) return
      if (this.wave) this.windows!.staff[this.hired.length - 1].root.visible = false
      if (this.backup) this.windows!.staff[2].root.visible = false
      if (this.wave) this.hired.pop()
      this.backup = false
      this.busAt = undefined
      this.prepare()
      return
    }

    if (this.stage === 'rush' && this.started) {
      this.remaining -= dt
      if (this.wave === 2 && this.busAt === undefined &&
          (this.rush.seconds - this.remaining >= bus.seconds || !this.targets.length)) this.arrive()
      this.runStaff(dt)
      if (this.remaining <= 0 || !this.waiting) {
        this.close()
        return
      }
    }

    if (this.serving > 0) {
      const lane = this.nearby
      this.face(dt, counters[lane], 'tap')
      this.again ||= this.use
      this.serving -= dt
      if (this.serving > 0) return
      this.started = true
      this.serve(lane)
      sound.play('ding', .6, 1 + .05 * Math.min(this.streak++, 12))
      if (this.queue[lane] && (this.again || controls.down('KeyE', 'Enter'))) this.serving = serveSeconds
      this.again = false
      if (!this.waiting && (this.wave < 2 || this.busAt !== undefined)) this.close()
      return
    }

    const previous = this.nearby
    runner.move(dt, controls, view)
    const lane = this.nearby
    if (previous !== lane) this.hint = ''
    if (!this.use) return
    if (lane < 0) {
      this.hint = 'Stand in a gold ring first.'
      return
    }
    if (this.stage === 'hire') {
      if (this.staffed(lane)) return this.reject('Already staffed. Follow the gold rings.')
      this.post(this.hired.length, lane, -.6)
      this.hired.push(lane)
      sound.play('ding')
      this.setStage('rush')
      return
    }
    if (this.swamped(lane)) {
      this.backup = true
      this.post(2, lane, .6)
      sound.play('trill')
      this.refresh()
      return
    }
    if (this.staffed(lane)) return this.reject('Staffed. Follow the gold rings.')
    if (!this.queue[lane]) {
      this.hint = 'This line is clear. Follow the gold rings.'
      return
    }
    this.hint = ''
    this.serving = serveSeconds
  }
}
