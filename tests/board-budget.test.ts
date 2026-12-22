import { Group, PerspectiveCamera, Vector2 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import { BoardBudget } from '../src/board-budget'
import type { City } from '../src/city'
import { Collision } from '../src/collision'
import { Controls } from '../src/controls'
import type { Point } from '../src/math'
import { FollowCamera } from '../src/follow-camera'
import { Runner } from '../src/runner'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    get position() { return this.root.position }
    place(city: City, p: Point, yaw: number) {
      this.position.set(p.x, city.ground(p), p.z)
      this.root.rotation.y = -yaw
    }
    pose() {}
    locomotion() {}
    animate() {}
  },
}))
vi.mock('../src/reach', () => ({ gripBar: () => vi.fn() }))

afterEach(() => vi.unstubAllGlobals())

function setup(input = 'keyboard', fps = 30, width = 667, height = 262) {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('matchMedia', () => ({ matches: input === 'touch' }))
  vi.stubGlobal('HTMLButtonElement', class {})
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }) })
  const canvas = new EventTarget() as HTMLCanvasElement
  canvas.setPointerCapture = vi.fn()
  const controls = new Controls(canvas)
  const touch = (event: string, clientX: number, clientY: number) => {
    canvas.dispatchEvent(Object.assign(new Event(event), { pointerType: 'touch', pointerId: 1, clientX, clientY }))
  }
  const axes = [0, 0, 0, 0]
  const action = { pressed: false, value: 0 }
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes, buttons: [action] }] })
  const sound = { clear: vi.fn(), score: vi.fn(), say: vi.fn(), loop: vi.fn(), play: vi.fn(), speaking: false }
  const city = { blocks: new Map(), ground: () => 1, nearby: () => [], waterLevel: () => 0 } as unknown as City
  const collision = new Collision(city)
  const runner: Runner = Object.assign(Object.create(Runner.prototype), {
    root: new Group(), model: new Group(), city, collision, sound, velocity: new Vector2(), follow: new FollowCamera(),
    locomotion: vi.fn(), carry: vi.fn(), yaw: 0,
  })
  const mission = new BoardBudget({ scene: new Group(), controls, sound, runner, city, collision } as unknown as Crew)
  const tick = (dt = 1 / fps) => {
    controls.pollGamepad(dt)
    mission.step(dt, 0)
    controls.endFrame()
  }
  const act = (dt?: number) => {
    if (input === 'controller') action.pressed = true
    else if (input === 'touch') {
      controls.actionOnly = !!mission.objective?.actionOnly
      const { x, y } = controls.touchLayout().get('KeyE')!
      touch('pointerdown', x, y)
      touch('pointerup', x, y)
    } else for (const event of ['keydown', 'keyup']) window.dispatchEvent(Object.assign(new Event(event), { code: 'KeyE' }))
    tick(dt)
    if (input === 'controller') {
      action.pressed = false
      tick()
    }
  }
  const move = (seconds: number, forward = 0, side = 0) => {
    if (input === 'touch') {
      touch('pointerdown', 80, 180)
      touch('pointermove', 80 + 64 * side, 180 - 64 * forward)
    } else if (input === 'controller') {
      axes[0] = side
      axes[1] = -forward
    } else {
      const arrows = input === 'arrows'
      if (forward) controls.held.add(arrows ? forward > 0 ? 'ArrowUp' : 'ArrowDown' : forward > 0 ? 'KeyW' : 'KeyS')
      if (side) controls.held.add(arrows ? side > 0 ? 'ArrowRight' : 'ArrowLeft' : side > 0 ? 'KeyD' : 'KeyA')
    }
    for (let i = 0; i < Math.round(seconds * fps); i++) tick()
    axes.fill(0)
    if (input === 'touch') touch('pointerup', 80, 180)
    controls.held.clear()
    for (let i = 0; i < Math.round(.25 * fps); i++) tick()
  }
  const open = () => {
    mission.start({ completed: [], discovered: [] })
    runner.travel(mission.objective!.destination!, mission.spawn.yaw)
    act()
  }
  open()
  const visit = (lane: number) => {
    runner.travel({ x: 255.18, z: -4772 - (lane - 1) * 4.5 }, 0)
    act()
  }
  const serve = (lane: number) => {
    runner.travel({ x: 255.18, z: -4772 - (lane - 1) * 4.5 }, 0)
    while (mission['stage'] === 'rush' && mission['queue'][lane]) {
      act()
      for (let i = 0; i < 20; i++) tick()
    }
  }
  const firstRush = () => {
    for (const lane of [1, 2, 0]) serve(lane)
    tick(1.6)
  }
  return { mission, tick, act, visit, serve, firstRush, controls, open, sound, collision, runner, move, touch }
}

it('keeps shutters out of the approach camera until Miles opens the workstation on replay', () => {
  const { mission, runner, act } = setup()
  const lanes = mission['windows']!.lanes
  expect(lanes.every(lane => lane.root.visible)).toBe(true)
  mission.leave()
  mission.start({ completed: [], discovered: [] })
  expect(lanes.some(lane => lane.root.visible)).toBe(false)
  expect(mission.camera(new PerspectiveCamera())).toBe(false)
  runner.travel(mission.objective!.destination!, mission.spawn.yaw)
  act()
  expect(lanes.every(lane => lane.root.visible)).toBe(true)
  expect(mission.camera(new PerspectiveCamera())).toBe(true)
})

it('switches the staffing cue from gamepad A to arrows, touch and back to the left stick', () => {
  const { mission, move, touch, tick, controls } = setup('controller', 30, 480, 176)
  expect(controls.actionLabel).toBe('A')
  expect(mission.objective?.cue?.text).toBe('LEFT STICK TO A GOLD RING')

  for (const type of ['keydown', 'keyup']) window.dispatchEvent(Object.assign(new Event(type), { code: 'ArrowRight' }))
  tick()
  expect(controls.actionLabel).toBe('E')
  expect(mission.objective?.cue?.text).toBe('WASD / ARROWS TO A GOLD RING')
  touch('pointerdown', 60, 106)
  expect(mission.objective?.cue?.text).toBe('WALK TO A GOLD RING')
  touch('pointerup', 60, 106)
  expect(controls.actionLabel).toBe('ACT')
  expect(mission.objective?.cue?.text).toBe('HOLD LEFT SIDE · SLIDE TO MOVE MILES')

  move(.1, 1)
  expect(mission.objective?.cue?.text).toBe('LEFT STICK TO A GOLD RING')
  move(.95, 1)
  expect(controls.actionLabel).toBe('A')
  expect(mission.objective?.prompt).toBe('Serve Support')
})

it('shows the left movement pad before touch, then guides Miles to a ring on a compact phone', () => {
  const { mission, touch, tick } = setup('touch')
  expect(mission.objective?.cue).toMatchObject({
    text: 'HOLD LEFT SIDE · SLIDE TO MOVE MILES', stickHint: true, footer: true,
  })
  touch('pointerdown', 60, 192)
  expect(mission.objective?.cue?.text).toBe('WALK TO A GOLD RING')
  touch('pointermove', 60, 130)
  for (let i = 0; i < 20; i++) tick()
  touch('pointerup', 60, 130)
  expect(mission.objective?.prompt).toBe('Serve Support')
  expect(mission.objective?.cue).toBeUndefined()
})

it('waits for the first customer before it starts the clock', () => {
  const { mission, tick, serve } = setup()
  tick(60)
  expect(mission.objective?.seconds).toBeUndefined()
  expect(mission['queue']).toEqual([1, 1, 1])
  serve(1)
  expect(mission['queue']).toEqual([1, 0, 1])
  expect(mission.objective?.seconds).toBeLessThanOrEqual(10)
})

it.each([
  { hires: [1, 2], reserve: true, result: 'No notes · 41/41 served' },
  { hires: [1, 2], reserve: false, result: '37/41 served · 4 walked out' },
  { hires: [0, 2], reserve: false, result: '36/41 served · 5 walked out' },
])('hires for $hires with reserve $reserve and ends with $result', ({ hires, reserve, result }) => {
  const { mission, visit, serve, firstRush, tick, sound } = setup()
  firstRush()
  for (const hire of hires) {
    expect(mission.objective?.goal).toContain('Hire')
    expect(mission.objective?.seconds).toBeUndefined()
    visit(hire)
    const own = [0, 1, 2].filter(lane => !mission['staffed'](lane))
    for (const lane of own) serve(lane)
    if (mission['wave'] === 2) {
      while (mission['busAt'] === undefined) tick()
      expect(mission.objective?.goal).toContain('Tour bus at')
      if (reserve) visit(mission['busAt'])
    }
    while (mission['stage'] === 'rush') tick()
    tick(1.6)
  }
  expect(mission.result).toBe(result)
  expect(mission['windows']!.banner.face.visible).toBe(true)
  expect(mission['windows']!.staff.filter(person => person.root.visible)).toHaveLength(reserve ? 3 : 2)
  tick(2.7)
  expect(sound.say).toHaveBeenLastCalledWith(expect.objectContaining({ speaker: 'Mei', audio: reserve ? 'vo-1tm6scu' : 'vo-6hiua4' }))
  tick()
  expect(mission.status).toBe('done')
})

it.each([['keyboard', 15], ['arrows', 30], ['controller', 30], ['touch', 60]] as const)(
  'walks between windows, serves and hires on %s', (input, fps) => {
    const { mission, act, move, controls, tick } = setup(input, fps)
    const pace = input === 'touch' ? 7.92 : 4.32
    const step = 4.5 / pace
    const wait = () => { for (let i = 0; i < fps; i++) tick() }
    controls.choice = 2
    act()
    expect(mission.objective?.feedback).toBe('Stand in a gold ring first.')
    expect(mission['queue']).toEqual([1, 1, 1])
    move(4 / pace, 1)
    expect(mission.objective?.prompt).toBe('Serve Support')
    act()
    wait()
    move(step, 0, 1)
    expect(mission.objective?.prompt).toBe('Serve Refunds')
    act()
    wait()
    move(2 * step, 0, -1)
    expect(mission.objective?.prompt).toBe('Serve Sales')
    act()
    wait()
    tick(1.6)
    expect(mission.objective?.prompt).toBe('Hire for Sales')
    move(step, 0, 1)
    expect(mission.objective?.prompt).toBe('Hire for Support')
    act()
    expect(mission['hired']).toEqual([1])
    if (input === 'touch') {
      expect(mission.objective?.prompt).toBeUndefined()
      expect(mission.objective?.cue).toMatchObject({ text: expect.stringMatching(/^STAFFED · /), footer: true })
    } else expect(mission.objective?.prompt).toBe('Already staffed')
    expect(mission.objective?.cue?.warning).toBe(true)
  },
)

it('keeps serving while the action key is held', () => {
  const { mission, visit, firstRush, runner, controls, tick } = setup()
  firstRush()
  visit(1)
  runner.travel({ x: 255.18, z: -4767.5 }, 0)
  controls.held.add('KeyE')
  window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyE' }))
  for (let i = 0; i < 50; i++) tick()
  expect(mission['queue'][0]).toBe(0)
})

it('retries only a failed rush, returns that hire and clears everything on replay', () => {
  const { mission, act, visit, tick, firstRush, open, collision, runner } = setup()
  firstRush()
  visit(0)
  for (let i = 0; i < 11 * 30; i++) tick()
  expect(mission.objective).toMatchObject({ goal: '9 customers walked out', prompt: 'Retry rush' })
  expect(mission['attempt']!.errors).toBe(6)
  act()
  expect(mission.objective?.goal).toBe('Hire for the longest line')
  expect(mission['hired']).toEqual([])
  expect(mission['served']).toBe(3)
  expect(mission['queue']).toEqual([2, 7, 2])
  visit(1)
  mission.leave()
  expect(runner.rightGrip).toBeUndefined()
  expect(collision.objects.size).toBe(0)
  open()
  expect(mission['hired']).toEqual([])
  expect(mission['queue']).toEqual([1, 1, 1])
  expect(mission.objective?.seconds).toBeUndefined()
})
