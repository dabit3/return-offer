import { expect, it, vi } from 'vitest'
import { Sound } from '../src/sound'

it('keeps audio suspended until both the menu and WebGL pauses end', () => {
  const resume = vi.fn().mockResolvedValue(undefined)
  const suspend = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('AudioContext', class {
    state = 'suspended'
    resume = resume
    suspend = suspend
    createGain() { return { gain: { value: 0 }, connect: (node: unknown) => node } }
    createDynamicsCompressor() {
      return { threshold: {}, ratio: {}, knee: {}, connect() {} }
    }
    createBuffer(_: number, length: number) { return { getChannelData: () => new Float32Array(length) } }
  })
  try {
    const sound = new Sound()
    sound.pause(true, 'webgl')
    sound.start()
    expect(resume).not.toHaveBeenCalled()
    sound.pause(false, 'webgl')
    expect(resume).toHaveBeenCalledTimes(1)

    sound.pause(true, 'webgl')
    sound.pause(true)
    sound.pause(false, 'webgl')
    sound.start()
    expect(suspend).toHaveBeenCalledTimes(1)
    expect(resume).toHaveBeenCalledTimes(1)
    sound.pause(false)
    expect(resume).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
