import { readFile } from 'node:fs/promises'
import { Group, Scene, Texture } from 'three'
import { expect, it, vi } from 'vitest'
import { Dialogue } from '../server/replay/headless'
import { Replay } from '../server/replay/client'
import type { Crew } from '../src/assignment'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import type { Controls } from '../src/controls'
import type { Footprints } from '../src/footprints'
import type { Point } from '../src/math'
import { Runner } from '../src/runner'
import { SeriesARoom } from '../src/series-a-room'
import type { Sound } from '../src/sound'
import { storyCourse } from '../src/story-course'
import { batchSize, capture, tick } from '../src/story-input'

vi.mock('../src/actors', () => ({
  laptop: () => new Group(),
  Actor: class {
    root = new Group()
    model = new Group()
    position = this.root.position
    constructor() {
      this.model.add(...['Spine02', 'RightHand', 'Head', 'LeftToeBase', 'RightToeBase', 'RightArm']
        .map(name => Object.assign(new Group(), { name })))
    }
    place(city: City, p: Point) { this.position.set(p.x, city.ground(p), p.z) }
    pose() {}
    locomotion() {}
    animate() {}
  },
}))
vi.mock('../src/reach', () => ({ gripBar: () => vi.fn(), supportLaptop: () => vi.fn() }))

const save = () => ({ completed: Array.from({ length: 20 }, (_, i) => 'story' + i), discovered: [] })

async function local() {
  const city = await City.load(async path => new Response(await readFile('public/' + path)))
  const map = storyCourse(city)
  const collision = new Collision(city, map)
  collision.objects = new Set(map.objects)
  collision.interiors = [...map.interiors]
  const sound = new Dialogue()
  const controls = {
    forward: 0, side: 0, turn: 0, lookX: 0, lookY: 0, zoom: 0, sprint: false, act: false,
    get steering() { return this.side },
    pressed(...codes: string[]) { return this.act && codes.includes('KeyE') },
    down: () => false,
  }
  const assets = { wardrobe: () => ({}), textures: new Proxy({}, { get: () => new Texture() }) }
  const crew = { scene: new Scene(), controls, sound, assets, city, collision } as unknown as Crew
  crew.runner = new Runner(crew.assets, city, collision, sound as unknown as Sound, { imprint: () => 'gravel' } as unknown as Footprints)
  const mission = new SeriesARoom(crew)
  mission.start(save())

  const tape: number[][] = []
  let spoken = 0
  let line = sound.line
  const step = () => {
    if (line !== sound.line) [line, spoken] = [sound.line, 0]
    const cue = Number(!!line && spoken >= line.duration)
    tape.push(capture(controls as unknown as Controls, cue, false))
    sound.sync(cue)
    mission.step(tick, 0)
    sound.tick(tick)
    spoken += tick
  }
  return { mission, controls, tape, step }
}

it.each(['clear', 'checkpoint retry'])('replays the same score in the worker as in play: %s', async route => {
  const { mission, controls, tape, step } = await local()
  const until = (done: () => boolean) => {
    for (let i = 0; i < 90 * 60 && !done(); i++) step()
    expect(done(), JSON.stringify(mission.objective)).toBe(true)
  }
  const follow = (done: () => boolean) => until(() => {
    const text = mission.objective?.cue?.text ?? ''
    controls.side = /LEFT OR RIGHT|(SWING|NUDGE) LEFT/.test(text) ? -1 : /(SWING|NUDGE) RIGHT/.test(text) ? 1 : 0
    controls.act = /WANTS|LEAVING .* (GROWTH|MOAT|TEAM)$/.test(text) && tape.length % 12 === 0
    return done()
  })

  controls.forward = 1
  until(() => mission.objective?.prompt === 'Start projector')
  controls.forward = 0
  controls.act = true
  step()
  controls.act = false
  let retried = Infinity
  if (route !== 'clear') {
    follow(() => !!mission.objective?.goal.startsWith('Ask 3/3'))
    controls.side = 0
    controls.act = false
    until(() => mission.status === 'failed')
    retried = tape.length
    expect(mission.retryCheckpoint()).toBe(true)
    expect(mission.objective?.goal).toContain('Ask 3/3')
  }
  follow(() => mission.settled)

  const worker = new Replay()
  try {
    let state = { progress: save(), phase: 'ready' } as Awaited<ReturnType<Replay['play']>> & object
    let sequence = 0
    for (let i = 0; i < tape.length;) {
      const end = Math.min(i + batchSize, i < retried ? retried : Infinity)
      const action = !i ? 'begin' : i === retried ? 'retry' : 'play'
      const result = await worker.play({ ...state, id: route, batch: { action, sequence, frames: tape.slice(i, end) } })
      if (result === 'restart') throw Error('Worker lost the mission')
      state = result
      i = end
      sequence++
      if (i === retried) expect(state.phase).toBe('failed')
    }
    const { activeMs, errors } = mission.attempt
    expect(errors).toBeGreaterThanOrEqual(route === 'clear' ? 0 : 1)
    expect(state.phase).toBe('ready')
    expect(state.progress.runs).toEqual({ seriesaroom: { activeMs: Math.round(activeMs), errors } })
  } finally { worker.close() }
}, 30_000)
