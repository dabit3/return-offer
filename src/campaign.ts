import type { Career, Job } from './career'
import type { Controls } from './controls'
import type { Fundraiser } from './fundraiser'
import { shareActions } from './fundraiser'
import type { Sound } from './sound'
import { batchSize, capture } from './story-input'

const api = './api/campaigns'
const maxSends = 20
// One for a full keepalive budget, one for a timeout, one for the network.
const maxLosses = 3

class Refused extends Error {
  readonly status: number
  constructor(status: number) { super('Verification unavailable'); this.status = status }
}

interface Status {
  id: string
  sequence: number
  completed: number
  phase: 'ready' | 'running' | 'failed'
  restart?: Career['state']['attempt']
  performance: Career['performance']
  link: string | null
}

async function request(path: string, body?: object, patience = body ? 20_000 : 5000, keepalive = true): Promise<Status> {
  const response = await fetch(api + path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), keepalive, signal: AbortSignal.timeout(patience),
  } : { signal: AbortSignal.timeout(patience) })
  if (!response.ok) throw new Refused(response.status)
  return response.json()
}

export class Campaign {
  private status?: Status
  private queue = Promise.resolve()
  private frames: number[][] = []
  private action: 'begin' | 'retry' | 'play' = 'begin'
  private ended = 0
  private pitch?: string
  private message = 'This is a local score. Only a new, verified playthrough can be shared.'
  recording = false
  get online() { return !!this.status }
  get needsRestart() { return !!this.status?.restart }
  get uploaded() { return this.queue }
  get submittedSequence() {
    return !this.recording && this.action === 'play' && !this.needsRestart ? this.status?.sequence : undefined
  }

  static async startRun() {
    try {
      const { id } = await request('', {})
      if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) return
      // A browser blocking the owner cookie can create a run but can't resume it.
      const status = await request('/' + id)
      if (status.id === id && status.phase === 'ready' && status.sequence === 0 &&
          status.completed === 0 && !status.link) return id
    } catch { /* Leave the current career selected if verification is unavailable. */ }
  }

  recover(career: Career, status = this.status) {
    if (!status?.restart || !career.canRetryClear(status.restart.id, status.completed, status.performance)) return false
    career.state.attempt = status.restart
    career.state.assignment = status.restart.id
    return true
  }

  confirms(career: Career) {
    const status = this.status
    return status?.phase === 'ready' && status.id === career.state.campaign && !status.restart &&
      career.matchesScore(status.completed, status.performance)
  }

  async connect(career: Career, onWait = () => {}) {
    const { state } = career
    if (!state.campaign && career.jobs.some(job => job.type === 'story' && career.done(job))) return
    const notice = state.campaign ? setTimeout(onWait, 1500) : undefined
    try {
      // After a reload, the server answers once it has replayed the last page's
      // uploads. A new replay worker can take 30 seconds for the first one.
      const status = state.campaign ? await request('/' + state.campaign, undefined, 35_000) : await request('', {})
      if (!status.id || (state.campaign && status.id !== state.campaign)) return
      // When the server is ready, none of this mission's input reached it.
      // Drop the time and errors counted here, or the scores would never match.
      const job = career.jobs.filter(job => job.type === 'story')[status.completed]
      if (job && status.phase === 'ready') status.restart ??= { id: job.id, activeMs: 0, errors: 0 }
      if (!this.recover(career, status)) {
        if (!career.matchesScore(status.completed, status.performance) &&
            !career.restoreClears(status.completed, status.performance, status.sequence)) return
        if (status.restart) {
          if (status.restart.id !== career.next?.id) return
          state.attempt = status.restart
        }
      }
      status.restart = undefined
      this.status = status
      state.campaign = status.id
    } catch { /* Scoring and saves keep working without a verification server. */ }
    finally { clearTimeout(notice) }
  }

  begin(job: Job, career: Career, sound: Sound, checkpoint = false) {
    if (!this.status || job !== career.next) return
    if (this.status.restart) {
      if (this.status.restart.id !== job.id || checkpoint) return
      career.state.attempt = this.status.restart
      this.status.restart = undefined
      this.queue = Promise.resolve()
    }
    this.action = checkpoint ? 'retry' : 'begin'
    this.ended = sound.endedCues
    this.recording = sound.storyClock = true
  }

  input(controls: Controls, sound: Sound, funding?: Fundraiser) {
    if (!this.recording) return
    const ready = !!funding && !funding.pending
    if (ready) this.pitch = funding.attemptId
    const cue = Number(this.ended !== sound.endedCues) + (sound.speaking && !sound.line ? 2 : 0)
    this.frames.push(capture(controls, cue, ready))
    this.ended = sound.endedCues
  }

  flush(sound: Sound, end?: Status['phase']) {
    if (!this.recording || !this.status) return
    if (end) this.recording = sound.storyClock = false
    if (!this.frames.length || (!end && this.frames.length < batchSize)) return
    const { frames, action, pitch } = this
    this.frames = []
    this.pitch = undefined
    this.action = 'play'
    // Start keepalive now: on pagehide the page may never run another callback.
    // A server-requested restart replaces the cursor. Discard responses and
    // retries from the old simulation even if it reused this sequence.
    const cursor = this.status
    const { id } = cursor
    const sequence = cursor.sequence++
    const earlier = this.queue
    // Only the most recent batch is replayable. A later commit proves the
    // server accepted this sequence; its own response will update the UI.
    const superseded = async () => {
      if (cursor.sequence <= sequence + 1) return false
      const current = await request('/' + id).catch(() => undefined)
      return current?.id === id && current.sequence > sequence + 1
    }
    const send = async () => {
      let losses = 0
      for (let sends = 1; this.status === cursor; sends++) {
        try {
          // Browsers refuse keepalive bodies beyond 64 KiB in flight.
          return await request('/' + id, { sequence, action, frames, pitch }, undefined, !losses)
        } catch (error) {
          // 409: out of order, or still replaying. 429: ahead of real time.
          // Both can clear once earlier batches settle. Resend a lost upload
          // without waiting, because later batches can't queue until it lands.
          const early = error instanceof Refused && (error.status === 409 || error.status === 429)
          if (early) await earlier
          else losses++
          if (this.status !== cursor || ((early || losses > 1) && await superseded())) return
          if (sends === maxSends || losses === maxLosses) throw error
          await new Promise(resolve => setTimeout(resolve, 1000))
        }
      }
    }
    const upload = send()
    this.queue = Promise.all([this.queue, upload]).then(([, status]) => {
      if (!status || this.status !== cursor) return
      if (status.restart) {
        this.status = status
        this.frames = []
        this.pitch = undefined
        this.recording = sound.storyClock = false
        return
      }
      if (!status.id || status.phase !== (end ?? 'running')) throw new Error('Replay diverged')
      Object.assign(cursor, status, { sequence: cursor.sequence })
    }).catch(() => {
      if (this.status !== cursor) return
      this.status = undefined
      this.recording = sound.storyClock = false
      this.message = 'Verification stopped. Your score is saved locally, but can’t be shared.'
    })
  }

  panel(career: Career) {
    if (!this.needsRestart && !career.state.completed.includes('returnoffer')) return
    const section = document.createElement('section')
    section.className = 'campaign'
    const notice = document.createElement('p')
    notice.setAttribute('aria-live', 'polite')
    notice.textContent = 'Checking your campaign…'
    section.append(notice)
    if (this.needsRestart) {
      notice.textContent = 'The verification server lost this mission. Restart it to keep your verified score.'
      return section
    }
    void this.queue.then(() => {
      const status = this.status
      const score = career.performance
      if (!status?.link || status.performance.score !== score.score ||
          status.performance.activeMs !== score.activeMs || status.performance.errors !== score.errors) {
        notice.textContent = this.message
        return
      }
      notice.textContent = 'Verified finish · Your public score does not include your name or save.'
      const row = document.createElement('div')
      row.append(...shareActions(status.link, 'View public score', 'Campaign score link'))
      section.prepend(row)
    })
    return section
  }
}
