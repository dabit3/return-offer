import { expect, it, vi } from 'vitest'
import { Sound } from '../src/sound'

function mockAudio() {
  let state = 'suspended'
  const resume = vi.fn(async () => { state = 'running' })
  const suspend = vi.fn(async () => { state = 'suspended' })
  const decode = vi.fn(async () => ({ getChannelData: () => new Float32Array([0.5]) }))
  vi.stubGlobal('AudioContext', class {
    get state() { return state }
    resume = resume
    suspend = suspend
    createGain() { return { gain: { value: 0 }, connect: (node: unknown) => node } }
    createDynamicsCompressor() {
      return { threshold: {}, ratio: {}, knee: {}, connect() {} }
    }
    createBuffer(_: number, length: number) { return { getChannelData: () => new Float32Array(length) } }
    decodeAudioData = decode
  })
  return { resume, suspend, decode }
}

it('releases mission-only dialogue after leaving and reloads it for a replay', async () => {
  const { decode } = mockAudio()
  const fetch = vi.fn(async () => new Response(new ArrayBuffer(1)))
  vi.stubGlobal('fetch', fetch)
  const line = (audio: string) => ({ audio, speaker: 'Miles', text: '', duration: 1 })
  try {
    const sound = new Sound()
    await sound.load(['shared'])
    await sound.loadMissionDialogue([line('mission'), line('shared')])
    expect(sound.waveform('mission', 1)[0]).toBe(0.5)

    sound.releaseMissionDialogue()
    expect(sound.waveform('mission', 1)[0]).toBe(0)
    expect(sound.waveform('shared', 1)[0]).toBe(0.5)
    await sound.loadMissionDialogue([line('mission')])
    expect(sound.waveform('mission', 1)[0]).toBe(0.5)
    expect(decode).toHaveBeenCalledTimes(3)

    const late = sound.loadMissionDialogue([line('late')])
    sound.releaseMissionDialogue()
    await late
    expect(sound.waveform('late', 1)[0]).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})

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

it('swells a periodic foghorn inland during Karl, but not in clear air or while muted', () => {
  mockAudio()
  try {
    const sound = new Sound()
    const play = vi.spyOn(sound, 'play').mockReturnValue(undefined)
    const horns = () => play.mock.calls.filter(([name]) => name === 'foghorn')
    const inland = { x: 0, z: 0 }
    sound.start()
    sound.update(10, inland)
    sound.toggle()
    sound.update(10, inland, false, 0, undefined, 1)
    expect(horns()).toHaveLength(0)
    sound.toggle()
    sound.update(7, inland, false, 0, undefined, 1)
    sound.update(2, inland, false, 0, undefined, 1)
    expect(horns()).toHaveLength(1)
    expect(horns()[0][1]).toBeGreaterThan(0)
    sound.update(40, inland, false, 0, undefined, 1)
    expect(horns()).toHaveLength(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
