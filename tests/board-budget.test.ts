import { Group, PerspectiveCamera, Vector2 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import { BoardBudget } from '../src/board-budget'
import type { City } from '../src/city'
import { Collision } from '../src/collision'
import { Controls } from '../src/controls'
import type { Point } from '../src/math'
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
    root: new Group(), model: new Group(), city, collision, sound, velocity: new Vector2(),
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
  const rack = runner.position.clone()
  const visit = (lane?: number) => {
    if (lane === undefined) runner.travel(rack, 0)
    else runner.travel({ x: rack.x - 4.2, z: rack.z - (lane - 1) * 4.2 }, 0)
    act()
  }
  return { mission, tick, act, visit, controls, open, sound, collision, runner, move, touch }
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
  expect(mission.objective?.prompt).toBe('Fund Support')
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
  expect(mission.objective?.prompt).toBe('Fund Support')
  expect(mission.objective?.cue).toBeUndefined()
})

it.each([
  { fund: [0, 0], help: [1, 1], wait: ['Surf Club', 'Mission Ink'] },
  { fund: [1, 1], help: [0, 2], wait: ['Fog Cabs', 'Surf Club'] },
  { fund: [2, 2], help: [1, 0], wait: ['Bay Bikes', 'Hayes Café'] },
  { fund: [0, 1], help: [2, 2], wait: ['Fog Cabs', 'Hayes Café'] },
  { fund: [1, 2], help: [0, 2], wait: ['Fog Cabs', 'Hayes Café'] },
  { fund: [2, 0], help: [1, 1], wait: ['Fog Cabs', 'Mission Ink'] },
  { fund: [1, 1], help: [2, 0], wait: ['Bay Bikes', 'Mission Ink'] },
])('funds $fund, sends Miles to $help and leaves $wait waiting', ({ fund, help, wait }) => {
  const { mission, visit, tick, sound, runner } = setup()
  tick(60)
  expect(mission.objective?.seconds).toBeUndefined()
  expect(mission['credits']).toEqual([1, 1, 1])
  fund.forEach(visit)
  expect(mission['credits'].reduce((sum, credits) => sum + credits, 0)).toBe(5)
  for (const [wave, lane] of help.entries()) {
    expect(mission.objective?.goal).toBe('Wave ' + (wave + 1) + '/2 · Get the spare headset')
    expect(mission.objective?.seconds).toBeUndefined()
    expect(runner.rightGrip).toBeUndefined()
    visit()
    expect(mission.objective?.seconds).toBe(8)
    expect(runner.rightGrip).toBeDefined()
    visit(lane)
    expect(mission.objective?.goal).toContain('Miles is helping')
    expect(runner.rightGrip).toBeUndefined()
    visit((lane + 1) % 3)
    expect(mission['dispatches']).toEqual(help.slice(0, wave + 1))
    tick(1.5)
  }
  const windows = mission['windows']!
  expect(windows.banner.visible).toBe(true)
  expect(windows.lanes.flatMap(lane => lane.people).filter(person => person.root.visible)).toHaveLength(2)
  expect(mission.result).toBe('1 credit saved · Waiting: ' + wait.join(' & '))
  tick(3.3)
  expect(sound.say).toHaveBeenLastCalledWith(expect.objectContaining({ speaker: 'Mei', audio: 'vo-wzylyz' }))
  tick()
  expect(mission.status).toBe('done')
})

it.each([['keyboard', 15], ['arrows', 30], ['controller', 30], ['touch', 60]] as const)(
  'requires movement on %s for both waves and redirects a staffed window', (input, fps) => {
    const { mission, act, move, controls, tick } = setup(input, fps)
    const pace = input === 'touch' ? 7.92 : 4.32
    expect(mission.objective?.choices).toBeUndefined()
    expect(mission.camera(new PerspectiveCamera())).toBe(true)
    controls.choice = 2
    act()
    expect(mission['credits']).toEqual([1, 1, 1])
    move(4.6 / pace, 1)
    expect(mission.objective?.prompt).toBe('Fund Support')
    act()
    expect(mission.objective?.prompt).toBe('Stack on Support')
    act()
    move(4.6 / pace, -1)
    expect(mission.objective?.prompt).toBe('Take headset')
    act()
    controls.choice = 0
    act()
    expect(mission.objective?.feedback).toBe('Stand in a gold ring first.')
    expect(mission['dispatches']).toEqual([])
    move(4.6 / pace, 1)
    if (input === 'touch') {
      expect(mission.objective?.prompt).toBeUndefined()
      expect(mission.objective?.cue).toMatchObject({ text: expect.stringMatching(/^STAFFED · /), footer: true })
    } else expect(mission.objective?.prompt).toBe('Already staffed')
    act()
    expect(mission.objective?.cue?.warning).toBe(true)
    expect(mission['dispatches']).toEqual([])
    move(4.2 / pace, 0, -1)
    expect(mission.objective?.prompt).toBe('Help Bay Bikes')
    act()
    tick(1.5)
    move(6 / pace, -1, 1)
    expect(mission.objective?.prompt).toBe('Take headset')
    act()
    act()
    expect(mission['dispatches']).toEqual([0])
    move(6 / pace, 1, 1)
    expect(mission.objective?.prompt).toBe('Help Mission Ink')
    act()
    tick(1.5)
    expect(mission.result).toContain('Fog Cabs & Surf Club')
  },
)

it('rejects late input, retries only the missed wave and clears props and funding on replay', () => {
  const { mission, act, visit, tick, open, collision, runner } = setup()
  visit(1)
  visit(1)
  visit()
  runner.travel({ x: 254.6, z: -4768.3 }, 0)
  act(8)
  expect(mission.objective?.prompt).toBe('Retry wave')
  act()
  expect(mission.objective?.seconds).toBe(8)
  act()
  expect(mission['dispatches']).toEqual([])
  visit(0)
  tick(1.5)
  visit()
  tick(9)
  expect(mission.objective?.prompt).toBe('Retry wave')
  act()
  expect(mission.objective).toMatchObject({ goal: 'Wave 2/2 · Deliver the headset', seconds: 8 })
  expect(mission['credits']).toEqual([1, 3, 1])
  expect(mission['dispatches']).toEqual([0])
  mission.leave()
  expect(runner.rightGrip).toBeUndefined()
  expect(collision.objects.size).toBe(0)
  open()
  expect(mission['credits']).toEqual([1, 1, 1])
  expect(mission['dispatches']).toEqual([])
  expect(mission.objective?.seconds).toBeUndefined()
})
