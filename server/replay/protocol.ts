import type { Progress } from '../../src/career.ts'
import type { Ledger } from '../ledger.ts'

export type Phase = 'ready' | 'running' | 'failed'

export interface Batch {
  sequence: number
  action: 'begin' | 'play' | 'retry'
  frames: number[][]
  pitch?: string
  // Only on 'begin': a side job instead of the next mission.
  job?: string
}

export interface ReplayState {
  progress: Progress
  phase: Phase
  playing?: boolean
  // The side job being played. Its attempt is separate from the mission's.
  side?: string
  // Stored only on the displaced campaign until its next accepted batch.
  displaced?: boolean
}

export interface ReplayResult extends ReplayState {
  evicted?: { id: string, sequence: number }
}

// Leaving a mission or side job partway costs an error.
export function settleAttempts({ progress, phase, playing, side }: ReplayState, forgiven = false) {
  const { attempt } = progress
  const scores = progress.side ?? { runs: {}, attempts: {} }
  const active = side ? scores.attempts[side] : attempt
  if (!active || forgiven || phase !== 'running' || !playing || !active.activeMs) return { attempt, side: scores }
  const charged = { ...active, errors: active.errors + 1 }
  return side ? { attempt, side: { ...scores, attempts: { ...scores.attempts, [side]: charged } } }
    : { attempt: { ...attempt!, ...charged }, side: scores }
}

export interface Request extends ReplayState {
  id: string
  now?: number
  batch: Batch
  forgiven?: boolean
  funding?: ReturnType<Ledger['pitch']>
}
