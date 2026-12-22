import { readFile } from 'node:fs/promises'
import { parentPort } from 'node:worker_threads'
import { Scene } from 'three'
import { assets, Dialogue, Fundraiser } from './headless'
import { settleAttempts, type ReplayResult, type Request } from './protocol'
import type { Crew } from '../../src/assignment'
import type { Progress } from '../../src/career'
import { City } from '../../src/city'
import { Collision } from '../../src/collision'
import type { Controls } from '../../src/controls'
import { Driving } from '../../src/driving'
import { Marina } from '../../src/marina'
import { Opening } from '../../src/opening'
import { Pitch } from '../../src/pitch'
import { Residence } from '../../src/residence'
import { Runner } from '../../src/runner'
import type { Sound } from '../../src/sound'
import { sideJobs } from '../../src/side-jobs'
import { story } from '../../src/story'
import { storyCourse } from '../../src/story-course'
import { Playback, tick } from '../../src/story-input'

const city = await City.load(async path => new Response(await readFile('public/' + path)))
const map = storyCourse(city)

function crewFor(collision: Collision, controls: Controls, sound: Sound): Crew {
  const scene = new Scene()
  const runner = new Runner(assets, city, collision, sound, { imprint: () => 'gravel' })
  const driving = new Driving(scene, assets, city, collision, runner, sound)
  return { scene, runner, driving, sound, collision, city, assets, controls, groundContacts: new Map() }
}

const marina = new Marina(assets, city, map)
const house = new Residence(crewFor(map, {} as Controls, new Dialogue() as unknown as Sound))

export function start(progress: Progress, side?: string) {
  const collision = new Collision(city, map)
  collision.objects = new Set(map.objects)
  collision.interiors = [...map.interiors]
  const voice = new Dialogue()
  const input = new Playback()
  const crew = crewFor(collision, input as unknown as Controls, voice as unknown as Sound)
  const { runner, scene, sound } = crew
  const index = progress.completed.length
  const assignment = side ? sideJobs[side](crew, { house }) : index ? story[index - 1](crew, marina, house) : undefined
  const opening = assignment ? undefined : new Opening(scene, city, assets, runner, sound, collision)
  const scores = progress.side ??= { runs: {}, attempts: {} }
  const attempt = side ? scores.attempts[side] ??= { activeMs: 0, errors: 0 }
    : progress.attempt ??= { id: assignment?.job.id ?? 'localhost', activeMs: 0, errors: 0 }
  assignment?.start(progress, attempt)
  opening?.start(attempt)
  return { assignment, opening, crew, voice, attempt, input, progress, sequence: 0 }
}

// A new start must wait rather than interrupt a player still sending inputs.
const capacity = 64
const idleMs = 10 * 60_000
const live = new Map<string, { run: ReturnType<typeof start>, updated: number }>()
class Full extends Error {}

export function replay({ id, batch, progress, phase, playing, side, funding, forgiven, now = Date.now() }: Request): ReplayResult | 'restart' {
  let run = live.get(id)?.run
  let evicted: ReplayResult['evicted']
  live.delete(id)
  if (batch.action === 'begin') {
    if (live.size >= capacity) {
      const [oldest, slot] = live.entries().next().value!
      if (now - slot.updated < idleMs) throw new Full()
      evicted = { id: oldest, sequence: slot.run.sequence }
    }
    Object.assign(progress, settleAttempts({ progress, phase, playing, side }, forgiven))
    side = batch.job
    if (side ? !Object.hasOwn(sideJobs, side) || progress.side?.runs[side] : progress.completed.length > story.length) {
      throw new Error('Nothing to score')
    }
    run = start(progress, side)
  } else {
    if (!run && phase !== 'ready' && (side || progress.attempt)) return 'restart'
    if (!run || run.sequence !== batch.sequence || phase === 'ready') throw new Error('No active mission')
    if (batch.action === 'retry') {
      if (phase !== 'failed' || !run.assignment?.retryCheckpoint?.()) throw new Error('No checkpoint')
    } else if (phase !== 'running') throw new Error('Retry required')
  }
  const { input, crew, assignment, opening, attempt, voice } = run
  const state = run.progress
  const job = side ?? progress.attempt!.id
  phase = 'running'
  for (const frame of batch.frames) {
    if (phase !== 'running') throw new Error('Inputs after mission')
    const events = input.read(frame)
    voice.sync(events.cue)
    if (events.funding) {
      if (!(assignment instanceof Pitch) || !assignment.funding) throw new Error('Not awaiting bids')
      const raise = assignment.funding as unknown as Fundraiser
      raise.acknowledge(funding)
    }
    opening?.step(tick, crew.controls)
    assignment?.step(tick, 0)
    voice.tick(tick)
    if (assignment?.status === 'failed') {
      state.failed ??= []
      if (!state.failed.includes(job)) state.failed.push(job)
      phase = 'failed'
    } else if (assignment?.settled || opening?.stage === 'done') {
      if (!attempt.activeMs || state.completed.includes(job)) throw new Error('Invalid clear')
      if (assignment instanceof Pitch && !assignment.venture.receipt) throw new Error('Unsigned pitch')
      const result = { activeMs: Math.round(attempt.activeMs), errors: attempt.errors }
      phase = 'ready'
      if (side) {
        state.side!.runs[side] = result
        delete state.side!.attempts[side]
        continue
      }
      Object.assign(state, assignment?.venture)
      if (assignment?.venture.terms) state.outcome = assignment.alternate ? 'acquired' : 'independent'
      state.completed.push(job)
      state.runs ??= {}
      state.runs[job] = result
      state.attempt = undefined
    }
  }
  if (phase !== 'ready') {
    run.sequence = batch.sequence + 1
    // Only reclaim an idle slot once the replacement has passed replay.
    if (evicted) live.delete(evicted.id)
    live.set(id, { run, updated: now })
  }
  return { progress: state, phase, side: phase === 'ready' ? undefined : side, playing: assignment ? assignment.playing : !opening!.locked,
    ...(phase !== 'ready' && evicted && { evicted }) }
}

parentPort?.on('message', (request: Request | { forget: string[] }) => {
  if ('forget' in request) {
    for (const id of request.forget) live.delete(id)
    return
  }
  try {
    parentPort!.postMessage(replay(request))
  } catch (error) {
    if (error instanceof Full) return parentPort!.postMessage('full')
    if (error instanceof Error) console.warn('Campaign replay rejected:', error.message)
    parentPort!.postMessage(null)
  }
})
