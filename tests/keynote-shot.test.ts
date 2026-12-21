import { expect, it, vi } from 'vitest'
import { compactFeed, liveFeed, tapedDemo } from '../src/keynote-feed'
import { cropHalf, KeynoteShot, keynoteStrip, robotHalf, routeWidth, shotLimit, shots } from '../src/keynote-shot'

it('scores the entire gold robot, not empty pavement, a clipped job number or the other H-204', () => {
  const shot = new KeynoteShot(1)
  shot.step(10, 0, 0)
  expect(shot.live).toBe(false)
  shot.step(0, 0, (shot.gold - shot.pan) / 210)
  expect(shot.live).toBe(true)
  shot.step(.1, 0, 0)
  expect(shot.air).toBe(.1)
  shot.step(.1, 0, -3)
  expect(shot.pan).toBe(cropHalf)
  expect(shot.issue).toBe('Gold cut off')
  expect(shot.air).toBe(.1)
  shot.seconds = 2
  shot.pan = shot.copy
  shot.step(.1, 0, 0)
  expect(shot.air).toBe(.1)
  shot.pan = shot.gold
  expect(shot.issue).toBe('Two robots')
  expect(shot.guide).toContain('PAN RIGHT')
  shot.pan = shot.gold + cropHalf - robotHalf
  expect(shot.issue).toBe('')
  shot.pan++
  expect(shot.issue).toBe('Gold cut off')
  expect(shot.guide).toContain('PAN LEFT')
})

it('holds a pan cue through small corrections until the operator centers the shot', () => {
  const shot = new KeynoteShot(0)
  const dragTo = (x: number) => shot.step(0, 0, (x - shot.pan) / 210)
  dragTo(shot.gold + 60)
  expect(shot.guide).toBe('PAN LEFT')
  dragTo(shot.gold + 28)
  expect(shot.guide).toBe('PAN LEFT')
  dragTo(shot.gold)
  expect(shot.guide).toBe('ON TARGET')
  dragTo(shot.gold + 28)
  expect(shot.guide).toBe('ON TARGET')
})

it.each([0, 1, 2, 3])('requires following the moving target, not parking a finger on shot %i', index => {
  const shot = new KeynoteShot(index)
  const start = shot.gold / routeWidth
  expect(shot.travel).toBe(index % 2 ? -1 : 1)
  shot.step(0, 0, 0, start)
  expect(shot.live).toBe(true)
  for (let i = 0; i < shotLimit * 30; i++) shot.step(1 / 30, 0, 0, start)
  expect(shot.air).toBeLessThan(3)
  expect(shot.travel).toBe(0)
})

it('previews both direction changes on dropoff', () => {
  const shot = new KeynoteShot(3)
  shot.seconds = 2
  expect(shot.travel).toBe(1)
  shot.seconds = 3
  expect(shot.travel).toBe(-1)
})

it.each(shots.map((_, i) => i))('keeps shot %i possible without ever showing a sliver of the double', index => {
  const shot = new KeynoteShot(index)
  let tight = false
  for (let frame = 0; frame <= shotLimit * 30; frame++) {
    shot.seconds = frame / 30
    const side = Math.sign(shot.copy - shot.gold)
    const gap = Math.abs(shot.copy - shot.gold)
    const room = Math.min(gap - 2 * robotHalf, 2 * (cropHalf - robotHalf))
    expect(room).toBeGreaterThan(40)
    shot.pan = shot.gold + side * (room / 2 - (cropHalf - robotHalf))
    expect(shot.pan).toBeGreaterThanOrEqual(cropHalf)
    expect(shot.pan).toBeLessThanOrEqual(routeWidth - cropHalf)
    expect(shot.issue).toBe('')
    if (gap < cropHalf + robotHalf) {
      tight = true
      shot.pan = shot.copy - side * (cropHalf + robotHalf - 1)
      expect(shot.issue).toBe('Two robots')
    }
  }
  if (index > 0) expect(tight).toBe(true)
})

function screen() {
  return {
    canvas: {}, save() {}, restore() {}, translate: vi.fn(), scale() {}, fillRect() {},
    beginPath() {}, rect() {}, clip() {}, strokeRect: vi.fn(),
    fillText: vi.fn(), drawImage: vi.fn(),
  }
}

it.each([0, 1])('labels the touch targets at 320×176 and tracks the exact scored box on shot %i', index => {
  const shot = new KeynoteShot(index)
  const strip = keynoteStrip(320, 176, { touch: true, compactTouchLayout: true })
  const unit = strip.width / routeWidth
  const draw = () => {
    const c = screen()
    compactFeed(c as unknown as CanvasRenderingContext2D, .58, strip, { shot, misses: 0, retry: false })
    expect(c.translate).toHaveBeenCalledWith(strip.x, strip.y)
    const [left, , width] = c.strokeRect.mock.calls.at(-1)!
    expect(left).toBeCloseTo((shot.pan - cropHalf) * unit)
    expect(width).toBeCloseTo(2 * cropHalf * unit)
    expect(c).toMatchObject({ lineWidth: 3 })
    const labelX = (name: string) => c.fillText.mock.calls.find(([text]) => text === name)?.[1]
    expect(labelX('GOLD')).toBeCloseTo(shot.gold * unit)
    expect(labelX('WIDE ↓')).toBeDefined()
    return labelX
  }
  expect(2 * robotHalf * unit).toBeGreaterThanOrEqual(28)
  expect(strip.height).toBeGreaterThanOrEqual(44)
  const cue = draw()
  expect(cue(index ? 'DRAG →' : '← DRAG')).toBeCloseTo(shot.pan * unit)
  expect(cue(index ? '← COPY' : 'COPY →')).toBeDefined()
  shot.step(0, 0, 0, cue('GOLD') / strip.width)
  expect(shot.live).toBe(true)
  shot.seconds = 2
  shot.step(0, 0, 0, shot.gold / routeWidth)
  expect(draw()('COPY')).toBeCloseTo(shot.copy * unit)
})

it('leaves the original monitor alone on desktop and larger touch screens', () => {
  for (const touch of [false, true]) {
    const strip = keynoteStrip(956, 440, { touch, compactTouchLayout: false })
    expect(strip.top).toBeUndefined()
  }
})

it.each([
  [0, 'PAN LEFT', 'GOLD MOVES RIGHT'],
  [1, 'PAN RIGHT', 'GOLD MOVES LEFT'],
] as const)('shows the acquisition direction before the travel direction on shot %i', (index, pan, travel) => {
  const c = screen()
  const shot = new KeynoteShot(index)
  function labels(retry: boolean) {
    c.fillText.mockClear()
    liveFeed(c as unknown as CanvasRenderingContext2D, shot, { misses: retry ? 1 : 0, tape: true, retry, control: 'Left stick' })
    return c.fillText.mock.calls.map(([text]) => text)
  }
  const ready = labels(false)
  expect(ready).toEqual(expect.arrayContaining(['TO START', pan, 'LEFT STICK', 'WIDE  /  MOVE THE BOX ONTO GOLD']))
  expect(ready).not.toContain(travel)
  expect(labels(true)).toContain('TO RETRY')
  shot.step(0, 0, 0, shot.gold / routeWidth)
  const live = labels(true)
  expect(live).not.toContain('TO RETRY')
  expect(live).toContain(travel)
})

it('sends exactly the preview crop to air and exposes both job tags and the date throughout the tape', () => {
  const c = screen()
  const ctx = c as unknown as CanvasRenderingContext2D
  const shot = new KeynoteShot(0)
  shot.pan = 273
  liveFeed(ctx, shot, { misses: 0, tape: true, retry: false, control: 'Drag on WIDE' })
  const [canvas, left, , width] = c.drawImage.mock.calls[0]
  expect(canvas).toBe(c.canvas)
  expect(left).toBe(shot.pan - cropHalf)
  expect(width).toBe(2 * cropHalf)
  for (const t of [0, .5, .99]) {
    c.fillText.mockClear()
    tapedDemo(ctx, 'DEC 31, 2026', t)
    const labels = c.fillText.mock.calls.map(([text]) => text)
    expect(labels.filter(text => text === 'H-204')).toHaveLength(2)
    expect(labels).toContain('YESTERDAY · DEC 31, 2026')
    expect(labels).toContain('ONE ORDER. ONE ROBOT.')
  }
})
