import { describe, expect, it, vi } from 'vitest'
import { bulletins, TechRadio } from '../src/tech-radio'

function setup() {
  const audio = { load: vi.fn(async () => {}), playRadio: vi.fn(() => 5), stopRadio: vi.fn() }
  return { audio, radio: new TechRadio(audio) }
}

describe('SF Tech Radio', () => {
  it('can only be tuned in a car and switches off when the driver exits', () => {
    const { audio, radio } = setup()
    radio.toggle(false)
    expect(audio.load).not.toHaveBeenCalled()
    radio.toggle(true)
    expect(audio.load).toHaveBeenCalledWith(bulletins.map(b => b.audio))
    radio.update(0.1, true, false)
    const first = radio.bulletin
    expect(audio.playRadio).toHaveBeenCalledWith(first.audio)
    radio.update(0.1, false, false)
    expect(radio.enabled).toBe(false)
    expect(audio.stopRadio).toHaveBeenCalledOnce()
    radio.toggle(true)
    expect(radio.bulletin).not.toBe(first)
  })

  it('cycles through the bulletins, pauses for story audio, and supports manual mute', () => {
    const { audio, radio } = setup()
    radio.toggle(true)
    const cycle = []
    for (let i = 0; i < bulletins.length; i++) {
      cycle.push(radio.bulletin)
      radio.update(6, true, false)
    }
    expect(new Set(cycle)).toEqual(new Set(bulletins))
    expect(radio.bulletin).not.toBe(cycle.at(-1))
    const interrupted = radio.bulletin
    radio.update(0.1, true, false)
    radio.update(30, true, true)
    expect(radio.bulletin).not.toBe(interrupted)
    expect(audio.playRadio).toHaveBeenCalledTimes(bulletins.length + 1)
    radio.update(0.1, true, false)
    expect(audio.playRadio).toHaveBeenLastCalledWith(radio.bulletin.audio)
    radio.toggle(true)
    expect(radio.enabled).toBe(false)
  })
})
