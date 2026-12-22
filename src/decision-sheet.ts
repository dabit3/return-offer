import type { Objective } from './assignment'

export interface DecisionSheet {
  heading: string
  detail?: string
  rows: { label: string, note?: string }[]
  action: string
}

// Short screens get the same decisions and consequences without shrinking a
// whole desktop dashboard (including its touch targets) to fit.
export function decisionSheet(task: Objective): DecisionSheet | undefined {
  if (!task.choices) return
  const { items, devin, sheet, meetup } = task.choices
  const action = task.prompt ?? ''
  const rows = items.map(label => ({ label }))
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
}
