import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { CoffeeRun, coffeePickup } from '../src/coffee-run'
import { deckHandoff, deckPickup } from '../src/deck-drop'
import { ferryDashGates, ferryDashStart } from '../src/ferry-dash'
import { wirePosts } from '../src/founder-phone'
import { lombardCheckpoints, lombardStart } from '../src/lombard-trial'
import { FounderMode, matchaCarts, matchaCartObstacle, registerMatchaCarts } from '../src/matcha-carts'
import { distance, mix, offset, segmentT } from '../src/math'
import { slalomCourse } from '../src/scooter-slalom'
import { plantPark } from '../src/south-park'
import { twinPeaksDriftGates, twinPeaksDriftStart } from '../src/twin-peaks-drift'
import { demoGates, demoStart } from '../src/zero-disengagement'

async function loadCity() {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  try {
    return await City.load()
  } finally {
    vi.unstubAllGlobals()
  }
}

it('starts a twenty-second sprint-only buff at a service counter and lets it expire', () => {
  const cart = matchaCarts[0]
  const service = offset(cart, cart.yaw, 2)
  const mode = new FounderMode()
  expect(mode.sprintMultiplier).toBe(1)
  expect(mode.order(offset(cart, cart.yaw, 20))).toBe(false)
  expect(mode.objective(service)?.prompt).toBe('Order $14 ceremonial matcha')
  expect(mode.order(service)).toBe(true)
  expect(mode.seconds).toBe(20)
  expect(mode.sprintMultiplier).toBe(1.25)
  expect(mode.showToast).toBe(true)
  mode.tick(4)
  expect(mode.showToast).toBe(false)
  mode.tick(16)
  expect(mode.seconds).toBe(0)
  expect(mode.sprintMultiplier).toBe(1)
})

it('refreshes rather than stacking the buff and posts the last order to SF Wire', () => {
  const mode = new FounderMode()
  const posts = () => wirePosts({
    rank: 'Intern', completed: 1, total: 25, district: 'SF', heat: 0, hustles: [],
    matcha: mode.district ? { district: mode.district, active: mode.seconds > 0 } : undefined,
  })
  expect(posts().some(post => post.source === '@matchacap')).toBe(false)
  const [hayes, , , marina] = matchaCarts
  mode.order(offset(hayes, hayes.yaw, 2))
  mode.tick(7)
  mode.order(offset(marina, marina.yaw, 2))
  expect(mode.seconds).toBe(20)
  expect(mode.sprintMultiplier).toBe(1.25)
  expect(posts()[0].headline).toContain('Marina pop-up puts founder in FOUNDER MODE')
  mode.clear()
  expect(mode.sprintMultiplier).toBe(1)
  expect(posts()[0].headline).toContain('FOUNDER MODE wears off in Marina')
})

it('places four reachable, aligned cart footprints outside the mapped roads and sidewalks', async () => {
  const city = await loadCity()
  plantPark(city)
  const collision = new Collision(city)
  expect(matchaCarts.map(cart => cart.district)).toEqual(['Hayes Valley', 'Mission / Valencia', 'South Park', 'Marina'])
  for (const cart of matchaCarts) {
    const collider = matchaCartObstacle(cart)
    const service = offset(cart, cart.yaw, 2)
    expect(collision.blocked(cart, .98)).toBe(false)
    expect(collision.blocked(service, .45)).toBe(false)
    for (const fore of [-collider.halfLength, collider.halfLength]) {
      for (const side of [-collider.radius, collider.radius]) {
        const corner = offset(cart, collider.yaw, fore, side)
        const street = city.closestStreet(corner, undefined, 30)!
        expect(street.distance).toBeGreaterThan(street.street.halfWidth + street.street.sidewalk)
      }
    }
  }
  registerMatchaCarts(collision)
  expect(collision.objects.size).toBe(4)
  for (const cart of matchaCarts) {
    expect(collision.blocked(cart)).toBe(true)
    expect(collision.blocked(offset(cart, cart.yaw, 2))).toBe(false)
  }
})

it('keeps every cart collider clear of the marked side-hustle route segments', async () => {
  const slalom = slalomCourse(await loadCity())
  const coffee = new CoffeeRun()
  coffee.interact(coffeePickup)
  const routes = {
    'Valencia Slalom': [slalom.start, ...slalom.gates],
    'VC Coffee Run': [coffeePickup, coffee.objective(coffeePickup, true)!.destination!],
    'Stealth Deck Drop': [deckPickup, deckHandoff],
    'Lombard Time Trial': [lombardStart, ...lombardCheckpoints],
    'Zero-Disengagement': [demoStart, ...demoGates],
    'Twin Peaks Drift': [twinPeaksDriftStart, ...twinPeaksDriftGates],
    'Embarcadero Ferry Dash': [ferryDashStart, ...ferryDashGates],
  }
  for (const cart of matchaCarts) {
    const collider = matchaCartObstacle(cart)
    const footprintRadius = Math.hypot(collider.radius, collider.halfLength)
    for (const [name, points] of Object.entries(routes)) {
      for (const [i, end] of points.slice(1).entries()) {
        const start = points[i]
        const t = segmentT(collider, start, end)
        const closest = { x: mix(start.x, end.x, t), z: mix(start.z, end.z, t) }
        expect(distance(collider, closest), `${cart.district} · ${name} segment ${i + 1}`)
          .toBeGreaterThan(footprintRadius + 2)
      }
    }
  }
})
