import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const allocations = [
  { goal: 'Reliability needs two credits before we can grow.', options: [1, 2, 3], name: 'Reliability' },
  { goal: 'Customer support needs two credits too.', options: [1, 2, 3], name: 'Support' },
  { goal: 'Give growth something, but keep one reserve credit.', options: [1, 2, 3], name: 'Growth' },
]

export class BoardBudget extends FounderStation {
  private allocation = 0
  private left = 6
  protected get intro() { return 'Congrats on launching. I brought six budget credits and an opinion. The opinion, unlike the credits, is unlimited.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'boardbudget', name: 'The Board Has Notes', area: 'Palace of Fine Arts', type: 'story',
      x: 255.8, z: -4782, yaw: -1.44, payout: 0, result: 'Operating budget approved',
      brief: 'Take Mei through the first board budget at the Palace of Fine Arts.',
    }, 'mei', 'equity', '#f3ca85', 'BOARD BUDGET')
  }

  protected reset() {
    this.allocation = 0
    this.left = 6
  }
  protected open() { this.updateScreen('6 CREDITS TO ALLOCATE') }

  protected get work(): Omit<Objective, 'title'> {
    const { goal, options, name } = allocations[this.allocation]
    return {
      goal: this.hint || this.left + ' credits left. ' + goal,
      choices: { items: options.map(n => n + (n === 1 ? ' credit' : ' credits')), selected: this.selected },
      prompt: 'Fund ' + name,
    }
  }

  protected interact() {
    const { options, name } = allocations[this.allocation]
    if (!this.select(options.length)) return
    const spend = options[this.selected]
    if (this.allocation < 2 && spend < 2) return this.reject(name + ' needs at least two credits.')
    const reserve = this.allocation === 0 ? 4 : this.allocation === 1 ? 2 : 1
    if (this.left - spend < reserve) {
      return this.reject('That leaves too little for the remaining commitments and reserve.')
    }
    this.left -= spend
    this.selected = 0
    this.hint = ''
    if (++this.allocation === allocations.length) return this.succeed('BUDGET APPROVED', 'A reserve. On a seed budget. Please don’t put that boring, very good decision in the press release.')
    this.crew.sound.play('click')
    this.updateScreen(this.left + ' CREDITS REMAINING')
  }
}
