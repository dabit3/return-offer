import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const rounds = [
  {
    goal: 'Which work sample proves they can recover a release?',
    items: ['Viral launch video', 'Rehearsed rollback', 'Three founder references'], answer: 1,
    prompt: 'Shortlist candidate', hint: 'Look for a recovery they’ve actually practiced.',
  },
  {
    goal: 'Make a paid offer for a four-day week.',
    items: ['Full-time with “flexibility”', 'Trial week, unpaid', 'Four days, paid'], answer: 2,
    prompt: 'Send offer', hint: 'Put the actual schedule and pay in the offer.',
  },
]

export class FirstHire extends FounderStation {
  private round = 0
  protected get intro() { return 'The check cleared. You can afford an engineer. You cannot afford to make three engineers’ worth of promises.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'firsthire', name: 'Headcount of One', area: 'Ferry Plaza', type: 'story',
      x: 4942.45, z: -3940.1, yaw: 0.85, payout: 0, result: 'First engineer hired',
      brief: 'Meet Kim at Ferry Plaza and make your first hire.',
    }, 'kim', 'valley', '#83e7bb', 'FIRST HIRE')
  }

  protected reset() { this.round = 0 }
  protected open() { this.updateScreen('WORK SAMPLES  /  01') }

  protected get work(): Omit<Objective, 'title'> {
    const round = rounds[this.round]
    return { goal: this.hint || round.goal, choices: { items: round.items, selected: this.selected }, prompt: round.prompt }
  }

  protected interact() {
    const { items, answer, hint } = rounds[this.round]
    if (!this.select(items.length)) return
    if (this.selected !== answer) return this.reject(hint)
    if (this.round === rounds.length - 1) return this.succeed('OFFER ACCEPTED', 'Signed. I’ve never seen a startup offer with fewer hours in the fine print.')
    this.round++
    this.selected = 0
    this.hint = ''
    this.updateScreen('OFFER TERMS  /  02')
    this.talk('Good eye. June rehearsed a rollback before shipping anything. Now let’s write her an offer she can actually take.')
  }
}
