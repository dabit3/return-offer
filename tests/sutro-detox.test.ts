import { PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import type { Controls } from '../src/controls'
import { bridgeCenter } from '../src/golden-gate'
import { coastalMix } from '../src/sound'
import { SutroDetox, sutroBridgeOverlook, sutroOverlook } from '../src/sutro-detox'

const city = { ground: () => 18 }
const at = (point: { x: number, z: number }, y = 18) => ({ x: point.x, y, z: point.z })

it('cycles three founder lines on separate interactions without advancing out of range', () => {
  const encounter = new SutroDetox()
  const point = at(encounter.place)
  const play = () => encounter.interact(point, city)[0]
  expect(encounter.near(point, city)?.prompt).toBe('Talk to the Digital Detox Founder')
  const first = play()
  expect(first.text).toContain('Starlink Wi-Fi password on request')
  expect(encounter.interact(at(encounter.place, 21), city)).toEqual([])
  expect(encounter.interact(at(sutroOverlook), city)).toEqual([])
  const rest = [play(), play()]
  expect(rest.map(line => line.text)).toEqual(expect.arrayContaining([
    expect.stringContaining('subscription'), expect.stringContaining('annual plan'),
  ]))
  expect(play()).not.toEqual(rest[1])
})

it('anchors the scenic hold at the rail with surf audible on the coast', () => {
  const encounter = new SutroDetox()
  const viewer = encounter.overlook
  const point = at(sutroOverlook)
  const camera = new PerspectiveCamera()
  const neutral = { lookX: 0, lookY: 0, turn: 0, side: 0 } as Controls
  expect(viewer.near(at(encounter.place), city)).toBe(false)
  expect(viewer.near(at(sutroOverlook, 21), city)).toBe(false)
  expect(viewer.near(point, city)).toBe(true)
  expect(coastalMix(point)).toBe(1)
  viewer.reset()
  viewer.aim(camera, neutral, 1 / 60)
  expect(camera.position.toArray()).toEqual([point.x, point.y + 1.79, point.z])
  const initial = camera.getWorldDirection(new Vector3())
  expect(initial.z).toBeGreaterThan(.9)
  expect(initial.y).toBeLessThan(0)
  viewer.aim(camera, { ...neutral, lookX: .5 } as Controls, 1 / 60)
  expect(camera.getWorldDirection(new Vector3()).distanceTo(initial)).toBeGreaterThan(.4)
  viewer.reset()
  viewer.aim(camera, neutral, 1 / 60)
  expect(camera.getWorldDirection(new Vector3()).distanceTo(initial)).toBeLessThan(.001)

  expect(viewer.near(at(sutroBridgeOverlook), city)).toBe(true)
  expect(viewer.place).toBe(sutroBridgeOverlook)
  viewer.reset()
  viewer.aim(camera, neutral, 1 / 60)
  expect(camera.position.toArray()).toEqual([sutroBridgeOverlook.x, point.y + 1.79, sutroBridgeOverlook.z])
  const bridge = new Vector3(bridgeCenter.x, camera.position.y, bridgeCenter.z).sub(camera.position).normalize()
  expect(camera.getWorldDirection(new Vector3()).dot(bridge)).toBeGreaterThan(.99)
})
