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
  pedestrian: [
    'Hey! I’m still in the street!',
    'Go ahead! I’d love a paid vacation!',
    'Oh, you’re in a hurry? I’ll walk slower.',
    'I just got these knees done!',
    'My dog drives better than you!',
    'You made me hang up on my mom!',
    'You want me to run? In these shoes?',
    'Whoa! Buy me dinner first!',
    'Can you see me now?',
    'I knew I should’ve worked from home.',
    'Hey, I’ve got soup in here!',
    'You’re the reason I look both ways on a one-way.',
    'Back up! My landlord would love a vacancy.',
    'Watch it! I’m on my lunch break!',
    'Are you trying to kill me?',
    'I liked it better when the cars were empty.',
    'Hang on, I’m getting your plate!',
    'What, you late for a podcast?',
    'Jesus! I can feel the heat off that thing!',
    'You want me to go over the roof?',
    'I’m telling your mother!',
    'This coffee was nine dollars!',
    'Hey! Walk a block sometime!',
    'I swear to God, I’ll take the bus tomorrow.',
    'Look up from your phone!',
    'I just got health insurance. Take it easy!',
    'Damn. Almost got out of my meeting.',
    'That’s it. I’m moving back to Oakland.',
    'You see the rest of us out here?',
    'You better be a surgeon!',
    'Excuse the hell out of me!',
    'I have to cross here. I live here!',
  ],
  scooter: [
    'Hey! I’m balancing here!',
    'I don’t even know how to stop yet!',
    'This thing tops out at twelve!',
    'Give me a second, it’s a rental!',
    'Whoa! My phone!',
    'My boss thinks I’m at my desk!',
    'You try steering this thing!',
    'The app said this was the safe route!',
    'This is my first time on one of these!',
    'I paid extra for the insurance. Did you?',
    'You want the scooter? Take it!',
    'Oh God, which one’s the brake?',
    'I just got the hang of this!',
    'Hey, I’m getting off! Relax!',
    'Hey! A pothole could kill me on this thing!',
    'Easy! I’m down to four percent!',
    'That’s it. I’m walking.',
    'Dude, I’m wearing loafers!',
    'My wife was right about these things!',
    'Careful! This one folds!',
    'You scared my AirPod out!',
    'I’m not jumping that curb for you!',
    'Whoa, whoa! Give me some space!',
    'I can’t even let go to flip you off!',
  ],
  cyclist: [
    'Three feet, please!',
    'Watch the handlebars!',
    'I caught that on my helmet cam!',
    'I pay taxes too, you know!',
    'Get away from my back wheel!',
    'I just had this bike tuned!',
    'Hey! You’re gonna be on YouTube!',
    'Can I have a little room here?',
    'These brakes are mostly for show!',
    'My feet are clipped in, asshole!',
    'That’s carbon fiber! Back off!',
    'Try that on a bike!',
    'How much brighter do my lights have to be?',
    'Give me a break, I biked here from Daly City!',
    'Don’t make me use the bell!',
    'Hey, I’m carrying eggs!',
    'You owe me a pair of shorts!',
    'I can touch your mirror from here!',
    'Seriously? I’m training for a charity ride!',
    'Careful, this bike cost more than my car!',
    'I’m on my way to teach drivers ed!',
    'You know I’ll catch you at the light!',
    'I’m not squeezing through there!',
    'Hey! Pick on somebody with airbags!',
  ],
  driver: [
    'Hey! Pick a lane!',
    'Oh, by all means, your time’s worth more.',
    'You selling car insurance or something?',
    'What are you doing?',
    'That’s my good side! Hit the other side!',
    'Buddy, we’re all late!',
    'Go around! Go around!',
    'You trying to get in my lap?',
    'I just got this out of the shop!',
    'Tell your meeting you’re gonna be late!',
    'You drive like my ex!',
    'Watch the paint!',
    'My insurance already dropped me once!',
    'Relax, they’ll start without you!',
    'Oh, so we’re doing this now?',
    'Hey! That’s a wedding cake back there!',
    'Easy there, champ!',
    'Watch it! My deductible’s two grand!',
    'Hey! This is a lease!',
    'Where’d you learn to drive, the airport?',
    'Can we not do this today?',
    'Save it for the freeway!',
    'You think I wanna be here either?',
    'Try the big pedal on the left!',
    'Congratulations! You’re still in traffic!',
    'I’m on a call with my therapist!',
    'Look where you’re going!',
    'Sure, I’ll just drive into a building.',
    'Do I know you?',
    'You’re gonna spill my coffee!',
    'Hey, my kid’s asleep!',
    'Don’t make me roll this window down!',
    'Insurance fraud? In this neighborhood?',
    'I should’ve taken the train!',
    'Hey, there’s a line!',
    'I’m not pulling over! That’s a bus stop!',
    'I’ve got a dashcam, genius!',
    'Yeah, I see you! Hard to miss!',
    'You got a death wish?',
    'Settle down! It’s just brunch!',
    'I got enough dents, thanks!',
    'How did you pass the test?',
    'My dad thinks this is in the garage!',
    'I can’t make the road any wider!',
    'You late for your own layoff?',
    'Oh, come on! I just let somebody in!',
    'You can have the whole damn road!',
    'I liked you better in my mirror!',
  ],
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
  private heard = new Map<StreetSpeaker, { text: string, finished: boolean }[]>()

  played(line: StreetLine, finished: boolean) {
    const history = this.heard.get(line.kind) ?? []
    history.push({ text: line.text, finished })
    // Protect partial clips too, but only finished clips advance the gap.
    if (history.filter(entry => entry.finished).length > 18) {
      history.splice(0, history.findIndex(entry => entry.finished) + 1)
    }
    this.heard.set(line.kind, history)
  }

  clear(clock: number) {
    this.line = undefined
    this.nextChat = clock + 1.2
    this.nextReaction = clock
  }

  ready(clock: number, reaction: boolean) {
    return reaction ? clock >= this.nextReaction : !this.line && clock >= this.nextChat
  }

  show(clock: number, kind: Exclude<StreetSpeaker, 'drifter'>, at: StreetLine['at'], reaction: boolean, voiced = true) {
    if (!this.ready(clock, reaction)) return false
    const lines = reaction ? streetReplies[kind] : overheard
    let deck = reaction ? this.replies.get(kind) : this.chats
    if (!deck) {
      deck = new Shuffle(lines.length, Math.random, Math.floor(lines.length * .75))
      this.replies.set(kind, deck)
    }
    let text = lines[deck.next()]
    const history = reaction && voiced && this.heard.get(kind)
    if (history) {
      // If every remaining clip was cut short, retry the oldest partial.
      if (history.length >= lines.length) history.splice(history.findIndex(entry => !entry.finished), 1)
      while (history.some(entry => entry.text === text)) text = lines[deck.next()]
    }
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
