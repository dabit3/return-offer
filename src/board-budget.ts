import type { PerspectiveCamera } from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import { BudgetKit, reportBanner, serviceWindow } from './budget-windows'
import { FounderStation } from './founder-station'
import { clamp, distance, offset, type Point } from './math'

const teams = [
  { name: 'Reliability', customers: ['Bay Bikes', 'Fog Cabs'], cast: ['casey', 'juno'] },
  { name: 'Support', customers: ['Pier Deli', 'Hayes Café'], cast: ['dev', 'kyle'] },
  { name: 'Growth', customers: ['Surf Club', 'Mission Ink'], cast: ['blake', 'max'] },
] as const
const total = 6, reserve = 1, minimum = 1
const waveSeconds = 8, dispatchSeconds = 1.4, reportSeconds = 3.2
type Stage = 'fund' | 'pickup' | 'rush' | 'dispatch' | 'retry' | 'report'

const yaw = -Math.PI / 2
const desk = { x: 260, z: -4772.5 }
const rack = offset(desk, yaw, 1.25)
const counters = teams.map((_, i) => offset(rack, yaw, i === 1 ? 6.12 : 5.92, (i - 1) * 4.2))
const pads = counters.map(counter => offset(counter, yaw, -1.78))
const view = {
  fixedYaw: yaw,
  constrain(x: number, z: number) {
    return { x: clamp(x, pads[1].x, rack.x), z: clamp(z, rack.z - 5.25, rack.z + 5.25) }
  },
}

function direction(from: Point, to: Point) {
  const vertical = Math.abs(to.x - from.x) < .75 ? '' : to.x > from.x ? 'DOWN' : 'UP'
  const horizontal = Math.abs(to.z - from.z) < .75 ? '' : to.z > from.z ? 'LEFT' : 'RIGHT'
  return [vertical, horizontal].filter(Boolean).join(' + ')
}

export class BoardBudget extends FounderStation {
  private stage: Stage = 'fund'
  private credits = teams.map(() => minimum)
  private wave = 0
  private dispatches: number[] = []
  private windows?: ReturnType<BoardBudget['buildWindows']>
  private kit = new BudgetKit()
  protected get intro() { return 'Congrats on launching. I brought six budget credits and an opinion. The opinion, unlike the credits, is unlimited.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'boardbudget', name: 'The Board Has Notes', area: 'Palace of Fine Arts', type: 'story',
      x: 260, z: -4774, yaw: Math.PI / 2, payout: 0, result: 'Operating budget approved',
      brief: 'Fund the teams and handle a rush with Mei.',
    }, 'mei', 'equity', '#f3ca85', 'BOARD BUDGET')
  }

  protected override get consolePoint() { return desk }

  private buildWindows() {
    const lanes = teams.map(({ name, customers, cast }, i) => {
      const booth = serviceWindow(name, customers)
      const p = counters[i]
      booth.root.position.set(p.x, this.crew.city.ground(p), p.z)
      booth.target.position.y = this.crew.city.ground(pads[i]) - booth.root.position.y + .08
      booth.root.rotation.y = -yaw
      this.set.add(booth.root)
      const people = cast.map(id => this.character(id))
      for (const person of people) this.set.add(person.root)
      return { ...booth, people }
    })
    const banner = reportBanner()
    banner.position.set(pads[1].x - .3, this.crew.city.ground(pads[1]) + 2.35, rack.z)
    banner.rotation.y = -yaw
    this.set.add(banner)
    return { lanes, banner }
  }

  protected reset() {
    this.windows ??= this.buildWindows()
    this.panel.visible = true
    for (const item of [...this.kit.tokens, this.kit.headset]) item.removeFromParent()
    this.credits.fill(minimum)
    this.wave = 0
    this.dispatches = []
    // The approach camera starts behind the shutters. Reveal them at the desk.
    for (const lane of this.windows.lanes) lane.root.visible = false
    this.setStage('fund')
  }

  protected open() {
    for (const [i, lane] of this.windows!.lanes.entries()) {
      lane.root.visible = true
      this.block(counters[i], .55, 1.77)
    }
    this.updateScreen('2 EXTRA  /  1 IN RESERVE')
    this.kit.carry(this.crew.runner, this.kit.tokens)
  }

  override leave() {
    this.kit.remove(this.crew.runner)
    super.leave()
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (!this.set.visible || !this.windows) return
    for (const lane of this.windows.lanes) {
      lane.animate(dt, this.stage === 'rush' ? 1 - this.clock / waveSeconds : 1)
      for (const person of lane.people) if (person.root.visible) person.animate(dt, undefined, this.crew.runner)
    }
  }

  override camera(cam: PerspectiveCamera) {
    if (this.phase === 'walk' || this.phase === 'brief') return super.camera(cam)
    const ground = this.crew.city.ground(rack)
    if (this.stage === 'report') {
      const fov = Math.max(50, Math.atan(.78 / cam.aspect) * 360 / Math.PI)
      return frameShot(cam, offset(rack, yaw, .56), ground + 1.52, pads[1], ground + 1.68, fov)
    }
    const fov = Math.max(47, Math.atan(.66 / cam.aspect) * 360 / Math.PI)
    return frameShot(cam, offset(rack, yaw, -6.4), ground + 7.7, offset(rack, yaw, 2.6), ground + 1.48, fov)
  }

  private get left() {
    return total - reserve - this.credits.reduce((sum, credits) => sum + credits, 0)
  }

  private orderStatus(team: number, wave: number) {
    if (this.credits[team] - minimum > wave) return 'covered'
    if (this.dispatches[wave] === team) return 'miles'
    return this.dispatches.length > wave ? 'waiting' : 'open'
  }

  private get waiting() {
    return teams.flatMap(({ customers }, i) => customers.filter((_, wave) => this.orderStatus(i, wave) === 'waiting'))
  }

  override get result() {
    return this.stage === 'report' ? '1 credit saved · Waiting: ' + this.waiting.join(' & ') : this.job.result
  }

  protected override get working() {
    return this.stage === 'fund' || this.stage === 'pickup' || this.stage === 'rush'
  }

  private get nearby() {
    return pads.findIndex(p => distance(this.crew.runner.position, p) <= 1.18)
  }

  private get atRack() { return distance(this.crew.runner.position, rack) <= 1.1 }

  protected get work(): Omit<Objective, 'title'> {
    const { stage, wave, nearby } = this
    const { controls, runner } = this.crew
    const base = { actionOnly: true, feedback: this.hint, fixedView: true }
    const footer = (stage === 'fund' || controls.touch) && controls.compactTouchLayout
    const cue = (text: string, warning = false) => ({ text, warning, footer })
    if (stage === 'fund') {
      const stickHint = controls.touch && this.left === 2
      const input = controls.gamepad ? 'LEFT STICK' : controls.touch ? 'WALK' : 'WASD / ARROWS'
      const move = stickHint && !controls.stick ? 'HOLD LEFT SIDE · SLIDE TO MOVE MILES' : input + ' TO A GOLD RING'
      return {
        ...base, goal: this.left === 2 ? 'Place 2 staffing tokens' : 'Place 1 more token',
        detail: nearby < 0 ? 'Stack for both waves or split for wave 1. Keep 1 in reserve.' :
          'Covers ' + teams[nearby].customers[this.credits[nearby] - minimum] + ' · 1 in reserve',
        prompt: nearby >= 0 ? (this.credits[nearby] > minimum ? 'Stack on ' : 'Fund ') + teams[nearby].name : undefined,
        cue: nearby < 0 ? { ...cue(move), stickHint } : undefined,
      }
    }
    if (stage === 'retry') return {
      ...base, goal: 'Wave ' + (wave + 1) + ' timed out',
      detail: 'Budget kept. Try the same wave again.', prompt: 'Retry wave',
    }
    if (stage === 'report') return {
      ...base, goal: '4 rush orders served · 2 waiting', detail: 'Waiting: ' + this.waiting.join(' & '),
    }
    if (stage === 'dispatch') return {
      ...base, goal: 'Miles is helping ' + teams[this.dispatches[wave]].customers[wave],
      detail: this.waiting.length ? 'Waiting: ' + this.waiting.join(' & ') : 'All three customers served.',
      progress: Math.min(1, this.clock / .8),
    }
    const round = 'Wave ' + (wave + 1) + '/2'
    const open = teams.map((_, i) => i).filter(i => this.orderStatus(i, wave) === 'open')
    const detail = '1 in reserve · ' + open.map(i => teams[i].customers[wave]).join(' / ')
    if (stage === 'pickup') return {
      ...base, goal: round + ' · Get the spare headset', detail,
      prompt: this.atRack ? 'Take headset' : undefined,
      cue: this.atRack ? undefined : cue(direction(runner.position, rack) + ' TO DESK'),
    }
    const nearest = open.reduce((a, b) => distance(runner.position, pads[a]) <= distance(runner.position, pads[b]) ? a : b)
    const covered = nearby >= 0 && !open.includes(nearby)
    const move = direction(runner.position, pads[nearest]) + ' TO ' + teams[nearest].customers[wave].toUpperCase()
    return {
      ...base, goal: round + ' · Deliver the headset', detail,
      seconds: waveSeconds - this.clock, progress: this.clock / waveSeconds,
      prompt: nearby < 0 || (covered && footer) ? undefined : covered ? 'Already staffed' : 'Help ' + teams[nearby].customers[wave],
      cue: open.includes(nearby) ? undefined : cue(covered && footer ? 'STAFFED · ' + move : move, covered),
    }
  }

  private setStage(stage: Stage) {
    this.stage = stage
    this.clock = 0
    this.hint = ''
    const { lanes, banner } = this.windows!
    const { runner, city } = this.crew
    banner.visible = stage === 'report'
    let waiting = 0
    for (const [i, lane] of lanes.entries()) {
      const status = this.orderStatus(i, this.wave)
      lane.display(status, this.wave, stage === 'fund', stage === 'report')
      for (const [j, person] of lane.people.entries()) {
        const show = stage === 'report' ? this.orderStatus(i, j) === 'waiting' :
          stage !== 'fund' && stage !== 'retry' && j === this.wave && status !== 'covered'
        person.root.visible = show
        if (!show) continue
        const p = stage === 'report' ? offset(pads[1], yaw, 0, waiting++ - .5) : offset(counters[i], yaw, -.87, 1.44)
        person.place(city, p, -yaw)
        person.pose(stage === 'report' ? 'scratch' : status === 'miles' ? 'wave' : 'idle')
      }
    }
    if (stage === 'pickup') {
      this.station.add(this.kit.headset)
      this.kit.headset.position.set(.91, 1.28, .18)
    } else if (stage === 'rush') {
      this.kit.carry(runner, [this.kit.headset])
    } else if (stage === 'report') {
      runner.travel(rack, yaw)
    }
  }

  protected override play(dt: number) {
    if (this.phase === 'work') this.interact(dt)
    else super.play(dt)
    this.panel.visible = this.phase === 'walk' || this.phase === 'brief'
  }

  protected interact(dt: number) {
    const { runner, controls, sound } = this.crew
    if (this.stage === 'report') {
      if (this.clock >= reportSeconds) this.succeed('BUDGET APPROVED', 'A reserve. On a seed budget. Please don’t put that boring, very good decision in the press release.')
      return
    }
    if (this.stage === 'dispatch') {
      this.face(dt, counters[this.dispatches[this.wave]], 'idle')
      if (this.clock >= dispatchSeconds) {
        if (this.wave === 0) {
          this.wave++
          this.setStage('pickup')
        } else this.setStage('report')
      }
      return
    }
    if (this.stage === 'retry') {
      if (this.use) {
        runner.travel(rack, yaw)
        this.setStage('rush')
      }
      return
    }
    if (this.stage === 'rush' && this.clock >= waveSeconds) {
      this.mistake()
      this.face(dt, desk, 'idle')
      this.setStage('retry')
      sound.play('decline')
      return
    }

    const previous = this.nearby
    runner.move(dt, controls, view)
    const lane = this.nearby
    if (previous !== lane || this.atRack && this.stage === 'pickup') this.hint = ''
    if (!this.use) return
    if (this.stage === 'pickup') {
      if (!this.atRack) return this.reject('Pick up the headset at the desk.')
      sound.play('click')
      this.setStage('rush')
      return
    }
    if (lane < 0) return this.reject('Stand in a gold ring first.')
    if (this.stage === 'rush' && this.orderStatus(lane, this.wave) === 'covered') {
      return this.reject('Staffed. Follow the gold rings.')
    }
    const booth = this.windows!.lanes[lane]
    if (this.stage === 'fund') {
      const token = this.kit.tokens[this.left - 1]
      booth.root.add(token)
      token.position.set(-1.2, 1.04 + .075 * (this.credits[lane] - minimum), .2)
      this.credits[lane]++
      sound.play('click')
      this.kit.carry(runner, this.kit.tokens.slice(0, this.left))
      this.setStage(this.left ? 'fund' : 'pickup')
      return
    }
    this.dispatches.push(lane)
    this.kit.remove(runner)
    booth.root.add(this.kit.headset)
    this.kit.headset.position.set(0, 1.32, .23)
    sound.play('ding')
    this.setStage('dispatch')
  }
}
