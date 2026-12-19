import { clamp } from './math'
import { fetchAsset } from './city'
import type { Point } from './math'
import visemes from './visemes.json'

// One mouth shape per 20 ms of recorded dialogue, aligned with Rhubarb.
const mouthTracks: Record<string, string> = visemes

const tracks = ['chase', 'cruise', 'mission', 'incident', 'valley', 'launch', 'supper', 'equity', 'steiner'] as const
export type Music = typeof tracks[number]
const effects = ['rubber0', 'rubber1', 'rubber2', 'gravel0', 'gravel1', 'gravel2', 'surf', 'city', 'park',
  'sand0', 'sand1', 'sand2', 'splash0', 'splash1', 'splash2',
  'wind', 'take', 'unlock', 'bell', 'horn', 'screech', 'bump', 'sting', 'pager', 'passby', 'whoosh', 'gull', 'fail',
  'skid', 'door', 'ignition', 'engine', 'motor', 'shift', 'turn', 'crosswalk', 'foley', 'map', 'cafe', 'seals',
  'streetcar', 'grip', 'brakes']

export interface Line {
  speaker: string
  text: string
  audio: string
  duration: number
}

interface Channel {
  source: AudioBufferSourceNode
  gain: GainNode
}

export class Sound {
  private context?: AudioContext
  private master?: GainNode
  private buffers = new Map<string, AudioBuffer>()
  private loading = new Map<string, Promise<void>>()
  private loops = new Map<string, Channel>()
  private voice?: Channel
  private music: Music = 'chase'
  private nextStep = 0
  private queue: Line[] = []
  private clock = 0
  private remaining = 0
  private lineStart = 0
  private voiceStart = 0
  private playing = false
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
    } catch {
      // Subtitles and the mission clock can still run without a sound device.
    }
  }

  async load(files: string[]) {
    await Promise.all(files.map(name => {
      if (this.buffers.has(name)) return
      const prior = this.loading.get(name)
      if (prior) return prior
      const request = fetchAsset('audio/' + name + '.mp3')
        .then(response => response.arrayBuffer())
        .then(data => this.context?.decodeAudioData(data))
        .then(buffer => { if (buffer) this.buffers.set(name, buffer) })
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
    if (!this.context || !this.master || !this.buffers.size) return 'unavailable'
    if (this.muted) return 'muted'
    return this.playing && this.context.state === 'running' ? 'on' : 'ready'
  }

  start() {
    if (!this.context) return
    this.playing = true
    if (this.context.state !== 'running') void this.context.resume().catch(() => {})
  }

  switchPlayback() {
    if (this.muted || this.state === 'on') this.toggle()
    if (!this.muted) {
      this.start()
      this.play('bell', 0.5)
    }
  }

  pause(value: boolean) {
    if (!this.playing || !this.context) return
    if (value) void this.context.suspend()
    else this.start()
  }

  toggle() {
    this.muted = !this.muted
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.74
    return this.muted
  }

  score(track: Music) {
    this.music = track
    void this.load([track])
  }

  play(name: string, gain = 0.6, rate = 1, loop = false, pan = 0): Channel | undefined {
    const buffer = this.buffers.get(name)
    const ctx = this.context
    if (!buffer || !this.master || !ctx || !this.playing) return
    const source = ctx.createBufferSource()
    const volume = ctx.createGain()
    const panner = ctx.createStereoPanner()
    panner.pan.value = clamp(pan, -1, 1)
    source.buffer = buffer
    source.playbackRate.value = rate
    source.loop = loop
    volume.gain.value = gain
    source.connect(volume).connect(panner).connect(this.master)
    source.start()
    return { source, gain: volume }
  }

  loop(name: string, volume: number, speed = 1) {
    if (!this.playing || !this.context) return
    let channel = this.loops.get(name)
    if (!channel && volume > 0.003) {
      channel = this.play(name, 0, speed, true)
      if (channel) this.loops.set(name, channel)
    }
    if (channel) {
      channel.gain.gain.setTargetAtTime(volume, this.context.currentTime, 0.19)
      channel.source.playbackRate.setTargetAtTime(speed, this.context.currentTime, 0.1)
    }
  }

  say(...lines: Line[]) {
    this.queue.push(...lines)
  }

  clear() {
    this.queue.length = 0
    this.voice?.source.stop()
    this.voice = undefined
    this.line = undefined
    this.remaining = 0
  }

  get speaking() {
    return this.queue.length > 0 || !!this.line
  }

  get lineTime() {
    // Prefer the playback clock when rendering can't keep up with the audio.
    // Muted and subtitles-only play can advance on simulation time.
    return this.context && this.voice && this.context.state === 'running'
      ? this.context.currentTime - this.voiceStart : this.clock - this.lineStart
  }

  get mouthShape() {
    if (!this.line) return 'X'
    return mouthTracks[this.line.audio]?.[Math.floor((this.lineTime + 0.036) * 50)] ?? 'X'
  }

  update(dt: number, point: Point, indoors = false) {
    this.clock += dt
    this.remaining -= dt
    if (this.remaining <= 0) {
      this.line = this.queue.shift()
      if (this.line) {
        const line = this.line
        this.lineStart = this.clock
        this.voiceStart = this.context?.currentTime ?? 0
        this.voice = this.play(line.audio, 1.05)
        this.remaining = Math.max(line.duration, this.buffers.get(line.audio)?.duration ?? 0) + 0.14
      }
    }
    const coast = clamp(Math.max((-point.z - 4610) / 540, (-point.x - 4800) / 470), 0, 1)
    const park = clamp((-point.x + 520) / 1400, 0, 1)
    this.loop('surf', coast * (indoors ? .036 : .125))
    this.loop('park', park * (0.114 - .092 * coast))
    this.loop('city', (1 - park) * 0.17)
    this.loop('seals', 0.18 * clamp(1 - Math.hypot(point.x - 3480, point.z + 5500) / 295, 0, 1))
    const market = Math.hypot(point.x - 4956, point.z + 3928)
    const pier = Math.hypot(point.x - 3447, point.z + 5447)
    this.loop('cafe', 0.16 * clamp(1 - Math.min(pier, market) / 95, 0, 1))
    for (const track of tracks) this.loop(track, this.music === track ? this.line ? 0.23 : 0.42 : 0)
  }

  step(sound: 'gravel' | 'rubber' | 'sand' | 'splash', speed: number) {
    if (this.nextStep > this.clock) return
    this.nextStep = this.clock + 0.124
    const sample = sound + Math.floor(Math.random() * 3)
    this.play(sample, clamp(0.16 + speed * 0.029, 0.16, 0.4), 0.93 + 0.17 * Math.random())
  }
}
