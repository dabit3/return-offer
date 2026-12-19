import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { cyclePhotoOption, PhotoCamera, photoPresets } from '../src/photo-mode'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

it('passes the boarded railcar as the photo subject and collision exclusion', async () => {
  const { Game } = await import('../src/game')
  const open = vi.fn()
  const train = { root: { position: new Vector3(2, 3, 4) }, yaw: .7 }
  const game = Object.assign(Object.create(Game.prototype), {
    controls: { reset: vi.fn() },
    atlas: {}, view: {}, sound: { pause: vi.fn() }, driving: {}, railway: { aboard: train },
    photo: { open }, runner: { position: new Vector3(), yawView: 0 },
  })
  game.openPhoto()
  expect(open).toHaveBeenCalledWith(train.root.position, train.yaw, train)
})

describe('photo mode camera', () => {
  it('orbits the frozen subject and never alters its position', () => {
    const subject = new Vector3(10, 12, 13)
    const orbit = new PhotoCamera()
    const camera = new PerspectiveCamera()
    orbit.reset(subject, 0, false)
    orbit.aim(camera, () => 0)
    const from = camera.position.clone()
    orbit.orbit(190, 40)
    orbit.aim(camera, () => 0)
    expect(camera.position.distanceTo(from)).toBeGreaterThan(3)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(5)
    expect(orbit.target.toArray()).toEqual([10, 13.3, 13])
    expect(subject.toArray()).toEqual([10, 12, 13])
  })

  it('pans the pivot, clamps zoom, and stays above terrain', () => {
    const orbit = new PhotoCamera()
    const camera = new PerspectiveCamera()
    orbit.reset(new Vector3(), 0, true)
    orbit.aim(camera, () => 0)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(8)
    orbit.pan(100, 0)
    expect(orbit.target.x).not.toBe(0)
    orbit.zoom(-1000)
    orbit.aim(camera, () => 0)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(.8)
    orbit.aim(camera, () => 4)
    expect(camera.position.y).toBeCloseTo(4.27)
    orbit.zoom(1000)
    orbit.aim(camera, () => 0)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(28)
  })

  it('cycles all four named looks in both directions', () => {
    expect(photoPresets.map(([name]) => name)).toEqual(['Golden Hour', 'Karl Fog', 'Dusk Neon', '35mm Film'])
    expect(cyclePhotoOption(3, 1, photoPresets.length)).toBe(0)
    expect(cyclePhotoOption(0, -1, photoPresets.length)).toBe(3)
  })

  it('stays on the subject side of an indoor wall even when the requested camera would clear it', () => {
    const orbit = new PhotoCamera()
    const camera = new PerspectiveCamera()
    orbit.reset(new Vector3(), 0, false)
    orbit.aim(camera, () => 0)
    expect(camera.position.z).toBeGreaterThan(4)
    orbit.aim(camera, () => 0, p => p.z >= 1.8 && p.z <= 2.2)
    expect(camera.position.z).toBeLessThan(1.8)
    expect(camera.position.z).toBeGreaterThan(1.5)
  })

  it('stops a pan at a wall and can still pan away, orbit, and zoom', () => {
    const orbit = new PhotoCamera()
    const camera = new PerspectiveCamera()
    const wall = (p: Vector3) => p.x >= 1 && p.x <= 2
    orbit.reset(new Vector3(), 0, false)
    orbit.pan(400, 0)
    orbit.aim(camera, () => 0, wall)
    expect(orbit.target.x).toBeGreaterThan(.7)
    expect(orbit.target.x).toBeLessThan(1)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(5)
    orbit.pan(-100, 0)
    orbit.orbit(-50, 0)
    orbit.zoom(-1)
    orbit.aim(camera, () => 0, wall)
    expect(orbit.target.x).toBeLessThan(.15)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(5 * Math.exp(-.12))
  })
})
