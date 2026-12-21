import type { Crew, Objective } from './assignment'
import { ClosingWires } from './closing-wires'
import { dealReceipt, type DealTerms } from './deal'
import { FounderStation } from './founder-station'

const extensions = ['Increase my cut', 'Pay the team today']
const endings = ['Stay independent', 'Sell to Apex']

export class TermSheetWar extends FounderStation {
  private terms?: DealTerms
  private wires?: ClosingWires

  protected get intro() {
    return 'Redwood and Harbor went in together. Apex wants the whole company. One extension, Miles. A bigger cut for you, or cash for the team today.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'termsheetwar', name: 'Term Sheet War', area: 'Palace of Fine Arts', type: 'story',
      x: 256, z: -4804, yaw: -1.44, payout: 0, result: 'Final deal signed',
      brief: 'Compare offers at the workstation.',
    }, 'mei', 'equity', '#ffd97d', 'TERM SHEET WAR')
  }

  override get result() {
    return this.venture.terms ? dealReceipt(this.alternate ? 'acquired' : 'independent', this.venture.terms) : this.job.result
  }

  protected reset() {
    this.terms = undefined
    this.wires = undefined
  }

  protected open() { this.updateScreen('1 EXTENSION  /  2 OFFERS') }

  private get preview(): DealTerms {
    return this.selected === 0 ? 'founder' : 'team'
  }

  protected override get working() {
    return !this.wires || !!this.wires.active
  }

  protected get work(): Omit<Objective, 'title'> {
    if (this.wires) {
      const { active, routes } = this.wires
      return {
        goal: active ? 'Route both wires without crossing.' : 'Both wires connected.',
        detail: active ? 'Avoid red blocks. Undo to reroute.' : 'Releasing the agreed split.',
        feedback: this.hint,
        progress: !active ? 1 : active === routes[0] ? .5 : .75,
        wires: this.wires,
      }
    }
    const locked = !!this.terms
    return {
      goal: locked ? 'Sign one deal, then wire the split.' : 'Spend one extension across both offers.',
      detail: locked ? (this.selected ? 'One bank. Transfer the keys.' : 'Two banks. Keep control.')
        : this.preview === 'founder' ? 'Your wire first. Team via escrow.' : 'Team wire first. No escrow.',
      progress: locked ? .25 : 0,
      choices: {
        items: locked ? endings : extensions, selected: this.selected,
        deal: { terms: this.terms ?? this.preview, locked },
      },
      prompt: locked ? 'Sign final deal' : 'Spend extension',
    }
  }

  protected interact(dt: number) {
    if (this.wires) {
      const { controls, sound } = this.crew
      const active = this.wires.active
      if (!active) {
        if (this.clock >= 1.25) this.settle()
        return
      }
      const repeating = this.wires.repeating
      const feedback = this.wires.trace(dt, controls)
      if (feedback === undefined) return
      if (feedback) return this.rejectMove(feedback, repeating)
      this.hint = ''
      if (active !== this.wires.active) {
        this.clock = 0
        controls.swipe = undefined
        sound.play('ding')
      } else sound.play('turn', .45)
      return
    }
    if (!this.select(this.terms ? endings.length : extensions.length)) return
    if (!this.terms) {
      this.terms = this.preview
      this.selected = 0
      this.crew.sound.play('click')
      this.updateScreen(this.terms === 'founder' ? 'TEAM  /  DAY 90' : 'TEAM  /  PAY AT CLOSE')
      return
    }
    this.wires = new ClosingWires(this.selected ? 'acquired' : 'independent', this.terms)
    this.crew.sound.play('click')
    this.updateScreen('ROUTE BOTH WIRES')
  }

  private settle() {
    this.alternate = this.wires!.outcome === 'acquired'
    this.venture.terms = this.terms
    if (!this.alternate) return this.succeed('INDEPENDENT  /  SERIES B',
      'You kept the company independent on clean Series B terms with the whole crew intact. Meet Priya near the Golden Gate where this whole summer started.')
    this.succeed('STRATEGIC EXIT SIGNED', this.terms === 'founder'
      ? 'Apex signed. You got the premium. The team gets a calendar invite for ninety days from now. Priya’s by the Golden Gate.'
      : 'Full liquidity, every engineer vested, and your product shipping to millions. Meet Priya near the Golden Gate where this whole summer started.')
  }
}
