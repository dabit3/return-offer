import { expect, it, vi } from 'vitest'
import { Sound } from '../src/sound'

function mockAudio() {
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
  return { resume, suspend }
}

it('keeps audio suspended until both the menu and WebGL pauses end', () => {
  const { resume, suspend } = mockAudio()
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

it('honors mute during context loss and only resumes when unmuted', () => {
  const { resume, suspend } = mockAudio()
  try {
    const sound = new Sound()
    sound.switchPlayback()
    expect(sound.state).toBe('on')
    sound.pause(true, 'webgl')
    expect(suspend).toHaveBeenCalledOnce()
    sound.switchPlayback()
    expect(sound.state).toBe('muted')
    sound.pause(false, 'webgl')
    sound.start()
    expect(resume).toHaveBeenCalledOnce()
    sound.switchPlayback()
    expect(sound.state).toBe('on')
    expect(resume).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
