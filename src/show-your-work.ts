import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const evidence = [
  {
    goal: 'Find the signed handoff receipt for sample H-204.',
    items: ['H-240 receipt', 'H-204 receipt', 'H-204 view'],
    answer: 1, status: 'H-204  /  RECEIPT MATCHED',
    hint: 'The buyer sampled H-204 and asked for the receipt, not a view.',
  },
  {
    goal: 'Prove who could open H-204, without revealing its contents.',
    items: ['Log + role grant', 'Public link', 'Screenshot'],
    answer: 0, status: 'H-204  /  ACCESS VERIFIED',
    hint: 'Show the audit event and the role that authorized it.',
  },
  {
    goal: 'Prove H-204 expires after 30 days, including backups.',
    items: ['Hide from search', 'Policy memo', 'Purge + expiry log'],
    answer: 2, status: 'H-204  /  RETENTION VERIFIED',
    hint: 'Show execution evidence for both storage tiers, not just a written policy.',
  },
]

export class ShowYourWork extends FounderStation {
  private check = 0
  protected get intro() {
    return 'The buyer pulled sample H-204 at random. No slide deck. Trace the record and show them the controls doing their job.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'showyourwork', name: 'Show Your Work', area: 'Ferry Plaza', type: 'story',
      x: 4944, z: -3897, yaw: Math.PI / 4, payout: 0, result: 'Enterprise readiness verified',
      brief: 'Trace the buyer’s sample handoff and verify its access and retention controls.',
    }, 'toni', 'incident', '#96dbed', 'ENTERPRISE REVIEW')
  }

  protected reset() { this.check = 0 }
  protected open() { this.updateScreen('SAMPLE  /  H-204') }

  protected get work(): Omit<Objective, 'title'> {
    const { goal, items } = evidence[this.check]
    return {
      goal: this.hint || goal, progress: this.check / evidence.length,
      choices: { items, selected: this.selected }, prompt: 'Submit evidence',
    }
  }

  protected interact() {
    const { items, answer, status, hint } = evidence[this.check]
    if (!this.select(items.length)) return
    if (this.selected !== answer) return this.reject(hint)
    if (++this.check === evidence.length) return this.succeed(status,
      'The buyer signed off. Bring the renewal data and this review to the Series A room. They’ll want to see what scales.')
    this.selected = 0
    this.hint = ''
    this.crew.sound.play('click')
    this.updateScreen(status)
  }
}
