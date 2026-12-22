import { Group, type InstancedMesh, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import type { Progress } from '../src/career'
import { Street } from '../src/city'
import { Controls } from '../src/controls'
import type { Point } from '../src/math'
import { ReturnOffer } from '../src/return-offer'
import { Playback } from '../src/story-input'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(), label: () => new Mesh(),
}))
vi.mock('../src/reach', () => ({ gripBar: () => vi.fn(), supportLaptop: () => vi.fn() }))
vi.mock('../src/liftgate', () => ({
  Liftgate: class {
    device = new Group()
    reset() {}
    take() {}
    open() {}
    close() {}
  },
}))
vi.mock('../src/actors', () => {
  class Actor {
    root = new Group()
    model = new Group().add(Object.assign(new Group(), { name: 'RightArm' }))
    position = this.root.position
    yaw = 0
    place(_: unknown, p: Point, yaw: number) {
      this.position.set(p.x, 0, p.z)
      this.yaw = yaw
    }
    animate() {}
    pose() {}
    borrow() {}
    locomotion() {}
  }
  class Vehicle extends Actor {
    halfLength = 2.4
    get x() { return this.position.x }
    get z() { return this.position.z }
    roll() {}
    brake() {}
  }
  return { Actor, Vehicle, laptop: () => new Group() }
})

afterEach(() => vi.unstubAllGlobals())

function start(outcome: Progress['outcome'], terms?: Progress['terms'], device = 'keyboard', moving = true) {
  const canvas = Object.assign(new EventTarget(), { setPointerCapture() {} })
  const button = { pressed: false }
  vi.stubGlobal('window', canvas)
  vi.stubGlobal('HTMLButtonElement', class {})
  vi.stubGlobal('matchMedia', () => ({ matches: device === 'touch' }))
  vi.stubGlobal('innerWidth', 780)
  vi.stubGlobal('innerHeight', 390)
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes: [], buttons: [button] }] })
  const controls = new Controls(canvas as unknown as HTMLCanvasElement)
  const sound = { say: vi.fn(), clear: vi.fn(), score: vi.fn(), play: vi.fn(), loop: vi.fn(), speaking: false,
    line: undefined as { speaker: string } | undefined }
  const runner = {
    position: new Vector3(), current: { time: 0 }, rightGrip: undefined,
    travel: ({ x, z }: Point) => runner.position.set(x, 0, z),
    pose: vi.fn(), look: vi.fn(), move: vi.fn(), freeze: vi.fn(), carry: vi.fn(),
  }
  const road = new Street(['19507000', 'Marine Dr', 'Presidio', 5, 40, 16, 0, 0, 0, 0, -800])
  const objects = new Set()
  const mission = new ReturnOffer({
    controls, sound, runner, assets: { object: () => new Group() }, scene: new Group(), collision: { objects },
    city: { ground: () => 0, streets: new Map([[road.id, road]]) },
  } as unknown as Crew)
  const progress = { completed: ['termsheetwar'], discovered: [], outcome, terms }
  mission.start(progress)
  function frame(dt = .02) {
    mission.step(dt, 0)
    controls.endFrame()
  }
  function step() {
    controls.held.add('KeyW')
    frame(.001)
    controls.held.delete('KeyW')
  }
  if (moving) step()
  function act() {
    controls.actionOnly = !!mission.objective?.actionOnly
    const { x, y } = controls.touchLayout().get('KeyE')!
    const send = (down: boolean) => {
      if (device === 'pad') {
        button.pressed = down
        controls.pollGamepad(.02)
      } else if (device === 'touch') {
        canvas.dispatchEvent(Object.assign(new Event(down ? 'pointerdown' : 'pointerup'),
          { pointerType: 'touch', pointerId: 1, clientX: x, clientY: y }))
      } else canvas.dispatchEvent(Object.assign(new Event(down ? 'keydown' : 'keyup'), { code: 'KeyE' }))
    }
    send(true)
    frame()
    send(false)
  }
  function approach() {
    runner.travel(mission.objective!.destination!)
    frame()
  }
  return { mission, act, step, approach, frame, sound, runner, objects, progress, controls }
}

it('requires an overtake, fails a missed interception and cleans up on retry', () => {
  const { mission, act, step, frame, objects, progress, approach } = start('independent')
  const first = mission.objective!.destination!
  act()
  frame(2)
  expect(mission.objective!.destination!.z).toBeLessThan(first.z)
  frame(12)
  expect(mission.status).toBe('failed')
  const failed = { ...mission.attempt }
  expect(failed.errors).toBe(1)
  frame(30)
  expect(mission.attempt).toEqual(failed)
  mission.leave()
  expect(objects.size).toBe(0)
  mission.start(progress)
  step()
  expect(mission.objective?.destination).toEqual(first)
  approach()
  expect(mission.objective?.prompt).toBe('Flag down robotaxi')
})

it('counts a single tap beside the cab once Miles is ahead of it', () => {
  const { mission, act, frame, runner } = start('independent')
  const target = mission.objective!.destination!
  runner.travel({ ...target, z: target.z + 8 })
  frame()
  act()
  expect(mission.objective?.goal).toBe('Keep going! Get ahead of the cab.')
  runner.travel(target)
  frame()
  expect(mission.objective?.goal).toBe('Robotaxi stopped.')
})

it('holds the cab and the clock until Miles moves', () => {
  const { mission, step, frame } = start('independent', 'team', 'keyboard', false)
  const { destination, seconds } = mission.objective!
  frame(30)
  expect(mission.status).toBe('running')
  expect(mission.attempt.activeMs).toBe(0)
  expect(mission.objective).toMatchObject({ destination, seconds, goal: 'Sprint past the cab on its right. It leaves when you move.' })
  const asha = (mission as unknown as { intern: { root: Group } }).intern.root.position.clone()
  step()
  expect(mission.attempt.activeMs).toBeCloseTo(1)
  expect((mission as unknown as { intern: { root: Group } }).intern.root.position.distanceTo(asha)).toBeLessThan(.05)
  frame(1)
  expect(mission.objective!.seconds).toBeCloseTo(seconds! - 1, 1)
  expect(mission.objective!.goal).toBe('Sprint past the cab on its right.')
})

it('forgets the tap once the cab pulls away and says how to flag it on failure', () => {
  const { mission, act, frame, runner } = start('independent')
  const target = mission.objective!.destination!
  runner.travel({ ...target, z: target.z + 8 })
  frame()
  act()
  frame(14)
  expect(mission.objective?.goal).toBe('The cab got away. Hold W + Shift to sprint, press E as you pass on its right.')
})

it('lets the player hold action while passing but requires separate taps to dance', () => {
  const { mission, controls, frame, runner } = start('independent')
  const target = mission.objective!.destination!
  runner.travel({ ...target, z: target.z + 8 })
  controls.held.add('KeyE')
  frame()
  expect(mission.objective?.prompt).toBe('Flag it as you pass')
  runner.travel(target)
  frame()
  expect(mission.objective?.goal).toBe('Robotaxi stopped.')
  frame(1.1)
  frame(.46)
  expect(mission.objective?.prompt).toBe('Dance now')
  expect(mission.objective?.progress).toBe(0)
})

it.each(['leaving', 'entering'])('honors E on the frame %s the laptop, Asha and bell prompts', direction => {
  const { mission, runner, approach, act, frame } = start('independent')
  approach()
  act()
  frame(1.1)
  for (let beat = 0; beat < 3; beat++) {
    for (let i = 0; i < 100 && mission.objective?.prompt !== 'Dance now'; i++) frame()
    act()
  }
  frame(1.2)
  function interact(label: string, radius: number) {
    const target = mission.objective!.destination!
    runner.travel({ x: target.x + radius + .04, z: target.z })
    expect(mission.objective?.prompt).toBeUndefined()
    act()
    expect(mission.objective?.destination).toEqual(target)
    const step = direction === 'leaving' ? .08 : -.08
    runner.position.x = target.x + radius - step / 2
    expect(mission.objective?.prompt).toBe(direction === 'leaving' ? label : undefined)
    runner.move.mockImplementationOnce(() => { runner.position.x += step })
    act()
  }
  interact('Take laptop', 1.55)
  expect(mission.objective?.goal).toBe('Laptop recovered.')
  frame(1.6)
  interact('Hand laptop to Asha', 2.05)
  expect(mission.objective?.goal).toBe('A return offer.')
  frame(1.5)
  approach()
  act()
  expect(mission.objective?.goal).toBe('Meet Asha at the bell.')
  frame(3)
  interact('Ring together', 2.25)
  expect(mission.objective?.goal).toBe('Independent Series B')
})

it.each([
  ['keyboard', 'independent', 'team', 'Independent Series B  ·  You $500,000', 'Team: $1,500,000 today'],
  ['pad', 'acquired', 'founder', 'Apex acquisition  ·  You $3,000,000', 'Team: $7,000,000 in 90 days'],
  ['touch', 'independent', 'founder', 'Independent Series B  ·  You $800,000', 'Team: $1,200,000 in 90 days'],
  ['touch', 'acquired', 'team', 'Apex acquisition  ·  You $2,000,000', 'Team: $8,000,000 today'],
  ['keyboard', 'acquired', undefined, 'Apex acquisition', undefined],
  ['pad', 'independent', undefined, 'Independent Series B', undefined],
] as const)('plays through on %s with the %s / %s deal', (device, outcome, terms, goal, detail) => {
  const { mission, approach, act, frame, sound, runner, objects } = start(outcome, terms, device)
  approach()
  act()
  frame(1.1)
  expect(sound.say).toHaveBeenCalledWith(expect.objectContaining({ audio: 'cab04' }))
  expect(mission.objective?.choices).toBeUndefined()
  frame(.26)
  act()
  expect(mission.objective).toMatchObject({ detail: 'Human check  ·  0 / 3 moves', feedback: undefined })
  expect(mission.attempt.errors).toBe(0)
  for (let i = 0; i < 55; i++) frame()
  act()
  expect(mission.objective?.feedback).toBe('Too late! Tap inside the green.')
  expect(mission.attempt.errors).toBe(1)
  expect(mission.objective?.progress).toBe(0)
  for (let beat = 0; beat < 3; beat++) {
    for (let i = 0; i < 100 && mission.objective?.prompt !== 'Dance now'; i++) frame()
    expect(mission.objective?.prompt).toBe('Dance now')
    expect(mission.objective?.feedback).toBeUndefined()
    expect(mission.objective?.progress).toBe(beat / 3)
    act()
    if (beat < 2) expect(mission.objective?.progress).toBe((beat + 1) / 3)
  }
  frame(1.2)
  expect(mission.objective?.prompt).toBeUndefined()
  approach()
  act()
  expect(runner.carry).toHaveBeenCalledWith(true)
  frame(1.6)
  expect(mission.objective?.prompt).toBeUndefined()
  approach()
  act()
  frame(1.5)
  expect(runner.carry).toHaveBeenLastCalledWith(false)
  expect(mission.objective?.detail).toBe(goal)
  approach()
  expect(mission.objective?.prompt).toBeUndefined()
  frame(3)
  expect(mission.objective?.prompt).toBe('Ring together')
  act()
  expect(mission.objective).toMatchObject({ goal, detail })
  expect(runner.rightGrip).toBeDefined()
  const atBell = { ...mission.attempt }
  sound.speaking = true
  frame(.65)
  expect(sound.play).toHaveBeenCalledWith('ipoBell', .85)
  const spoken = sound.say.mock.lastCall!.map(line => line.audio)
  const replies = { independent: { team: ['finale06'], founder: ['finale07'] },
    acquired: { team: ['finale08'], founder: ['finale09', 'finale10'] } }
  expect(spoken).toEqual([outcome === 'acquired' ? 'finale04' : 'finale05', ...terms ? replies[outcome][terms] : []])
  frame(3)
  expect(mission.status).toBe('running')
  sound.speaking = false
  frame()
  expect(mission.status).toBe('done')
  expect(mission.attempt).toEqual(atBell)
  expect(mission.result).toBe('Return offer delivered')
  expect(mission.venture).toEqual({})
  mission.leave()
  expect(objects.size).toBe(0)
  expect(runner.rightGrip).toBeUndefined()
})

it.each([
  ['independent', 'team', ['Dev', 'Kim', 'Toni', 'Mei'], ['Dev', 'Kim', 'Toni', 'Mei'], true],
  ['independent', 'founder', ['Dev', 'Kim'], ['Dev', 'Kim'], false],
  ['acquired', 'team', ['Dev', 'Kim', 'Toni', 'Mei'], [], true],
  ['acquired', 'founder', [], [], false],
  ['acquired', undefined, ['Dev', 'Kim', 'Toni', 'Mei'], ['Dev', 'Kim', 'Toni', 'Mei'], true],
] as const)('stages the %s / %s ending with its own guests', (outcome, terms, invited, staying, celebrates) => {
  const { mission, approach, act, frame } = start(outcome, terms)
  const block = vi.spyOn(mission as unknown as { block(at: Vector3, radius: number): void }, 'block')
  const { reception, guests } = mission as unknown as {
    reception: { board: Group, seats: Record<string, Group>, confetti: Record<string, { mesh: InstancedMesh }> }
    guests: Record<string, { root: Group }>
  }
  const here = () => Object.keys(guests).filter(name => guests[name].root.visible)
  const empty = Object.keys(guests).filter(name => !(invited as readonly string[]).includes(name))
  expect(here()).toEqual([])
  approach()
  act()
  frame(1.1)
  for (let beat = 0; beat < 3; beat++) {
    for (let i = 0; i < 100 && mission.objective?.prompt !== 'Dance now'; i++) frame()
    act()
  }
  frame(1.2)
  approach()
  act()
  frame(1.6)
  expect(here()).toEqual(invited)
  expect(Object.keys(guests).filter(name => reception.seats[name].visible)).toEqual(empty)
  expect(reception.board.visible).toBe(terms === 'founder')
  expect(block).toHaveBeenCalledTimes(terms === 'founder' ? 5 : 4)
  approach()
  act()
  frame(1.5)
  approach()
  frame(3)
  const before = Object.fromEntries(invited.map(name => [name, guests[name].root.position.clone()]))
  act()
  for (let i = 0; i < 80; i++) frame(.1)
  expect(invited.filter(name => guests[name].root.position.distanceTo(before[name]) < .01)).toEqual(staying)
  expect(Object.values(reception.confetti).filter(({ mesh }) => mesh.visible)).toHaveLength(celebrates ? 1 : 0)
  for (const aspect of [.46, .75, 1, 1.2, 1.3, 16 / 9]) {
    const camera = new PerspectiveCamera(43, aspect)
    mission.camera(camera)
    camera.updateMatrixWorld()
    for (const name of empty) for (const edge of [-.2, .2]) {
      const card = reception.seats[name].localToWorld(new Vector3(edge, 1.13, 0)).project(camera)
      expect(Math.abs(card.x), `${name} at ${aspect}`).toBeLessThan(.98)
    }
  }
})

it('names the sprint control for each device', () => {
  const { mission, controls } = start('independent', 'team')
  expect(mission.objective?.detail).toBe('Hold W + Shift to sprint, press E as you pass')
  vi.spyOn(controls, 'gamepad', 'get').mockReturnValue(true)
  expect(mission.objective?.detail).toBe('Hold RB to sprint, press A as you pass')
  vi.spyOn(controls, 'touch', 'get').mockReturnValue(true)
  expect(mission.objective?.detail).toBe('Push the stick all the way to sprint, tap ACT as you pass')
})

it('replays the chase with the recorded controls the score server uses', () => {
  const { mission, frame } = start('independent', 'team')
  Object.assign(mission, { crew: { ...(mission as unknown as { crew: Crew }).crew, controls: new Playback() } })
  expect(mission.objective?.goal).toBe('Sprint past the cab on its right.')
  frame(20)
  expect(mission.status).toBe('failed')
})
