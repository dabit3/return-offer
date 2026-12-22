import { Group, Scene } from 'three'
import { expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import { Podcast } from '../src/podcast'
import type { Residence } from '../src/residence'
import { Sound } from '../src/sound'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    place() {}
    pose() {}
    sitAtTable() {}
  },
}))

function recording(fps: number, skipBriefing = true) {
  const position = { x: 0, z: 0, yaw: 0 }
  const house = {
    point: () => position, seat: () => position, yaw: 0,
    studio: { live: vi.fn(), pointMic: vi.fn() },
  }
  const sound = new Sound()
  sound.score = vi.fn()
  const controls = { steering: 0, lookX: 0, pressed: () => true }
  const runner = { position, travel() {}, sitAtTable() {}, pose() {}, move() {}, look() {} }
  const crew = { controls, runner, sound, scene: new Scene(), collision: { objects: new Set() } }
  const mission = new Podcast(crew as unknown as Crew, house as unknown as Residence)
  mission.start({ completed: [], discovered: [] })
  if (skipBriefing) sound.clear()
  function tick(steering = 0, drag = 0) {
    controls.steering = steering
    controls.lookX = drag
    mission.step(1 / fps, 0)
    sound.update(1 / fps, position, true)
    return mission.objective?.boom
  }
  tick()
  return { mission, sound, tick, runner }
}

it('times the walk and boom controls, but not waiting at the mic for Toni', () => {
  const { mission, sound, tick, runner } = recording(20, false)
  const mic = runner.position
  runner.position = { ...mic, x: 5 }
  tick()
  expect(mission.attempt.activeMs).toBe(50)
  runner.position = mic
  for (let i = 0; i < 10; i++) tick()
  expect(sound.speaking).toBe(true)
  expect(mission.attempt.activeMs).toBe(50)
  sound.clear()
  tick()
  tick()
  expect(mission.attempt.activeMs).toBe(100)
})

it('freezes the boom and the clock while a queued take is loading', () => {
  const { mission, sound, tick } = recording(20)
  const pending = vi.spyOn(sound, 'update').mockImplementation(() => {})
  for (let i = 0; i < 40 && !sound.speaking; i++) tick(mission.objective?.boom?.direction)
  expect(sound.speaking).toBe(true)
  expect(sound.line).toBeUndefined()
  const { activeMs } = mission.attempt
  for (let i = 0; i < 20; i++) tick(-1)
  expect(mission.attempt.activeMs).toBe(activeMs)
  expect(mission.objective?.boom?.direction).toBe(0)
  pending.mockRestore()
  tick()
  expect(sound.line).toBeDefined()
  tick()
  expect(mission.attempt.activeMs).toBe(activeMs + 50)
})

it.each([15, 60])('can record the censored take from visual cues alone at %i fps', fps => {
  const { mission, sound, tick } = recording(fps)
  const turns: string[] = []
  const lines: string[] = []
  expect(sound.state).toBe('unavailable')
  for (let i = 0; i < 40 * fps && mission.status === 'running'; i++) {
    const cue = mission.objective?.boom
    if (cue?.hint) throw Error(cue.hint)
    if (cue && turns.at(-1) !== cue.target) turns.push(cue.target)
    if (sound.line && lines.at(-1) !== sound.line.audio) lines.push(sound.line.audio)
    tick(cue?.direction)
  }
  expect(turns).toEqual(['Toni', 'Miles', 'Toni', 'Miles', 'Toni', 'Miles', 'Grinder', 'Toni', 'Miles', 'Grinder', 'Toni'])
  expect(lines.slice(-6)).toEqual(['podcast20', 'podcast21', 'podcast-cut', 'podcast24', 'podcast25', 'podcast26'])
  expect(mission.status).toBe('done')
})

it('cannot advance by confirming, and leaving the mic on Miles retakes only the customer line', () => {
  const { mission, tick } = recording(30)
  for (let i = 0; i < 90; i++) tick()
  expect(mission.objective?.choices).toBeUndefined()
  expect(mission.objective?.boom).toMatchObject({ number: 1, live: false })
  for (let i = 0; i < 30 * 30; i++) {
    const cue = mission.objective!.boom!
    if (cue.hint) break
    tick(cue.waveform && !cue.rehearsal && cue.target !== 'Miles' ? 0 : cue.direction)
  }
  expect(mission.objective?.boom).toMatchObject({
    number: 6, live: false, target: 'Miles', progress: 0,
    caption: 'Our first customer is Parallax Research.', hint: expect.stringContaining('Name leaked'),
  })
  expect(mission.attempt.errors).toBe(1)
})

it('practices all three moves without a clock or a miss before recording line six', () => {
  const { mission, sound, tick } = recording(30)
  while (!mission.objective!.boom!.rehearsal) tick(mission.objective!.boom!.direction)
  const { activeMs, errors } = mission.attempt
  const moves: string[] = []
  while (mission.objective!.boom!.rehearsal) {
    const { target } = mission.objective!.boom!
    if (moves.at(-1) !== target) {
      moves.push(target)
      // Do nothing for five seconds, then finish the move.
      for (let i = 0; i < 150; i++) tick()
      expect(mission.objective!.boom).toMatchObject({ target, rehearsal: true, live: false })
    }
    expect(sound.speaking).toBe(false)
    tick(mission.objective!.boom!.direction)
  }
  expect(moves).toEqual(['Miles', 'Grinder', 'Toni'])
  expect(mission.attempt).toMatchObject({ activeMs, errors })
  for (let i = 0; i < 90; i++) tick()
  expect(mission.objective?.boom).toMatchObject({ number: 6, target: 'Miles', direction: -1, live: false })
  expect(mission.attempt.errors).toBe(errors)
})

it.each([15, 60])('never records or charges a line before the mic reaches its speaker at %i fps', fps => {
  const { mission, sound, tick } = recording(fps)
  const waited: number[] = []
  while (mission.objective?.boom) {
    const { number, direction, target, live, rehearsal } = mission.objective.boom
    if (direction && !live && !rehearsal && waited.at(-1) !== number) {
      waited.push(number)
      for (let i = 0; i < 5 * fps; i++) tick()
      expect(mission.objective.boom).toMatchObject({ number, target, direction, live: false, hint: '' })
      expect(sound.speaking).toBe(false)
    }
    tick(mission.objective.boom.direction)
  }
  expect(waited).toEqual([1, 2, 3, 4, 5, 6, 7])
  expect(mission.attempt.errors).toBe(0)
})

it('still retakes a line when the mic leaves its speaker', () => {
  const { mission, tick } = recording(30)
  while (mission.objective!.boom!.number < 2 || !mission.objective!.boom!.live) tick(mission.objective!.boom!.direction)
  while (!mission.objective!.boom!.hint) tick(1)
  expect(mission.objective?.boom).toMatchObject({ number: 2, hint: expect.stringContaining('Missed Miles') })
  expect(mission.attempt.errors).toBe(1)
})

it('asks for Miles again when the mic drifts back to Toni during the lead-in', () => {
  const { mission, sound, tick } = recording(30)
  for (let i = 0; i < 30 * 40; i++) {
    const cue = mission.objective!.boom!
    if (cue.hint || cue.number > 6) break
    if (sound.line?.audio === 'podcast20') tick(0, 1)
    else tick(cue.direction)
  }
  expect(mission.objective?.boom).toMatchObject({
    number: 6, live: false, target: 'Miles', direction: -1, hint: expect.stringContaining('Missed Miles'),
  })
})

it.each([15, 60])('coasts onto Miles and stays there after a late release at %i fps', fps => {
  const { mission, tick } = recording(fps)
  while (mission.objective!.boom!.target !== 'Miles') tick(mission.objective!.boom!.direction)
  while (mission.objective!.boom!.direction) tick(-1)
  for (let i = 0; i < .4 * fps; i++) tick(-1)
  for (let i = 0; i < fps; i++) {
    tick()
    expect(mission.objective?.boom).toMatchObject({ target: 'Miles', direction: 0 })
  }
})

it.each([15, 60])('stays on Miles when released anywhere in his ring at %i fps', fps => {
  let releases = 0
  for (let held = 0; ; held++) {
    const { mission, tick } = recording(fps)
    while (mission.objective!.boom!.target !== 'Miles') tick(mission.objective!.boom!.direction)
    while (mission.objective!.boom!.direction) tick(-1)
    for (let i = 0; i < held; i++) tick(-1)
    if (mission.objective!.boom!.direction) break
    releases++
    for (let i = 0; i < fps; i++) {
      tick()
      expect(mission.objective?.boom).toMatchObject({ target: 'Miles', direction: 0 })
    }
  }
  expect(releases).toBeGreaterThan(.5 * fps)
})

it('keeps swinging briefly after an early release', () => {
  const { mission, tick } = recording(60)
  const aim = () => (mission as unknown as { aim: number }).aim
  while (mission.objective!.boom!.target !== 'Miles') tick(mission.objective!.boom!.direction)
  for (let i = 0; i < 12; i++) tick(-1)
  const released = aim()
  for (let i = 0; i < 40; i++) tick()
  expect(released - aim()).toBeGreaterThan(.2)
  expect(mission.objective?.boom?.direction).toBe(-1)
})

it('fails line six when left is held from Toni to the grinder', () => {
  const { mission, tick } = recording(30)
  for (let i = 0; i < 30 * 40; i++) {
    const cue = mission.objective!.boom!
    if (cue.hint || cue.number > 6) break
    tick(cue.number === 6 && !cue.rehearsal && cue.target !== 'Toni' ? -1 : cue.direction)
  }
  expect(mission.objective?.boom).toMatchObject({ number: 6, hint: expect.stringContaining('Too early') })
})

it('rejects a drag onto the grinder half a second into the lead-in', () => {
  const { mission, sound, tick } = recording(30)
  for (let i = 0; i < 30 * 30; i++) {
    const cue = mission.objective?.boom
    if (!cue || cue.hint || cue.number > 6) break
    if (sound.line?.audio === 'podcast20' && sound.lineTime >= .5) tick(0, -1)
    else tick(cue.direction)
  }
  expect(mission.objective?.boom).toMatchObject({ number: 6, hint: expect.stringContaining('Too early') })
})

it.each([15, 30, 60])('allows a 450 ms reaction to the grinder cue at %i fps', fps => {
  const { mission, tick } = recording(fps)
  let delay = Math.ceil(.45 * fps)
  for (let i = 0; i < 30 * fps; i++) {
    const cue = mission.objective!.boom!
    if (cue.hint || cue.number === 7) break
    tick(!cue.rehearsal && cue.target === 'Grinder' && delay-- > 0 ? 0 : cue.direction)
  }
  expect(mission.objective?.boom).toMatchObject({ number: 7, target: 'Toni' })
})

it('keeps “is” audible until the break before the name', () => {
  const { mission, sound, tick } = recording(30)
  const loop = vi.spyOn(sound, 'loop')
  const pickup = vi.spyOn(sound, 'setVoicePickup')
  while (mission.objective!.boom!.number < 6 || mission.objective!.boom!.rehearsal) tick(mission.objective!.boom!.direction)
  loop.mockClear()
  for (let i = 0; i < 30 * 30; i++) {
    const cue = mission.objective!.boom!
    if (sound.line?.audio === 'podcast20' && sound.lineTime > 1.2) break
    tick(cue.direction)
  }
  expect(mission.objective?.boom).toMatchObject({ target: 'Grinder', direction: 0 })
  expect(loop.mock.calls.some(([sample, gain]) => sample === 'blend' && gain > 0)).toBe(false)
  expect(pickup).toHaveBeenLastCalledWith(.5, 1.3)
})

it.each(['late', 'early release'])('rejects partial masking: %s', mistake => {
  const { mission, sound, tick } = recording(30)
  for (let i = 0; i < 30 * 30; i++) {
    const cue = mission.objective!.boom!
    if (cue.hint) break
    if (cue.live && cue.target === 'Grinder' && mistake === 'late' && sound.lineTime < 1.32) tick()
    else if (cue.live && cue.target === 'Grinder' && mistake === 'early release' && sound.lineTime > 2.2) tick(1)
    else tick(cue.direction)
  }
  expect(mission.objective?.boom).toMatchObject({ number: 6, hint: expect.stringContaining('Name leaked') })
})
