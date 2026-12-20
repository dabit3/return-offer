import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const reports = [
  {
    goal: '08:12 · Crew started with yesterday’s list. The new one was stuck in the queue.',
    items: ['Couldn’t sign in', 'Worked from stale data', 'Lost the account'], answer: 1,
    record: '08:12  /  STALE HANDOFF',
  },
  {
    goal: '08:35 · Two leads submitted the same handoff after neither got a receipt.',
    items: ['Duplicate handoff', 'Missing permissions', 'Slow dashboard'], answer: 0,
    record: '08:35  /  DUPLICATE HANDOFF',
  },
  {
    goal: '09:04 · Status was green. The incoming shift still didn’t know who owned the job.',
    items: ['Outage still active', 'Invite never arrived', 'Ownership still unclear'], answer: 2,
    record: '09:04  /  OWNER UNKNOWN',
  },
]

export class MorningAfter extends FounderStation {
  private report = 0
  protected get intro() { return 'We told the board when the service recovered. Three customers at the Ferry Plaza told me when their work recovered. Build their timeline.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'morningafter', name: 'The Morning After', area: 'Ferry Plaza', type: 'story',
      x: 4956, z: -3926, yaw: Math.PI / 4, payout: 0, result: 'Customer timeline reconstructed',
      brief: 'Rebuild the outage timeline from three Ferry Plaza customer reports.',
    }, 'priya', 'valley', '#ffbe86', 'CUSTOMER LOG')
  }

  protected reset() { this.report = 0 }
  protected open() { this.updateScreen('3 REPORTS  /  UNFILED') }

  protected get work(): Omit<Objective, 'title'> {
    const { goal, items } = reports[this.report]
    return {
      goal, progress: this.report / reports.length,
      cue: this.hint ? { text: this.hint, warning: true } : undefined,
      choices: { items, selected: this.selected }, prompt: 'File report',
    }
  }

  protected interact() {
    const { items, answer, record } = reports[this.report]
    if (!this.select(items.length)) return
    if (this.selected !== answer) return this.reject('Log the impact on the crew')
    if (++this.report === reports.length) {
      return this.succeed(record, 'The rollback fixed the server, not the shift change. Kim found a crew that will let us watch a real handoff.')
    }
    this.selected = 0
    this.hint = ''
    this.updateScreen(record)
    this.crew.sound.play('click')
  }
}
