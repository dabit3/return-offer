import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector2, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import type { City } from '../src/city'
import { Collision } from '../src/collision'
import { doorway, plaza } from '../src/conference-room'
import { Controls } from '../src/controls'
import { firstHireLines } from '../src/dialogue'
import { FirstHire } from '../src/first-hire'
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
  },
  laptop: () => new Group(),
}))

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  label: () => new Mesh(undefined, new MeshStandardMaterial()),
}))

afterEach(() => vi.unstubAllGlobals())

function setup(input = 'keyboard', fps = 30) {
  const listener = { addEventListener: vi.fn() }
  vi.stubGlobal('window', listener)
  vi.stubGlobal('matchMedia', () => ({ matches: input === 'touch' }))
  const controls = new Controls(listener as unknown as HTMLCanvasElement)
  const axes = [0, 0, 0, 0]
  const action = { pressed: false, value: 0 }
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes, buttons: [action] }] })
  const city = { blocks: new Map(), ground: () => 2.44, nearby: () => [], waterLevel: () => 0 } as unknown as City
  const collision = new Collision(city)
  const sound = { play: vi.fn(), say: vi.fn(), clear: vi.fn(), score: vi.fn(), loop: vi.fn(), speaking: false }
  const runner: Runner = Object.assign(Object.create(Runner.prototype), {
    root: new Group(), model: new Group(), city, collision, sound, velocity: new Vector2(), follow: new FollowCamera(),
    locomotion: vi.fn(), carry: vi.fn(), yaw: 0,
  })
  const assets = { object: () => new Group() }
  const mission = new FirstHire({ runner, controls, city, collision, sound, assets, scene: new Scene() } as unknown as Crew)
  const progress = { completed: ['pitch'], discovered: [] }
  mission.start(progress)
  function move(seconds: number, forward = 0, side = 0) {
    if (input === 'touch') controls.stick = { id: 1, x: 80, y: 180, dx: side, dy: -forward }
    else if (input === 'controller') {
      axes[0] = side
      axes[1] = -forward
    } else {
      controls.held.clear()
      const [up, down, left, right] = input === 'arrows'
        ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] : ['KeyW', 'KeyS', 'KeyA', 'KeyD']
      if (forward) controls.held.add(forward > 0 ? up : down)
      if (side) controls.held.add(side > 0 ? right : left)
    }
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      controls.pollGamepad(1 / fps)
      mission.step(1 / fps, i / fps)
      controls.endFrame()
    }
  }
  move(1 / fps)
  return { mission, move, sound, collision, progress, runner, action }
}

function until(mission: FirstHire, move: (seconds: number) => void, cue: string) {
  for (let i = 0; i < 80 && mission.objective?.cue?.text !== cue; i++) move(0.1)
  expect(mission.objective?.cue?.text).toBe(cue)
}

type Move = (seconds: number, forward?: number, side?: number) => void

// Sidestep a charge, then walk back to the middle of the doorway once it bounces.
function dodge(mission: FirstHire, move: Move, dir = -1) {
  until(mission, move, 'STEP ASIDE')
  move(0.4, 0, dir)
  for (let i = 0; i < 40 && /^(STEP ASIDE|DODGED)/.test(mission.objective?.cue?.text ?? ''); i++) move(0.1)
  for (let i = 0; i < 80 && mission.objective?.progress !== 1 && mission['was']!.side * dir > 0.2; i++) move(0.05, 0, -dir)
}

function finale(input = 'keyboard', fps = 30) {
  const run = setup(input, fps)
  const { move, mission } = run
  move(10.9 / 4.32, 1)
  move(8.8 / 4.32, -1)
  move(2.5 / 4.32, 0, -1)
  move(9.3 / 4.32, 1)
  expect(mission.objective?.progress).toBe(2 / 3)
  return run
}

it('catches Miles if he stands still, counts one mistake and lets him try again', () => {
  const { mission, move } = finale()
  move(2.4 / 4.32, 0, 1)
  until(mission, move, 'CAUGHT')
  expect(mission['attempt'].errors).toBe(1)
  expect(mission.status).toBe('running')
  expect(mission.objective?.feedback).toMatch(/lane turns red/)
  for (let i = 0; i < 3; i++) dodge(mission, move)
  expect(mission.objective?.progress).toBe(1)
  expect(mission['attempt'].errors).toBe(1)
})

it.each([
  [5.65, -2.55], [5.65, 2.55], [7.6, -2.55], [7.6, 2.55],
])('catches Miles standing still in the doorway corner at %s, %s on every charge', (at, side) => {
  for (const dodges of [0, 1, 2]) {
    const { mission, move, runner } = finale('keyboard', 60)
    const p = plaza(at, side)
    runner.position.set(p.x, 2.44, p.z)
    mission['dodges'] = dodges
    until(mission, move, 'STEP ASIDE')
    move(1.2)
    expect(mission['attempt'].errors).toBe(1)
  }
})

it('bounces the first two charges off the door, then rolls the third into the room', () => {
  const { mission, move } = finale()
  move(2.4 / 4.32, 0, 1)
  for (const left of [2, 1]) {
    until(mission, move, 'STEP ASIDE')
    move(0.4, 0, left === 2 ? -1 : 1)
    until(mission, move, 'DODGED · ' + left + ' MORE')
    expect(mission.objective).toMatchObject({ progress: 2 / 3, detail: '2 / 3 muted  ·  ' + (3 - left) + ' / 3 dodged' })
    // An ordinary sidestep stays on the strip, so the next charge follows without a walk back.
    move(0.9)
    expect(mission.objective?.cue?.text).toBe('GET READY')
  }
  dodge(mission, move)
  move(0.2)
  expect(mission.objective).toMatchObject({ progress: 1, goal: 'All quiet. Kim is fixing the site.' })
  expect(mission['attempt'].errors).toBe(0)
})

it.each([[0, 0.6, 0], [0, 0.7, 1], [2, 0.37, 0], [2, 0.47, 1]])('gives Miles less time on each charge (charge %s, %s s late)', (level, delay, errors) => {
  const { mission, move } = finale()
  move(2.4 / 4.32, 0, 1)
  for (let i = 0; i < level; i++) dodge(mission, move)
  for (let i = 0; i < 400 && mission.objective?.cue?.text !== 'STEP ASIDE'; i++) move(1 / 30)
  move(delay)
  move(0.6, 0, 1)
  move(0.2)
  expect(mission['attempt'].errors).toBe(errors)
  expect(mission['dodges'] + mission['muted'] - 2).toBe(level + 1 - errors)
})

it.each([5.7, 7])('leaves the same time to dodge the last charge from %s m out', at => {
  for (const [late, errors] of [[0.3, 0], [0.45, 1]]) {
    const { mission, move, runner } = finale('keyboard', 60)
    const p = plaza(at)
    runner.position.set(p.x, 2.44, p.z)
    mission['dodges'] = 2
    until(mission, move, 'GET READY')
    for (let i = 0; i < 400 && mission.objective?.cue?.text !== 'STEP ASIDE'; i++) move(1 / 60)
    move(late)
    move(0.8, 0, -1)
    expect(mission['attempt'].errors).toBe(errors)
  }
})

it.each([15, 60])('catches the same late dodge at %s fps', fps => {
  const { mission, move } = finale('keyboard', fps)
  move(2.4 / 4.32, 0, 1)
  dodge(mission, move)
  dodge(mission, move)
  for (let i = 0; i < 100 && mission.objective?.cue?.text !== 'STEP ASIDE'; i++) move(1 / 15)
  move(6 / 15)
  move(0.8, -1, -1)
  expect(mission['attempt'].errors).toBe(1)
})

it('silences the countdown before the horn', () => {
  const { mission, move, sound } = finale()
  const ringing = new Set<object>()
  let overlap = 0
  sound.play.mockImplementation((name: string) => {
    if (name === 'horn') overlap = ringing.size
    if (name !== 'relay') return
    const source = { stop: () => ringing.delete(source) }
    ringing.add(source)
    return { source }
  })
  move(2.4 / 4.32, 0, 1)
  until(mission, move, 'STEP ASIDE')
  expect(sound.play).toHaveBeenCalledWith('horn', expect.anything(), expect.anything())
  expect(overlap).toBe(0)
})

it('points Miles behind the next bot, including after he runs past it', () => {
  const { mission, move, runner } = setup()
  move(0.1)
  expect(mission.objective?.cue?.text).toBe('WALK FORWARD')
  move(1.2, 1)
  expect(mission.objective?.cue?.text).toBe('KEEP WALKING')
  const p = plaza(7)
  runner.position.set(p.x, 2.44, p.z)
  move(0.1)
  expect(mission.objective?.cue?.text).toBe('GET BEHIND THE BOT')
})

it.each([-1, 1])('still pushes a bot when Miles walks up beside the fence (side %s)', side => {
  const { mission, move, runner } = setup()
  const i = side + 1
  const bot = mission['bots'][i]
  const p = plaza(bot.forward - 1.7, bot.side + side * 1.15)
  runner.position.set(p.x, 2.44, p.z)
  move(10 / 4.32, 1)
  expect(mission['bots'][i].forward).toBeGreaterThanOrEqual(doorway)
})

it('keeps the last bot waiting until Miles is in the doorway', () => {
  const { mission, move } = finale()
  move(1.5, -1)
  move(4)
  expect(mission.objective).toMatchObject({ progress: 2 / 3, cue: { text: 'STAND IN THE DOORWAY' } })
  expect(mission['attempt'].errors).toBe(0)
})

it.each([['keyboard', 15], ['arrows', 30], ['controller', 30], ['touch', 60]] as const)(
  'herds three bots with %s movement, not confirmations, then resets on replay', (input, fps) => {
    const { mission, move, sound, collision, progress } = setup(input, fps)
    expect(sound.say).toHaveBeenCalledWith(firstHireLines[0])
    expect(mission.objective).toMatchObject({ progress: 0, seconds: 45 })
    expect(mission.objective?.choices).toBeUndefined()
    const pace = input === 'touch' ? 7.92 : 4.32
    move(10.9 / pace, 1)
    expect(mission.objective?.progress).toBe(1 / 3)
    move(8.8 / pace, -1)
    move(2.5 / pace, 0, -1)
    move(9.3 / pace, 1)
    expect(mission.objective?.progress).toBe(2 / 3)
    move(2.4 / pace, 0, 1)
    for (let i = 0; i < 3; i++) dodge(mission, move)
    move(1)
    expect(mission.objective?.progress).toBe(1)
    expect(mission['clock']).toBeLessThan(30)
    expect(mission['attempt'].errors).toBe(0)
    expect(sound.say).toHaveBeenCalledTimes(1)
    move(1.5)
    expect(sound.say).toHaveBeenCalledWith(firstHireLines[1])
    expect(mission.status).toBe('done')
    mission.leave()
    expect(collision.objects.size).toBe(0)
    mission.start({ ...progress, completed: ['pitch', 'firsthire'] })
    move(0.1)
    expect(mission.objective?.progress).toBe(0)
  },
)

it('lets unattended carts drift back, times out and offers an intro skip on retry', () => {
  const { mission, move, collision, progress, sound, action } = setup('controller')
  move(1.5, 1)
  const center = mission['bots'][1]
  const pushed = center.forward
  expect(pushed).toBeGreaterThan(3)
  move(1, -1)
  move(3)
  expect(center.forward).toBeLessThan(pushed)
  move(41)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.prompt).toBe('Retry stand-up')
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.objective).toMatchObject({ progress: 0, seconds: 45 })
  mission.leave()
  expect(collision.objects.size).toBe(0)
  mission.start({ ...progress, failed: ['firsthire'] })
  sound.speaking = true
  move(0.25)
  expect(mission.objective?.prompt).toBe('Skip intro')
  action.pressed = true
  move(1 / 30)
  expect(mission.objective).toMatchObject({ progress: 0, seconds: 45 })
})

it.each([16 / 9, 390 / 844])('keeps the playable strip in view at aspect %f', aspect => {
  const { mission, runner } = setup()
  const camera = new PerspectiveCamera(55, aspect)
  for (const [f, side] of [[-3.5, 0], [6, -3.5], [6, 3.5]]) {
    const p = plaza(f, side)
    runner.position.set(p.x, 2.44, p.z)
    mission.camera(camera)
    camera.updateMatrixWorld()
    for (const target of [p, plaza(doorway, -3.3), plaza(doorway, 3.3), plaza(-0.5, -3.2), plaza(-0.5, 3.2)]) {
      const screen = new Vector3(target.x, 2.44, target.z).project(camera)
      expect(Math.max(Math.abs(screen.x), Math.abs(screen.y))).toBeLessThan(1)
    }
  }
})
