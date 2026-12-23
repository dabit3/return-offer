import type { Character } from './assets'

// Each line has two retakes in retakes.ts, chosen at random when spoken.
export interface Rider {
  character: Character
  name: string
  hello: string
  bump: string
  happy: string
  late: string
}

export const riders: readonly Rider[] = [{
  character: 'asha', name: 'Series B Founder',
  hello: 'I’m late to fire my co-founder. He’s also my husband. Drive.',
  bump: 'I didn’t feel a thing. That’s the ketamine.',
  happy: 'Flawless. I’ll tell people I took the bus.',
  late: 'I’ll tell the board this was a learning. They never ask what I learned.',
}, {
  character: 'otto', name: 'Robotaxi Engineer',
  hello: 'I build driverless cars. Please don’t tell anyone I called you.',
  bump: 'Our car would have stopped for that. For forty minutes.',
  happy: 'We raised two billion dollars to do what you just did.',
  late: 'Our car drives like that, too. It’s worth eleven billion.',
}, {
  character: 'carmen', name: 'Open House Agent',
  hello: 'I’m showing a two-million-dollar studio. The toilet’s in the kitchen. Hurry, there’s a line.',
  bump: 'That’s not a dent. We list those as original character.',
  happy: 'Perfect. If you ever think about buying here, don’t.',
  late: 'It sold while you were driving. All cash, to an LLC. He seemed nice.',
}, {
  character: 'nik', name: 'Sourdough Founder',
  hello: 'This starter’s older than my company, and it’s the only one that’s growing. Take the corners gently.',
  bump: 'Easy! I got this jar in the divorce.',
  happy: 'It rose! Nothing I’ve made has ever gone up before.',
  late: 'It’s flatbread now. We’ll charge more.',
}]
