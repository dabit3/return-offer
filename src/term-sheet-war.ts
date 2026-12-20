import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const rounds = [
  {
    goal: 'Redwood Ventures wants 2x participating liquidation pref. Counter?',
    items: ['1x non-participating', 'Accept 2x pref', 'Give hiring veto'],
    answer: 0,
    hint: 'Never take 2x participating preference when you have competing offers.',
    status: 'REDWOOD  /  CLEAN TERMS',
  },
  {
    goal: 'Harbor Capital wants a 90-day no-shop lockup before wiring. Counter?',
    items: ['Sign 90-day lockup', 'Cap no-shop at 14 days', 'Skip diligence room'],
    answer: 1,
    hint: 'A 90-day lockup kills your leverage. Cap the no-shop window at 14 days.',
    status: 'HARBOR  /  14-DAY CAP',
  },
  {
    goal: 'Apex Cloud wants full IP transfer before employee retention vests. Counter?',
    items: ['Transfer IP upfront', 'Cut retention pool', 'Tie close to team grants'],
    answer: 2,
    hint: 'Protect the engineers who built the product — tie closing to team retention grants.',
    status: 'APEX  /  TEAM PROTECTED',
  },
]

const finaleChoices = ['Stay independent (Series B)', 'Take strategic exit (Apex)']

export class TermSheetWar extends FounderStation {
  private round = 0

  protected get intro() {
    return 'Two rival VCs and a Big Tech acquirer all want to close tonight. Clear the diligence traps on all three offers, then make the call: stay independent or take the strategic exit.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'termsheetwar', name: 'Term Sheet War', area: 'Palace of Fine Arts', type: 'story',
      x: 256, z: -4804, yaw: -1.44, payout: 0, result: 'Final deal signed',
      brief: 'Navigate a three-way diligence gauntlet and choose between independence or a strategic exit.',
    }, 'mei', 'equity', '#ffd97d', 'TERM SHEET WAR')
  }

  override get result() {
    return this.alternate ? 'Strategic exit accepted' : 'Independent path chosen'
  }

  protected reset() { this.round = 0 }
  protected open() { this.updateScreen('3 OFFERS  /  DILIGENCE') }

  protected get work(): Omit<Objective, 'title'> {
    if (this.round === rounds.length) return {
      goal: this.hint || 'All three offers are clean. Stay independent or take the strategic exit?',
      progress: this.round / (rounds.length + 1),
      choices: { items: finaleChoices, selected: this.selected },
      cue: {
        text: this.selected === 0
          ? 'Lead a clean Series B and keep control of the roadmap'
          : 'Full strategic acquisition with every engineer vested',
      },
      prompt: 'Sign final deal',
    }
    const { goal, items } = rounds[this.round]
    return {
      goal: this.hint || goal,
      progress: this.round / (rounds.length + 1),
      choices: { items, selected: this.selected },
      prompt: 'Counter terms',
    }
  }

  protected interact() {
    if (this.round === rounds.length) {
      if (!this.select(finaleChoices.length)) return
      this.alternate = this.selected === 1
      return this.succeed(
        this.alternate ? 'STRATEGIC EXIT SIGNED' : 'INDEPENDENT  /  SERIES B',
        this.alternate
          ? 'Full liquidity, every engineer vested, and your product shipping to millions. Meet Priya near the Golden Gate where this whole summer started.'
          : 'You kept the company independent on clean Series B terms with the whole crew intact. Meet Priya near the Golden Gate where this whole summer started.',
      )
    }
    const { items, answer, hint, status } = rounds[this.round]
    if (!this.select(items.length)) return
    if (this.selected !== answer) return this.reject(hint)
    this.round++
    this.selected = 0
    this.hint = ''
    this.crew.sound.play('click')
    this.updateScreen(this.round === rounds.length ? 'FINAL CALL  /  CHOOSE PATH' : status)
  }
}
