export const companies = ['OOO Labs', 'SyncHole', 'Per My Last']
export const offers = [
  { cash: 1_500_000, equity: 10 },
  { cash: 4_000_000, equity: 20 },
]

export const dollars = (amount: number) => '$' + amount.toLocaleString('en-US')
export const funds = ['Dry Powder', 'Warm Intro Partners', 'Founder Mode', 'Exit Liquidity']
const checks = [500_000, 800_000, 1_000_000, 1_500_000]
export const maxBonus = 50_000

// Every founder gets the same ceiling. Only the terms and sides vary.
export function speedBonus(ms: number) {
  return Math.max(0, maxBonus - Math.max(0, Math.floor(ms) - 1000) * 10)
}

export function termSheet(round: number, extra: number) {
  const { cash, equity } = offers[round]
  return { cash: cash + extra * equity / 20, equity }
}

export const maxExtra = checks.reduce((sum, check) => sum + check + maxBonus, 0)

interface Quote {
  label: string
  cash: number
}

export interface Bid {
  index: number
  quotes: Quote[]
}

export interface Book {
  bid?: Bid
  extra: number
  bonus: number
}

export interface Result {
  id: string
  cash: number
  company: string
  rank: number
}

export type Step = 'demo' | 'traction' | 'model' | 'open' | number | 'sign'

// Lower bounds allow for network jitter around the scripted dialogue before each prompt.
export const pitchPrompts = new Map([
  ['demo', { delay: 6800, next: 'traction' }],
  ['traction', { delay: 8900, next: 'model' }],
  ['model', { delay: 9400, next: 'open' }],
  ['open', { delay: 5100, next: '0' }],
])

function quote(cash: number, fee: number): Quote {
  const gross = '$' + (cash + fee) / 1000 + 'k'
  const label = fee ? gross + ' − $' + fee / 1000 + 'k fee' : gross + ' cash'
  return { label, cash }
}

function bid(index: number, pick: (count: number) => number): Bid {
  const check = checks[index]
  const shortfall = 25_000 * (1 + pick(5))
  const fee = index < 2 ? 0 : (pick(8) + 1) * 25_000
  const quotes = [quote(check, fee)]
  if (index === 0) {
    quotes.push({ label: ['$2M GPU credits', '$3M in exposure', '$5M of vibes'][pick(3)], cash: 0 })
  } else {
    const otherFee = index === 2 ? 0 : fee + (pick(7) + 1) * 25_000
    quotes.push(quote(check - shortfall, otherFee))
  }
  if (pick(2)) quotes.reverse()
  return { index, quotes }
}

// The server supplies elapsed time and randomness. Practice games use the same rules locally.
export function openBook(pick: (count: number) => number): Book {
  return { extra: 0, bonus: 0, bid: bid(0, pick) }
}

export function takeBid(book: Book, choice: number, elapsed: number, pick: (count: number) => number): Book {
  const { index, quotes } = book.bid!
  const cash = quotes[choice].cash
  const bonus = cash === checks[index] ? speedBonus(elapsed) : 0
  return {
    extra: book.extra + cash + bonus,
    bonus: book.bonus + bonus,
    bid: index + 1 < checks.length ? bid(index + 1, pick) : undefined,
  }
}
