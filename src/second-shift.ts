import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const windowSeconds = 45
const alerts = [
  { signal: 'Receipts stopped for every crew. Page the incident lead now.', route: 2 },
  { signal: 'One job unclaimed. Escalate to the crew lead after 5 min.', route: 0 },
  { signal: 'Audit export failed. Page the compliance lead now.', route: 1 },
]
const routes = [
  { owner: 'Kim · Support', escalation: 'Crew lead after 5 min' },
  { owner: 'Toni · Security', escalation: 'Compliance lead now' },
  { owner: 'Dev · Infra', escalation: 'Incident lead now' },
]

export class SecondShift extends FounderStation {
  private alert = 0
  private handoffElapsed = 0
  protected get intro() {
    return 'You’ll have 45 seconds to route the alerts after this briefing. Kim owns stuck jobs, Toni owns audit failures, and Dev owns outages. Check the escalation routes before I hand over the pager.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'secondshift', name: 'The Second Shift', area: 'Torpedo Wharf', type: 'story',
      x: -1801.76, z: -5417.05, yaw: 0.481, payout: 0, result: 'On-call handoff accepted',
      brief: 'Route alerts with Priya before the outgoing on-call shift signs off.',
    }, 'priya', 'incident', '#ffae7e', 'ON-CALL HANDOFF')
  }

  protected reset() { this.alert = this.handoffElapsed = 0 }
  protected open() { this.updateScreen('3 ALERTS  /  UNASSIGNED') }

  protected get work(): Omit<Objective, 'title'> {
    return {
      goal: this.hint || alerts[this.alert].signal,
      seconds: Math.max(0, windowSeconds - this.handoffElapsed), progress: this.alert / alerts.length,
      choices: { items: routes.map(({ owner }) => owner), selected: this.selected },
      cue: { text: 'Escalate to: ' + routes[this.selected].escalation },
      prompt: 'Assign alert',
    }
  }

  protected interact(dt: number) {
    this.handoffElapsed += dt
    if (this.handoffElapsed >= windowSeconds) {
      this.updateScreen('HANDOFF EXPIRED')
      return this.fail('The outgoing shift signed off with alerts unassigned. Retry the handoff.')
    }
    if (!this.select(routes.length)) return
    if (this.selected !== alerts[this.alert].route) return this.reject('Wrong owner or escalation. ' + alerts[this.alert].signal)
    if (++this.alert === alerts.length) return this.succeed('PAGER TRANSFERRED',
      'Every alert has an owner and a backup. The enterprise buyer wants to see that same chain of custody on a real record.')
    this.selected = 0
    this.hint = ''
    this.crew.sound.play('click')
    this.updateScreen(this.alert + ' / ' + alerts.length + ' ALERTS ASSIGNED')
  }
}
