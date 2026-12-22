import { Group, PerspectiveCamera, Scene, Vector3, type BufferGeometry, type Mesh, type ShaderMaterial } from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { Controls } from '../src/controls'
import { DrivingEffects } from '../src/driving-effects'
import { NeighborhoodBanner } from '../src/neighborhood-banner'
import { nearFade } from '../src/near-fade'
import { cyclePhotoOption, PhotoCamera, PhotoMode, photoPresets } from '../src/photo-mode'
import { Weather } from '../src/weather'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

it('passes the boarded railcar as the photo subject and collision exclusion', async () => {
  const { Game } = await import('../src/game')
  const open = vi.fn()
  const clearNeighborhoodBanner = vi.fn()
  const clearStunt = vi.fn()
  const train = { root: { position: new Vector3(2, 3, 4) }, yaw: .7 }
  const game = Object.assign(Object.create(Game.prototype), {
    neighborhoodBanner: new NeighborhoodBanner(),
    hud: { clearNeighborhoodBanner, clearStunt },
    controls: { reset: vi.fn() },
    atlas: {}, view: { updateDusk: vi.fn(), camera: new PerspectiveCamera() }, sound: { pause: vi.fn() }, driving: {}, railway: { aboard: train },
    photo: { open }, runner: { position: new Vector3(), yawView: 0 },
  })
  game.openPhoto()
  expect(clearNeighborhoodBanner).toHaveBeenCalledOnce()
  expect(clearStunt).toHaveBeenCalledOnce()
  expect(open).toHaveBeenCalledWith(train.root.position, train.yaw + .55, train, undefined)
})

it.each([
  ['golden-hour', 'karl-fog', 0, 1],
  ['karl-fog', 'neon-dusk', 1, 0],
  ['neon-dusk', 'golden-hour', 0, 0],
] as const)('applies the pause-menu change from %s to %s before opening Photo Mode', async (from, to, dusk, fog) => {
  const { Game } = await import('../src/game')
  const weather = new Weather()
  weather.set(from)
  weather.update(10)
  const root = new Group(), model = new Group(), body = new Group()
  root.add(model)
  model.add(body)
  const car = { root, model, body, kind: 'coupe', yaw: 0 } as const
  const drivingEffects = new DrivingEffects(new Scene())
  drivingEffects.lights(car, weather.dusk.value, weather.fog.value)
  const beams = root.getObjectByName('Player headlight beams')
  expect(beams).toBeDefined()
  const open = vi.fn(() => {
    expect(weather.dusk.value).toBe(dusk)
    expect(weather.fog.value).toBe(fog)
    expect(beams?.visible).toBe(!!(dusk || fog))
    const beam = beams?.children[0] as Mesh<BufferGeometry, ShaderMaterial>
    expect(beam.material.uniforms.intensity.value).toBeCloseTo(.25 * dusk + .43 * fog)
  })
  const game = Object.assign(Object.create(Game.prototype), {
    neighborhoodBanner: new NeighborhoodBanner(),
    hud: { clearNeighborhoodBanner: vi.fn(), clearStunt: vi.fn() },
    quality: 1, controls: { reset: vi.fn() },
    atlas: { visible: true, setOptions: vi.fn(), close: vi.fn() },
    view: { weather, camera: new PerspectiveCamera(), updateDusk: (dt: number) => weather.update(dt) },
    sound: { pause: vi.fn() }, driving: { active: car }, drivingEffects, railway: {},
    photo: { open }, runner: { position: new Vector3(), yawView: 0 },
  })
  game.menuAction('weather', undefined)
  expect(weather.mood).toBe(to)
  game.menuAction('photo', undefined)
  expect(open).toHaveBeenCalledOnce()
})

it('uses the indoor studio angle only while the podcast guest is seated', async () => {
  const { Podcast } = await import('../src/podcast')
  const podcast = Object.assign(Object.create(Podcast.prototype), {
    status: 'running', phase: 'approach',
    house: { point: (x: number, z: number) => ({ x, z }), floor: 0, seat: () => ({ x: -1.13, z: -7.68 }) },
  })
  const camera = new PerspectiveCamera()
  expect(podcast.photoFrame(camera)).toBe(false)
  podcast.phase = 'live'
  expect(podcast.photoFrame(camera)).toBe(true)
  expect(camera.position.z).toBeGreaterThan(-7.68)
  const orbit = new PhotoCamera()
  orbit.useFrame(camera)
  expect(orbit.target.distanceTo(new Vector3(-1.13, 1.18, -7.68))).toBeCloseTo(0)
})

it('uses the existing climbing shot only during the active climb', async () => {
  const { Routine } = await import('../src/routine')
  const { Climb } = await import('../src/climbing')
  const routine = Object.assign(Object.create(Routine.prototype), {
    status: 'running', phase: 'wall',
    climb: Object.assign(Object.create(Climb.prototype), {
      gym: { point: (x: number, z: number) => ({ x, z }), floor: 0 },
      crew: { runner: { lift: 2 } },
    }),
  })
  const camera = new PerspectiveCamera()
  expect(routine.photoFrame(camera)).toBe(false)
  routine.phase = 'climb'
  expect(routine.photoFrame(camera)).toBe(true)
  const orbit = new PhotoCamera()
  orbit.useFrame(camera)
  expect(orbit.target.y).toBeCloseTo(3.03)
  expect(camera.position.z - orbit.target.z).toBeGreaterThan(4)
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

  it('chooses a clear opening angle when the default eye is behind a wall', () => {
    const orbit = new PhotoCamera()
    const camera = new PerspectiveCamera()
    orbit.reset(new Vector3(), 0, false)
    orbit.aim(camera, () => 0)
    expect(camera.position.z).toBeGreaterThan(4)
    orbit.frameSubject(p => p.z >= 1.8)
    orbit.aim(camera, () => 0)
    expect(camera.position.z).toBeLessThan(1.8)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(5)
  })

  it('keeps a positive radius after panning into geometry and zooming', () => {
    const orbit = new PhotoCamera()
    const camera = new PerspectiveCamera()
    orbit.reset(new Vector3(), 0, false)
    orbit.frameSubject(p => p.x >= 1 && p.x <= 2)
    orbit.pan(180, 0)
    orbit.aim(camera, () => 0)
    expect(orbit.target.x).toBeCloseTo(1.53)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(5)
    orbit.pan(-100, 0)
    orbit.orbit(-50, 0)
    orbit.zoom(-1)
    orbit.aim(camera, () => 0)
    expect(orbit.target.x).toBeLessThan(1)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(5 * Math.exp(-.12))
  })

  it('can zoom inside a train without collapsing the camera', () => {
    const orbit = new PhotoCamera()
    const camera = new PerspectiveCamera()
    orbit.reset(new Vector3(), .55, true, 11.8)
    orbit.frameSubject(() => false)
    orbit.aim(camera, () => 0)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(11.8)
    orbit.zoom(-100)
    orbit.aim(camera, () => 0)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(.8)
  })

  it('starts on the mission frame and can pan even within a wall collision margin', () => {
    const orbit = new PhotoCamera()
    const camera = new PerspectiveCamera(43)
    const focus = new Vector3(2, 3, 4)
    camera.position.set(1, 2, 0)
    const eye = camera.position.clone()
    camera.lookAt(focus)
    camera.focus = eye.distanceTo(focus)
    orbit.useFrame(camera)
    orbit.aim(camera, () => 0)
    expect(camera.position.distanceTo(eye)).toBeCloseTo(0)
    expect(orbit.target.distanceTo(focus)).toBeCloseTo(0)
    expect(camera.fov).toBe(43)
    orbit.pan(120, 0)
    orbit.aim(camera, () => 0)
    expect(orbit.target.distanceTo(focus)).toBeGreaterThan(.8)
    expect(camera.position.distanceTo(orbit.target)).toBeCloseTo(camera.focus)
  })
})

it('keeps nearby trees and people solid in a photo taken from the follow camera', () => {
  nearFade.value = 2.6
  const render = vi.fn(() => expect(nearFade.value).toBe(0))
  const canvas = { width: 1, height: 1 }
  const photo: PhotoMode = Object.assign(Object.create(PhotoMode.prototype), {
    view: { gl: { domElement: canvas }, render, uniforms: { speed: { value: 0 }, focus: { value: 0 }, flash: { value: 0 } } },
    captionCanvas: canvas, camera: { aim: vi.fn() },
  })
  photo.frame({ pressed: () => false, side: 0, forward: 0 } as unknown as Controls, 1 / 60)
  expect(render).toHaveBeenCalledOnce()
})
