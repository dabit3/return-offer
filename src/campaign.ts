import type { Career, Job, Progress } from './career'
import type { Controls } from './controls'
import type { Fundraiser } from './fundraiser'
import { shareActions } from './fundraiser'
import { reconnectMessage } from './reconnect-notice'
import type { SideScore } from './scoring'
import type { Sound } from './sound'
import { batchSize, capture } from './story-input'
import { type Interruption, unsavedFinish } from './update-notice'

declare const __REPLAY_BUILD__: string
const build = typeof __REPLAY_BUILD__ === 'undefined' ? '' : __REPLAY_BUILD__

const api = './api/campaigns'
const maxSends = 20
// One for a full keepalive budget, one for a timeout, one for the network.
const maxLosses = 3

class Refused extends Error {
  readonly status: number
  constructor(status: number) { super('Verification unavailable'); this.status = status }
}

// What a verified clear carries into later missions. Replaying a mission can change these in the save, but not on the server.
export type Choices = Pick<Progress, 'company' | 'renewal' | 'sprint' | 'outcome' | 'terms'>

interface Status {
  id: string
  sequence: number
  completed: number
  phase: 'ready' | 'running' | 'failed'
  restart?: Career['state']['attempt']
  performance: Career['performance']
  link: string | null
  side?: SideScore
  failed?: string[]
  choices?: Choices
  build?: string
  update?: boolean
  forgiven?: boolean
}

class Diverged extends Error {}
// The server read the inputs and turned them down. Sending them again won't help.
const refusals = [400, 403, 404, 410, 413, 415, 422]
const refused = (error: unknown) => error instanceof Refused && refusals.includes(error.status)
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function request(path: string, body?: object, patience = body ? 20_000 : 5000, keepalive = true): Promise<Status> {
  const response = await fetch(api + path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(build && { 'X-Replay-Build': build }) },
    body: JSON.stringify(body), keepalive, signal: AbortSignal.timeout(patience),
  } : { signal: AbortSignal.timeout(patience) })
  if (!response.ok) throw new Refused(response.status)
  return response.json()
}

export const replayPrompt = (count: number) =>
  count === 1 ? 'Replay 1 finished mission to verify it.' : 'Replay ' + count + ' finished missions to verify them.'

export class Campaign {
  private status?: Status
  private queue = Promise.resolve()
  private frames: number[][] = []
  private action: 'begin' | 'retry' | 'play' = 'begin'
  private ended = 0
  private job?: Job
  private pitch?: string
  // Missions verified before the last one that ended with its upload under way.
  private sentAfter?: number
  message = 'This is a local score. Only a new, verified playthrough can be shared.'
  recording = false
  notice?: Interruption | { kind: 'message' }
  get online() { return !!this.status }
  get needsRestart() { return !!this.status?.restart }
  get side() { return this.status?.side }
  // The server decides whether the job just played counts.
  verifying(job: Job) { return this.online && this.job === job }
  restarts(job: Job) { return this.status?.restart?.id === job.id }
  // The finale was on its way to the server, but no reply says whether it arrived.
  private awaitsLink(career: Career) {
    return !this.status && career.stored && this.sentAfter === career.jobs.filter(job => job.type === 'story').length - 1
  }
  get choices(): Choices | undefined {
    const choices = this.status?.choices
    if (!choices) return
    const { company, renewal, sprint, outcome, terms } = choices
    return { company, renewal, sprint, outcome, terms }
  }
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

  // The server already counted this interruption, or forgave it.
  adoptRestart(career: Career) {
    const restart = this.status?.restart
    return !!restart && career.adoptAttempt(restart)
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
      if (build && status.build && status.build !== build) {
        this.notice = { kind: 'message' }
        this.message = 'The score server is still finishing an update. Reload in a minute to keep verifying.'
        return
      }
      if (!this.recover(career, status)) {
        if (!career.matchesScore(status.completed, status.performance) &&
            !career.restoreClears(status.completed, status.performance, status.sequence)) {
          if (!career.catchUp(status.completed, status.performance, status.restart)) return
        } else if (status.restart) {
          if (status.restart.id !== career.next?.id) return
          state.attempt = status.restart
        } else if (status.phase === 'ready') {
          // The server never saw this attempt begin, so its clock starts at zero.
          state.attempt = undefined
        }
      }
      career.matchFailures(status.completed, status.failed ?? [])
      career.adoptSide(status.side)
      status.restart = undefined
      this.status = status
      state.campaign = status.id
    } catch { /* Scoring and saves keep working without a verification server. */ }
    finally { clearTimeout(notice) }
  }

  begin(job: Job, career: Career, sound: Sound, checkpoint = false) {
    this.job = undefined
    if (!this.status || (job.type === 'gig' ? this.side?.runs[job.id] : job !== career.next || this.status.link)) return
    const { restart } = this.status
    if (restart) {
      if ((restart.id !== job.id && job.type === 'story') || checkpoint) return
      career.adoptAttempt(restart)
      this.status.restart = undefined
      this.queue = Promise.resolve()
    }
    this.job = job
    this.action = checkpoint ? 'retry' : 'begin'
    this.sentAfter = undefined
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
    const side = this.job?.type === 'gig' ? this.job.id : undefined
    const job = action === 'begin' ? side : undefined
    this.frames = []
    this.pitch = undefined
    this.action = 'play'
    // Start keepalive now: on pagehide the page may never run another callback.
    // A server-requested restart replaces the cursor. Discard responses and
    // retries from the old simulation even if it reused this sequence.
    const cursor = this.status
    if (end === 'ready' && !side) this.sentAfter = cursor.completed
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
          return await request('/' + id, { sequence, action, frames, pitch, job }, undefined, !losses)
        } catch (error) {
          // 409: out of order, or still replaying. 429: ahead of real time.
          // Both can clear once earlier batches settle. Resend a lost upload
          // without waiting, because later batches can't queue until it lands.
          const early = error instanceof Refused && (error.status === 409 || error.status === 429)
          if (early) await earlier
          else losses++
          if (this.status !== cursor || ((early || losses > 1) && await superseded())) return
          if (sends === maxSends || losses === maxLosses) throw error
          await wait(1000)
        }
      }
    }
    const upload = send()
    this.queue = Promise.all([this.queue, upload]).then(([, status]) => {
      if (!status || this.status !== cursor) return
      if (status.update) return this.interrupt(status, 'update', sound)
      if (status.restart) {
        this.status = status
        this.frames = []
        this.pitch = undefined
        this.recording = sound.storyClock = false
        this.notice = { kind: 'replay', completed: status.completed, forgiven: !!status.forgiven }
        return
      }
      if (!status.id || status.phase !== (end ?? 'running')) throw new Diverged('Replay diverged')
      Object.assign(cursor, status, { sequence: cursor.sequence })
    }).catch(error => {
      if (this.status !== cursor) return
      this.disconnect(sound)
      if (refused(error) || error instanceof Diverged) return this.stop()
      this.notice = { kind: 'message' }
      this.message = reconnectMessage
      void this.reconnect(id, sound)
    })
  }

  private disconnect(sound: Sound) {
    this.status = undefined
    this.frames = []
    this.pitch = undefined
    this.recording = sound.storyClock = false
  }

  private stop() {
    this.sentAfter = undefined
    this.notice = { kind: 'message' }
    this.message = 'Verification stopped. Your progress is saved here. Reload to replay what wasn’t verified.'
  }

  private interrupt(status: Status, kind: Interruption['kind'], sound: Sound) {
    this.disconnect(sound)
    if (!status.link) this.sentAfter = undefined
    this.notice = { kind, completed: status.completed, forgiven: !!status.forgiven, ...(status.link && { finished: true }) }
    this.message = 'Reload to keep your verified run going. Your progress is saved here.'
  }

  // An update takes the server away for a moment. Find out what it kept before
  // asking the player to do anything.
  private async reconnect(id: string, sound: Sound) {
    for (let delay = 2000; ; delay = Math.min(delay * 2, 30_000)) {
      await wait(delay)
      try {
        const status = await request('/' + id)
        if (status.id !== id) return this.stop()
        const updated = !!build && !!status.build && status.build !== build
        return this.interrupt(status, updated ? 'update' : 'restart', sound)
      } catch (error) {
        if (refused(error)) return this.stop()
      }
    }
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
      if (!status?.link || !career.matchesScore(status.completed, status.performance) || !career.matchesSide(status.side)) {
        if (!status && !career.stored && career.state.campaign) {
          notice.textContent = unsavedFinish
          return
        }
        if (this.awaitsLink(career)) {
          section.classList.add('unconfirmed')
          notice.textContent = 'The score server didn’t confirm this finish. Reload, then check Career for a score link.'
          const row = document.createElement('div')
          const reload = document.createElement('button')
          reload.className = 'primary'
          reload.textContent = 'Reload to check'
          reload.onclick = () => location.reload()
          row.append(reload)
          section.append(row)
          return
        }
        notice.textContent = career.unverified ? replayPrompt(career.unverified) : this.message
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
