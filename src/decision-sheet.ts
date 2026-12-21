import type { Objective } from './assignment'
import { dealSplit } from './deal'
import { dollars } from './fundraising'

export interface DecisionSheet {
  heading: string
  detail?: string
  waveform?: NonNullable<NonNullable<Objective['choices']>['recording']>['waveform']
  rows: { label: string, note?: string }[]
  action: string
}

// Short screens get the same decisions and consequences without shrinking a
// whole desktop dashboard (including its touch targets) to fit.
export function decisionSheet(task: Objective): DecisionSheet | undefined {
  if (!task.choices) return
  const { items, deal, devin, sheet, meetup, recording } = task.choices
  const action = task.prompt ?? ''
  const rows = items.map(label => ({ label }))
  if (deal) {
    const payouts = (['independent', 'acquired'] as const).map((path, index) => {
      const { founder, team, teamDays } = dealSplit(path, deal.terms)
      return (index ? 'Apex' : 'Series B') + '   You ' + dollars(founder) + '   Team ' + dollars(team) +
        (teamDays ? ' · Day ' + teamDays : ' · Today')
    })
    const notes = deal.locked ? ['Keep control', 'Hand over control'] : ['Team waits 90 days', 'Smaller founder cut']
    return { heading: payouts[0], detail: payouts[1], rows: items.map((label, i) => ({ label, note: notes[i] })), action }
  }
  if (devin) return {
    heading: devin.message[0], detail: [devin.message[1], ...devin.patch ?? []].join('\n'), rows, action,
  }
  if (sheet) return {
    heading: sheet.question, rows: items.map((label, i) => ({ label, note: sheet.rows?.[i].join('  ·  ') })), action,
  }
  if (meetup) return {
    heading: meetup.question, rows, action,
    detail: meetup.screen === 'post'
      ? 'Humbled to announce that following my first exit, I’m now writing small checks. Thrilled to be backing @Isaac. My DMs are open.'
      : meetup.screen === 'books' ? 'Find the signed agreement in Zero to One.' : 'Extension sale   +$2,000.00',
  }
  if (recording) return { heading: recording.question, waveform: recording.waveform, rows, action }
}
