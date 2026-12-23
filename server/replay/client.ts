import { Worker } from 'node:worker_threads'
import { Invalid } from '../ledger.ts'
import { replayBuild, workerFile } from './build.ts'
import type { ReplayResult, Request } from './protocol.ts'

// One city per server, off the HTTP thread. Give the worker neither signing
// credentials nor DB handles. Serialize batches to preserve input order.
export class Replay {
  private worker?: Worker
  private hash?: string
  private file: string
  private pending = 0
  private queue = Promise.resolve()

  constructor(file = workerFile) { this.file = file }

  get build() { return this.hash ??= replayBuild(this.file) }

  // A rebuild can replace the file while this server runs. Identify what the worker loads.
  private spawn() {
    this.hash = replayBuild(this.file)
    const worker = new Worker(this.file, { env: {}, execArgv: [] })
    // An upload can be turned away before anyone listens for a failed start.
    return worker.on('error', () => { if (this.worker === worker) this.worker = this.hash = undefined })
  }

  forget(ids: string[]) {
    // Evict after any accepted batches, without interrupting other players.
    if (ids.length) void this.queue.then(() => this.worker?.postMessage({ forget: ids }))
  }

  play(request: Request): Promise<ReplayResult | 'restart'>
  play(request: Request, build?: string): Promise<ReplayResult | 'restart' | 'update'>
  async play(request: Request, build?: string) {
    if (this.pending >= 64) throw new Invalid(503)
    this.pending++
    const turn = this.queue.then(() => this.send(request, build))
    this.queue = turn.then(() => {}, () => {})
    try { return await turn } finally { this.pending-- }
  }

  private async send(request: Request, build?: string) {
    // A new worker loads the city before its first replay.
    const patience = this.worker ? 15_000 : 30_000
    const worker = this.worker ??= this.spawn()
    // The worker may have loaded a newer build than the one this upload was checked against.
    if (build && build !== this.hash) return 'update' as const
    return new Promise<ReplayResult | 'restart'>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(limit)
        worker.off('exit', failed).off('error', failed).off('message', receive)
      }
      const failed = () => {
        cleanup()
        this.close()
        reject(new Invalid(503))
      }
      const receive = (value: ReplayResult | 'restart' | 'full' | null) => {
        cleanup()
        if (value === 'full') reject(new Invalid(429))
        else if (value) resolve(value)
        else reject(new Invalid(422))
      }
      const limit = setTimeout(failed, patience)
      worker.once('exit', failed).once('error', failed).once('message', receive)
      worker.postMessage(request)
    })
  }

  close() {
    void this.worker?.terminate()
    this.worker = this.hash = undefined
  }
}
