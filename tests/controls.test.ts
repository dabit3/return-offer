import { afterEach, expect, it, vi } from 'vitest'
import { Controls, driveInput, stickInput } from '../src/controls'
import { PhotoMode } from '../src/photo-mode'

afterEach(() => vi.unstubAllGlobals())

function input(handlers = new Map<string, (event: object) => void>(), coarse = false) {
  const listener = {
    addEventListener: (type: string, handler: (event: object) => void) => handlers.set(type, handler),
    setPointerCapture: vi.fn(),
  }
  vi.stubGlobal('window', listener)
  vi.stubGlobal('matchMedia', () => ({ matches: coarse }))
  return new Controls(listener as unknown as HTMLCanvasElement)
}

it('follows the last deliberate input and labels the corresponding bindings', () => {
  const handlers = new Map<string, (event: object) => void>()
  const controls = input(handlers, true)
  const buttons = Array.from({ length: 10 }, () => ({ value: 0, pressed: false }))
  const axes = [0.08, 0.08, 0, 0]
  vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, mapping: 'standard', axes, buttons }] })
  vi.stubGlobal('HTMLButtonElement', class {})
  vi.stubGlobal('innerWidth', 960)
  vi.stubGlobal('innerHeight', 540)

  controls.pollGamepad(0.016)
  expect(controls.actionLabel).toBe('ACT')
  expect(controls.choiceLabel).toBe('NEXT')
  buttons[0].pressed = true
  controls.pollGamepad(0.016)
  expect(controls.actionLabel).toBe('A')
  expect(controls.pressed('KeyE')).toBe(true)
  expect(['KeyB', 'Space', 'KeyF', 'KeyH', 'ShiftLeft', 'KeyM'].map(code => controls.label(code)))
    .toEqual(['B', 'X', 'Y', 'LB', 'RB', 'Menu'])
  expect(controls.choiceLabel).toBe('X')

  handlers.get('keydown')!({ code: 'KeyW' })
  controls.pollGamepad(0.016)
  expect(controls.actionLabel).toBe('E')
  expect(controls.choiceLabel).toBe('A/D ←/→')
  axes[0] = 0.7
  controls.pollGamepad(0.016)
  expect(controls.actionLabel).toBe('A')

  handlers.get('pointerdown')!({ pointerType: 'touch', clientX: 30, clientY: 400, pointerId: 1 })
  controls.pollGamepad(0.016)
  expect(controls.actionLabel).toBe('ACT')
  controls.driving = true
  expect(controls.actionLabel).toBe('HORN')
  expect(controls.label('KeyF')).toBe('EXIT')
})

it('retries audio in the native touchend gesture without clicking through to the menu', () => {
  const handlers = new Map<string, (event: object) => void>()
  const controls = input(handlers, true)
  const onAction = controls.onAction = vi.fn()
  const preventDefault = vi.fn()
  handlers.get('touchend')!({ cancelable: true, preventDefault })
  expect(onAction).toHaveBeenCalledExactlyOnceWith()
  expect(preventDefault).toHaveBeenCalledOnce()
  expect(controls.anyInput).toBe(false)
})

it.each([false, true])('opens the pause map from MENU on touch (compact flight: %s)', compactFlight => {
  const handlers = new Map<string, (event: object) => void>()
  const controls = input(handlers, true)
  vi.stubGlobal('innerWidth', compactFlight ? 480 : 390)
  vi.stubGlobal('innerHeight', compactFlight ? 270 : 844)
  controls.compactFlight = compactFlight
  const { x, y, text } = controls.touchLayout().get('KeyM')!
  expect(text).toBe('MENU')
  handlers.get('pointerdown')!({ pointerType: 'touch', clientX: x, clientY: y, pointerId: 1 })
  expect(controls.pressed('KeyM')).toBe(true)
})

it('pans from a hidden EXIT button after gamepad use and can tap EXIT once touch is active', () => {
  const handlers = new Map<string, (event: object) => void>()
  const controls = input(handlers, true)
  vi.stubGlobal('innerWidth', 960)
  vi.stubGlobal('innerHeight', 540)
  vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, mapping: 'standard', axes: [0.7], buttons: [] }] })
  controls.driving = true
  const { x, y } = controls.touchLayout().get('KeyF')!
  controls.pollGamepad(0.016)
  expect(controls.gamepad).toBe(true)
  expect(controls.touch).toBe(false)

  const pointer = { pointerType: 'touch', clientX: x, clientY: y, pointerId: 1 }
  handlers.get('pointerdown')!(pointer)
  expect(controls.touch).toBe(true)
  expect(controls.pressed('KeyF')).toBe(false)
  expect(controls.down('KeyF')).toBe(false)
  handlers.get('pointermove')!({ ...pointer, clientX: x - 20 })
  expect(controls.lookX).toBeCloseTo(-0.1)
  handlers.get('pointerup')!(pointer)

  handlers.get('pointerdown')!({ ...pointer, pointerId: 2 })
  expect(controls.pressed('KeyF')).toBe(true)
  expect(controls.down('KeyF')).toBe(true)
})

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

it.each([['KeyI', -1], ['KeyO', 1]] as const)('turns in place with %s on foot only', (key, direction) => {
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
  expect(controls.down('KeyE')).toBe(false)
  buttons[0].pressed = false
  controls.pollGamepad(0.016)
  buttons[0].pressed = true
  controls.pollGamepad(0.016)
  expect(controls.pressed('KeyE')).toBe(true)
  expect(onAction).toHaveBeenCalledExactlyOnceWith('KeyE')
})

it('routes fresh A and D-pad edges to the map without leaking gameplay actions', () => {
  const controls = input()
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false }))
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes: [], buttons }] })
  const onAction = controls.onAction = vi.fn()
  buttons[0].pressed = true
  controls.pollGamepad(0.016)
  expect(controls.gamepadAction).toBe(true)
  controls.reset()
  controls.pollGamepad(0.016, true, true)
  expect(controls.gamepadAtlasInput).toBeUndefined()
  expect(controls.gamepadAction).toBe(false)
  buttons[0].pressed = false
  buttons[13].pressed = true
  controls.pollGamepad(0.016, true, true)
  expect(controls.gamepadAtlasInput).toBe('next')
  controls.pollGamepad(0.016, true, true)
  expect(controls.gamepadAtlasInput).toBeUndefined()
  buttons[15].pressed = true
  buttons[0].pressed = true
  controls.pollGamepad(0.016, true, true)
  expect(controls.gamepadAtlasInput).toBe('nextTab')
  expect(controls.pressed('KeyE')).toBe(false)
  controls.pollGamepad(0.016, true, true)
  expect(controls.gamepadAtlasInput).toBeUndefined()
  buttons[0].pressed = false
  controls.pollGamepad(0.016, true, true)
  buttons[0].pressed = true
  controls.pollGamepad(0.016, true, true)
  expect(controls.gamepadAtlasInput).toBe('travel')
  expect(controls.pressed('KeyE')).toBe(false)
  controls.reset()
  controls.pollGamepad(0.016)
  expect(controls.gamepadAction).toBe(false)
  expect(controls.pressed('KeyE')).toBe(false)
  expect(controls.down('KeyE')).toBe(false)
  expect(onAction).toHaveBeenCalledExactlyOnceWith('KeyE')
})

it('only uses a fresh Y press for restart options while paused, never the drive action', () => {
  const controls = input()
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false }))
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes: [], buttons }] })
  buttons[3].pressed = true
  controls.pollGamepad(0.016)
  expect(controls.pressed('KeyF')).toBe(true)
  controls.reset()
  controls.pollGamepad(0.016, true, true)
  expect(controls.gamepadAtlasInput).toBeUndefined()
  buttons[3].pressed = false
  controls.pollGamepad(0.016, true, true)
  buttons[3].pressed = buttons[0].pressed = true
  controls.pollGamepad(0.016, true, true)
  expect(controls.gamepadAtlasInput).toBe('restart-game')
  expect(controls.pressed('KeyF', 'KeyE')).toBe(false)
  controls.pollGamepad(0.016, true, true)
  expect(controls.gamepadAtlasInput).toBeUndefined()
})

it('requires release when action was held through a gameplay reset', () => {
  const controls = input()
  const buttons = [{ pressed: true }]
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes: [], buttons }] })
  controls.pollGamepad(0.016)
  expect(controls.pressed('KeyE')).toBe(true)
  expect(controls.down('KeyE')).toBe(true)
  controls.reset()
  controls.pollGamepad(0.016)
  expect(controls.gamepadAction).toBe(false)
  expect(controls.pressed('KeyE')).toBe(false)
  expect(controls.down('KeyE')).toBe(false)
  buttons[0].pressed = false
  controls.pollGamepad(0.016)
  buttons[0].pressed = true
  controls.pollGamepad(0.016)
  expect(controls.pressed('KeyE')).toBe(true)
  expect(controls.down('KeyE')).toBe(true)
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

it.each([[320, 180], [402, 135], [384, 140], [568, 150], [420, 172], [384, 216], [480, 288], [768, 432], [390, 844]])('keeps touch targets separate at %ix%i', (width, height) => {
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
  return { surface, controls }
}

it('ignores a hidden TAPE button on the first touch after using the pad', () => {
  const { surface, controls } = touchSurface(956, 440)
  const { x, y } = controls.touchLayout().get('Space')!
  const pad = { connected: true, mapping: 'standard', axes: [.7], buttons: [] }
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  controls.pollGamepad(1 / 60)
  expect(controls.label('Space')).toBe('X')
  expect(controls.touch).toBe(false)
  for (const pointerId of [1, 2]) {
    for (const type of ['pointerdown', 'pointerup']) {
      surface.dispatchEvent(Object.assign(new Event(type), { pointerId, pointerType: 'touch', clientX: x, clientY: y }))
    }
    expect(controls.pressed('Space')).toBe(pointerId === 2)
    expect(controls.label('Space')).toBe('TAPE')
    controls.endFrame()
  }
})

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

it.each([[320, 180], [390, 844], [852, 393], [956, 440]])('offers both ACT and TAPE without overlap for a held cut at %ix%i', (width, height) => {
  const { controls } = touchSurface(width, height)
  controls.useAct = true
  const layout = controls.touchLayout()
  const act = layout.get('KeyE')!, tape = layout.get('Space')!
  expect([act.text, tape.text]).toEqual(['ACT', 'TAPE'])
  expect(Math.hypot(act.x - tape.x, act.y - tape.y)).toBeGreaterThan(act.radius + tape.radius)
  controls.tape = 'spent'
  expect([...controls.touchLayout().keys()].sort()).toEqual(['KeyE', 'KeyM'])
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

it('keeps the gas on while a thumb steers hard, and ignores small drift between the axes', () => {
  expect(driveInput(.7, .7)[1]).toBe(1)
  expect(driveInput(.7, .7)[0]).toBeGreaterThan(.6)
  expect(driveInput(1, .15)).toEqual([1, 0])
  expect(driveInput(.05, 1)).toEqual([0, 1])
  expect(driveInput(-.7, -.7)).toEqual(driveInput(.7, .7).map(value => -value))
  const controls = input()
  controls.stick = { id: 1, x: 0, y: 0, dx: 1, dy: -1 }
  expect(Math.hypot(controls.side, controls.forward)).toBeCloseTo(1)
  controls.driving = true
  expect([controls.steering, controls.forward]).toEqual([1, 1])
})

it('latches a stick click into a sprint until the stick recenters, and rumbles only the active pad', () => {
  const handlers = new Map<string, (event: object) => void>()
  const controls = input(handlers)
  const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false }))
  const axes = [0, -1, 0, 0]
  const playEffect = vi.fn(() => Promise.resolve('complete'))
  const vibrate = vi.fn()
  vi.stubGlobal('navigator', { vibrate, getGamepads: () => [{ connected: true, mapping: 'standard', axes, buttons, vibrationActuator: { playEffect } }] })
  buttons[10].pressed = true
  controls.pollGamepad(.016)
  buttons[10].pressed = false
  controls.pollGamepad(.016)
  expect(controls.sprint).toBe(true)
  controls.rumble(.5, .2)
  expect(playEffect).toHaveBeenCalledExactlyOnceWith('dual-rumble', { duration: 200, strongMagnitude: .5, weakMagnitude: .3 })
  axes[1] = 0
  controls.pollGamepad(.016)
  axes[1] = -1
  controls.pollGamepad(.016)
  expect(controls.sprint).toBe(false)
  vi.stubGlobal('HTMLButtonElement', class {})
  handlers.get('keydown')!({ code: 'KeyW' })
  controls.rumble(.5, .2)
  expect(playEffect).toHaveBeenCalledOnce()
  expect(vibrate).not.toHaveBeenCalled()
  controls.touch = true
  controls.rumble(.5, .2)
  expect(vibrate).toHaveBeenCalledExactlyOnceWith(70)
})

it('counts a light right-stick push past the dead zone as input, but not drift inside it', () => {
  const controls = input()
  const axes = [0, 0, 0, 0]
  vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, mapping: 'standard', axes, buttons: [] }] })
  for (const axis of [2, 3]) {
    for (const [value, moved] of [[0.15, false], [-0.15, false], [0.3, true], [-0.3, true]] as const) {
      axes.fill(0)
      axes[axis] = value
      controls.pollGamepad(1 / 60)
      expect(controls.anyInput).toBe(moved)
      controls.endFrame()
    }
  }
  axes.fill(0)
  controls.pollGamepad(1 / 60)
  expect(controls.anyInput).toBe(false)
})
