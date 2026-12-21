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

export interface Request extends ReplayState {
  id: string
  batch: Batch
  funding?: ReturnType<Ledger['pitch']>
}
