import { Group, PerspectiveCamera, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import { Controls } from '../src/controls'
import { atPlaza, decoys, evidence, pickup, plaza } from '../src/ferry-evidence'
import { distance, offset, type Point } from '../src/math'
import { MorningAfter } from '../src/morning-after'
import { expose, viewfinderSize } from '../src/viewfinder'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    place() {}
    pose() {}
  },
}))
vi.mock('../src/courier', () => ({
  Courier: class {
    root = new Group()
    signal() {}
    animate() {}
  },
}))

afterEach(() => vi.unstubAllGlobals())

function hunt(input: 'keyboard' | 'gamepad' | 'touch' = 'keyboard') {
  const screen = Object.assign(new EventTarget(), { setPointerCapture: vi.fn() })
  const paint = { fillRect: vi.fn(), fillText: vi.fn(), drawImage: vi.fn() }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => paint }) })
  vi.stubGlobal('window', screen)
  vi.stubGlobal('HTMLButtonElement', class {})
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('innerHeight', 844)
  vi.stubGlobal('matchMedia', () => ({ matches: input === 'touch' }))
  const button = { pressed: false }
  const axes = [0, 0, 0, 0]
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes, buttons: [button] }] })
  const controls = new Controls(screen as unknown as HTMLCanvasElement)
  const position = new Vector3()
  const moveTo = (p: Point) => position.set(p.x, 2, p.z)
  const objects = new Set()
  const runner = {
    position, travel: moveTo, yawView: plaza.yaw, pose() {}, look() {}, freeze() {}, carry() {},
    move(dt: number, input: Controls) { moveTo(offset(position, this.yawView, 0, input.side * dt * 4.32)) },
  }
  const mission = new MorningAfter({
    controls, runner, scene: new Group(), city: { ground: () => 2 }, collision: { objects },
    sound: { clear() {}, score() {}, play() {}, loop() {}, say() {} },
  } as unknown as Crew)
  const start = () => mission.start({ completed: [], discovered: [] })
  start()
  const pointer = (type: string, clientX: number, clientY: number) => screen.dispatchEvent(Object.assign(
    new Event(type), { pointerType: 'touch', pointerId: 1, clientX, clientY }))
  const key = (type: string, code: string) => screen.dispatchEvent(Object.assign(new Event(type), { code }))
  function press() {
    controls.actionOnly = !!mission.objective?.actionOnly
    if (input === 'gamepad') {
      button.pressed = true
      controls.pollGamepad(.016)
      button.pressed = false
      controls.pollGamepad(.016)
    } else if (input === 'touch') {
      const { x, y } = controls.touchLayout().get('KeyE')!
      for (const type of ['pointerdown', 'pointerup']) pointer(type, x, y)
    } else {
      for (const type of ['keydown', 'keyup']) key(type, 'KeyE')
    }
    mission.step(.016, 0)
    controls.endFrame()
  }
  function sidestep(code = 'KeyD') {
    if (input === 'gamepad') axes[0] = 1
    else if (input === 'touch') {
      pointer('pointerdown', 60, 610)
      pointer('pointermove', 109, 610)
    } else key('keydown', code)
    for (let i = 0; i < 28; i++) {
      controls.pollGamepad(1 / 60)
      mission.step(1 / 60, 0)
      controls.endFrame()
    }
    if (input === 'gamepad') {
      axes[0] = 0
      controls.pollGamepad(.016)
    } else if (input === 'touch') pointer('pointerup', 109, 610)
    else key('keyup', code)
  }
  return { mission, moveTo, press, sidestep, controls, paint, objects, start }
}

it.each([
  [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
])('keeps photos in timeline order after shooting %i, %i, %i', (a, b, c) => {
  const { mission, moveTo, paint, press, objects, start } = hunt()
  const photos: HTMLCanvasElement[] = []
  for (const index of [a, b, c]) {
    moveTo(evidence[index].approach)
    press()
    expect(mission.objective?.viewfinder).toBe('locked')
    press()
    photos[index] = mission.objective!.snapshot!
    expect(photos[index]).toBeDefined()
    mission.step(1, 0)
  }
  expect(paint.drawImage.mock.calls.map(args => args[0])).toEqual(photos)
  expect(paint.fillText.mock.calls.at(-1)?.[0]).toBe('Productivity: 200%. Owners: 0.')
  mission.step(4, 0)
  expect(mission.status).toBe('done')
  mission.leave()
  expect(objects.size).toBe(0)
  start()
  expect(mission.objective?.progress).toBe(0)
  expect(paint.fillText.mock.calls.at(-1)?.[0]).toBe('Returns')
})

it('describes the complaints without naming, marking or confirming a clue', () => {
  const { mission, moveTo, press } = hunt()
  expect(mission.objective?.detail).toBe('Yesterday’s lunch   /   Sent twice   /   No reply')
  const views = [...evidence, ...decoys].map(item => {
    moveTo(item.approach)
    const { prompt, destination } = mission.objective!
    press()
    expect(mission.objective?.viewfinder).toBe('locked')
    const { detail, cue } = mission.objective!
    mission.leave()
    mission.start({ completed: [], discovered: [] })
    return { prompt, destination, detail, cue }
  })
  for (const view of views) expect(view).toEqual(views[0])
  expect(views[0].destination).toBeUndefined()
})

it.each([0, 1])('charges one error for a photo of decoy %i, explains it and rules it out', index => {
  const { mission, moveTo, press } = hunt()
  const attempt = mission.attempt!
  moveTo(decoys[index].approach)
  press()
  press()
  expect(mission.objective?.cue).toEqual({ text: decoys[index].finding, warning: true })
  expect(mission.objective?.snapshot).toBeUndefined()
  mission.step(1.5, 0)
  expect(mission.objective).toMatchObject({ detail: decoys[index].finding, progress: 0 })
  expect(attempt.errors).toBe(1)
  mission.step(3, 0)
  expect(mission.objective?.detail).toContain('Yesterday’s lunch')
})

it.each([
  ['keyboard', 'KeyD'], ['keyboard', 'ArrowRight'], ['touch'], ['gamepad'],
] as const)('rejects a hidden job number, then accepts a sidestep via %s %s', (input, code?: string) => {
  const { mission, moveTo, press, sidestep } = hunt(input)
  moveTo(evidence[0].approach)
  press()
  press()
  mission.step(1, 0)
  moveTo(atPlaza(2.4, 2.25))
  press()
  expect(mission.objective?.cue?.text).toContain('stall')
  press()
  expect(mission.objective?.snapshot).toBeUndefined()
  mission.step(1, 0)
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
  press()
  sidestep(code)
  expect(mission.objective?.viewfinder).toBe('locked')
  press()
  expect(mission.objective?.progress).toBeCloseTo(2 / 3)
})

it('keeps the lens out of the pickup kiosk when standing against it', () => {
  const { mission, moveTo, press } = hunt()
  moveTo(atPlaza(1.9, .85))
  press()
  expect(mission.objective?.cue?.text).toContain('stall')
  const camera = new PerspectiveCamera()
  mission.camera(camera)
  const wall = atPlaza(1.9, pickup.max.z), behind = atPlaza(1.9, -9)
  expect(distance(camera.position, behind)).toBeGreaterThan(distance(wall, behind))
})

it.each([...evidence, ...decoys])('lowers the camera without an error when the player backs away', ({ approach, center }) => {
  const { mission, moveTo, press } = hunt()
  moveTo(approach)
  press()
  expect(mission.objective?.detail).toContain('back away')
  moveTo(atPlaza(center.x, center.z + 5.5))
  mission.step(.016, 0)
  expect(mission.objective?.viewfinder).toBeUndefined()
  expect(mission.objective?.detail).toContain('Yesterday’s lunch')
  expect(mission.attempt?.errors).toBe(0)
})

it('rejects cropped, distant and off-axis shots even after focusing', () => {
  const { mission, controls, moveTo, press } = hunt()
  moveTo(atPlaza(-2.15, 1.3))
  press()
  expect(mission.objective?.cue?.text).toContain('back')
  moveTo(atPlaza(-2.15, 5))
  mission.step(.016, 0)
  expect(mission.objective?.cue?.text).toContain('closer')
  moveTo(evidence[2].approach)
  mission.step(.016, 0)
  expect(mission.objective?.viewfinder).toBe('locked')
  controls.lookX = .55
  press()
  expect(mission.objective?.progress).toBe(0)
  expect(mission.objective?.snapshot).toBeUndefined()
})

it.each([[390, 844], [1280, 720]])('matches the evidence crop to the actual camera and print at %i × %i', (width, height) => {
  const { mission, paint, moveTo, press } = hunt()
  const camera = new PerspectiveCamera(60, width / height)
  moveTo(evidence[1].approach)
  press()
  expect(mission.camera(camera)).toBe(true)
  camera.updateMatrixWorld()
  const { w, h } = viewfinderSize(width, height)
  for (const point of evidence[1].corners) {
    const world = atPlaza(point.x, point.z)
    const projected = new Vector3(world.x, 2 + point.y, world.z).project(camera)
    expect(Math.abs(projected.x) * width).toBeLessThan(w)
    expect(Math.abs(projected.y) * height).toBeLessThan(h)
  }
  press()
  const world = { width, height } as HTMLCanvasElement
  expose(world, mission.objective!.snapshot!)
  expect(paint.drawImage).toHaveBeenCalledWith(world, (width - w) / 2, (height - h) / 2, w, h, 0, 0, 330, 200)
})
