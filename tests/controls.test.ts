import { afterEach, expect, it, vi } from 'vitest'
import { Controls, stickInput } from '../src/controls'
import { PhotoMode } from '../src/photo-mode'

afterEach(() => vi.unstubAllGlobals())

function input() {
  const listener = { addEventListener: vi.fn() }
  vi.stubGlobal('window', listener)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  return new Controls(listener as unknown as HTMLCanvasElement)
}

it.each([
  ['ArrowLeft', 'KeyA', -1], ['ArrowRight', 'KeyD', 1],
] as const)('moves and steers with %s just like %s without turning the camera', (arrow, letter, direction) => {
  const controls = input()
  controls.held.add(arrow)
  expect(controls.side).toBe(direction)
  expect(controls.turn).toBe(0)
  controls.driving = true
  expect(controls.steering).toBe(direction)
  controls.held.add(letter)
  expect(controls.steering).toBe(direction)
  controls.held.delete(arrow)
  expect(controls.steering).toBe(direction)
})

it('cancels opposite keys across layouts without affecting forward movement', () => {
  const controls = input()
  controls.held = new Set(['ArrowUp', 'ArrowLeft', 'KeyD'])
  expect(controls.forward).toBe(1)
  expect(controls.side).toBe(0)
  expect(controls.turn).toBe(0)
  controls.held.delete('KeyD')
  expect(controls.side).toBe(-1)
})

it.each([['Comma', -1], ['Period', 1]] as const)('turns in place with %s on foot only', (key, direction) => {
  const controls = input()
  controls.held.add(key)
  expect(controls.turn).toBe(direction)
  expect(controls.side).toBe(0)
  controls.driving = true
  expect(controls.steering).toBe(0)
  expect(controls.turn).toBe(0)
})

it.each([['ArrowLeft', 'ArrowUp'], ['KeyA', 'KeyW']])('pans with %s + %s in Photo Mode and orbits with Shift', (left, up) => {
  const controls = input()
  controls.held = new Set([left, up])
  const camera = { orbit: vi.fn(), pan: vi.fn(), aim: vi.fn() }
  const uniforms = { speed: { value: 0 }, focus: { value: 0 }, flash: { value: 0 } }
  const photo = Object.assign(Object.create(PhotoMode.prototype), {
    camera, captionCanvas: {}, view: { gl: { domElement: {} }, uniforms, render: vi.fn() },
  })
  photo.frame(controls, 1 / 30)
  expect(camera.pan).toHaveBeenCalledExactlyOnceWith(-11, 11)
  expect(camera.orbit).not.toHaveBeenCalled()
  controls.held.add('ShiftLeft')
  photo.frame(controls, 1 / 30)
  expect(camera.orbit).toHaveBeenCalledExactlyOnceWith(-8, -8)
  expect(camera.pan).toHaveBeenCalledOnce()
})

it('ignores stick jitter, rescales analog motion and caps diagonal magnitude', () => {
  expect(stickInput(0.06, 0.07, 0.13)).toEqual([0, 0])
  expect(stickInput(0, 0.565, 0.13)[1]).toBeCloseTo(0.5)
  expect(Math.hypot(...stickInput(1, 1, 0.13))).toBeCloseTo(1)
})

it('reads standard triggers and button edges, and clears disconnected input', () => {
  const controls = input()
  const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false }))
  buttons[2] = { value: 1, pressed: true }
  buttons[7] = { value: 0.7, pressed: true }
  let connected = true
  vi.stubGlobal('navigator', { getGamepads: () => connected ? [{ mapping: 'standard', connected, axes: [0.6, 0, 0, 0], buttons }] : [] })
  controls.driving = true
  controls.pollGamepad(0.016)
  expect(controls.forward).toBeCloseTo((0.7 - 0.05) / 0.95)
  expect(controls.steering).toBeGreaterThan(0)
  expect(controls.pressed('Space')).toBe(true)
  controls.endFrame()
  controls.pollGamepad(0.016)
  expect(controls.down('Space')).toBe(true)
  expect(controls.pressed('Space')).toBe(false)
  connected = false
  controls.pollGamepad(0.016)
  expect(controls.forward).toBe(0)
  expect(controls.down('Space')).toBe(false)
})

it('keeps keyboard steering usable in an embed that disallows gamepads', () => {
  const controls = input()
  vi.stubGlobal('navigator', { getGamepads: () => { throw new DOMException('Disallowed', 'SecurityError') } })
  controls.driving = true
  controls.held.add('ArrowLeft')
  controls.pollGamepad(0.016)
  expect(controls.steering).toBe(-1)
})

it('allows the gamepad menu edge while paused without firing or buffering gameplay actions', () => {
  const controls = input()
  const buttons = Array.from({ length: 10 }, () => ({ value: 0, pressed: false }))
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes: [0, -1, 1, 0], buttons }] })
  const onAction = controls.onAction = vi.fn()
  buttons[0].pressed = true
  controls.pollGamepad(0.016, true)
  expect(onAction).not.toHaveBeenCalled()
  expect(controls.pressed('KeyE')).toBe(false)
  expect(controls.down('KeyE')).toBe(false)
  expect(controls.forward).toBe(0)
  expect(controls.lookX).toBe(0)
  buttons[9].pressed = true
  controls.pollGamepad(0.016, true)
  expect(controls.gamepadMenu).toBe(true)
  expect(onAction).not.toHaveBeenCalled()
  controls.pollGamepad(0.016)
  expect(controls.gamepadMenu).toBe(false)
  expect(controls.pressed('KeyM', 'KeyE')).toBe(false)
  expect(controls.down('KeyE')).toBe(true)
  buttons[0].pressed = false
  controls.pollGamepad(0.016)
  buttons[0].pressed = true
  controls.pollGamepad(0.016)
  expect(controls.pressed('KeyE')).toBe(true)
  expect(onAction).toHaveBeenCalledExactlyOnceWith('KeyE')
})

it('restores a held gamepad brake after the map closes without replaying its press', () => {
  const controls = input()
  controls.driving = true
  const buttons = Array.from({ length: 10 }, () => ({ value: 0, pressed: false }))
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes: [], buttons }] })
  const onAction = controls.onAction = vi.fn()
  buttons[2].pressed = true
  controls.pollGamepad(0.016)
  expect(controls.down('Space')).toBe(true)
  expect(controls.pressed('Space')).toBe(true)
  controls.reset()
  controls.pollGamepad(0.016, true)
  expect(controls.down('Space')).toBe(false)
  buttons[9].pressed = true
  controls.pollGamepad(0.016, true)
  expect(controls.gamepadMenu).toBe(true)
  controls.reset()
  controls.pollGamepad(0.016)
  expect(controls.down('Space')).toBe(true)
  expect(controls.pressed('Space')).toBe(false)
  expect(controls.gamepadMenu).toBe(false)
  expect(onAction).toHaveBeenCalledExactlyOnceWith('Space')
})

it.each([[320, 180], [384, 216], [480, 288], [768, 432], [390, 844]])('keeps touch targets separate at %ix%i', (width, height) => {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  const controls = input()
  controls.driving = true
  const buttons = [...controls.touchLayout().values()]
  for (const [i, a] of buttons.entries()) {
    for (const b of buttons.slice(i + 1)) {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan((a.radius + b.radius) * 1.25)
    }
  }
})

it.each([[320, 180], [390, 844], [852, 393]])('keeps cable car bell and stop controls separate at %ix%i', (width, height) => {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  const controls = input()
  expect(controls.touchLayout().has('KeyH')).toBe(false)
  controls.riding = true
  controls.seat = 'SEAT'
  const layout = controls.touchLayout()
  const bell = layout.get('KeyH')!
  expect(bell.text).toBe('BELL')
  expect(layout.get('Space')?.text).toBe('STOP')
  for (const [code, button] of layout) {
    if (code === 'KeyH') continue
    expect(Math.hypot(bell.x - button.x, bell.y - button.y)).toBeGreaterThan((bell.radius + button.radius) * 1.25)
  }
})

it.each([[320, 180], [390, 844], [852, 393]])('offers a separate one-shot tape button at %ix%i', (width, height) => {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  const surface = Object.assign(new EventTarget(), { setPointerCapture: vi.fn() })
  vi.stubGlobal('window', surface)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const controls = new Controls(surface as unknown as HTMLCanvasElement)
  controls.actionOnly = true
  controls.secondary = 'TAPE'
  const layout = controls.touchLayout()
  const tape = layout.get('Space')!
  expect(tape.text).toBe('TAPE')
  const live = layout.get('KeyE')!
  expect(Math.hypot(tape.x - live.x, tape.y - live.y)).toBeGreaterThan((tape.radius + live.radius) * 1.25)
  surface.dispatchEvent(Object.assign(new Event('pointerdown'), {
    pointerType: 'touch', pointerId: 1, clientX: tape.x, clientY: tape.y,
  }))
  expect(controls.pressed('Space')).toBe(true)
  expect(controls.pressed('KeyE')).toBe(false)
  controls.secondary = undefined
  expect([...controls.touchLayout().keys()]).toEqual(['KeyE', 'KeyM'])
})

it('keeps ACT available only for dialogue with an action', () => {
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('innerHeight', 844)
  const controls = input()
  controls.dialogue = true
  expect([...controls.touchLayout().keys()]).toEqual(['KeyM'])
  controls.actionOnly = true
  expect([...controls.touchLayout().keys()]).toEqual(['KeyE', 'KeyM'])
})

it('shows the streetcar bell without a seat toggle', () => {
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('innerHeight', 844)
  const controls = input()
  controls.riding = true
  controls.seat = undefined
  const layout = controls.touchLayout()
  expect(layout.get('KeyH')?.text).toBe('BELL')
  expect(layout.has('KeyF')).toBe(false)
})
