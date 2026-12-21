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
  hello: 'My board meeting started nine minutes ago. Drive like it’s our runway.',
  bump: 'And that was our insurance premium.',
  happy: 'You’re hired. Well, contracted.',
  late: 'I’ll tell the board this was an intentional delay.',
}, {
  character: 'otto', name: 'Robotaxi Engineer',
  hello: 'I build driverless cars. Please don’t tell anyone I called you.',
  bump: 'Our car would have stopped for that. For forty minutes.',
  happy: 'Fewer interventions than our demo. Keep the tip.',
  late: 'We were just overtaken by my own prototype.',
}, {
  character: 'carmen', name: 'Open House Agent',
  hello: 'The open house closes in minutes. The fog is already priced in.',
  bump: 'That’s not a dent. We list those as original character.',
  happy: 'On time! I’m adding you to the asking price.',
  late: 'It’s sold. To somebody who walked.',
}, {
  character: 'nik', name: 'Sourdough Founder',
  hello: 'This starter is older than my company. Take the corners gently.',
  bump: 'You just scrambled my culture. Both of them.',
  happy: 'Still bubbly! Here’s a crusty little tip.',
  late: 'It over-proofed. Honestly, so did I.',
}]
