import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const backlog = [
  { name: 'Receipt history', crews: 8 },
  { name: 'Owner recovery', crews: 16 },
  { name: 'Branded dashboard', crews: 1 },
]
const counters = ['Accept the exclusive', 'Shared roadmap, no exclusive', 'Build it for free']

export class NotAFeature extends FounderStation {
  private remaining = [...backlog]
  protected get intro() { return 'One buyer wants an exclusive dashboard. Put the work in order by how many crews it helps before you answer that check.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'notafeature', name: 'Not a Feature', area: 'Crissy Field', type: 'story',
      x: -1836, z: -5370, yaw: Math.PI / 4, payout: 0, result: 'Shared roadmap agreed',
      brief: 'Rank the backlog with Mei, then counter an exclusive deal.',
    }, 'mei', 'equity', '#e6b0ff', 'CUSTOMER IMPACT')
  }

  protected reset() { this.remaining = [...backlog] }
  protected open() { this.updateScreen('3 ITEMS  /  UNRANKED') }

  protected get work(): Omit<Objective, 'title'> {
    if (!this.remaining.length) return {
      goal: this.hint || 'Keep the top fixes available to every crew. The buyer wants an exclusive.',
      choices: { items: counters, selected: this.selected }, prompt: 'Counter deal',
    }
    return {
      goal: this.hint || 'Rank #' + (backlog.length - this.remaining.length + 1) + ' by number of crews helped.',
      progress: 1 - this.remaining.length / backlog.length,
      choices: {
        items: this.remaining.map(({ name, crews }) => name + ' · ' + crews),
        selected: this.selected,
      },
      prompt: 'Rank next',
    }
  }

  protected interact() {
    if (!this.remaining.length) {
      if (!this.select(counters.length)) return
      if (this.selected !== 1) return this.reject('Keep the buyer, but don’t put one crew ahead of the whole backlog.')
      return this.succeed('SHARED ROADMAP ACCEPTED',
        'They’ll pay for the same product as everyone else. You found the customer without turning into their contractors.')
    }
    if (!this.select(this.remaining.length)) return
    const item = this.remaining[this.selected]
    if (this.remaining.some(other => other.crews > item.crews)) {
      return this.reject('Rank the work that helps the most crews first.')
    }
    this.remaining.splice(this.selected, 1)
    this.selected = 0
    this.hint = ''
    this.crew.sound.play('click')
    this.updateScreen(this.remaining.length ? 'RANKED  /  ' + item.name.toUpperCase() : 'EXCLUSIVE OFFER  /  PENDING')
  }
}
