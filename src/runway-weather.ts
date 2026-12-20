import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const cash = 720
const runwayFloor = 12
const forecasts = [
  { note: 'Steady renewals', demand: 60 },
  { note: 'Partner launches early', demand: 110 },
  { note: 'Partner delays rollout', demand: 40 },
]
const plans = [
  { name: 'Autoscale', burn: 60, capacity: 120 },
  { name: 'Hire support', burn: 55, capacity: 75 },
  { name: 'Hire + reserve', burn: 80, capacity: 150 },
  { name: 'Pause hiring', burn: 40, capacity: 45 },
]

export class RunwayWeather extends FounderStation {
  private forecast = 0
  protected get intro() {
    return 'No exclusive check means no extra cash. We have $720k. Pick the lowest burn that covers peak demand and keeps at least 12 months of runway.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'runwayweather', name: 'Runway Weather', area: 'Crissy Field', type: 'story',
      x: -1862, z: -5368, yaw: Math.PI / 4, payout: 0, result: 'Growth plan approved',
      brief: 'Rebalance hiring and cloud capacity with Mei as demand shifts.',
    }, 'mei', 'equity', '#b6e497', 'RUNWAY WEATHER')
  }

  protected reset() { this.forecast = 0 }
  protected open() { this.updateScreen('FORECAST 1  /  3') }

  protected get work(): Omit<Objective, 'title'> {
    const plan = plans[this.selected]
    const { note, demand } = forecasts[this.forecast]
    return {
      goal: this.hint || note + ' · peak ' + demand + ' crews · 12+ mo runway',
      progress: this.forecast / forecasts.length,
      choices: { items: plans.map(({ name }) => name), selected: this.selected },
      cue: { text: plan.capacity + ' crews · $' + plan.burn + 'k/mo · ' + (cash / plan.burn).toFixed(1) + ' months runway' },
      prompt: 'Apply forecast plan',
    }
  }

  protected interact() {
    if (!this.select(plans.length)) return
    const demand = forecasts[this.forecast].demand
    const fits = ({ capacity, burn }: typeof plans[number]) => capacity >= demand && cash / burn >= runwayFloor
    const plan = plans[this.selected]
    if (plan.capacity < demand) return this.reject('Capacity falls short of ' + demand + ' crews.')
    if (cash / plan.burn < runwayFloor) return this.reject('Runway falls below 12 months.')
    if (plans.some(other => fits(other) && other.burn < plan.burn)) {
      return this.reject('A cheaper plan still covers ' + demand + ' crews.')
    }
    if (++this.forecast === forecasts.length) return this.succeed('GROWTH PLAN APPROVED',
      'Capacity can flex without a permanent hiring bill. Now put names on the alerts before the next shift logs in.')
    this.selected = 0
    this.hint = ''
    this.crew.sound.play('click')
    this.updateScreen('FORECAST ' + (this.forecast + 1) + '  /  ' + forecasts.length)
  }
}
