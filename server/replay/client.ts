import { Worker } from 'node:worker_threads'
import { resolve } from 'node:path'
import { Invalid } from '../ledger.ts'
import type { ReplayState, Request } from './protocol.ts'

// One city per server, off the HTTP thread. Give the worker neither signing
// credentials nor DB handles. Serialize batches to preserve input order.
export class Replay {
  private worker?: Worker
  private pending = 0
  private queue = Promise.resolve()

  forget(ids: string[]) {
    // Evict after any accepted batches, without interrupting other players.
    if (ids.length) void this.queue.then(() => this.worker?.postMessage({ forget: ids }))
  }

  async play(request: Request) {
    if (this.pending >= 64) throw new Invalid(503)
    this.pending++
    const turn = this.queue.then(() => this.send(request))
    this.queue = turn.then(() => {}, () => {})
    try { return await turn } finally { this.pending-- }
  }

  private send(request: Request) {
    // A new worker loads the city before its first replay.
    const patience = this.worker ? 15_000 : 30_000
    const worker = this.worker ??= new Worker(resolve('.replay/worker.js'), { env: {}, execArgv: [] })
    return new Promise<ReplayState | 'restart'>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(limit)
        worker.off('exit', failed).off('error', failed).off('message', receive)
      }
      const failed = () => {
        cleanup()
        this.close()
        reject(new Invalid(503))
      }
      const receive = (value: ReplayState | 'restart' | null) => {
        cleanup()
        if (value) resolve(value)
        else reject(new Invalid(422))
      }
      const limit = setTimeout(failed, patience)
      worker.once('exit', failed).once('error', failed).once('message', receive)
      worker.postMessage(request)
    })
  }

  close() {
    void this.worker?.terminate()
    this.worker = undefined
  }
}
