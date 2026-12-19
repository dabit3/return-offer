import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { cyclePhotoOption, PhotoCamera, photoPresets } from '../src/photo-mode'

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
})
