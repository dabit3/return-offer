const baseCrews = { dispatch: 8, shift: 16 }
const pilotCrews = 12
type Fix = keyof typeof baseCrews
export type Sprint = { buyer: false } | { buyer: true, deferred: Fix, crews: number }

export function sprintDemand(renewal?: { days: 30 | 90, first: Fix }) {
  const crews = { ...baseCrews }
  let note = 'Two fixes left on the shared roadmap'
  if (renewal?.days === 30) {
    const open = renewal.first === 'dispatch' ? 'shift' : 'dispatch'
    crews[open] += pilotCrews
    note = '30-day bridge · +' + pilotCrews + ' crews need ' + open + ' help'
  } else if (renewal?.days === 90) {
    note = '90-day renewal · Both pilot crews back online'
  }
  return { crews, note }
}

export function readSprint(value: unknown): Sprint | undefined {
  if (!value || typeof value !== 'object' || !('buyer' in value)) return
  if (value.buyer === false && !('deferred' in value) && !('crews' in value)) return { buyer: false }
  if (value.buyer !== true || !('deferred' in value) || !('crews' in value)) return
  const { deferred, crews } = value
  if (deferred !== 'dispatch' && deferred !== 'shift') return
  // A later replay of The Renewal must not change an already shipped sprint.
  const base = baseCrews[deferred]
  if (crews === base || crews === base + pilotCrews) return { buyer: true, deferred, crews }
}

export function sprintResult(sprint: Sprint) {
  if (!sprint.buyer) return 'Both fixes shipped · No crews waiting · Buyer passed'
  return 'Buyer +$120k · ' + sprint.crews + ' crews waiting on ' + (sprint.deferred === 'dispatch' ? 'dispatch' : 'shift coverage')
}
