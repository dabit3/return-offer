import type { Progress } from '../../src/career.ts'
import type { Ledger } from '../ledger.ts'

export type Phase = 'ready' | 'running' | 'failed'

export interface Batch {
  sequence: number
  action: 'begin' | 'play' | 'retry'
  frames: number[][]
  pitch?: string
}

export interface ReplayState {
  progress: Progress
  phase: Phase
  playing?: boolean
}

export function restartAttempt({ progress, phase, playing }: ReplayState, forgiven = false) {
  const attempt = progress.attempt
  if (!attempt) return
  const abandoned = !forgiven && phase === 'running' && playing && attempt.activeMs > 0
  return { ...attempt, errors: attempt.errors + (abandoned ? 1 : 0) }
}

export interface Request extends ReplayState {
  id: string
  batch: Batch
  forgiven?: boolean
  funding?: ReturnType<Ledger['pitch']>
}
