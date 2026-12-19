import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const steps = [
  { goal: 'Freeze the invite queue before changing what the beta is running.', items: ['Freeze invites', 'Replay the demo', 'Delete the queue'], answer: 0, status: 'INVITES PAUSED' },
  { goal: 'The bad build is still serving traffic. The previous build passed the release drill.', items: ['Double capacity', 'Ship another change', 'Restore last good build'], answer: 2, status: 'LAST GOOD BUILD LIVE' },
  { goal: 'Traffic is healthy. Customers are still waiting for an explanation.', items: ['Mark it resolved silently', 'Publish status and next update', 'Email the board only'], answer: 1, status: 'STATUS PUBLISHED' },
]

export class IncidentReview extends FounderStation {
  private response = 0
  private mistakes = 0
  protected get intro() { return 'Support has fifty copies of the same ticket. At least the team ships consistently. Let’s get customers back online.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'incidentreview', name: 'Everything Is Fine', area: 'Crissy Field', type: 'story',
      x: -1801.75, z: -5371, yaw: -1.66, payout: 0, result: 'Beta service restored',
      brief: 'Meet Priya at the Warming Hut and get the service back online.',
    }, 'priya', 'incident', '#ff9c83', 'INCIDENT DESK')
  }

  protected reset() { this.response = this.mistakes = 0 }
  protected open() { this.updateScreen('SEV 1  /  DEGRADED') }

  protected get work(): Omit<Objective, 'title'> {
    return {
      goal: this.hint || steps[this.response].goal, seconds: Math.max(0, 30 - this.clock),
      choices: { items: steps[this.response].items, selected: this.selected }, prompt: 'Apply incident action',
    }
  }

  protected interact() {
    if (this.clock >= 30) return this.fail('The response window expired. Retry from the incident desk.')
    const { items, answer, status, goal } = steps[this.response]
    if (!this.select(items.length)) return
    if (this.selected !== answer) {
      if (++this.mistakes === 3) this.fail('Three wrong responses sent the incident back to the start.')
      else this.reject(goal + ' (' + (3 - this.mistakes) + ' mistakes left.)')
      return
    }
    if (++this.response === steps.length) return this.succeed(status, 'Customers are back. Leave the incident timeline up. The next hire should know what actually happened.')
    this.selected = 0
    this.hint = ''
    this.crew.sound.play('click')
    this.updateScreen(status)
  }
}
