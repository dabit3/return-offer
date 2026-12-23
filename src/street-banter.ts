import type { Point } from './math'
import { bearing, distance } from './math'
import { Shuffle } from './shuffle'
import { spoken } from './voice'

export type StreetSpeaker = 'pedestrian' | 'scooter' | 'cyclist' | 'driver' | 'drifter'

export interface StreetLine {
  kind: StreetSpeaker
  at: { x: number, y: number, z: number }
  text: string
  reaction: boolean
  until: number
}

export const overheard = [
  'We pivoted from AI for dogs to dogs for AI.',
  'We’re raising pre-seed at a $40M cap. Revenue would muddy the story.',
  'I’m a prompt architect. Please don’t call me a typist.',
  'The Patagonia vest is vested. The options are not.',
  'Our runway is six months if nobody orders lunch.',
  'Nobody got laid off. We migrated them to the cloud.',
  'We’re in stealth until we figure out what we do.',
  'My oat milk has a better cap table than I do.',
  'Meat proxy, fine. Sub-agent, fine. Call me a CMO again and we’re going outside.',
  'I was a ten in L.A. Then I moved here and they found out I can’t code.',
]

export const streetReplies: Record<Exclude<StreetSpeaker, 'drifter'>, string[]> = {
  pedestrian: ['That was my Series A walking speed!', 'I have pedestrian-market fit!', 'Please don’t disrupt my crosswalk.'],
  scooter: ['Easy! This thing charges by the panic.', 'I did not enable surge pricing for this.', 'Hey! My brakes are still in beta.'],
  cyclist: ['It’s a bike lane, not your seed round.', 'That was way too close for a networking event.', 'Your turn signal in stealth mode?'],
  driver: ['My horn is not a feedback form!', 'I’m driving here, not taking a pitch!', 'Just merge! You can disrupt later!'],
}

export interface StreetCar extends Point {
  yaw: number
  speed: number
  radius: number
  halfLength: number
}

export function reactionDistance(car: StreetCar, target: Point, honked: boolean, across = 0, clearance = 1.6, length = across) {
  const dx = target.x - car.x, dz = target.z - car.z
  const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw)
  const along = dx * sin - dz * cos
  const side = Math.abs(dx * cos + dz * sin)
  const span = Math.hypot(dx, dz)
  if (honked && span < 12 && along > -1 && side < 4 + Math.max(0, along) * 0.44) return span
  const ahead = along * Math.sign(car.speed)
  return Math.abs(car.speed) >= 6 && ahead > -car.halfLength - length &&
    ahead < car.halfLength + length + 2.4 && side < car.radius + across + clearance ? span : Infinity
}

export function overhearDistance(player: Point, yaw: number, target: Point) {
  const span = distance(player, target)
  return span < 7.5 && Math.cos(bearing(player, target) - yaw) > 0.53 ? span : Infinity
}

export class StreetBanter {
  line?: StreetLine
  private nextChat = 0
  private nextReaction = 0
  private chats = new Shuffle(overheard.length)
  private replies = new Map<StreetSpeaker, Shuffle>()

  clear(clock: number) {
    this.line = undefined
    this.nextChat = clock + 1.2
    this.nextReaction = clock
  }

  ready(clock: number, reaction: boolean) {
    return reaction ? clock >= this.nextReaction : !this.line && clock >= this.nextChat
  }

  show(clock: number, kind: Exclude<StreetSpeaker, 'drifter'>, at: StreetLine['at'], reaction: boolean) {
    if (!this.ready(clock, reaction)) return false
    const lines = reaction ? streetReplies[kind] : overheard
    const deck = reaction ? this.replies.get(kind) ?? new Shuffle(lines.length) : this.chats
    if (reaction) this.replies.set(kind, deck)
    const text = lines[deck.next()]
    const until = clock + Math.max(2.6, spoken(kind, text).duration)
    this.line = { kind, at, text, reaction, until }
    this.nextChat = until + 4.4
    if (reaction) this.nextReaction = until + 1.8
    return true
  }

  update(clock: number, quiet: boolean) {
    if (quiet) {
      this.line = undefined
      this.nextChat = Math.max(this.nextChat, clock + 1.2)
    } else if (this.line && clock >= this.line.until) this.line = undefined
  }
}
