import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const teams = [
  { name: 'Reliability', customers: ['Bay Bikes', 'Fog Cabs'] },
  { name: 'Support', customers: ['Pier Deli', 'Hayes Café'] },
  { name: 'Growth', customers: ['Surf Club', 'Mission Ink'] },
]
const total = 6, reserve = 1, minimum = 1
const waveSeconds = 8, dispatchSeconds = 1.4, reportSeconds = 3.2

export interface BudgetBoard {
  stage: 'fund' | 'rush' | 'dispatch' | 'retry' | 'report'
  wave: number
  lanes: {
    credits: number
    orders: { customer: string, status: 'covered' | 'open' | 'miles' | 'waiting' }[]
  }[]
}

export class BoardBudget extends FounderStation {
  private stage: BudgetBoard['stage'] = 'fund'
  private credits = teams.map(() => minimum)
  private wave = 0
  private dispatches: number[] = []
  protected get intro() { return 'Congrats on launching. I brought six budget credits and an opinion. The opinion, unlike the credits, is unlimited.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'boardbudget', name: 'The Board Has Notes', area: 'Palace of Fine Arts', type: 'story',
      x: 260, z: -4774, yaw: -1.44, payout: 0, result: 'Operating budget approved',
      brief: 'Fund the teams and handle a rush with Mei.',
    }, 'mei', 'equity', '#f3ca85', 'BOARD BUDGET')
  }

  protected reset() {
    this.stage = 'fund'
    this.credits.fill(minimum)
    this.wave = 0
    this.dispatches = []
  }
  protected open() { this.updateScreen('2 EXTRA  /  1 IN RESERVE') }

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
    return this.stage === 'fund' || this.stage === 'rush'
  }

  protected get work(): Omit<Objective, 'title'> {
    const { stage, wave, selected } = this
    const lanes: BudgetBoard['lanes'] = teams.map(({ customers }, i) => ({
      credits: this.credits[i],
      orders: customers.map((customer, j) => ({ customer, status: this.orderStatus(i, j) })),
    }))
    const choices = { items: teams.map(team => team.name), selected, budget: { stage, wave, lanes } }
    const panel = { dialogue: true, choices }
    if (stage === 'fund') return {
      ...panel, goal: this.left === 2 ? 'Place 2 extra credits' : 'Place 1 more credit',
      detail: '1 per team paid. Stack or split to cover rush orders.',
      prompt: 'Fund ' + teams[selected].name,
    }
    if (stage === 'retry') return {
      ...panel, goal: 'No dispatch before the deadline',
      detail: 'Budget kept. Send Miles to one open order.', prompt: 'Retry wave',
    }
    if (stage === 'report') return {
      ...panel, goal: '4 rush orders served · 2 waiting', detail: 'Waiting: ' + this.waiting.join(' & '),
    }
    const order = lanes[selected].orders[wave]
    const waiting = this.waiting
    if (stage === 'dispatch') return {
      ...panel, goal: 'Miles is helping ' + order.customer,
      detail: waiting.length ? 'Waiting: ' + waiting.join(' & ') : 'All three customers served.',
      progress: Math.min(1, this.clock / 0.8),
    }
    return {
      ...panel, goal: 'Send Miles to one open order',
      detail: waiting.length ? 'Already waiting: ' + waiting.join(' & ') : 'Other open orders will have to wait.',
      feedback: this.hint,
      seconds: waveSeconds - this.clock, progress: this.clock / waveSeconds,
      prompt: order.status === 'covered' ? 'Already covered' : 'Help ' + order.customer,
    }
  }

  private startWave() {
    this.stage = 'rush'
    this.clock = 0
    this.hint = ''
    this.updateScreen('DEMAND SPIKE  /  ' + (this.wave + 1) + ' OF 2')
  }

  protected interact() {
    if (this.stage === 'report') {
      if (this.clock >= reportSeconds) this.succeed('BUDGET APPROVED', 'A reserve. On a seed budget. Please don’t put that boring, very good decision in the press release.')
      return
    }
    if (this.stage === 'dispatch') {
      if (this.clock < dispatchSeconds) return
      if (++this.wave < teams[0].customers.length) return this.startWave()
      this.stage = 'report'
      this.clock = 0
      this.updateScreen('4 SERVED  /  2 WAITING')
      return
    }
    if (this.stage === 'retry') {
      if (this.use) this.startWave()
      return
    }
    if (this.stage === 'rush' && this.clock >= waveSeconds) {
      this.mistake()
      this.stage = 'retry'
      this.crew.sound.play('decline')
      return
    }
    const previous = this.selected
    const confirm = this.select(teams.length)
    if (this.selected !== previous) this.hint = ''
    if (!confirm) return
    if (this.stage === 'fund') {
      this.credits[this.selected]++
      this.crew.sound.play('click')
      if (this.left === 0) this.startWave()
      else this.updateScreen('1 EXTRA  /  1 IN RESERVE')
      return
    }
    if (this.orderStatus(this.selected, this.wave) === 'covered') return this.reject('Switch to an open order.')
    this.dispatches.push(this.selected)
    this.stage = 'dispatch'
    this.clock = 0
    this.crew.sound.play('ding')
  }
}
