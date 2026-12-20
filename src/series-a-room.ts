import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const questions = [
  {
    goal: 'Per crew: $500 revenue, $120 cloud, $80 support. Margin?',
    items: ['$380 (76%)', '$300 (60%)', '$500 (100%)'],
    answer: 1, status: 'UNIT ECONOMICS  /  DEFENDED',
    hint: 'Subtract both variable costs from the $500 subscription.',
  },
  {
    goal: '8 of 10 crews renewed; 6 are new. What’s retention?',
    items: ['100% · 14 active', '57% · 8 of 14', '80% · 8 of 10'],
    answer: 2, status: 'RETENTION  /  DEFENDED',
    hint: 'Only the original ten paid crews belong in the renewal cohort.',
  },
  {
    goal: 'They want a bespoke dashboard. What do you actually fund?',
    items: ['Owners + receipts', 'Exclusive dashboards', 'Sales before fixes'],
    answer: 0, status: 'ROADMAP  /  DEFENDED',
    hint: 'Defend the shared roadmap that helps the most crews.',
  },
  {
    goal: 'Choose a term sheet that keeps control and a shared roadmap.',
    items: ['$8M · 20%', '$8M · 51%', '$9M · exclusive'],
    answer: 0, status: 'SERIES A TERM SHEET SIGNED',
    hint: 'Take the lead’s offer without handing over control or the roadmap.',
  },
]

export class SeriesARoom extends FounderStation {
  private question = 0
  protected get intro() {
    return 'The lead investor cleared twenty minutes. Defend the numbers, keep the roadmap yours, and don’t leave without a term sheet.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'seriesaroom', name: 'Series A Room', area: 'Union Square', type: 'story',
      x: 3759, z: -3091, yaw: 0.75, payout: 0, result: 'Series A term sheet signed',
      brief: 'Defend the numbers and roadmap to close the Series A term sheet.',
    }, 'casey', 'equity', '#ffd798', 'SERIES A ROOM')
  }

  protected reset() { this.question = 0 }
  protected open() { this.updateScreen('PARTNER MEETING  /  LIVE') }

  protected get work(): Omit<Objective, 'title'> {
    const { goal, items } = questions[this.question]
    return {
      goal: this.hint || goal, progress: this.question / questions.length,
      choices: { items, selected: this.selected },
      prompt: this.question === questions.length - 1 ? 'Sign term sheet' : 'Answer investors',
    }
  }

  protected interact() {
    const { items, answer, status, hint } = questions[this.question]
    if (!this.select(items.length)) return
    if (this.selected !== answer) return this.reject(hint)
    if (++this.question === questions.length) return this.succeed(status,
      'Eight million for twenty percent. The term sheet is signed, and the roadmap is still yours. Tell the team before you tell the press.')
    this.selected = 0
    this.hint = ''
    this.crew.sound.play('click')
    this.updateScreen(status)
  }
}
