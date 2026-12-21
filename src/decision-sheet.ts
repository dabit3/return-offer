import type { Objective } from './assignment'
import { dealSplit } from './deal'
import { dollars } from './fundraising'

export interface DecisionSheet {
  heading: string
  badge?: string
  detail?: string
  waveform?: NonNullable<NonNullable<Objective['choices']>['recording']>['waveform']
  rows: { label: string, note?: string, checked?: boolean }[]
  action: string
  direct?: boolean
  inactive?: boolean
  dispatch?: boolean
}

export function waveTitle(wave: number) {
  return 'DEMAND SPIKE  /  ' + (wave + 1) + ' OF 2'
}

// Short screens get the same decisions and consequences without shrinking a
// whole desktop dashboard (including its touch targets) to fit.
export function decisionSheet(task: Objective): DecisionSheet | undefined {
  if (!task.choices) return
  const { items, selected, budget, deal, sprint, devin, sheet, meetup, recording } = task.choices
  const action = task.prompt ?? ''
  const rows = items.map(label => ({ label }))
  if (budget) {
    const { stage, lanes, wave } = budget
    const ledger = stage === 'fund' || stage === 'report'
    const detail = task.feedback || task.detail
    return {
      heading: stage === 'rush' ? waveTitle(wave) : task.goal,
      badge: task.seconds === undefined ? undefined : task.seconds.toFixed(1) + 's',
      detail: stage === 'rush' ? [task.goal, '1 IN RESERVE', detail].filter(Boolean).join('\n') : detail,
      rows: lanes.map(({ credits, orders }, i) => {
        const label = items[i] + '  ·  ' + credits + ' cr'
        if (stage === 'rush') {
          const { customer, status } = orders[wave]
          const note = status === 'open' ? (i === selected ? 'SELECTED' : 'OPEN') : status
          return { label: label + '  ·  ' + customer, note }
        }
        const note = (ledger ? orders : [orders[wave]]).map(({ customer, status }, j) =>
          customer + ' ' + (stage === 'fund' && j === credits - 1 && i === selected ? '+ FUND' : status)
        ).join('   /   ')
        return { label, note }
      }),
      action: action || (stage === 'report' ? 'Budget approved' : 'Dispatched'),
      dispatch: stage === 'rush',
      inactive: !action || stage === 'rush' && lanes[selected].orders[wave].status === 'covered',
    }
  }
  if (sprint) {
    const { slots, crews } = sprint
    return {
      heading: 'SPRINT BOARD', badge: slots.length + ' / 2 SLOTS',
      detail: task.feedback || task.detail || sprint.note,
      rows: items.slice(0, -1).map((label, i) => ({
        label, note: i < crews.length ? crews[i] + ' crews' : '+$120k', checked: slots.includes(i),
      })),
      action: items.at(-1)!, direct: true,
    }
  }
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
