import { readFile } from 'node:fs/promises'
import { Group, PerspectiveCamera, Scene } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import type { Vehicle } from '../src/actors'
import type { Assets, Character } from '../src/assets'
import { City, roadPose, sharedLanes } from '../src/city'
import { Collision } from '../src/collision'
import { Directions } from '../src/directions'
import { distance, type Point } from '../src/math'
import { Pedestrians } from '../src/pedestrians'
import { wharfWalk } from '../src/warming-hut'

vi.mock('../src/streets', async () => ({ roadPose: (await import('../src/city')).roadPose }))

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    position = this.root.position
    yaw = 0

    constructor(_assets: Assets, readonly name: Character) {}
    pose() {}
    locomotion() {}
    animate() {}
    detail() {}

    place(city: City, p: Point, yaw: number) {
      this.position.set(p.x, city.ground(p), p.z)
      this.yaw = yaw
    }
  },
}))

let city: City
let collision: Collision

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  try {
    city = await City.load()
  } finally {
    vi.unstubAllGlobals()
  }
  collision = new Collision(city)
  wharfWalk(city, collision)
})

it('walks the shared Mission crossing in both directions without stopping on Leese', () => {
  const road = city.streets.get('9144000')!
  const crowd = new Pedestrians(new Scene(), {} as Assets, city, new Directions(city),
    collision, { crossingBusy: () => false })
  const [w] = crowd['walkers']
  for (const side of [-1, 1]) for (const lane of sharedLanes) {
    const s = road.crosswalk(0) + side * lane
    crowd['start'](w, road, s + .01, side * road.landing, -1.5)
    expect(crowd['approachCrosswalk'](w, s - .01)).toBe(true)
    for (let tick = 0; tick < 390 && w.crossing; tick++) crowd['cross'](w, 1 / 30, 11.7 + tick / 30)
    expect(w.crossing).toBeUndefined()
    expect(distance(w.actor.position, roadPose(road, s, -side * road.landing))).toBeLessThan(.001)
  }
})

it('dodges a slow car but falls and returns to the path after a direct fast hit', () => {
  const road = city.streets.get('5691000')!
  const s = 40
  for (const speed of [3, 16]) {
    const crowd = new Pedestrians(new Scene(), {} as Assets, city, new Directions(city),
      collision, { crossingBusy: () => false })
    const walker = crowd['walkers'][0]
    crowd['wait'] = 10
    crowd['start'](walker, road, s, 0, 0, 'idle', road.sample(s).yaw)
    const car = { ...roadPose(road, s - 10), root: new Group(), speed, radius: 1, halfLength: 2.26 } as Vehicle
    let tilt = 0
    for (let i = 0; i < 210; i++) {
      const p = roadPose(road, s - 10 + Math.min(25, speed * i / 30))
      Object.assign(car, p)
      car.root.position.set(p.x, city.ground(p), p.z)
      crowd.update(p, 1 / 30, i / 30, false, car)
      tilt = Math.max(tilt, Math.abs(walker.actor.root.rotation.z))
    }
    expect(tilt > 1.4).toBe(speed === 16)
    expect(walker.impact).toBeUndefined()
    expect(walker.dodging).toBe(false)
    expect(walker.actor.lift).toBe(0)
    expect(distance(walker.actor.position, roadPose(road, s))).toBeLessThan(0.1)
  }
})

it('keeps the ambient Wharf crowd moving', () => {
  const player = { x: -1819.3, z: -5385.6 }
  const pedestrians = new Pedestrians(new Scene(), {} as Assets, city, new Directions(city),
    collision, { crossingBusy: () => false })
  const walkers = pedestrians['walkers']
  const moved = walkers.map(() => 0)
  const camera = new PerspectiveCamera(52, 16 / 9, 0.1, 250)
  camera.position.set(player.x, city.ground(player) + 2, player.z)
  camera.lookAt(player.x, camera.position.y + 1, player.z - 0.01)
  pedestrians.update(player, 0, 0, false)
  const otto = walkers.find(w => w.actor.name === 'otto' && w.actor.root.visible)!
  const blocker = {
    ...roadPose(otto.street, otto.s + otto.sign * 0.85, otto.side), radius: 0.8, halfLength: 0.27,
  }
  collision.objects.add(blocker)
  try {
    for (let tick = 0; tick < 145 * 30; tick++) {
      const before = walkers.map(w => w.actor.root.visible ? w.actor.position.clone() : undefined)
      pedestrians.update(player, 1 / 30, tick / 30, false)
      for (let i = 0; i < walkers.length; i++) {
        const { actor } = walkers[i]
        const start = before[i]
        if (actor.root.visible && start) moved[i] += distance(actor.position, start)
      }
      pedestrians.recycleBlocked(player, tick / 30, camera)
    }
  } finally {
    collision.objects.delete(blocker)
  }
  expect(walkers).toHaveLength(24)
  const stranded = walkers.flatMap((w, i) => moved[i] < 10 ? [{ name: w.actor.name, metres: moved[i] }] : [])
  expect(stranded).toEqual([])
})

it.each([
  { name: 'Mason St', id: '15112000', s: 5.25, side: 6.3, obstacleAt: 11.8 },
  { name: 'Bay St', id: '2794000', s: 79, side: -6.55 },
])('does not keep reversing in a short blocked section of $name', ({ id, s, side, obstacleAt }) => {
  const street = city.streets.get(id)!
  const start = roadPose(street, s, side)
  const player = { x: start.x, z: start.z + 24 }
  const camera = new PerspectiveCamera(52, 16 / 9, 0.1, 250)
  camera.position.set(player.x, city.ground(player) + 2, player.z)
  camera.lookAt(start.x, city.ground(start) + 1, start.z)
  const pedestrians = new Pedestrians(new Scene(), {} as Assets, city, new Directions(city),
    collision, { crossingBusy: () => false })
  const walkers = pedestrians['walkers']
  const [walker] = walkers
  walkers.length = 1
  pedestrians['wait'] = Infinity
  pedestrians['start'](walker, street, s, side, 3.9)

  const obstacle = obstacleAt === undefined ? undefined : {
    ...roadPose(street, obstacleAt, side), radius: 0.35, halfLength: 0.35,
  }
  let reversals = 0
  let furthest = walker.s
  let settledAt = walker.s
  let drift = 0
  if (obstacle) collision.objects.add(obstacle)
  try {
    for (let tick = 0; tick < 145 * 30; tick++) {
      const prev = walker.street, sign = walker.sign
      pedestrians.update(player, 1 / 30, tick / 30, false)
      pedestrians.recycleBlocked(player, tick / 30, camera)
      expect(walker.street).toBe(street)
      if (walker.street === prev && sign !== walker.sign) reversals++
      furthest = Math.max(furthest, walker.s)
      if (tick === 30 * 30) settledAt = walker.s
      if (tick > 30 * 30) drift = Math.max(drift, Math.abs(walker.s - settledAt))
    }
  } finally {
    if (obstacle) collision.objects.delete(obstacle)
  }

  expect(reversals).toBeLessThanOrEqual(2)
  expect(reversals).toBe(1)
  expect(furthest - walker.s).toBeGreaterThan(1)
  expect(drift).toBeCloseTo(0, 4)
  expect(walker.s).toBeGreaterThan(s + 2)
  if (obstacle) {
    const blockedAt = walker.s
    for (let tick = 0; tick < 90; tick++) pedestrians.update(player, 1 / 30, 145 + tick / 30, false)
    expect(walker.s).toBeGreaterThan(blockedAt + 5)
  }
})

it('continues in the retreat direction when that obstruction clears first', () => {
  const street = city.streets.get('15112000')!
  const side = 6.3
  const start = roadPose(street, 10.3, side)
  const player = { x: start.x, z: start.z + 24 }
  const pedestrians = new Pedestrians(new Scene(), {} as Assets, city, new Directions(city),
    collision, { crossingBusy: () => false })
  const [walker] = pedestrians['walkers']
  pedestrians['wait'] = Infinity
  pedestrians['start'](walker, street, 10.3, side, 3.9)

  const ahead = { ...roadPose(street, 11.8, side), radius: 0.35, halfLength: 0.35 }
  const behind = { ...roadPose(street, 7.2, side), radius: 0.35, halfLength: 0.35 }
  const tick = (from: number, to: number) => {
    for (let n = from * 30; n < to * 30; n++) pedestrians.update(player, 1 / 30, n / 30, false)
  }
  collision.objects.add(ahead)
  collision.objects.add(behind)
  try {
    tick(0, 30)
    expect(walker.retreat).toBeDefined()
    expect(walker.sign).toBe(-1)
    expect(walker.s).toBeGreaterThan(7.2)
    collision.objects.delete(behind)
    tick(30, 34)
    expect(walker.s).toBeLessThan(7.2)
    expect(walker.sign).toBe(-1)
  } finally {
    collision.objects.delete(ahead)
    collision.objects.delete(behind)
  }
})

it('keeps passers-by out from between a cutscene camera and its subject', () => {
  const street = city.streets.get('19507000')!
  const side = 6.3
  const pedestrians = new Pedestrians(new Scene(), {} as Assets, city, new Directions(city),
    collision, { crossingBusy: () => false })
  const [walker, bystander] = pedestrians['walkers']
  pedestrians['wait'] = Infinity
  pedestrians['start'](walker, street, 60, side, 1.4)
  pedestrians['start'](bystander, street, 52, side, 1.4)

  const subject = roadPose(street, 60, side + 2), eye = roadPose(street, 60, side - 2)
  const player = { x: subject.x, z: subject.z }
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 250)
  camera.position.set(eye.x, 4, eye.z)
  camera.lookAt(subject.x, 4, subject.z)
  camera.focus = distance(eye, subject)
  pedestrians.clearShot(camera)
  expect(walker.actor.root.visible).toBe(false)
  expect(bystander.actor.root.visible).toBe(true)
  for (let n = 0; n < 12 * 30; n++) {
    pedestrians.update(player, 1 / 30, n / 30, false)
    pedestrians.clearShot(camera)
    expect(bystander.actor.root.visible).toBe(true)
    expect(pedestrians['inShot'](bystander.actor.position, .8)).toBe(false)
  }

  pedestrians.clearShot()
  expect(pedestrians['inShot'](eye, .8)).toBe(false)
})
