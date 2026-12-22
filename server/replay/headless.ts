import * as T from 'three'
import type { Assets } from '../../src/assets'
import type { City } from '../../src/city'
import type { Point } from '../../src/math'
import type { Book } from '../../src/fundraising'
import { shortestCue, type Take } from '../../src/voice'
import type { Line } from '../../src/sound'
import type { Ledger } from '../ledger'

export { Vehicle, modelNames } from '../../src/actors'

// Only installed in the isolated simulation worker. Keep Three's transforms,
// geometry tests, vehicle physics and collision map, not skins or canvas art.
const noop = () => {}
const gradient = () => ({ addColorStop: noop })
const context = new Proxy({
  measureText: () => ({ width: 0 }),
  createLinearGradient: gradient, createRadialGradient: gradient,
}, { get: (target, key) => Reflect.get(target, key) ?? noop })
Object.assign(globalThis, {
  document: { createElement: () => ({ getContext: () => context }) },
})

const group = (name = '') => Object.assign(new T.Group(), { name })
const vehicle = group()
const body = group('body')
body.add(new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial()),
  group('liftgate'), group('hatchTrim'), group('rearPlate'), group('cargoWell'), group('rearPane'))
vehicle.add(body, group('distant'))
export const assets = {
  models: new Proxy({}, { get: () => ({ scene: vehicle }) }),
  textures: new Proxy({}, { get: () => new T.Texture() }),
  object: () => group(), wardrobe: () => noop,
} as unknown as Assets

export class Actor {
  root = group()
  model = group()
  position = this.root.position
  current = { time: 0 }
  yaw = 0
  lift = 0
  shadow = group()
  expression = { concern: 0, relax: noop, startle: noop }

  constructor() {
    const find = this.model.getObjectByName.bind(this.model)
    this.model.getObjectByName = name => {
      const joint = find(name)
      if (joint) return joint
      const added = group(name)
      this.model.add(added)
      return added
    }
    this.model.add(...['Spine02', 'RightHand', 'Head', 'LeftToeBase', 'RightToeBase', 'RightArm'].map(group))
    this.root.add(this.model)
  }

  place(city: City, p: Point, yaw: number) {
    this.position.set(p.x, city.ground(p), p.z)
    this.yaw = yaw
    this.root.rotation.y = -yaw
  }

  animate = noop
  pose = noop
  borrow = noop
  locomotion = noop
  sitAtTable = noop
  sit = noop
  phoneAtTable = noop
  showPass = noop
  text = noop
  get eyePosition() { return this.position }
}

export const contact = () => new T.Mesh()
export const laptop = () => group()
export const liftPhone = noop
export const fundingPanel = noop
export const shareActions = noop
export const twoBone = noop
export const reachArm = () => noop
export const seatedHands = noop
export const usePhone = noop
export const gripBar = () => noop
export const supportLaptop = () => noop
export class Motorist {}
export class Cockpit {}

// Acknowledgements come from the owner's server ledger, not the input tape.
export class Fundraiser {
  book: Book = { extra: 0, bonus: 0 }
  pending = false
  receipt?: string
  private id?: string
  private moves: [string, number | string][] = []

  play(step: number | string, choice: number | string = 0) {
    this.moves.push([typeof choice === 'string' ? 'seats:' + step : String(step), choice])
    this.pending = true
  }

  acknowledge(pitch?: ReturnType<Ledger['pitch']>) {
    // Replaying Startup can change the brand, never the owner or pitch history.
    if (!this.pending || !pitch || (this.id && this.id !== pitch.id)) {
      throw new Error('Pitch mismatch')
    }
    this.id = pitch.id
    for (const [i, [step, choice]] of this.moves.entries()) {
      const turn = pitch.turns[i]
      if (!turn || turn.step !== step || turn.choice !== choice) throw new Error('Pitch moves mismatch')
      this.book = turn.book
      if (step === 'sign') this.receipt = pitch.id
    }
    this.pending = false
  }
}

export class Dialogue {
  readonly storyClock = true
  private lines: Line[] = []
  private elapsed = 0
  private waiting = false
  private liveTake = false
  get speaking() { return this.lines.length > 0 }
  get line() { return this.waiting ? undefined : this.lines[0] }
  say(...lines: Line[]) {
    if (!this.speaking) this.waiting = true
    this.lines.push(...lines)
  }
  sayTakes(...takes: Take[]) {
    this.liveTake = true
    this.say(...takes.map(take => take.line))
  }
  setVoicePickup = noop
  clear() {
    this.lines.length = this.elapsed = 0
    this.liveTake = false
  }
  tick(dt: number) { if (this.line) this.elapsed += dt }
  // Playback may take longer than simulation time, but it cannot invent a
  // line, stop an active take early or pause it to aim the live microphone.
  sync(cue: number) {
    if (cue & 1) {
      const line = this.line
      if (!line || this.elapsed + 1e-6 < (this.liveTake ? line.duration : shortestCue(line))) {
        throw new Error('Unexpected voice cue')
      }
      this.lines.shift()
      this.elapsed = 0
      this.liveTake = false
    }
    this.waiting = !!(cue & 2)
    if (this.waiting && (!this.speaking || this.elapsed)) throw new Error('Unexpected audio wait')
  }
  play = noop
  score = noop
  loop = noop
  brighten = noop
  waveform = () => new Float32Array(111)
}
