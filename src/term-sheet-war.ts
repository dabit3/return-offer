import type { Crew, Objective } from './assignment'
import { dealReceipt, type DealTerms } from './deal'
import { FounderStation } from './founder-station'

const extensions = ['Increase my cut', 'Pay the team today']
const endings = ['Stay independent', 'Sell to Apex']

export class TermSheetWar extends FounderStation {
  private terms?: DealTerms

  protected get intro() {
    return 'Redwood and Harbor went in together. Apex wants the whole company. One extension, Miles. A bigger cut for you, or cash for the team today.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'termsheetwar', name: 'Term Sheet War', area: 'Palace of Fine Arts', type: 'story',
      x: 256, z: -4804, yaw: -1.44, payout: 0, result: 'Final deal signed',
      brief: 'Spend one extension on a bigger cut or an early team payout. Sign a Series B or sell to Apex.',
    }, 'mei', 'equity', '#ffd97d', 'TERM SHEET WAR')
  }

  override get result() {
    return this.terms ? dealReceipt(this.alternate ? 'acquired' : 'independent', this.terms) : this.job.result
  }

  protected reset() { this.terms = undefined }
  protected open() { this.updateScreen('1 EXTENSION  /  2 OFFERS') }

  private get preview(): DealTerms {
    return this.selected === 0 ? 'founder' : 'team'
  }

  protected get work(): Omit<Objective, 'title'> {
    const locked = !!this.terms
    return {
      goal: locked ? 'Sign one deal on your locked terms.' : 'Spend one extension across both offers.',
      detail: locked ? 'The other offer will expire.' : 'Switch clauses to preview the payouts.',
      progress: locked ? 0.5 : 0,
      choices: {
        items: locked ? endings : extensions, selected: this.selected,
        deal: { terms: this.terms ?? this.preview, locked },
      },
      prompt: locked ? 'Sign final deal' : 'Spend extension',
    }
  }

  protected interact() {
    if (!this.select(this.terms ? endings.length : extensions.length)) return
    if (!this.terms) {
      this.terms = this.preview
      this.selected = 0
      this.crew.sound.play('click')
      this.updateScreen(this.terms === 'founder' ? 'TEAM  /  DAY 90' : 'TEAM  /  PAY AT CLOSE')
      return
    }
    this.alternate = this.selected === 1
    this.venture.terms = this.terms
    if (!this.alternate) return this.succeed('INDEPENDENT  /  SERIES B',
      'You kept the company independent on clean Series B terms with the whole crew intact. Meet Priya near the Golden Gate where this whole summer started.')
    this.succeed('STRATEGIC EXIT SIGNED', this.terms === 'founder'
      ? 'Apex signed. You got the premium. The team gets a calendar invite for ninety days from now. Priya’s by the Golden Gate.'
      : 'Full liquidity, every engineer vested, and your product shipping to millions. Meet Priya near the Golden Gate where this whole summer started.')
  }
}
