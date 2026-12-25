import { bearing, clamp, distance, randomSource, smoothstep } from './math'
import { fetchAsset } from './city'
import { redwoodBirdMix, redwoodPark } from './redwood-park'
import { seaLionRaft } from './pier-sea-lions'
import type { Point } from './math'
import { ambienceMix, beds, streetEvent } from './soundscape'
import loopPoints from './loop-points.json'
import voiceFiles from './voice-files.json'
import { mouthTracks, shortestCue, spoken, type Take, VoiceDirector } from './voice'

// Keep cue IDs stable for cameras and replay, but never reuse a published URL for a new take.
const samples: Record<string, string> = voiceFiles
export function audioFile(name: string) {
  return (samples[name] ?? name) + '.mp3'
}

const voiceGain = 1.05
const voiceStallLimit = 3
const tracks = ['chase', 'cruise', 'mission', 'incident', 'valley', 'launch', 'supper', 'equity', 'steiner',
  'cruise2', 'cruise3'] as const
export type Music = Exclude<typeof tracks[number], 'cruise2' | 'cruise3'>
const cruising = ['cruise', 'cruise2', 'cruise3'] as const
const missionSongs = new Set<string>(tracks.filter(track => !(cruising as readonly string[]).includes(track)))
const points: Partial<Record<string, number[]>> = loopPoints
const effects = ['rubber0', 'rubber1', 'rubber2', 'gravel0', 'gravel1', 'gravel2', 'surf',
  'sand0', 'sand1', 'sand2', 'splash0', 'splash1', 'splash2',
  'wind', 'take', 'unlock', 'bell', 'horn', 'screech', 'bump', 'sting', 'pager', 'passby', 'whoosh', 'gull', 'fail',
  'door', 'ignition', 'engine', 'motor', 'shift', 'turn', 'crosswalk', 'foley', 'map', 'cafe',
  'streetcar', 'grip', 'brakes', 'inverter', 'crash']

export interface Line {
  speaker: string
  text: string
  audio: string
  duration: number
}

interface Channel {
  source: AudioBufferSourceNode
  gain: GainNode
  panner: StereoPannerNode
  tone?: BiquadFilterNode
}

const loopSamples: Record<string, string> = {
  coastalWind: 'wind', roadTires: 'tire', drivingEngine: 'engine',
  trafficEngine0: 'engine', trafficEngine1: 'engine', trafficEngine2: 'engine',
  trafficTire0: 'tire', trafficTire1: 'tire', trafficTire2: 'tire',
}
type Bus = 'voice' | 'music' | 'world' | 'effects'
type PauseReason = 'menu' | 'webgl' | 'hidden'
const worldSounds = new Set<string>([...beds, 'surf', 'coastalWind', 'foghorn', 'passby', 'cafe', 'siren', 'dogs', 'trolley', 'cablebell',
  'redwoodBirds', 'songbird', 'seaLionBark', 'playaThump', 'bayLap', 'bonfire',
  ...Object.keys(loopSamples).filter(name => name.startsWith('traffic'))])

export function busFor(name: string): Bus {
  if ((tracks as readonly string[]).includes(name)) return 'music'
  if (mouthTracks[name]) return 'voice'
  return worldSounds.has(name) ? 'world' : 'effects'
}
const foghorns: Point[] = [{ x: -2100, z: -6020 }, { x: 3600, z: -5840 }, { x: -6150, z: -1850 }]

export function coastalMix(point: Point) {
  const waterfront = 1 - Math.hypot(point.x - 5000, point.z + 3910) / 310
  return clamp(Math.max((-point.z - 4610) / 540, (-point.x - 4800) / 470, waterfront * 0.78), 0, 1)
}

export function playaThumpMix(point: Point, source: Point, indoors = false) {
  return (indoors ? 0.023 : 0.14) * (1 - smoothstep(3, 30, distance(point, source)))
}

export function teaGardenMix(point: Point, source: Point | undefined, indoors: boolean) {
  return source && !indoors ? 1 - smoothstep(6, 33, distance(point, source)) : 0
}

export function bayLapMix(point: Point, source: Point | undefined, indoors: boolean) {
  return source && !indoors ? 0.16 * (1 - smoothstep(6, 28, distance(point, source))) : 0
}

export function bonfireMix(point: Point, source: Point | undefined, indoors: boolean) {
  return source && !indoors ? .115 * (1 - smoothstep(2.4, 15, distance(point, source))) : 0
}

export function seaLionMix(point: Point, indoors: boolean) {
  return indoors ? 0 : 0.14 * (1 - smoothstep(13, 37, distance(point, seaLionRaft)))
}

function mouthAt(sample: string, time: number) {
  return mouthTracks[sample]?.[Math.floor((time + 0.036) * 50)] ?? 'X'
}

function setAudioSession(type: 'playback' | 'auto') {
  // iOS playback uses media volume but can block other apps until we release it.
  try {
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
    if (audioSession && audioSession.type !== type) audioSession.type = type
  } catch {
    // A browser can expose the session but disallow changing its type.
  }
}

export class Sound {
  private context?: AudioContext
  private master?: GainNode
  private buses?: Record<Bus, GainNode>
  private walls?: BiquadFilterNode
  private buffers = new Map<string, AudioBuffer>()
  private loading = new Map<string, Promise<void>>()
  private sharedSamples = new Set<string>()
  private missionDialogue = new Set<string>()
  private loops = new Map<string, Channel>()
  private voice?: Channel
  private radio?: Channel
  private music: Music = 'chase'
  private cruise = 0
  private cruiseTime = 0
  private scoreClock = 0
  private silence = new Map<string, number>()
  private eventIn = 9
  private lastEvent?: string
  private lastStep = -1
  private nextStep = 0
  private director = new VoiceDirector()
  private queue: Take[] = []
  private sample = ''
  private waiting = 0
  private aside?: { line: Line, sample: string, channel?: Channel, start: number, until: number, played?: (finished: boolean) => void }
  private clock = 0
  private lineDuration = 0
  storyClock = false
  endedCues = 0
  private lineStart = 0
  private captionStart = 0
  private voiceStart = 0
  private voiceTime = 0
  private stalledFor = 0
  private playing = false
  private runningBeforePause = false
  private pauses = new Set<PauseReason>()
  private foghornIn = 6.5
  private birdsIn = 0.4
  private playaSilentSince?: number
  private songbirdIn = 0.6
  private barkIn = 0.35
  muted = false
  line?: Line

  constructor() {
    try {
      this.context = new AudioContext()
      this.master = this.context.createGain()
      this.master.gain.value = 0.74
      const limiter = this.context.createDynamicsCompressor()
      limiter.threshold.value = -4
      limiter.ratio.value = 10
      limiter.knee.value = 6
      this.master.connect(limiter).connect(this.context.destination)
      const bus = () => {
        const gain = this.context!.createGain()
        gain.gain.value = 1
        return gain
      }
      this.buses = { voice: bus(), music: bus(), world: bus(), effects: bus() }
      this.walls = this.context.createBiquadFilter()
      this.walls.type = 'lowpass'
      this.walls.frequency.value = 18000
      this.buses.world.connect(this.walls).connect(this.master)
      for (const name of ['voice', 'music', 'effects'] as const) this.buses[name].connect(this.master)
      this.makeStreetSounds(this.context)
    } catch {
      // Subtitles and the mission clock can still run without a sound device.
    }
  }

  private makeStreetSounds(context: AudioContext) {
    const rate = 22050
    const horn = context.createBuffer(1, rate * 4, rate)
    const bell = horn.getChannelData(0)
    for (let i = 0; i < bell.length; i++) {
      const t = i / rate
      const envelope = Math.min(t * 1.7, 1) * Math.exp(-Math.max(0, t - 1.45) * 1.9) * Math.min(1, (4 - t) * 4)
      const phase = Math.PI * 2 * (87 * t + 0.45 * Math.sin(t * 1.8))
      bell[i] = envelope * (0.59 * Math.sin(phase) + 0.29 * Math.sin(phase * 2) + 0.12 * Math.sin(phase * 3))
    }
    this.buffers.set('foghorn', horn)

    const tire = context.createBuffer(1, rate * 2, rate)
    const texture = tire.getChannelData(0)
    const random = randomSource(243)
    let low = 0
    let road = 0
    for (let i = 0; i < texture.length; i++) {
      const t = i / rate
      const white = random() * 2 - 1
      low += (white - low) * 0.026
      road += (white - road) * 0.22
      texture[i] = (road - low) * 0.76 * Math.min(1, t * 50, (2 - t) * 50)
    }
    this.buffers.set('tire', tire)

    const screech = context.createBuffer(1, rate, rate)
    const rubber = screech.getChannelData(0)
    let grit = 0
    for (let i = 0; i < rubber.length; i++) {
      const t = i / rate
      const wobble = Math.sin(t * Math.PI * 14)
      const phase = Math.PI * 2 * 931 * t + wobble * 1.7
      grit = grit * .65 + (random() - .5) * .35
      rubber[i] = (.39 * Math.sin(phase) + .24 * Math.sin(2 * phase) +
        .13 * Math.sin(3 * phase) + .52 * grit) * (.82 + .18 * wobble) * Math.min(1, t * 150, (1 - t) * 150)
    }
    this.buffers.set('tireScreech', screech)

    const shutter = context.createBuffer(1, Math.round(rate * .12), rate)
    const clicks = shutter.getChannelData(0)
    for (let i = 0; i < clicks.length; i++) {
      const t = i / rate
      const impulse = Math.exp(-t * 238) + (t >= .044 ? .56 * Math.exp(-(t - .044) * 155) : 0)
      clicks[i] = impulse * (.73 * (random() * 2 - 1) + .27 * Math.sin(Math.PI * 2 * 1450 * t))
    }
    this.buffers.set('pressShutter', shutter)

    const chirps = context.createBuffer(1, rate, rate)
    const samples = chirps.getChannelData(0)
    for (const [start, length, pitch] of [[0, 0.13, 2290], [0.21, 0.17, 2600], [0.47, 0.19, 2000]]) {
      const count = Math.round(length * rate)
      for (let i = 0; i < count; i++) {
        const t = i / rate
        const envelope = Math.sin(Math.PI * i / count) ** 2
        const phase = 2 * Math.PI * (pitch * t + 68 * Math.sin(t * 13))
        samples[Math.round(start * rate) + i] = 0.7 * envelope * (0.91 * Math.sin(phase) + 0.09 * Math.sin(phase * 2))
      }
    }
    this.buffers.set('redwoodBirds', chirps)

    // Synthesized gleaming brass IPO / ship's bell with metallic overtones.
    const ipo = context.createBuffer(1, Math.round(rate * 2.6), rate)
    const chime = ipo.getChannelData(0)
    const partials: [number, number, number][] = [
      [587.3, 0.48, 1.35],
      [1174.6, 0.28, 2.1],
      [1480.0, 0.19, 2.9],
      [2110.0, 0.14, 4.2],
      [2845.0, 0.09, 6.1],
    ]
    for (let i = 0; i < chime.length; i++) {
      const t = i / rate
      const strike = Math.min(1, t * 420)
      let sample = 0
      for (const [freq, amp, decay] of partials) {
        sample += amp * Math.exp(-t * decay) * Math.sin(2 * Math.PI * freq * t)
      }
      chime[i] = strike * sample * Math.min(1, (2.6 - t) * 5)
    }
    this.buffers.set('ipoBell', ipo)

    // Synthesized subtle breaking-news chime / virality sting (two crisp broadcast chimes).
    const news = context.createBuffer(1, Math.round(rate * 0.52), rate)
    const sting = news.getChannelData(0)
    const notes: [number, number, number][] = [
      [0.0, 659.25, 0.22],
      [0.11, 880.0, 0.34],
      [0.22, 1318.5, 0.3],
    ]
    for (let i = 0; i < sting.length; i++) {
      const t = i / rate
      let sample = 0
      for (const [start, freq, dur] of notes) {
        const u = t - start
        if (u < 0 || u > dur) continue
        const env = Math.min(1, u * 160) * Math.exp(-u * 10.5) * Math.min(1, (dur - u) * 35)
        sample += env * (0.62 * Math.sin(2 * Math.PI * freq * u) + 0.24 * Math.sin(4 * Math.PI * freq * u))
      }
      sting[i] = sample * 0.72
    }
    this.buffers.set('newsSting', news)

    const fanfare = context.createBuffer(1, Math.round(rate * 0.78), rate)
    const finale = fanfare.getChannelData(0)
    for (const [start, freq, duration] of [[0, 523.25, .2], [.095, 659.25, .22], [.19, 783.99, .24],
      [.30, 1046.5, .47], [.30, 659.25, .44]]) {
      const first = Math.round(start * rate)
      for (let i = 0; i < Math.round(duration * rate); i++) {
        const t = i / rate
        const phase = 2 * Math.PI * freq * t
        const env = Math.min(1, t * 205, (duration - t) * 30) * Math.exp(-t * 7)
        finale[first + i] += env * (.42 * Math.sin(phase) + .12 * Math.sin(phase * 2) + .04 * Math.sin(phase * 3))
      }
    }
    this.buffers.set('stuntFanfare', fanfare)
  }

  private playaThump(point: Point, source: Point | undefined, indoors: boolean, yaw: number) {
    const context = this.context
    if (!this.playing || this.pauses.size || context?.state !== 'running') return
    const volume = source && !this.muted ? playaThumpMix(point, source, indoors) : 0
    const now = context.currentTime
    const channel = this.loops.get('playaThump')
    if (volume <= 0.003) {
      if (!channel) return
      if (this.playaSilentSince === undefined) {
        this.playaSilentSince = now
        this.loop('playaThump', 0)
      } else if (now - this.playaSilentSince >= 0.9) {
        channel.source.stop()
        this.loops.delete('playaThump')
        this.playaSilentSince = undefined
      }
      return
    }
    this.playaSilentSince = undefined
    if (!this.buffers.has('playaThump')) {
      const rate = 12000
      const beat = 0.5
      const buffer = context.createBuffer(1, rate * 2, rate)
      const samples = buffer.getChannelData(0)
      const cutoff = 1 - Math.exp(-2 * Math.PI * 145 / rate)
      let filtered = 0
      for (let i = 0; i < samples.length; i++) {
        const t = (i / rate) % beat
        const phase = 2 * Math.PI * (49 * t + 2.8 * (1 - Math.exp(-t * 23)))
        const envelope = Math.min(1, t * 180) * Math.exp(-t * 14) * (1 - smoothstep(0.32, 0.46, t))
        const accent = Math.floor(i / (beat * rate)) % 2 ? 0.71 : 0.91
        const pulse = accent * envelope * (0.79 * Math.sin(phase) + 0.21 * Math.sin(phase * 2))
        filtered += cutoff * (pulse - filtered)
        samples[i] = filtered
      }
      this.buffers.set('playaThump', buffer)
    }
    this.loop('playaThump', volume, 1, source ? Math.sin(bearing(point, source) - yaw) * 0.54 : 0)
  }

  private bayLap(point: Point, source: Point | undefined, indoors: boolean, yaw: number) {
    const context = this.context
    if (!this.playing || this.pauses.size || context?.state !== 'running') return
    const volume = this.muted ? 0 : bayLapMix(point, source, indoors)
    if (volume > 0.003 && !this.buffers.has('bayLap')) {
      const rate = 16000
      const buffer = context.createBuffer(1, rate * 6, rate)
      const samples = buffer.getChannelData(0)
      const random = randomSource(391)
      let water = 0, swell = 0
      for (let i = 0; i < samples.length; i++) {
        const t = i / rate
        const wash = (beat: number, length: number) =>
          smoothstep(beat, beat + 0.18, t) * (1 - smoothstep(beat + 0.18, beat + length, t))
        const lap = wash(0.16, 1.32) + 0.76 * wash(2.13, 1.58) + 0.88 * wash(4.03, 1.74)
        const noise = 2 * random() - 1
        water += (noise - water) * 0.28
        swell += (noise - swell) * 0.045
        samples[i] = lap * (0.69 * water + 0.82 * swell)
      }
      this.buffers.set('bayLap', buffer)
    }
    this.loop('bayLap', volume, 1, source ? Math.sin(bearing(point, source) - yaw) * 0.6 : 0)
  }

  private bonfire(point: Point, source: Point | undefined, indoors: boolean, yaw: number) {
    const context = this.context
    if (!this.playing || this.pauses.size || context?.state !== 'running') return
    const volume = this.muted ? 0 : bonfireMix(point, source, indoors)
    if (volume > .003 && !this.buffers.has('bonfire')) {
      const rate = 16000, length = rate * 9
      const buffer = context.createBuffer(1, length, rate)
      const samples = buffer.getChannelData(0)
      const random = randomSource(4023)
      let low = 0, hiss = 0, pop = 0, popIn = 0
      for (let i = 0; i < length; i++) {
        const noise = random() * 2 - 1
        low += (noise - low) * .04
        hiss += (noise - hiss) * .27
        if (--popIn <= 0) {
          pop = .18 + .68 * random() ** 2
          popIn = rate * (.026 + .44 * random() ** 2)
        }
        const envelope = Math.min(1, i / 400, (length - i - 1) / 400)
        samples[i] = envelope * (low * .22 + (hiss - low) * .11 + pop * (.58 * noise + .42 * hiss))
        pop *= .979
      }
      this.buffers.set('bonfire', buffer)
    }
    this.loop('bonfire', volume, 1, source ? Math.sin(bearing(point, source) - yaw) * .62 : 0)
  }

  private songbird(dt: number, mix: number) {
    const context = this.context
    if (mix < 0.08 || !this.playing || this.muted || this.pauses.size || context?.state !== 'running') return
    this.songbirdIn -= dt
    if (this.songbirdIn > 0) return
    if (!this.buffers.has('songbird')) {
      const rate = 12000
      const buffer = context.createBuffer(1, rate * 0.64, rate)
      const samples = buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++) {
        const t = i / rate
        const note = Math.floor(t / 0.22)
        const u = t - note * 0.22
        if (u > 0.135) continue
        const phase = 2 * Math.PI * ((2250 + note * 235) * u + 38 * Math.sin(u * 14))
        const envelope = Math.sin(Math.PI * u / 0.135) ** 2
        samples[i] = (Math.sin(phase) + 0.19 * Math.sin(phase * 1.51)) * envelope * (1 - note * 0.23)
      }
      this.buffers.set('songbird', buffer)
    }
    this.play('songbird', mix * 0.034, 0.96 + 0.08 * Math.sin(this.clock), false, -0.22)
    this.songbirdIn = 5.8 + 1.1 * Math.sin(this.clock * 0.51)
  }

  private seaLionBark(dt: number, point: Point, indoors: boolean, yaw: number) {
    const mix = seaLionMix(point, indoors)
    const context = this.context
    if (mix < .003 || !this.playing || this.muted || this.pauses.size || context?.state !== 'running') return
    this.barkIn -= dt
    if (this.barkIn > 0) return
    if (!this.buffers.has('seaLionBark')) {
      const rate = 12000
      const buffer = context.createBuffer(1, rate, rate)
      const samples = buffer.getChannelData(0)
      const random = randomSource(39)
      let noise = 0
      for (let i = 0; i < samples.length; i++) {
        const t = i / rate
        const second = t > .48
        const u = t - (second ? .48 : 0)
        if (u > .31) continue
        noise = noise * .66 + (random() - .5) * .34
        const phase = 2 * Math.PI * ((second ? 238 : 209) * u + 11 * (1 - Math.exp(-13 * u)))
        const envelope = smoothstep(0, .035, u) * (1 - smoothstep(.065, .31, u))
        samples[i] = (.42 * Math.sin(phase) + .27 * Math.sin(2 * phase) + .16 * Math.sin(3 * phase)
          + .12 * Math.sin(5 * phase) + .42 * noise) * envelope * (second ? .73 : 1)
      }
      this.buffers.set('seaLionBark', buffer)
    }
    this.play('seaLionBark', (this.line ? .48 : 1) * mix, .94 + .08 * Math.sin(this.clock), false,
      .62 * Math.sin(bearing(point, seaLionRaft) - yaw))
    this.barkIn = 4.3 + 1.3 * Math.sin(this.clock * .76)
  }

  load(files: string[]) {
    for (const name of files) this.sharedSamples.add(name)
    return this.loadSamples(files)
  }

  loadMissionDialogue(lines: Line[]) {
    const names = lines.map(line => line.audio)
    for (const name of names) this.missionDialogue.add(name)
    return this.loadSamples(names)
  }

  releaseMissionDialogue() {
    for (const name of this.missionDialogue) {
      if (!this.sharedSamples.has(name)) this.buffers.delete(name)
    }
    this.missionDialogue.clear()
  }

  private async loadSamples(files: string[]) {
    await Promise.all(files.map(name => {
      if (this.buffers.has(name)) return
      const prior = this.loading.get(name)
      if (prior) return prior
      const request = fetchAsset('audio/' + audioFile(name))
        .then(response => response.arrayBuffer())
        .then(data => this.context?.decodeAudioData(data))
        .then(buffer => {
          if (buffer && (this.sharedSamples.has(name) || this.missionDialogue.has(name) ||
            this.queue.some(take => take.sample === name) || this.aside?.sample === name)) this.buffers.set(name, buffer)
        })
        .catch(() => console.warn('Sound unavailable', name))
        .finally(() => this.loading.delete(name))
      this.loading.set(name, request)
      return request
    }))
  }

  async prepare(lines: Line[]) {
    return this.load([...effects, ...lines.map(l => l.audio), 'chase'])
  }

  waveform(name: string, bars: number) {
    const samples = this.buffers.get(name)?.getChannelData(0)
    const peaks = new Float32Array(bars)
    if (!samples) return peaks
    for (let i = 0; i < samples.length; i++) {
      const bar = Math.floor(i * bars / samples.length)
      peaks[bar] = Math.max(peaks[bar], Math.abs(samples[i]))
    }
    return peaks
  }

  get state() {
    if (!this.context || this.context.state === 'closed' || !this.master || !this.buffers.size) return 'unavailable'
    if (this.muted) return 'muted'
    return this.playing && (this.runningBeforePause || this.context.state === 'running') ? 'on' : 'ready'
  }

  start() {
    if (!this.context) return
    this.playing = true
    this.resume()
  }

  private resume() {
    const context = this.context
    if (!context || context.state === 'closed' || !this.playing || this.muted || this.pauses.size) return
    setAudioSession('playback')
    // Queue resume even if a quick menu close beat the pending suspend().
    if (this.runningBeforePause || context.state !== 'running') {
      this.runningBeforePause = false
      void context.resume().catch(() => {})
    }
  }

  switchPlayback() {
    if (this.muted) {
      this.toggle()
      if (!this.playing) this.start()
    } else if (this.state === 'on') {
      this.toggle()
      return
    } else this.start()
    this.play('bell', 0.5)
  }

  pause(value: boolean, reason: PauseReason = 'menu') {
    const wasPaused = this.pauses.size > 0
    if (value) this.pauses.add(reason)
    else this.pauses.delete(reason)
    const paused = this.pauses.size > 0
    if (paused === wasPaused || !this.playing || !this.context) return
    if (paused) {
      this.stalledFor = 0
      this.runningBeforePause = this.context.state === 'running'
      void this.context.suspend().catch(() => {})
      setAudioSession('auto')
    } else this.resume()
  }

  toggle() {
    this.muted = !this.muted
    if (this.muted && this.aside?.played) this.stopAside()
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.74
    if (this.muted) setAudioSession('auto')
    else this.resume()
    return this.muted
  }

  private get track() {
    return this.music === 'cruise' ? cruising[this.cruise] : this.music
  }

  private playScore(dt: number) {
    // Songs keep playing at full speed when frames are slow, so time them on the audio clock.
    const now = this.context?.currentTime ?? 0
    const elapsed = now - this.scoreClock
    this.scoreClock = now
    if (this.music === 'cruise' && this.playing && this.context?.state === 'running') {
      // Let the city speak for a while between songs.
      const { track } = this
      const starting = !this.loops.has(track) && (this.loading.has(track) || this.buffers.has(track))
      if (!starting) this.cruiseTime += elapsed
      const end = points[this.track]![1]
      if (this.cruiseTime > end + 16) {
        this.cruise = (this.cruise + 1) % cruising.length
        this.cruiseTime = 0
        void this.load([this.track])
      }
    }
    const resting = this.music === 'cruise' && this.cruiseTime > points[this.track]![1] - 4
    for (const track of tracks) {
      const on = track === this.track && !resting
      this.loop(track, on ? .42 : 0, 1, 0, on ? .35 : .9)
      this.rest(track, on, dt, 6)
    }
  }

  // Stop long loops once they have faded out, and free the decoded audio even if it never played.
  // Missions preload songs for later cues and retries, so those stay loaded until the player leaves.
  private rest(name: string, on: boolean, dt: number, after: number) {
    const quiet = on || !this.buffers.has(name) ? 0 : (this.silence.get(name) ?? 0) + dt
    this.silence.set(name, quiet)
    if (quiet < after) return
    this.loops.get(name)?.source.stop()
    this.loops.delete(name)
    if (!missionSongs.has(name) || !this.missionDialogue.size) this.buffers.delete(name)
  }

  private duck(dt: number) {
    if (!this.buses || !this.context || !dt) return
    const aside = !!this.aside?.channel
    const levels = {
      music: this.line ? .55 : this.radio ? .23 : aside ? .7 : 1,
      world: this.line ? .62 : aside || this.radio ? .8 : 1,
      effects: this.line ? .85 : 1,
    }
    for (const name of ['music', 'world', 'effects'] as const) {
      const gain = this.buses[name].gain
      gain.setTargetAtTime(levels[name], this.context.currentTime, levels[name] < 1 ? .09 : .45)
    }
  }

  private ambience(dt: number, district: string, coast: number, dusk: number, indoors: boolean) {
    if (!this.playing || !this.context) return
    this.walls?.frequency.setTargetAtTime(indoors ? 1100 : 18000, this.context.currentTime, .2)
    const mix = ambienceMix(district, coast, dusk, indoors)
    for (const bed of beds) {
      const on = mix[bed] > .003
      if (on && !this.buffers.has(bed) && !this.loading.has(bed) && !this.sharedSamples.has(bed)) void this.load([bed])
      this.loop(bed, mix[bed], 1, 0, 1.3)
      this.rest(bed, on, dt, 12)
      if (!on && !this.loops.has(bed)) this.sharedSamples.delete(bed)
    }
    if (this.muted || this.pauses.size || indoors || this.speaking) return
    this.eventIn -= dt
    if (this.eventIn > 0) return
    this.eventIn = 13 + 17 * Math.random()
    const event = streetEvent(district, coast, this.lastEvent)
    this.lastEvent = event.name
    void this.load([event.name]).then(() => {
      if (this.speaking) return
      this.play(event.name, event.gain * (.7 + .5 * Math.random()), event.rate, false, 1.5 * Math.random() - .75, 'world')
    })
  }

  score(track: Music) {
    if (track === 'cruise' && this.music !== 'cruise') {
      this.cruise = (this.cruise + 1) % cruising.length
      this.cruiseTime = 0
    }
    this.music = track
    void this.load([this.track])
  }

  play(name: string, gain = 0.6, rate = 1, loop = false, pan = 0, bus = busFor(name)): Channel | undefined {
    const buffer = this.buffers.get(name)
    const ctx = this.context
    if (!buffer || !this.buses || !ctx || !this.playing || (this.muted && ctx.state !== 'running')) return
    const source = ctx.createBufferSource()
    const volume = ctx.createGain()
    const panner = ctx.createStereoPanner()
    panner.pan.value = clamp(pan, -1, 1)
    source.buffer = buffer
    source.playbackRate.value = rate
    source.loop = loop
    const span = loop && points[name]
    if (span) [source.loopStart, source.loopEnd] = span
    volume.gain.value = gain
    source.connect(volume).connect(panner).connect(this.buses[bus])
    source.start()
    return { source, gain: volume, panner }
  }

  playNewsSting(stars: number) {
    const level = clamp(Math.round(stars), 1, 5)
    const rate = 0.92 + (level - 1) * 0.085
    const gain = 0.28 + level * 0.032
    this.play('newsSting', gain, rate)
    if (level >= 5) this.play('sting', 0.22, 1.08)
  }

  playMatchaChime() {
    const context = this.context
    if (!this.playing || this.muted || this.pauses.size || context?.state !== 'running') return
    if (!this.buffers.has('matchaChime')) {
      const rate = 16000
      const buffer = context.createBuffer(1, rate * .8, rate)
      const samples = buffer.getChannelData(0)
      const random = randomSource(14)
      let noise = 0
      for (let i = 0; i < samples.length; i++) {
        const t = i / rate
        const white = random() * 2 - 1
        noise = noise * .85 + white * .15
        let value = (white - noise) * .37 * smoothstep(0, .055, t) * (1 - smoothstep(.14, .47, t))
        for (const [start, hz] of [[.18, 659], [.28, 988], [.39, 1319]]) {
          const u = t - start
          if (u < 0) continue
          const phase = 2 * Math.PI * hz * u
          value += .26 * (Math.sin(phase) + .22 * Math.sin(phase * 2.01)) *
            smoothstep(0, .012, u) * Math.exp(-14 * u)
        }
        samples[i] = value
      }
      this.buffers.set('matchaChime', buffer)
    }
    this.play('matchaChime', .62)
  }

  tireScreech(strength: number, speed: number) {
    const context = this.context
    if (!this.playing || this.pauses.size || context?.state !== 'running') return
    const velocity = clamp(speed / 32, 0, 1)
    this.loop('tireScreech', this.muted ? 0 : (.075 + velocity * .085) * strength, .8 + velocity * .49)
  }

  pressShutter() {
    if (!this.muted && !this.pauses.size && this.context?.state === 'running') this.play('pressShutter', .42)
  }

  loop(name: string, volume: number, speed = 1, pan = 0, glide = .19) {
    if (!this.playing || !this.context) return
    let channel = this.loops.get(name)
    if (!channel && volume > 0.003) {
      channel = this.play(loopSamples[name] ?? name, 0, speed, true, pan, busFor(name))
      if (channel) this.loops.set(name, channel)
    }
    if (channel) {
      channel.gain.gain.setTargetAtTime(volume, this.context.currentTime, glide)
      channel.source.playbackRate.setTargetAtTime(speed, this.context.currentTime, 0.1)
      channel.panner.pan.setTargetAtTime(clamp(pan, -1, 1), this.context.currentTime, 0.16)
    }
  }

  // Opens a loop's top end as the engine works harder.
  brighten(name: string, hertz: number) {
    const channel = this.loops.get(name)
    if (!channel || !this.context || !this.buses) return
    if (!channel.tone) {
      channel.tone = this.context.createBiquadFilter()
      channel.tone.type = 'lowpass'
      channel.tone.frequency.value = hertz
      channel.panner.disconnect()
      channel.panner.connect(channel.tone).connect(this.buses[busFor(name)])
    }
    channel.tone.frequency.setTargetAtTime(hertz, this.context.currentTime, .07)
  }

  say(...lines: Line[]) {
    this.sayTakes(...this.director.cast(lines))
  }

  // A live recording previews the chosen words and can retake a single line.
  sayTakes(...takes: Take[]) {
    if (!takes.length) return
    this.stopAside()
    this.queue.push(...takes)
    // Only fetch the chosen exchange. A free-roam clip only stays resident
    // until its source starts; travelling cancels even an in-flight decode.
    if (this.context) void this.loadSamples(takes.map(take => take.sample))
  }

  private discard(sample: string) {
    if (!this.sharedSamples.has(sample) && !this.missionDialogue.has(sample) &&
      !this.queue.some(take => take.sample === sample)) this.buffers.delete(sample)
  }

  private stopAside() {
    if (!this.aside) return
    if (this.aside.channel && this.context) this.aside.played?.(this.context.currentTime >= this.aside.until)
    this.aside.channel?.source.stop()
    this.discard(this.aside.sample)
    this.aside = undefined
  }

  get commenting() {
    return !!this.aside
  }

  // Timed race callouts and street bubbles cannot block mission input or
  // queue up to play long after the car has passed a checkpoint.
  comment(speaker: string, text: string, gain = .8, played?: (finished: boolean) => void) {
    const [{ line, sample }] = this.director.cast([spoken(speaker, text)])
    if (!this.speaking && this.context && !this.muted && this.playing && mouthTracks[sample]) {
      void this.playAside(line, sample, gain, played)
    }
    return line
  }

  private async playAside(line: Line, sample: string, gain: number, played?: (finished: boolean) => void) {
    if (played && this.stalledFor >= voiceStallLimit) return
    this.stopAside()
    const aside: NonNullable<Sound['aside']> = { line, sample, start: 0, until: this.clock + 2, played }
    this.aside = aside
    await this.loadSamples([sample])
    if (this.aside !== aside) return
    this.aside.channel = this.play(sample, gain)
    this.aside.start = this.context?.currentTime ?? 0
    // Loading times out on game time. Measure heard reactions on the audio clock.
    const now = played && this.aside.channel ? this.aside.start : this.clock
    this.aside.until = now + (this.buffers.get(sample)?.duration ?? 0)
    this.discard(sample)
  }

  playRadio(name: string) {
    if (this.context?.state !== 'running') return
    this.radio = this.play(name, 0.78)
    return this.radio?.source.buffer?.duration
  }

  stopRadio() {
    this.radio?.source.stop()
    this.radio = undefined
  }

  clear() {
    const queued = this.queue
    this.queue = []
    for (const take of queued.reverse()) {
      take.cancel?.()
      this.discard(take.sample)
    }
    this.stopAside()
    this.stopRadio()
    this.voice?.source.stop()
    this.voice = undefined
    this.line = undefined
    this.waiting = 0
  }

  get speaking() {
    return this.queue.length > 0 || !!this.line
  }

  get lineTime() {
    // Prefer the playback clock when rendering can't keep up with the audio.
    // Muted and subtitles-only play can advance on simulation time.
    return this.context && this.voice && this.context.state === 'running'
      ? this.context.currentTime - this.voiceStart : this.clock - this.captionStart
  }

  setVoicePickup(level: number, muteAt?: number) {
    if (!this.voice || !this.context) return
    const gain = this.voice.gain.gain
    const now = this.context.currentTime
    // Cut on the audio clock even if the word starts between frames.
    gain.cancelScheduledValues(now)
    gain.setTargetAtTime(voiceGain * level, now, .035)
    if (muteAt !== undefined) gain.setValueAtTime(0, Math.max(now, this.voiceStart + muteAt))
  }

  get mouthShape() {
    return this.line ? mouthAt(this.sample, this.lineTime) : 'X'
  }

  // Lip sync for whoever is speaking the current comment().
  get remark() {
    const { aside, context } = this
    if (!aside?.channel || !context) return
    return { line: aside.line, mouthShape: mouthAt(aside.sample, context.currentTime - aside.start) }
  }

  private advanceVoice(dt: number) {
    const now = this.context?.currentTime ?? 0
    if (now !== this.voiceTime || this.context?.state !== 'running' || this.pauses.size) {
      this.stalledFor = 0
    } else if (this.aside?.played && this.aside.channel) {
      // A stale driving reply must not resume after its speaker has gone.
      if ((this.stalledFor += dt) >= voiceStallLimit) this.stopAside()
    } else if (this.voice && (this.stalledFor += dt) >= voiceStallLimit) {
      // A running output can freeze. Continue from the last audible word
      // without replaying it on recovery or moving the replay cue's start.
      this.captionStart = this.clock - (now - this.voiceStart)
      this.voice.source.stop()
      this.voice = undefined
    }
    this.voiceTime = now
    if (this.line && this.lineTime < this.lineDuration) return
    if (this.line && this.storyClock && this.clock - this.lineStart < shortestCue(this.line)) return
    if (this.line) this.endedCues++
    this.line = undefined
    this.voice = undefined
    const take = this.queue[0]
    if (!take) return
    // A slow or failed download must not hold the mission clock forever.
    if (this.loading.has(take.sample) && !this.muted && this.playing && (this.waiting += dt) < 2) return
    this.waiting = 0
    this.queue.shift()
    this.line = take.line
    this.sample = take.sample
    this.lineStart = this.captionStart = this.clock
    this.voiceStart = now
    if (this.stalledFor < voiceStallLimit) {
      this.stalledFor = 0
      this.voice = this.play(take.sample, voiceGain)
    }
    this.lineDuration = Math.max(take.line.duration, this.buffers.get(take.sample)?.duration ?? 0) + 0.14
    this.discard(take.sample)
  }

  update(dt: number, point: Point, indoors = false, yaw = 0, playaSource?: Point, fog = 0, gardenSource?: Point, baySource?: Point, bonfireSource?: Point,
    district = 'San Francisco', dusk = 0) {
    // Subtitles can advance while muted audio is still suspended.
    if (this.muted && this.context?.state !== 'running') {
      this.voice?.source.stop()
      this.voice = undefined
    }
    this.clock += dt
    if (this.aside) {
      const now = this.aside.played && this.aside.channel ? this.context!.currentTime : this.clock
      if (now >= this.aside.until) this.stopAside()
    }
    this.advanceVoice(dt)
    const coast = coastalMix(point)
    this.loop('surf', coast * (indoors ? .036 : .125))
    const gust = 0.78 + 0.14 * Math.sin(this.clock * 0.37) + 0.08 * Math.sin(this.clock * 0.91)
    const garden = teaGardenMix(point, gardenSource, indoors)
    this.loop('coastalWind', Math.max(coast * (indoors ? 0.018 : 0.20), garden * 0.052) * gust, 0.66 + 0.12 * gust)
    if (garden) this.songbird(dt, garden)
    const hornMix = Math.max(coast, fog * .57)
    if (hornMix > 0.37 && this.playing && !this.muted && !this.pauses.size) {
      this.foghornIn -= dt
      if (this.foghornIn <= 0) {
        const range = (horn: Point) => Math.hypot(point.x - horn.x, point.z - horn.z)
        const horn = foghorns.reduce((a, b) => range(a) < range(b) ? a : b)
        const far = 1 - 0.65 * clamp(range(horn) / 3100, 0, 1)
        this.play('foghorn', hornMix * far * (indoors ? 0.045 : 0.22), 0.99, false, Math.sin(bearing(point, horn) - yaw) * 0.58)
        this.foghornIn = 31 + 7 * Math.sin(this.clock * 0.27)
      }
    }
    this.ambience(dt, district, coast, dusk, indoors)
    const birds = redwoodBirdMix(point, indoors)
    if (birds > 0.003 && this.playing && !this.muted && !this.pauses.size) {
      this.birdsIn -= dt
      if (this.birdsIn <= 0) {
        this.play('redwoodBirds', birds, 0.96 + 0.065 * Math.sin(this.clock), false, Math.sin(bearing(point, redwoodPark) - yaw) * 0.37)
        this.birdsIn = 5.8 + 2.1 * Math.sin(this.clock * 0.73)
      }
    }
    this.seaLionBark(dt, point, indoors, yaw)
    const market = Math.hypot(point.x - 4956, point.z + 3928)
    const pier = Math.hypot(point.x - 3447, point.z + 5447)
    this.loop('cafe', 0.16 * clamp(1 - Math.min(pier, market) / 95, 0, 1))
    this.playaThump(point, playaSource, indoors, yaw)
    this.bayLap(point, baySource, indoors, yaw)
    this.bonfire(point, bonfireSource, indoors, yaw)
    this.playScore(dt)
    this.duck(dt)
  }

  step(sound: 'gravel' | 'rubber' | 'sand' | 'splash', speed: number) {
    if (this.nextStep > this.clock) return
    this.nextStep = this.clock + 0.124
    this.lastStep = (this.lastStep + 1 + Math.floor(Math.random() * 2)) % 3
    const sample = sound + this.lastStep
    this.play(sample, clamp(0.16 + speed * 0.029, 0.16, 0.4), 0.93 + 0.17 * Math.random())
  }
}
