import type { Crew, Objective } from './assignment'
import type { Progress } from './career'
import { FounderStation } from './founder-station'
import { sprintDemand, sprintResult, type RenewalDeal } from './sprint'

const fixes = ['dispatch', 'shift'] as const
const cards = ['Dispatch receipts', 'Shift backup', 'Buyer dashboard']
const items = [...cards, 'Ship sprint']
const ship = cards.length

export class NotAFeature extends FounderStation {
  private demand = sprintDemand()
  private slots: number[] = []

  protected get intro() {
    return 'Two slots. Fix dispatch and shift coverage, or give one slot to the buyer for a hundred and twenty grand.'
  }

  override get result() {
    return this.venture.sprint ? sprintResult(this.venture.sprint) : this.job.result
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'notafeature', name: 'Not a Feature', area: 'Crissy Field', type: 'story',
      x: -1836, z: -5370, yaw: Math.PI / 4, payout: 0, result: 'Sprint shipped',
      brief: 'Plan a two-slot sprint with Mei. Take the buyer’s cash or clear both queues.',
    }, 'mei', 'equity', '#e6b0ff', 'SPRINT PLANNING')
  }

  protected reset(progress: Progress & { renewal?: RenewalDeal }) {
    this.demand = sprintDemand(progress.renewal)
    this.slots = []
  }

  protected open() { this.updateScreen('0 / 2 SLOTS FILLED') }

  private get full() { return this.slots.length === 2 }

  private get deferred() {
    return this.full ? fixes.find((_, i) => !this.slots.includes(i)) : undefined
  }

  protected get work(): Omit<Objective, 'title'> {
    const { crews, note } = this.demand
    const deferred = this.deferred
    const impact = !this.full ? 'Build two fixes or sell one slot.' : deferred
      ? crews[deferred] + ' crews waiting on ' + deferred + ' · +$120k'
      : 'No crews waiting · Buyer walks'
    return {
      goal: this.full ? 'Ship or remove a card to swap it.' : 'Fill two slots. Pick again to remove.',
      detail: impact, progress: this.slots.length / 2, feedback: this.hint,
      choices: {
        items, selected: this.selected,
        sprint: { note, slots: this.slots, crews: [crews.dispatch, crews.shift] },
      },
      prompt: this.selected === ship ? items[ship] : this.slots.includes(this.selected) ? 'Remove card' : 'Add card',
    }
  }

  protected interact() {
    const previous = this.selected
    const confirm = this.select(items.length)
    if (this.selected !== previous) this.hint = ''
    if (!confirm) return
    if (this.selected === ship) {
      if (!this.full) return this.reject('Fill both slots before shipping.')
      const deferred = this.deferred
      if (!deferred) {
        this.venture.sprint = { buyer: false }
        return this.succeed('BOTH FIXES LIVE  /  0 WAITING',
          'Both fixes shipped. The buyer walked. For once, nobody has to chase a delivery robot.')
      }
      const crews = this.demand.crews[deferred]
      this.venture.sprint = { buyer: true, deferred, crews }
      return this.succeed('+$120K  /  ' + crews + ' WAITING ON ' + deferred.toUpperCase(), deferred === 'dispatch'
        ? 'The check arrived. So did the same delivery. Twice.'
        : 'The buyer paid. The night shift still says, “Assigned to everyone.” That means nobody.')
    }

    const slot = this.slots.indexOf(this.selected)
    if (slot >= 0) this.slots.splice(slot, 1)
    else if (this.full) return this.reject('Remove a card to free a slot.')
    else this.slots.push(this.selected)

    this.hint = ''
    this.crew.sound.play('click')
    if (this.full) this.selected = ship
    this.updateScreen(this.slots.length + ' / 2 SLOTS FILLED')
  }
}
