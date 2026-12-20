import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const windowSeconds = 50
const pitches = [
  {
    goal: 'Parallax leaked a poaching rumor to Dev with a $600k paper offer. Counter?',
    items: ['Match paper valuation', '0.75% refresh + infra lead', 'Promise IPO by Q4'],
    answer: 1,
    cue: 'Beat paper hype with real equity and technical ownership',
    hint: 'Dev sees through inflated paper numbers. Offer real refresh equity and infra ownership.',
    status: '1 / 3 ENGINEERS RETAINED',
  },
  {
    goal: 'Parallax told Toni your enterprise pipeline stalled. Counter?',
    items: ['Show signed audit + 0.6% grant', 'Subtweet Parallax on X', 'Threaten non-compete'],
    answer: 0,
    cue: 'Back retention terms with verified enterprise proof',
    hint: 'Threats and drama backfire. Show the signed audit evidence with a real retention grant.',
    status: '2 / 3 ENGINEERS RETAINED',
  },
  {
    goal: 'Parallax dangled a Friday signing bonus to pull Kim. Counter?',
    items: ['Promise swag + offsite', 'Wait for annual review', '15% raise + staff track'],
    answer: 2,
    cue: 'Lock in concrete comp and career growth before Friday',
    hint: 'Swag and delays lose engineers. Put real compensation and a staff track in writing.',
    status: 'TEAM LOCKED IN',
  },
]

export class AcquiHireRumor extends FounderStation {
  private pitch = 0
  private rumorElapsed = 0

  protected get intro() {
    return 'Parallax leaked an acqui-hire rumor to the press right after our Series A. You have 50 seconds once we open the console to counter-pitch Dev, Toni, and Kim with real retention terms before the story drops.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'acquihirerumor', name: 'Acqui-Hire Rumor', area: 'Dolores Park', type: 'story',
      x: 1995, z: 120, yaw: -2.2, payout: 0, result: 'Core team retained',
      brief: 'Intercept Parallax’s poaching rumor and counter-pitch key engineers before the story drops.',
    }, 'kim', 'incident', '#ff9e7d', 'RETENTION WAR ROOM')
  }

  protected reset() { this.pitch = this.rumorElapsed = 0 }
  protected open() { this.updateScreen('RUMOR DROPS IN 50S') }

  protected get work(): Omit<Objective, 'title'> {
    const { goal, items, cue } = pitches[this.pitch]
    return {
      goal: this.hint || goal,
      seconds: Math.max(0, windowSeconds - this.rumorElapsed),
      progress: this.pitch / pitches.length,
      choices: { items, selected: this.selected },
      cue: { text: cue },
      prompt: 'Send counter-offer',
    }
  }

  protected interact(dt: number) {
    this.rumorElapsed += dt
    if (this.rumorElapsed >= windowSeconds) {
      this.updateScreen('RUMOR PUBLISHED')
      return this.fail('Parallax’s rumor broke before you locked in the team. Retry the counter-pitch.')
    }
    const { items, answer, hint, status } = pitches[this.pitch]
    if (!this.select(items.length)) return
    if (this.selected !== answer) return this.reject(hint)
    if (++this.pitch === pitches.length) return this.succeed(status,
      'All three turned down Parallax and sent their recruiter straight to voicemail. Get to Civic Center — the flagship keynote goes live in ten minutes.')
    this.selected = 0
    this.hint = ''
    this.crew.sound.play('click')
    this.updateScreen(status)
  }
}
