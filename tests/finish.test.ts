import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Career, type Job, type Progress } from '../src/career'
import { creditRows } from '../src/credits'
import { endingCopy, Finish } from '../src/finish'
import { missionPoints } from '../src/scoring'

const place = { x: 0, z: 0, yaw: 0, type: 'story', area: 'SoMa', payout: 0, result: '', brief: '' } as const
const jobs: Job[] = [
  { ...place, id: 'alignment', name: 'Alignment Problem', promotion: 'Head of AI', alternative: 'Head of AI safety' },
  { ...place, id: 'pitch', name: 'The Lead Investor', promotion: 'Seed-funded founder' },
  { ...place, id: 'seriesaroom', name: 'Series A Room', title: 'Series A founder', result: 'Series A term sheet signed' },
  { ...place, id: 'termsheetwar', name: 'Term Sheet War' },
  { ...place, id: 'returnoffer', name: 'Return Offer' },
]

function load(state: Partial<Progress>) {
  localStorage.setItem('return-offer.progress.v1', JSON.stringify({ discovered: [], ...state }))
  return new Career(jobs, [])
}

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: store.set.bind(store) })
})
afterEach(() => vi.unstubAllGlobals())

it('updates the title at the Series A and both exits, but not before', () => {
  const ids = jobs.map(job => job.id)
  expect(load({ completed: ids.slice(0, 2) }).rank).toBe('Seed-funded founder')
  expect(load({ completed: ids.slice(0, 3) }).rank).toBe('Series A founder')
  expect(load({ completed: ids.slice(0, 4), outcome: 'independent' }).rank).toBe('Series B founder')
  expect(load({ completed: ids, outcome: 'acquired' }).rank).toBe('Exited founder')
  // Endings from before the final deal was saved keep the last title earned.
  expect(load({ completed: ids }).rank).toBe('Series A founder')
})

it.each([
  ['independent', 'team', 'Still independent', 'Series B signed. You took $500,000. The team got $1,500,000 today.'],
  ['independent', 'founder', 'Still independent', 'Series B signed. You took $800,000. The team waits 90 days for $1,200,000.'],
  ['acquired', 'team', 'Acquired by Apex', 'Strategic exit. You took $2,000,000. The team got $8,000,000 today.'],
  ['acquired', 'founder', 'Acquired by Apex', 'Strategic exit. You took $3,000,000. The team waits 90 days for $7,000,000.'],
  ['acquired', undefined, 'Acquired by Apex', 'Strategic exit.'],
  [undefined, undefined, 'Return offer delivered', 'Asha starts with equity.'],
] as const)('names the %s / %s ending', (outcome, terms, title, detail) => {
  expect(endingCopy({ outcome, terms })).toEqual({ title, detail })
})

it('credits this run and the choices made in it', () => {
  const completed = jobs.map(job => job.id)
  const runs = {
    alignment: { activeMs: 30_000, errors: 0 }, pitch: { activeMs: 90_000, errors: 3 },
    seriesaroom: { activeMs: 20_000, errors: 1 }, termsheetwar: { activeMs: 40_000, errors: 0 },
    returnoffer: { activeMs: 25_000, errors: 0 },
  }
  const { summary } = load({ completed, runs, outcome: 'independent', terms: 'team', alternative: 'alignment' })
  expect(summary).toMatchObject({ scored: 5, missions: 5, errors: 4, time: '3m 25.000s', clean: 3 })
  const [[, run], [, cast]] = creditRows(summary)
  expect(run).toEqual([['Fastest clear', 'Series A Room  ·  20.000s'], ['Clean clears', '3 of 5'],
    ['Hardest lesson', 'The Lead Investor  ·  3 errors']])
  expect(cast).toContainEqual(['Miles Chen', 'Engineering intern to Series B founder'])
  expect(cast).toContainEqual(['Blake', 'Last known good CEO'])
})

it('does not invent records for a save from before scoring, or a lesson for a clean run', () => {
  const completed = jobs.map(job => job.id)
  const old = load({ completed, outcome: 'acquired' }).summary
  expect(creditRows(old)[0][1]).toEqual([['Clean clears', '0 of 0']])
  const { toughest } = load({ completed, runs: { pitch: { activeMs: 1000, errors: 0 } } }).summary
  expect(toughest).toBeUndefined()
})

it.each([true, false])('offers a new verified run only if the finish was saved (stored: %s)', async stored => {
  const career = load({ completed: jobs.map(job => job.id), campaign: 'd'.repeat(32) })
  const buttons: { textContent: string }[] = []
  const screen = { querySelector: () => screen, addEventListener() {}, setAttribute() {}, replaceChildren() {}, append() {} }
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('document', {
    querySelector: () => screen,
    createElement(tag: string) {
      const node = { textContent: '', dataset: {}, append() {}, setAttribute() {}, querySelector: () => null }
      if (tag === 'button') buttons.push(node)
      return node
    },
  })
  new Finish(vi.fn(), vi.fn()).open(career, true)
  career.stored = stored
  await career.campaign.uploaded
  expect(buttons.map(button => button.textContent)).toEqual(stored ? ['Start a verified run'] : [])
})

it('includes side jobs in the Career page total', () => {
  const nodes: { textContent: string }[] = []
  vi.stubGlobal('document', { createElement() {
    const node = { textContent: '', append: vi.fn(), appendChild: vi.fn(), addEventListener: vi.fn(), setAttribute: vi.fn() }
    nodes.push(node)
    return node
  } })
  const run = { activeMs: 30_000, errors: 0 }
  const career = load({ completed: ['alignment'], runs: { alignment: run }, side: { runs: { coffeerun: run }, attempts: {} } })
  career.profile(vi.fn())
  const text = nodes.map(node => node.textContent)
  expect(text.some(line => line.startsWith((2 * missionPoints(run)).toLocaleString('en-US') + ' pts   /'))).toBe(true)
  expect(text.some(line => line.includes('1/15 side jobs') && line.includes('1m 0.000s'))).toBe(true)
})

it('offers the credits from Career only once every mission is done', () => {
  const buttons = (completed: string[]) => {
    const nodes: { tag: string, textContent: string }[] = []
    vi.stubGlobal('document', { createElement(tag: string) {
      const node = { tag, textContent: '', append: vi.fn(), appendChild: vi.fn(), addEventListener: vi.fn(), setAttribute: vi.fn() }
      nodes.push(node)
      return node
    } })
    load({ completed }).profile(vi.fn())
    return nodes.filter(node => node.tag === 'button').map(node => node.textContent)
  }
  const ids = jobs.map(job => job.id)
  expect(buttons(ids.slice(0, -1))).not.toContain('Roll credits')
  expect(buttons(ids)).toContain('Roll credits')
})
