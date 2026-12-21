import { afterEach, expect, it, vi } from 'vitest'
import { Controls, stickInput } from '../src/controls'
import { keynoteStrip, KeynoteShot, routeWidth } from '../src/keynote-shot'

afterEach(() => vi.unstubAllGlobals())

function input() {
  const listener = { addEventListener: vi.fn() }
  vi.stubGlobal('window', listener)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  return new Controls(listener as unknown as HTMLCanvasElement)
}

it('steers with the arrows when driving without changing on-foot look', () => {
  const controls = input()
  controls.held.add('ArrowRight')
  expect(controls.side).toBe(0)
  expect(controls.turn).toBe(1)
  controls.driving = true
  expect(controls.steering).toBe(1)
  expect(controls.turn).toBe(0)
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

function touchSurface(width: number, height: number) {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  const surface = Object.assign(new EventTarget(), { setPointerCapture: vi.fn() })
  vi.stubGlobal('window', surface)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const controls = new Controls(surface as unknown as HTMLCanvasElement)
  controls.actionOnly = true
  controls.tape = 'ready'
  controls.dragArea = keynoteStrip(width, height, controls)
  return { surface, controls }
}

it('lets a finger reverse across WIDE without driving the stick or accumulating drag error', () => {
  const { surface, controls } = touchSurface(956, 440)
  const shot = new KeynoteShot(1)
  const point = (type: string, x: number, y = 350) => {
    surface.dispatchEvent(Object.assign(new Event(type), {
      pointerType: 'touch', pointerId: 1, clientX: x, clientY: y,
    }))
    shot.step(.05, controls.steering, controls.lookX, controls.swipe?.x)
    controls.endFrame()
  }
  point('pointerdown', 154)
  expect(controls.stick).toBeUndefined()
  point('pointermove', 668)
  expect(Math.abs(shot.pan - shot.gold)).toBeLessThan(1)
  expect(shot.live).toBe(true)
  point('pointermove', 478)
  expect(shot.pan).toBeCloseTo(routeWidth / 2)
  point('pointerup', 288)
  expect(Math.abs(shot.pan - 136)).toBeLessThan(1)
  expect(controls.swipe).toBeUndefined()
  point('pointerdown', 100, 220)
  point('pointermove', 150, 220)
  expect(controls.steering).toBe(1)
})

it.each([[240, 135], [240, 223], [240, 350], [320, 180], [320, 320], [390, 360], [480, 360], [600, 440], [956, 440]])(
  'keeps the entire WIDE strip clear of TAPE at %ix%i', (width, height) => {
    const { surface, controls } = touchSurface(width, height)
    const area = controls.dragArea!
    const shot = new KeynoteShot(1)
    surface.dispatchEvent(Object.assign(new Event('pointerdown'), {
      pointerType: 'touch', pointerId: 1, clientX: area.x + area.width * (shot.gold + 36) / routeWidth,
      clientY: area.y + area.height * .6,
    }))
    expect(controls.pressed('Space')).toBe(false)
    shot.step(0, controls.steering, controls.lookX, controls.swipe?.x)
    expect(shot.live).toBe(true)
    const tape = controls.touchLayout().get('Space')!
    expect(tape.x - tape.radius > area.x + area.width || tape.y - tape.radius > area.y + area.height).toBe(true)
  },
)

it.each([[240, 135], [320, 180], [390, 844], [852, 393], [956, 440]])('offers a separate one-shot tape button at %ix%i', (width, height) => {
  const { surface, controls } = touchSurface(width, height)
  const layout = controls.touchLayout()
  const tape = layout.get('Space')!
  expect(tape.text).toBe('TAPE')
  expect(layout.has('KeyE')).toBe(false)
  expect(tape.x - tape.radius).toBeGreaterThan(width * .45)
  surface.dispatchEvent(Object.assign(new Event('pointerdown'), {
    pointerType: 'touch', pointerId: 1, clientX: tape.x, clientY: tape.y,
  }))
  expect(controls.pressed('Space')).toBe(true)
  expect(controls.swipe).toBeUndefined()
  expect(controls.pressed('KeyE')).toBe(false)
  controls.tape = 'playing'
  expect([...controls.touchLayout().keys()]).toEqual(['KeyM'])
  controls.tape = 'spent'
  expect([...controls.touchLayout().keys()]).toEqual(['KeyM'])
  controls.tape = undefined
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
