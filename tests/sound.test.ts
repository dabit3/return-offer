import { expect, it, vi } from 'vitest'
import { Sound } from '../src/sound'
import { streetReplies } from '../src/street-banter'

function mockAudio(duration = 1) {
  let state = 'suspended'
  const clock = { time: 0 }
  const resume = vi.fn(async () => { state = 'running' })
  const suspend = vi.fn(async () => { state = 'suspended' })
  const decode = vi.fn(async () => ({ duration, getChannelData: () => new Float32Array([0.5]) }))
  const automation = { cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn(), setValueAtTime: vi.fn() }
  vi.stubGlobal('AudioContext', class {
    get state() { return state }
    get currentTime() { return clock.time }
    resume = resume
    suspend = suspend
    createGain() { return { gain: { value: 0, ...automation }, connect: (node: unknown) => node } }
    createBufferSource() { return { playbackRate: { ...automation }, connect: (node: unknown) => node, start() {}, stop() {} } }
    createStereoPanner() { return { pan: { ...automation }, connect: (node: unknown) => node } }
    createBiquadFilter() { return { frequency: { setTargetAtTime() {} }, connect: (node: unknown) => node } }
    createDynamicsCompressor() {
      return { threshold: {}, ratio: {}, knee: {}, connect() {} }
    }
    createBuffer(_: number, length: number) { return { getChannelData: () => new Float32Array(length) } }
    decodeAudioData = decode
  })
  return { resume, suspend, decode, clock, automation, setState: (value: AudioContextState) => { state = value } }
}

it('reports only started reactions, distinguishing audio completion from mute and travel', async () => {
  const { clock } = mockAudio(2)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    sound.start()
    const played = vi.fn()
    const comment = () => sound.comment('cyclist', streetReplies.cyclist[0], .67, played)
    comment()
    sound.clear()
    expect(played).not.toHaveBeenCalled()
    comment()
    await vi.waitFor(() => expect(sound['aside']?.channel).toBeDefined())
    clock.time = 1
    sound.update(3, { x: 0, z: 0 })
    expect(played).not.toHaveBeenCalled()
    sound.toggle()
    comment()
    sound.toggle()
    comment()
    await vi.waitFor(() => expect(sound['aside']?.channel).toBeDefined())
    clock.time = 1.5
    sound.clear()
    comment()
    await vi.waitFor(() => expect(sound['aside']?.channel).toBeDefined())
    clock.time = 3.6
    sound.update(.1, { x: 0, z: 0 })
    expect(played.mock.calls).toEqual([[false], [false], [true]])
  } finally {
    vi.unstubAllGlobals()
  }
})

it('schedules a word cut relative to voice onset and cancels it when the boom moves away', async () => {
  const { clock, automation } = mockAudio(3)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const line = { audio: 'podcast20', speaker: 'Miles', text: '', duration: 3 }
    await sound.loadMissionDialogue([line])
    sound.start()
    clock.time = 10
    sound.say(line)
    sound.update(0, { x: 0, z: 0 })
    clock.time = 11
    sound.setVoicePickup(.5, 1.3)
    expect(automation.setValueAtTime).toHaveBeenCalledWith(0, 11.3)
    clock.time = 11.1
    sound.setVoicePickup(1)
    expect(automation.cancelScheduledValues).toHaveBeenLastCalledWith(11.1)
    expect(automation.setValueAtTime).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps the caption and queued voice on the audio clock when frame time drifts', async () => {
  const { clock } = mockAudio(8.88)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const point = { x: 0, z: 0 }
    const briefing = { speaker: 'Priya', text: 'Three backups, forty-five seconds.', audio: 'briefing', duration: 8.9 }
    const next = { ...briefing, text: 'Everyone has backup.', audio: 'handoff' }
    await sound.loadMissionDialogue([briefing, next])
    sound.start()
    clock.time = 10
    sound.say(briefing, next)
    sound.update(0, point)
    clock.time += 8.09
    sound.update(9.1, point)
    expect(sound.line).toEqual(briefing)
    clock.time += 1
    sound.update(.01, point)
    expect(sound.line).toEqual(next)
    clock.time += 9.1
    sound.update(.01, point)
    expect(sound.speaking).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('finishes a frozen exchange as captions and resumes speech only on a fresh line', async () => {
  const { clock } = mockAudio(2)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const point = { x: 0, z: 0 }
    const line = { speaker: 'Priya', text: 'Back by nine.', audio: 'briefing', duration: 2 }
    const next = { ...line, audio: 'reply' }
    await sound.loadMissionDialogue([line, next])
    sound.start()
    clock.time = .01161
    sound.say(line, next, line)
    sound.update(0, point)
    const stop = vi.spyOn(sound['voice']!.source, 'stop')
    sound.update(2.9, point)
    expect(stop).not.toHaveBeenCalled()
    sound.update(.11, point)
    expect(stop).toHaveBeenCalledOnce()
    expect(sound.lineTime).toBeCloseTo(0)
    sound.update(2.15, point)
    expect(sound.line).toEqual(next)
    expect(sound['voice']).toBeUndefined()
    clock.time += .5
    sound.update(1, point)
    expect(sound.lineTime).toBeCloseTo(1)
    sound.update(1.15, point)
    expect(sound['voice']).toBeDefined()
    expect(sound.endedCues).toBe(2)
    clock.time += 2.2
    sound.update(.01, point)
    expect(sound.speaking).toBe(false)
    expect(sound.endedCues).toBe(3)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('resets the stall wait on slow playback and pause, then continues at the last audible word', async () => {
  const { clock } = mockAudio(4)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const point = { x: 0, z: 0 }
    const line = { speaker: 'Priya', text: 'Back by nine.', audio: 'briefing', duration: 4 }
    await sound.loadMissionDialogue([line])
    sound.start()
    sound.say(line)
    sound.update(0, point)
    const stop = vi.spyOn(sound['voice']!.source, 'stop')
    for (let i = 0; i < 4; i++) {
      sound.update(2.8, point)
      clock.time += .25
      sound.update(.01, point)
    }
    sound.update(2.8, point)
    sound.pause(true)
    sound.pause(false)
    sound.update(2.8, point)
    expect(stop).not.toHaveBeenCalled()
    sound.update(.21, point)
    expect(stop).toHaveBeenCalledOnce()
    expect(sound.lineTime).toBeCloseTo(1)
    clock.time += 20
    sound.update(3, point)
    expect(sound.lineTime).toBeCloseTo(4)
    expect(sound.line).toEqual(line)
    sound.update(.15, point)
    expect(sound.speaking).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps the replay minimum when audio runs ahead before freezing', async () => {
  const { clock } = mockAudio(5)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const point = { x: 0, z: 0 }
    const line = { speaker: 'Priya', text: 'Back by nine.', audio: 'briefing', duration: 5 }
    await sound.loadMissionDialogue([line])
    sound.storyClock = true
    sound.start()
    sound.say(line)
    sound.update(0, point)
    clock.time = 4.9
    sound.update(.1, point)
    sound.update(3.01, point)
    sound.update(.3, point)
    expect(sound.lineTime).toBeCloseTo(5.2)
    expect(sound.endedCues).toBe(0)
    sound.update(1.6, point)
    expect(sound.endedCues).toBe(1)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('still expires captions on simulation time when there is no audio device', () => {
  vi.stubGlobal('AudioContext', undefined)
  try {
    const sound = new Sound()
    sound.say({ speaker: 'Priya', text: 'Follow the red pulse.', audio: 'briefing', duration: 2 })
    const point = { x: 0, z: 0 }
    sound.update(0, point)
    sound.update(2, point)
    expect(sound.speaking).toBe(true)
    sound.update(.15, point)
    expect(sound.speaking).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})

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

it.each(['running', 'suspended'] as const)('requests media playback on first input with a %s context', initial => {
  const { setState } = mockAudio()
  setState(initial)
  const audioSession = { type: 'auto' }
  vi.stubGlobal('navigator', { audioSession })
  try {
    const sound = new Sound()
    expect(audioSession.type).toBe('auto')
    sound.start()
    expect(audioSession.type).toBe('playback')
    expect(sound.state).toBe('on')
  } finally {
    vi.unstubAllGlobals()
  }
})

it('releases the playback session on mute and only reclaims it on unmute', () => {
  mockAudio()
  const audioSession = { type: 'auto' }
  vi.stubGlobal('navigator', { audioSession })
  try {
    const sound = new Sound()
    sound.start()
    expect(audioSession.type).toBe('playback')
    sound.switchPlayback()
    expect(audioSession.type).toBe('auto')
    sound.start()
    expect(audioSession.type).toBe('auto')
    sound.switchPlayback()
    expect(audioSession.type).toBe('playback')
  } finally {
    vi.unstubAllGlobals()
  }
})

it('still starts Web Audio when media routing is unavailable', () => {
  const { resume } = mockAudio()
  vi.stubGlobal('navigator', { audioSession: Object.freeze({ type: 'auto' }) })
  try {
    const sound = new Sound()
    sound.start()
    expect(resume).toHaveBeenCalledOnce()
    expect(sound.state).toBe('on')
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each(['interrupted', 'suspended'] as const)('retries instead of muting when the phone left audio %s', async state => {
  const { resume, setState } = mockAudio()
  try {
    const sound = new Sound()
    sound.start()
    await Promise.resolve()
    expect(sound.state).toBe('on')
    setState(state)
    expect(sound.state).toBe('ready')
    sound.switchPlayback()
    expect(resume).toHaveBeenCalledTimes(2)
    expect(sound.state).toBe('on')
    sound.switchPlayback()
    expect(sound.state).toBe('muted')
  } finally {
    vi.unstubAllGlobals()
  }
})

it('does not claim playback while muted or hidden, or resume over a menu pause', () => {
  const { resume, suspend } = mockAudio()
  const audioSession = { type: 'auto' }
  vi.stubGlobal('navigator', { audioSession })
  try {
    const sound = new Sound()
    sound.toggle()
    sound.start()
    expect(audioSession.type).toBe('auto')
    sound.pause(true, 'hidden')
    sound.toggle()
    expect(audioSession.type).toBe('auto')
    expect(resume).not.toHaveBeenCalled()
    sound.pause(false, 'hidden')
    expect(audioSession.type).toBe('playback')
    expect(resume).toHaveBeenCalledOnce()
    sound.pause(true, 'hidden')
    expect(audioSession.type).toBe('auto')
    sound.pause(true)
    sound.pause(false, 'hidden')
    expect(audioSession.type).toBe('auto')
    expect(suspend).toHaveBeenCalledTimes(2)
    expect(resume).toHaveBeenCalledOnce()
    sound.pause(false)
    expect(audioSession.type).toBe('playback')
    expect(resume).toHaveBeenCalledTimes(2)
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

it('dips music under speech, then frees the previous song once its mission ends', async () => {
  const { automation } = mockAudio(3)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const point = { x: 0, z: 0 }
    const line = { speaker: 'Priya', text: 'Go.', audio: 'briefing', duration: 3 }
    await sound.load(['chase'])
    await sound.loadMissionDialogue([line])
    sound.start()
    sound.update(.1, point)
    expect(automation.setTargetAtTime).not.toHaveBeenCalledWith(.55, expect.anything(), expect.anything())
    sound.say(line)
    sound.update(.1, point)
    sound.update(.1, point)
    expect(automation.setTargetAtTime).toHaveBeenCalledWith(.55, expect.anything(), .09)
    sound.score('mission')
    await vi.waitFor(() => expect(sound.waveform('mission', 1)[0]).toBe(.5))
    sound.update(1, point)
    for (let i = 0; i < 7; i++) sound.update(1, point)
    expect(sound.waveform('chase', 1)[0]).toBe(.5)
    sound.releaseMissionDialogue()
    for (let i = 0; i < 7; i++) sound.update(1, point)
    expect(sound.waveform('chase', 1)[0]).toBe(0)
    expect(sound.waveform('mission', 1)[0]).toBe(.5)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('changes free-roam songs on the audio clock when frames are slow', async () => {
  const { clock } = mockAudio(3)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const point = { x: 0, z: 0 }
    sound.score('cruise')
    sound.start()
    await vi.waitFor(() => expect(sound.waveform('cruise2', 1)[0]).toBe(.5))
    sound.update(.084, point)
    for (let i = 0; i < 160; i++) {
      clock.time += 1
      sound.update(.084, point)
    }
    await vi.waitFor(() => expect(sound.waveform('cruise3', 1)[0]).toBe(.5))
  } finally {
    vi.unstubAllGlobals()
  }
})

it('frees free-roam songs that loaded during mission restarts but never played', async () => {
  mockAudio(3)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const point = { x: 0, z: 0 }
    sound.start()
    await sound.load(['mission'])
    sound.score('mission')
    sound.update(.1, point)
    for (const song of ['cruise2', 'cruise3', 'cruise']) {
      sound.clear()
      sound.score('cruise')
      await vi.waitFor(() => expect(sound.waveform(song, 1)[0]).toBe(.5))
      sound.clear()
      sound.score('mission')
      for (let i = 0; i < 80; i++) sound.update(.1, point)
      expect(sound.waveform(song, 1)[0]).toBe(0)
    }
    expect(sound.waveform('mission', 1)[0]).toBe(.5)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps a mission song for its cue, restarts the intro on a retry and frees both after leaving', async () => {
  mockAudio(3)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const starts = vi.spyOn(sound, 'play')
    const played = (song: string) => starts.mock.calls.filter(([name]) => name === song).length
    const point = { x: 0, z: 0 }
    const wait = () => { for (let i = 0; i < 80; i++) sound.update(.1, point) }
    const lines = [{ speaker: 'Priya', text: 'Go.', audio: 'briefing', duration: 3 }]
    await Promise.all([sound.load(['chase', 'valley']), sound.loadMissionDialogue(lines)])
    sound.score('chase')
    sound.start()
    wait()
    expect(sound.waveform('valley', 1)[0]).toBe(.5)
    sound.score('valley')
    wait()
    expect(played('valley')).toBe(1)
    sound.score('chase')
    wait()
    expect(played('chase')).toBe(2)
    sound.releaseMissionDialogue()
    sound.score('cruise')
    wait()
    expect(sound.waveform('chase', 1)[0]).toBe(0)
    expect(sound.waveform('valley', 1)[0]).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('frees a mission song when the player leaves before its cue', async () => {
  mockAudio(3)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    await Promise.all([sound.load(['chase', 'valley']),
      sound.loadMissionDialogue([{ speaker: 'Priya', text: 'Go.', audio: 'briefing', duration: 3 }])])
    sound.score('chase')
    sound.start()
    sound.update(.1, { x: 0, z: 0 })
    sound.releaseMissionDialogue()
    sound.score('cruise')
    for (let i = 0; i < 80; i++) sound.update(.1, { x: 0, z: 0 })
    expect(sound.waveform('valley', 1)[0]).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('gives a free-roam song its full length when loading a destination delays its start', async () => {
  const { clock, automation } = mockAudio(3)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const point = { x: 0, z: 0 }
    sound.start()
    sound.update(.1, point)
    sound.score('cruise')
    await vi.waitFor(() => expect(sound.waveform('cruise2', 1)[0]).toBe(.5))
    clock.time += 60
    sound.update(.1, point)
    clock.time += 100
    automation.setTargetAtTime.mockClear()
    sound.update(.1, point)
    expect(automation.setTargetAtTime).toHaveBeenCalledWith(.42, clock.time, .35)
    clock.time += 40
    automation.setTargetAtTime.mockClear()
    sound.update(.1, point)
    expect(automation.setTargetAtTime).not.toHaveBeenCalledWith(.42, clock.time, .35)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps a cue song through a retry that starts while it is still fading', async () => {
  mockAudio(3)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const point = { x: 0, z: 0 }
    const lines = [{ speaker: 'Priya', text: 'Go.', audio: 'briefing', duration: 3 }]
    const attempt = () => Promise.all([sound.load(['chase', 'valley']), sound.loadMissionDialogue(lines)])
    sound.start()
    await attempt()
    sound.score('valley')
    sound.update(.1, point)
    sound.releaseMissionDialogue()
    sound.score('cruise')
    await attempt()
    sound.score('chase')
    for (let i = 0; i < 200; i++) sound.update(.1, point)
    expect(sound.waveform('valley', 1)[0]).toBe(.5)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('drops a frozen driving reply without counting it as finished or replaying it on recovery', async () => {
  const { clock } = mockAudio(2)
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  try {
    const sound = new Sound()
    const played = vi.fn()
    const point = { x: 0, z: 0 }
    sound.start()
    const first = sound.comment('cyclist', streetReplies.cyclist[0], .67, played)
    await vi.waitFor(() => expect(sound.remark?.line).toEqual(first))
    clock.time = .5
    sound.update(.5, point)
    sound.update(2.9, point)
    expect(sound.commenting).toBe(true)
    sound.update(.11, point)
    expect(sound.commenting).toBe(false)
    expect(played.mock.calls).toEqual([[false]])
    sound.comment('cyclist', streetReplies.cyclist[2], .67, played)
    expect(sound.commenting).toBe(false)
    clock.time += .2
    sound.update(.2, point)
    expect(sound.remark).toBeUndefined()
    const next = sound.comment('cyclist', streetReplies.cyclist[1], .67, played)
    await vi.waitFor(() => expect(sound.remark?.line).toEqual(next))
    clock.time += 2.1
    sound.update(.1, point)
    expect(played.mock.calls).toEqual([[false], [true]])
  } finally {
    vi.unstubAllGlobals()
  }
})
