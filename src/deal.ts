import { dollars } from './fundraising'

export type DealTerms = 'founder' | 'team'
export type DealOutcome = 'independent' | 'acquired'

const pools = {
  independent: { total: 2_000_000, base: 500_000, premium: 300_000 },
  acquired: { total: 10_000_000, base: 2_000_000, premium: 1_000_000 },
}

export const dealTotal = (outcome: DealOutcome) => pools[outcome].total

export function dealSplit(outcome: DealOutcome, terms: DealTerms) {
  const { total, base, premium } = pools[outcome]
  const founder = terms === 'founder' ? base + premium : base
  return { founder, team: total - founder, teamDays: terms === 'founder' ? 90 : 0 }
}

export function dealReceipt(outcome: DealOutcome, terms: DealTerms) {
  const { founder, team, teamDays } = dealSplit(outcome, terms)
  const path = outcome === 'acquired' ? 'Apex acquisition' : 'Independent Series B'
  const timing = teamDays ? 'in ' + teamDays + ' days' : 'today'
  return path + '  ·  You ' + dollars(founder) + '  ·  Team ' + dollars(team) + ' ' + timing
}
