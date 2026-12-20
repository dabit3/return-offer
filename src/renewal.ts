import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const calls = [
  { request: 'The outgoing shift never got a receipt. We’re about to send the same job twice.', route: 1, outcome: 'Duplicate stopped' },
  { request: 'I got a receipt, but it has nobody on it. The next shift starts in five minutes.', route: 2, outcome: 'Owner assigned' },
  { request: 'The handoff worked. I just need a copy of last month’s pilot invoice.', route: 0, outcome: 'Invoice sent' },
]
const routes = ['Send billing copy', 'Verify delivery', 'Confirm next owner']
const terms = ['30-day bridge', 'Annual lock-in', 'Quarterly renewal']

export class Renewal extends FounderStation {
  private call = 0
  private resolved = 0
  protected get intro() { return 'The pilot ends today. Take the next three calls, then offer terms the crew can justify from the support log.' }
  override get result() { return this.resolved >= 2 ? 'Quarterly renewal agreed' : '30-day bridge agreed' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'renewal', name: 'The Renewal', area: 'McCovey Cove', type: 'story',
      x: 5403, z: -1979, yaw: 1.6, payout: 0, result: 'Pilot renewal negotiated',
      brief: 'Triage the pilot’s support calls with Toni and negotiate a renewal.',
    }, 'toni', 'incident', '#92d7ff', 'SUPPORT LINE')
  }

  protected reset() { this.call = this.resolved = 0 }
  protected open() { this.connect() }

  private connect() {
    this.updateScreen('CALL  ' + (this.call + 1) + '  /  ' + calls.length)
    this.crew.sound.say({
      speaker: 'Pilot support line', text: calls[this.call].request, audio: '', duration: 3,
    })
  }

  protected get work(): Omit<Objective, 'title'> {
    if (this.call === calls.length) return {
      goal: this.hint || this.resolved + '/3 resolved live · At least 2 earns a quarter; otherwise offer 30 days.',
      choices: { items: terms, selected: this.selected }, prompt: 'Offer renewal',
    }
    return {
      goal: calls[this.call].request, progress: this.call / calls.length,
      choices: { items: routes, selected: this.selected }, prompt: 'Route call',
    }
  }

  protected interact() {
    if (this.call === calls.length) {
      if (!this.select(terms.length)) return
      const quarter = this.resolved >= 2
      if (this.selected !== (quarter ? 2 : 0)) return this.reject(quarter
        ? 'They earned a quarter, not an annual commitment.'
        : 'Unresolved calls need follow-up. Offer 30 days to prove we can do it.')
      return this.succeed(quarter ? 'RENEWED  /  ONE QUARTER' : '30-DAY BRIDGE AGREED',
        'They signed. Now a much bigger check is on the table, if we build exactly what one buyer wants.')
    }
    if (!this.select(routes.length)) return
    const { route, outcome } = calls[this.call++]
    const resolved = this.selected === route
    if (resolved) this.resolved++
    this.selected = 0
    this.crew.sound.play(resolved ? 'ding' : 'decline')
    this.talk(resolved ? outcome + '. Mark it resolved.' : 'Wrong queue. Log a follow-up instead of calling it resolved.')
    if (this.call < calls.length) this.connect()
    else this.updateScreen(this.resolved + ' / ' + calls.length + ' RESOLVED LIVE')
  }
}
