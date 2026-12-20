import { Group, Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { brakeLightsOn, driftIntensity, DrivingEffects, TireSmoke } from '../src/driving-effects'
import { Weather } from '../src/weather'

describe('driver effects', () => {
  it('recognizes high lateral slip, hard cornering and high-speed braking, but not low speed or airtime', () => {
    expect(driftIntensity(22, .24, 0, false, false)).toBeGreaterThan(.6)
    expect(driftIntensity(21, 0, .68, false, false)).toBeGreaterThan(.6)
    expect(driftIntensity(18, 0, 0, true, false)).toBeGreaterThan(.6)
    expect(driftIntensity(12, 0, 0, true, false)).toBeLessThan(driftIntensity(18, 0, 0, true, false))
    expect(driftIntensity(22, .025, .1, false, false)).toBe(0)
    expect(driftIntensity(5, .3, .7, true, false)).toBe(0)
    expect(driftIntensity(22, .3, .7, true, true)).toBe(0)
  })

  it('emits at both rear contacts, throttles normal emission, and recycles the same slots for landings', () => {
    const smoke = new TireSmoke()
    const left = new Vector3(-1, 0, 1), right = new Vector3(1, 0, 1)
    const slots = smoke.mesh.geometry.getAttribute('puff')
    smoke.emit(left, right, 0, .1, false)
    expect(smoke.activeCount).toBe(0)
    smoke.emit(left, right, 0, 1, false)
    smoke.emit(left, right, 0, 1, false)
    expect(smoke.activeCount).toBe(2)
    expect([slots.getX(0), slots.getX(1)]).toEqual([-1, 1])
    smoke.emit(left, right, 0, 0, true)
    expect(smoke.activeCount).toBe(10)
    for (let i = 0; i < 100; i++) smoke.emit(left, right, 0, 1, true)
    expect(smoke.activeCount).toBe(TireSmoke.capacity)
    expect(smoke.mesh.geometry.getAttribute('puff')).toBe(slots)
    smoke.update(1.4)
    expect(smoke.activeCount).toBe(0)
    expect(smoke.mesh.visible).toBe(false)
  })

  it('brightens brakes under handbrake, reverse or meaningful deceleration', () => {
    expect(brakeLightsOn(true, 0, 0, 0, .05)).toBe(true)
    expect(brakeLightsOn(false, -1, -4, -4.1, .05)).toBe(true)
    expect(brakeLightsOn(false, 1, -4, -3.9, .05)).toBe(true)
    expect(brakeLightsOn(false, 0, 12, 11.9, .05)).toBe(true)
    expect(brakeLightsOn(false, 1, 12, 12.1, .05)).toBe(false)
    expect(brakeLightsOn(false, 0, 0, 0, .05)).toBe(false)
  })

  it('attaches headlight beams only to the player and shows them in Neon Dusk and Karl the Fog', () => {
    const fx = new DrivingEffects(new Scene())
    const root = new Group(), model = new Group(), body = new Group()
    root.add(model)
    model.add(body)
    const car = { root, model, body, kind: 'coupe', yaw: 0 } as const
    const weather = new Weather()
    weather.set('golden-hour')
    weather.update(10)
    fx.lights(car, weather.dusk.value, weather.fog.value)
    const beams = root.children[1]
    expect(beams.visible).toBe(false)
    for (const mood of ['neon-dusk', 'karl-fog'] as const) {
      weather.set(mood)
      weather.update(10)
      fx.lights(car, weather.dusk.value, weather.fog.value)
      expect(beams.visible).toBe(true)
      expect(beams.children).toHaveLength(2)
    }
    fx.lights(undefined, 1, 0)
    expect(beams.parent).toBeNull()
  })

  it('keeps the beams visible when the cockpit hides the exterior, while following chassis pitch and roll', () => {
    const fx = new DrivingEffects(new Scene())
    const root = new Group(), model = new Group(), body = new Group()
    root.add(model)
    model.add(body)
    const car = { root, model, body, kind: 'coupe', yaw: 0 } as const
    fx.lights(car, 1, 0)
    const beams = root.getObjectByName('Player headlight beams')
    expect(beams).toBeDefined()
    model.visible = false
    body.rotation.set(.06, 0, -.03)
    fx.lights(car, 1, 0)
    const visible: string[] = []
    root.traverseVisible(node => visible.push(node.name))
    expect(visible).toContain('Player headlight beams')
    expect(beams?.quaternion.equals(body.quaternion)).toBe(true)
  })
})
