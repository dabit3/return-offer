import { expect, it, vi } from 'vitest'
import { Sound } from '../src/sound'

function mockAudio() {
  let state = 'suspended'
  const resume = vi.fn(async () => { state = 'running' })
  const suspend = vi.fn(async () => { state = 'suspended' })
  vi.stubGlobal('AudioContext', class {
    get state() { return state }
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

it('enables audio on the first user gesture when a gamepad start was blocked by autoplay', () => {
  const { resume } = mockAudio()
  resume.mockImplementationOnce(() => new Promise(() => {}))
  try {
    const sound = new Sound()
    sound.start()
    expect(sound.state).toBe('ready')
    sound.switchPlayback()
    expect(resume).toHaveBeenCalledTimes(2)
    expect(sound.muted).toBe(false)
    expect(sound.state).toBe('on')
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
