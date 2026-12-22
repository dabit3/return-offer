import { readFile } from 'node:fs/promises'
import { parentPort } from 'node:worker_threads'
import { Scene } from 'three'
import { assets, Dialogue, Fundraiser } from './headless'
import { restartAttempt, type ReplayState, type Request } from './protocol'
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

export function start(progress: Progress) {
  const collision = new Collision(city, map)
  collision.objects = new Set(map.objects)
  collision.interiors = [...map.interiors]
  const voice = new Dialogue()
  const input = new Playback()
  const crew = crewFor(collision, input as unknown as Controls, voice as unknown as Sound)
  const { runner, scene, sound } = crew
  const index = progress.completed.length
  const assignment = index ? story[index - 1](crew, marina, house) : undefined
  const opening = index ? undefined : new Opening(scene, city, assets, runner, sound, collision)
  const attempt = progress.attempt ??= { id: assignment?.job.id ?? 'localhost', activeMs: 0, errors: 0 }
  assignment?.start(progress, attempt)
  opening?.start(attempt)
  return { assignment, opening, crew, voice, attempt, input, progress, sequence: 0 }
}

// Keep only live physics state in memory. The database keeps the counters,
// so evicting an idle attempt never resets its time or its failures.
const live = new Map<string, ReturnType<typeof start>>()

export function replay({ id, batch, progress, phase, playing, funding, forgiven }: Request): ReplayState | 'restart' {
  let run = live.get(id)
  live.delete(id)
  if (batch.action === 'begin') {
    progress.attempt = restartAttempt({ progress, phase, playing }, forgiven)
    run = start(progress)
  } else {
    if (!run && phase !== 'ready' && progress.attempt) return 'restart'
    if (!run || run.sequence !== batch.sequence || phase === 'ready') throw new Error('No active mission')
    if (batch.action === 'retry') {
      if (phase !== 'failed' || !run.assignment?.retryCheckpoint?.()) throw new Error('No checkpoint')
    } else if (phase !== 'running') throw new Error('Retry required')
  }
  const { input, crew, assignment, opening, attempt, voice } = run
  const state = run.progress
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
      if (!state.failed.includes(attempt.id)) state.failed.push(attempt.id)
      phase = 'failed'
    } else if (assignment?.settled || opening?.stage === 'done') {
      if (!attempt.activeMs || state.completed.includes(attempt.id)) throw new Error('Invalid clear')
      if (assignment instanceof Pitch && !assignment.venture.receipt) throw new Error('Unsigned pitch')
      Object.assign(state, assignment?.venture)
      if (assignment?.venture.terms) state.outcome = assignment.alternate ? 'acquired' : 'independent'
      state.completed.push(attempt.id)
      state.runs ??= {}
      state.runs[attempt.id] = { activeMs: Math.round(attempt.activeMs), errors: attempt.errors }
      state.attempt = undefined
      phase = 'ready'
    }
  }
  if (phase !== 'ready') {
    run.sequence = batch.sequence + 1
    if (live.size >= 32) live.delete(live.keys().next().value!)
    live.set(id, run)
  }
  return { progress: state, phase, playing: assignment ? assignment.playing : !opening!.locked }
}

parentPort?.on('message', (request: Request | { forget: string[] }) => {
  if ('forget' in request) {
    for (const id of request.forget) live.delete(id)
    return
  }
  try {
    parentPort!.postMessage(replay(request))
  } catch (error) {
    if (error instanceof Error) console.warn('Campaign replay rejected:', error.message)
    parentPort!.postMessage(null)
  }
})
