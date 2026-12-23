import { Group, PerspectiveCamera, Vector2, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { FollowCamera } from '../src/follow-camera'
import { Game } from '../src/game'
import { angleDelta } from '../src/math'
import { Rides } from '../src/rides'
import { Runner } from '../src/runner'
import { StreetFights } from '../src/tenderloin'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

function brawl() {
  const streetFights = { update: vi.fn(() => []) }
  const game = Object.assign(Object.create(Game.prototype), {
    runner: {}, controls: {}, sound: {}, time: 3, streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []),
    world: { ferryDash: {}, twinPeaksDrift: {}, zeroDisengagement: {}, lombardTrial: {} },
    driving: {}, railway: {}, slalom: {}, deckDrop: {}, coffee: {},
  })
  const roaming = () => {
    streetFights.update.mockClear()
    game.brawl(.03)
    return (streetFights.update.mock.calls[0] as unknown[])[2]
  }
  return { game, roaming }
}

it('starts fights again only after ride duty and Deck Drop both end', () => {
  const { game, roaming } = brawl()
  expect(roaming()).toBe(true)
  game.rides.toggle()
  expect(roaming()).toBe(false)
  game.deckDrop.seconds = 0
  game.rides.toggle()
  expect(roaming()).toBe(false)
  game.deckDrop.seconds = undefined
  expect(roaming()).toBe(true)
})

it.each(['inOpening', 'active', 'viewer', 'driving.active', 'railway.aboard', 'slalom.running', 'coffee.seconds',
  'world.ferryDash.seconds', 'world.lombardTrial.seconds'])('blocks fights during %s', path => {
  const { game, roaming } = brawl()
  const parts = path.split('.')
  const key = parts.pop()!
  const owner = parts.reduce((parent, part) => parent[part], game)
  owner[key] = key === 'seconds' ? 0 : true
  expect(roaming()).toBe(false)
})

function escape(blocked: (p: { x: number, z: number }) => boolean) {
  const fights = Object.assign(Object.create(StreetFights.prototype), {
    fight: { phase: 'attack', slot: { actor: { position: new Vector3(0, 0, -2) } } }, streets: new Map(),
  })
  const runner = Object.assign(Object.create(Runner.prototype), {
    root: new Group(), model: new Group(), velocity: new Vector2(), follow: new FollowCamera(), yaw: 0,
    city: { ground: () => 0 }, collision: {
      move: (p: Vector3, dx: number, dz: number) => ({ x: p.x + dx, z: p.z + dz }),
      around: () => [], cameraBlocked: blocked,
    },
    sight: new Vector3(), yawView: 0, pitch: -.081, zoom: 0, lastLook: 2, firstPerson: false, swing: 0,
    sway: 0, lead: 0, speed: 0, lift: 0, bob: 0, dip: 0, rise: 0, ascending: 0, focusAhead: 0,
    jumpQueued: 0, locomotion() {}, place() {},
  })
  return { fights, runner }
}

it.each([
  ['open street', () => false],
  ['a pole', (p: { x: number, z: number }) => Math.hypot(p.x - .58, p.z - 2) < .22],
  ['a wall', (p: { x: number, z: number }) => p.x < -1.35],
])('keeps the camera behind Miles after he flees past %s', (_, blocked) => {
  const { fights, runner } = escape(blocked)
  const controls = { forward: -1, side: 0, sprint: true, pressed: () => false, down: () => false }
  const cam = new PerspectiveCamera(52, 16 / 9, .1, 200)
  for (let i = 0; i < 540; i++) {
    if (i === 180) fights.fight = undefined
    if (i === 240) controls.forward = 0
    runner.move(1 / 60, controls)
    fights.frame(1 / 60, runner)
    expect(runner.camera(cam, 1 / 60)).toBe(false)
    if (i < 240) expect(runner.yawView).toBe(0)
    if (i >= 120) {
      expect(Math.abs(angleDelta(-cam.rotation.y, Math.PI))).toBeLessThan(.08)
      expect(runner.position.z - cam.position.z).toBeGreaterThan(1.6)
    }
  }
  expect(Math.abs(runner.position.x)).toBeLessThan(.001)
  expect(runner.swing).toBe(0)
})

it('never puts an attacker in a tent', () => {
  const { fights } = escape(() => false)
  const spots = Array.from({ length: 100 }, (_, i) => fights.spots({
    area: 'Tenderloin', id: 'sample' + i, sidewalk: 3, grade: 0, length: 180, halfWidth: 3,
    sample: (s: number) => ({ x: 3050 + s, z: -2700 }),
  })).flat()
  expect(spots.some(s => s.bedding === 'tent')).toBe(true)
  expect(spots.some(s => s.hostile)).toBe(true)
  expect(spots.filter(s => s.bedding === 'tent' && s.hostile)).toHaveLength(0)
})

it.each([
  ['first person mid-retreat', () => false, 150, false],
  ['first person while looking around', () => false, 150, true],
  ['first person on the frame he stops', () => false, 240, false],
  ['a blocked chase camera', () => true, undefined, false],
])('keeps the view and heading together after a retreat in %s', (_, blocked, toggle, looking) => {
  const { fights, runner } = escape(blocked)
  Object.assign(runner, { head: new Group(), eye: new Vector3(), computer: { visible: false } })
  const controls = {
    forward: -1, side: 0, sprint: true, lookX: 0, lookY: 0, turn: 0, zoom: 0, pressed: () => false, down: () => false,
  }
  const cam = new PerspectiveCamera(52, 16 / 9, .1, 200)
  let last: number | undefined
  let released = 0
  for (let i = 0; i < 420; i++) {
    if (i === toggle) runner.firstPerson = true
    if (i === 180) fights.fight = undefined
    if (i === 240) controls.forward = 0
    if (i === 300) Object.assign(controls, { forward: 1, sprint: false })
    controls.lookX = looking && i >= 200 && i < 210 ? .05 : 0
    runner.look(1 / 60, controls)
    runner.move(1 / 60, controls)
    fights.frame(1 / 60, runner)
    const eyes = runner.camera(cam, 1 / 60)
    if (i >= (toggle ?? 0)) expect(eyes).toBe(true)
    if (last !== undefined && i !== toggle) expect(Math.abs(angleDelta(cam.rotation.y, last))).toBeLessThan(.2)
    if (i === 299) released = -cam.rotation.y
    last = cam.rotation.y
  }
  expect(Math.abs(angleDelta(-cam.rotation.y, released))).toBeLessThan(.05)
  expect(Math.abs(angleDelta(runner.yaw, released))).toBeLessThan(.05)
  expect(runner.swing).toBe(0)
})
