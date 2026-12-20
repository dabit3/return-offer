import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'
import { bearing, offset } from './math'
import { parkPoint, parkYaw } from './south-park'

const scopes = [
  { name: 'Custom portal', slots: 3 },
  { name: 'Owner + receipt', slots: 2 },
  { name: 'Email digest', slots: 1 },
]
const rollouts = [
  { name: 'All sites · $500', slots: 2 },
  { name: 'Free trial', slots: 0 },
  { name: 'One crew · $500', slots: 1 },
]

export class PaidPilot extends FounderStation {
  private operator = this.character('carmen')
  private slots = 3
  private scoped = false
  protected get intro() { return 'The Ferry Plaza logs tell us where to look. Carmen’s crew is changing shifts now. Watch before you promise them anything.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'paidpilot', name: 'Paid Pilot', area: 'South Park', type: 'story',
      ...parkPoint(48, 0), yaw: parkYaw, payout: 0, result: '$500 paid pilot scoped',
      brief: 'Watch a live shift handoff with Kim, then scope a paid pilot.',
    }, 'kim', 'launch', '#8ee6b9', 'PILOT SCOPE')
    this.set.add(this.operator.root)
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (this.set.visible && this.operator.root.visible) {
      this.operator.animate(dt, this.crew.sound, this.contact)
    }
  }

  protected reset() {
    this.slots = 3
    this.scoped = false
    this.operator.root.visible = false
  }

  protected open() {
    const p = offset(this.job, parkYaw, 0.7, -2.55)
    this.operator.place(this.crew.city, p, bearing(p, this.job))
    this.operator.pose('talk')
    this.operator.root.visible = true
    this.block(p, 0.36)
    this.updateScreen('LIVE SHIFT HANDOFF')
    this.crew.sound.say(
      { speaker: 'Carmen', text: 'I sent the shift list. Kim, can you see who owns the first job?', audio: '', duration: 2.7 },
      { speaker: 'Kim', text: 'I have the list, but no owner. Did you get a receipt?', audio: '', duration: 2.5 },
      { speaker: 'Carmen', text: 'No. Just fix that for one crew and we’ll pay $500 to try it.', audio: '', duration: 2.7 },
    )
  }

  protected get work(): Omit<Objective, 'title'> {
    const options = this.scoped ? rollouts : scopes
    return {
      goal: this.slots + ' slot' + (this.slots === 1 ? '' : 's') + ' left · ' +
        (this.hint || (this.scoped ? 'Keep it paid and limit the rollout.' : 'Make ownership and receipt visible.')),
      choices: { items: options.map(({ name, slots }) => name + ' (' + slots + ')'), selected: this.selected },
      prompt: this.scoped ? 'Send pilot offer' : 'Choose scope',
    }
  }

  protected interact() {
    const options = this.scoped ? rollouts : scopes
    if (!this.select(options.length)) return
    const { slots } = options[this.selected]
    if (slots > this.slots || (!this.scoped && slots === this.slots)) {
      return this.reject('That would leave too few slots for setup.')
    }
    if (!this.scoped && this.selected !== 1) return this.reject('The crew needs a named owner and proof of delivery.')
    if (this.scoped && this.selected !== 2) return this.reject('Carmen offered to pay. Don’t turn it into a free trial.')
    this.slots -= slots
    if (this.scoped) {
      return this.succeed('$500  /  ONE CREW', 'They signed. Next month is not included. We’ll have to earn it on the support line.')
    }
    this.scoped = true
    this.selected = 0
    this.hint = ''
    this.updateScreen('OWNER + RECEIPT  /  1 SLOT LEFT')
    this.crew.sound.play('click')
  }
}
