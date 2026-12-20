import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const allocations = [
  { minimum: 2, options: [1, 2, 3], name: 'Reliability' },
  { minimum: 2, options: [1, 2, 3], name: 'Support' },
  { minimum: 1, options: [1, 2, 3], name: 'Growth' },
]
const reserve = 1

export class BoardBudget extends FounderStation {
  private allocation = 0
  private left = 6
  protected get intro() { return 'Congrats on launching. I brought six budget credits and an opinion. The opinion, unlike the credits, is unlimited.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'boardbudget', name: 'The Board Has Notes', area: 'Palace of Fine Arts', type: 'story',
      x: 260, z: -4774, yaw: -1.44, payout: 0, result: 'Operating budget approved',
      brief: 'Take Mei through the first board budget at the Palace of Fine Arts.',
    }, 'mei', 'equity', '#f3ca85', 'BOARD BUDGET')
  }

  protected reset() {
    this.allocation = 0
    this.left = 6
  }
  protected open() { this.updateScreen('6 CREDITS TO ALLOCATE') }

  protected get work(): Omit<Objective, 'title'> {
    const { minimum, options, name } = allocations[this.allocation]
    return {
      goal: 'Reliability 2 · Support 2 · Growth 1 · Reserve 1',
      detail: this.left + ' credits left · ' + name + ' needs ' + minimum,
      feedback: this.hint,
      choices: { items: options.map(n => n + (n === 1 ? ' credit' : ' credits')), selected: this.selected },
      prompt: 'Fund ' + name,
    }
  }

  protected interact() {
    const { minimum, options, name } = allocations[this.allocation]
    if (!this.select(options.length)) return
    const spend = options[this.selected]
    if (spend < minimum) return this.reject('Too little for ' + name.toLowerCase() + '.')
    const needed = allocations.slice(this.allocation + 1).reduce((left, next) => left + next.minimum, reserve)
    if (this.left - spend < needed) {
      return this.reject('That would leave too few credits.')
    }
    this.left -= spend
    this.selected = 0
    this.hint = ''
    if (++this.allocation === allocations.length) return this.succeed('BUDGET APPROVED', 'A reserve. On a seed budget. Please don’t put that boring, very good decision in the press release.')
    this.crew.sound.play('click')
    this.updateScreen(this.left + ' CREDITS REMAINING')
  }
}
