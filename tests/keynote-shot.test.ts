import { expect, it, vi } from 'vitest'
import { tapedDemo } from '../src/keynote-feed'
import { KeynoteShot, shots, square, starts, type Direction, type Spot } from '../src/keynote-shot'
import { keynotePilot } from './keynote-pilot'

const still: Direction = { turn: 0, look: 0, cue: false, hold: false, miles: { forward: -1, side: 0 } }

function play(index: number, fps: number, hands = true) {
  const shot = new KeynoteShot(index), pilot = keynotePilot(shot.kind), dt = 1 / fps
  const miles: Spot = { ...starts[shot.kind === 'walk' ? 'walk' : 'block'] }
  const start = shot.kind === 'pan' ? still : { ...still, miles }
  for (let i = 0; i < 40 * fps && !shot.done && !shot.missed; i++) {
    const live = shot.live && !shot.issue
    const cue = shot.kind === 'cut' || shot.kind === 'pan' ? live ? 'LIVE' : shot.guide : shot.guide
    const { side, hold } = hands ? pilot(cue, dt) : { side: 0, hold: false }
    if (shot.kind === 'block') miles.side += side * dt * 4.6
    if (shot.kind === 'walk') {
      const range = Math.hypot(shot.gold.forward - miles.forward, shot.gold.side - miles.side)
      const around = Math.atan2(miles.side - shot.gold.side, miles.forward - shot.gold.forward) - side * dt * 4.6 / range
      miles.forward = shot.gold.forward + Math.cos(around) * range
      miles.side = shot.gold.side + Math.sin(around) * range
    }
    shot.step(dt, { ...start, turn: side, cue: hold, hold })
  }
  return shot
}

it('gives every shot its own physical job', () => {
  expect(shots.map(({ kind }) => kind)).toEqual(['pan', 'block', 'walk', 'cut'])
})

it.each(shots.flatMap((_, i) => [15, 30, 60].map(fps => [i, fps])))('clears shot %i from its cue alone at %i fps', (index, fps) => {
  const shot = play(index, fps)
  expect(shot).toMatchObject({ done: true, missed: false })
  expect(shot.limit - shot.seconds).toBeGreaterThan(1)
})

it.each([0, 1, 2, 3])('waits for the operator before running the clock on shot %i', index => {
  const shot = play(index, 30, false)
  expect(shot).toMatchObject({ seconds: 0, air: 0, live: index === 2 && shot.live, done: false })
})

it('loses gold when the camera is parked on the pickup', () => {
  const shot = new KeynoteShot(0)
  while (!shot.live) shot.step(1 / 30, { ...still, turn: -1 })
  while (!shot.missed && !shot.done) shot.step(1 / 30, still)
  expect(shot.done).toBe(false)
  expect(shot.air).toBeLessThan(4)
})

it('lets the copy slip round the screen when Miles stops blocking', () => {
  const shot = new KeynoteShot(1), miles = { forward: square.forward, side: 2.9 }
  while (!shot.missed && !shot.done) shot.step(1 / 30, { ...still, miles })
  expect(shot.done).toBe(false)
  expect(shot.miss).toBe('Two robots on air')
})

it('keeps the copy behind gold until Miles circles', () => {
  const shot = new KeynoteShot(2)
  const stand = { ...still, miles: starts.walk }
  for (let i = 0; i < 600 && !shot.missed; i++) shot.step(1 / 30, stand)
  expect(shot.done).toBe(false)
  expect(shot.issue).toBe('Two robots')
  expect(shot.guide).toMatch(/^CIRCLE (LEFT|RIGHT)$/)
})

it('blows the last cut when the button stays down through the copy', () => {
  const shot = new KeynoteShot(3)
  shot.step(1 / 30, still)
  expect(shot.guide).toBe('HOLD')
  let warned = false
  while (!shot.missed && !shot.done) {
    shot.step(1 / 30, { ...still, cue: true, hold: true })
    warned ||= shot.guide === 'LET GO'
  }
  expect(shot).toMatchObject({ done: false, miss: 'Two robots on air' })
  expect(warned).toBe(true)
})

it('shows both job tags and yesterday’s date throughout the tape', () => {
  const c = {
    canvas: {}, save() {}, restore() {}, translate() {}, scale() {}, fillRect() {}, beginPath() {}, rect() {}, clip() {},
    strokeRect() {}, drawImage() {}, fillText: vi.fn(),
  }
  for (const t of [0, .5, .99]) {
    c.fillText.mockClear()
    tapedDemo(c as unknown as CanvasRenderingContext2D, 'DEC 31, 2026', t)
    const labels = c.fillText.mock.calls.map(([text]) => text)
    expect(labels.filter(text => text === 'H-204')).toHaveLength(2)
    expect(labels).toContain('YESTERDAY · DEC 31, 2026')
    expect(labels).toContain('ONE ORDER. ONE ROBOT.')
  }
})

it('warns before each time the copy barges into the cut, never for its feint', () => {
  const shot = new KeynoteShot(3)
  let warned = 0, entries = 0
  for (let i = 0; i < 12 * 30 && !shot.done && !shot.missed; i++) {
    const { incoming } = shot
    shot.step(1 / 30, { ...still, cue: i === 0, hold: false })
    if (incoming) warned++
    if (shot.trespass && warned) {
      expect(warned / 30).toBeGreaterThan(.4)
      entries++
      warned = 0
    } else if (warned) expect(warned / 30).toBeLessThan(.7)
  }
  expect(entries).toBe(2)
  expect(warned).toBe(0)
})

it('marks the copy while it crosses behind the screen', () => {
  const shot = new KeynoteShot(1), miles = { forward: square.forward, side: 2.9 }
  while (!shot.live || !shot.sneaking) shot.step(1 / 30, { ...still, miles })
  expect(shot.guide).toBe('CUT IT OFF LEFT')
  while (shot.sneaking) shot.step(1 / 30, { ...still, miles })
  expect(shot.guide).toBe('BLOCK LEFT')
})
