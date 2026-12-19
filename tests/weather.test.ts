import { afterEach, describe, expect, it, vi } from 'vitest'
import { Weather } from '../src/weather'

afterEach(() => vi.unstubAllGlobals())

describe('SF Weather & Mood', () => {
  it('cycles through the three moods and wraps back to Golden Hour', () => {
    const weather = new Weather()
    expect(weather.mood).toBe('golden-hour')
    weather.cycle()
    expect(weather.mood).toBe('karl-fog')
    weather.cycle()
    expect(weather.mood).toBe('neon-dusk')
    weather.cycle()
    expect(weather.mood).toBe('golden-hour')
  })

  it('persists and restores the selected mood at its full strength', () => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    })
    new Weather().cycle()
    const weather = new Weather()
    expect(weather.mood).toBe('karl-fog')
    expect([weather.fog.value, weather.dusk.value]).toEqual([1, 0])
    weather.set('neon-dusk')
    const dusk = new Weather()
    expect(dusk.mood).toBe('neon-dusk')
    expect([dusk.fog.value, dusk.dusk.value]).toEqual([0, 1])
  })

  it('keeps the default for invalid storage and works even if storage is denied', () => {
    const denied = () => { throw new Error('Storage blocked') }
    vi.stubGlobal('localStorage', { getItem: () => 'snow', setItem: denied })
    expect(new Weather().mood).toBe('golden-hour')
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied })
    const weather = new Weather()
    expect(weather.mood).toBe('golden-hour')
    weather.cycle()
    expect(weather.mood).toBe('karl-fog')
  })

  it('eases both uniforms and reverses an in-flight transition without jumping', () => {
    const weather = new Weather()
    const values = () => [weather.fog.value, weather.dusk.value]
    expect(values()).toEqual([0, 0])
    weather.cycle()
    weather.update(.8)
    expect(values()).toEqual([.15625, 0])
    weather.update(10)
    expect(values()).toEqual([1, 0])
    weather.cycle()
    weather.update(.8)
    expect(values()).toEqual([.84375, .15625])
    weather.update(10)
    expect(values()).toEqual([0, 1])
    weather.cycle()
    weather.update(.8)
    expect(values()).toEqual([0, .84375])
    weather.set('neon-dusk')
    expect(values()).toEqual([0, .84375])
    weather.update(10)
    expect(values()).toEqual([0, 1])
    weather.cycle()
    weather.update(10)
    expect(values()).toEqual([0, 0])
  })
})
