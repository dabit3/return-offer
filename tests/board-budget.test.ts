import { Group } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import { BoardBudget } from '../src/board-budget'
import { Controls } from '../src/controls'
import { Hud } from '../src/hud'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    place() {}
    pose() {}
  },
}))

afterEach(() => vi.unstubAllGlobals())

function desk() {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('HTMLButtonElement', class {})
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }) })
  const canvas = Object.assign(new EventTarget(), { setPointerCapture() {} }) as unknown as HTMLCanvasElement
  const controls = new Controls(canvas)
  const sound = { clear: vi.fn(), score: vi.fn(), say: vi.fn(), loop: vi.fn(), play: vi.fn(), speaking: false }
  const runner = {
    position: { x: 0, z: 0 },
    travel(point: { x: number, z: number }) { this.position = point },
    pose() {}, look() {}, move() {}, freeze() {}, carry() {},
  }
  const obstacles = new Set()
  const mission = new BoardBudget({
    scene: new Group(), controls, sound, runner, city: { ground: () => 1 }, collision: { objects: obstacles },
  } as unknown as Crew)
  const tick = (dt = 0.01) => {
    mission.step(dt, 0)
    controls.endFrame()
  }
  const key = (code = 'KeyE', dt?: number) => {
    for (const event of ['keydown', 'keyup']) window.dispatchEvent(Object.assign(new Event(event), { code }))
    tick(dt)
  }
  const open = () => {
    mission.start({ completed: [], discovered: [] })
    runner.position = mission.objective!.destination!
    key()
  }
  open()
  const board = () => mission.objective!.choices!.budget!
  return { mission, tick, key, board, canvas, controls, open, sound, obstacles }
}

it.each([
  { fund: [0, 0], help: [1, 1], wait: ['Surf Club', 'Mission Ink'] },
  { fund: [1, 1], help: [0, 2], wait: ['Fog Cabs', 'Surf Club'] },
  { fund: [2, 2], help: [1, 0], wait: ['Bay Bikes', 'Hayes Café'] },
  { fund: [0, 1], help: [2, 2], wait: ['Fog Cabs', 'Hayes Café'] },
  { fund: [1, 2], help: [0, 2], wait: ['Fog Cabs', 'Hayes Café'] },
  { fund: [2, 0], help: [1, 1], wait: ['Fog Cabs', 'Mission Ink'] },
  { fund: [1, 1], help: [2, 0], wait: ['Bay Bikes', 'Mission Ink'] },
])('funds $fund, sends Miles to $help and leaves $wait waiting', ({ fund, help, wait }) => {
  const { mission, key, board, tick, controls, sound } = desk()
  const choose = (lane: number) => { controls.choice = lane; key() }
  tick(60)
  expect(board().lanes.map(row => row.credits)).toEqual([1, 1, 1])
  fund.forEach(choose)
  expect(board().lanes.reduce((sum, row) => sum + row.credits, 0)).toBe(5)
  for (const [wave, lane] of help.entries()) {
    expect(board()).toMatchObject({ stage: 'rush', wave })
    expect(mission.objective?.seconds).toBe(8)
    choose(lane)
    expect(board().lanes[lane].orders[wave].status).toBe('miles')
    choose((lane + 1) % 3)
    expect(board().stage).toBe('dispatch')
    tick(1.5)
  }
  expect(board().stage).toBe('report')
  const orders = board().lanes.flatMap(row => row.orders)
  expect(orders.filter(order => order.status === 'covered')).toHaveLength(2)
  expect(orders.filter(order => order.status === 'waiting').map(order => order.customer)).toEqual(wait)
  expect(mission.result).toBe('1 credit saved · Waiting: ' + wait.join(' & '))
  tick(3.3)
  expect(sound.say).toHaveBeenLastCalledWith(expect.objectContaining({ speaker: 'Mei', audio: 'vo-wzylyz' }))
  tick()
  expect(mission.status).toBe('done')
})

it('times out before accepting late input, retries only that wave, and clears the board on replay', () => {
  const { mission, key, tick, board, open, obstacles } = desk()
  key('ArrowDown')
  key('Enter')
  key()
  key('KeyA')
  key('KeyE', 8)
  expect(mission.objective?.prompt).toBe('Retry wave')
  key()
  expect(board()).toMatchObject({ stage: 'rush', wave: 0 })
  key()
  tick(1.5)
  tick(9)
  expect(board().stage).toBe('retry')
  key()
  expect(mission.objective).toMatchObject({ seconds: 8, detail: 'Already waiting: Surf Club' })
  expect(board().lanes.map(row => row.credits)).toEqual([1, 3, 1])
  key('KeyA')
  key()
  tick(1.5)
  expect(mission.result).toContain('Fog Cabs & Surf Club')
  mission.leave()
  expect(obstacles.size).toBe(0)
  open()
  expect(board().lanes.map(row => row.credits)).toEqual([1, 1, 1])
  expect(board().lanes.every(row => row.orders.every(order => order.status === 'open'))).toBe(true)
  expect(mission.objective?.seconds).toBeUndefined()
})

it('can split credits and cover both waves with gamepad X and A', () => {
  const { controls, mission, tick } = desk()
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
  vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, mapping: 'standard', buttons, axes: [] }] })
  const press = (index: number) => {
    for (const pressed of [true, true, false]) {
      buttons[index].pressed = pressed
      controls.pollGamepad(0.01)
      tick()
    }
  }
  ;[2, 0, 2, 0, 2, 0].forEach(press)
  tick(1.5)
  ;[2, 2, 0].forEach(press)
  tick(1.5)
  expect(mission.result).toContain('Fog Cabs & Hayes Café')
})

it.each([
  [390, 844, true], [480, 176, true], [667, 262, true], [844, 390, true], [1280, 720, false],
])('distinguishes selecting and dispatching on the board at %i×%i', (width, height, touch) => {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  const { canvas, controls, mission, tick } = desk()
  controls.touch = touch
  controls.choosing = !!mission.objective?.choices
  controls.dialogue = !!mission.objective?.dialogue
  expect([...controls.touchLayout().keys()]).toEqual(['KeyM'])
  const text = vi.fn<(label: string) => void>()
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    controls, box: vi.fn(), text, canvas: { parentElement: { style: { setProperty() {} } } },
    c: { setTransform() {}, save() {}, restore() {}, translate() {}, scale() {} },
  })
  hud['resize']()
  const draw = () => {
    text.mockClear()
    hud['budget'](mission.objective!)
    return text.mock.calls.map(([label]) => label)
  }
  const tap = (row: number) => {
    draw()
    const panel = controls.panel!
    expect(panel.x).toBeGreaterThan(0)
    expect(panel.x + panel.width).toBeLessThan(width)
    if (touch && width > height) expect(panel.x + panel.width).toBeLessThan(width - 116)
    expect(panel.y + panel.step * (panel.count + 1)).toBeLessThan(height)
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), {
      pointerType: touch ? 'touch' : 'mouse', pointerId: 1,
      clientX: panel.x + panel.width / 2, clientY: panel.y + panel.step * (row + 0.5),
    }))
    tick()
  }
  ;[1, 3, 1, 3].forEach(tap)
  expect(draw()).toEqual(expect.arrayContaining([
    'Already covered', touch ? 'TAP TO SELECT' : 'CLICK TO SELECT', touch ? 'Tap an OPEN row' : 'Click an OPEN row',
  ]))
  tap(0)
  expect(draw()).toEqual(expect.arrayContaining([
    'SELECTED', 'Help Bay Bikes', touch ? 'Tap here to dispatch' : 'Click or press E to dispatch',
  ]))
  tap(3)
  expect(draw()).toContain('DISPATCHED')
  tick(1.5)
  ;[2, 3].forEach(tap)
  tick(1.5)
  expect(mission.result).toContain('Fog Cabs & Surf Club')
})
