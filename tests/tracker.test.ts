import { afterEach, expect, it, vi } from 'vitest'
import { Career, type Job } from '../src/career'
import type { Place } from '../src/locations'
import { Pier14Founder } from '../src/pier-14'
import { campaignProgress, encounterProgress, hustleStatus } from '../src/tracker'

const position = { x: 0, z: 0, yaw: 0 }
const story = Array.from({ length: 25 }, (_, index): Job => ({
  ...position, id: index === 23 ? 'termsheetwar' : 'story-' + index, name: 'Mission ' + (index + 1),
  area: 'SoMa', type: 'story', payout: 0, result: '', brief: '',
}))
const gig: Job = { ...story[0], id: 'gig', type: 'gig' }
const career = () => new Career([...story.slice(0, 5), gig, ...story.slice(5)], [])

afterEach(() => vi.unstubAllGlobals())

it('groups only the 25 story missions in the existing acts and distinguishes active, next, done and locked', () => {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ completed: [story[0].id, story[2].id] }) })
  const acts = campaignProgress(career(), story[0])
  expect([...acts.keys()]).toEqual(['Act I', 'Act II', 'Act III', 'Act IV', 'Act V'])
  expect([...acts.values()].map(({ missions }) => [missions[0].number, missions.at(-1)?.number]))
    .toEqual([[1, 9], [10, 13], [14, 17], [18, 21], [22, 25]])
  expect(acts.get('Act I')?.missions.slice(0, 4)).toMatchObject([
    { current: true, next: false, completed: true, available: true },
    { current: false, next: true, completed: false, available: true },
    { current: false, next: false, completed: true, available: false },
    { current: false, next: false, completed: false, available: false },
  ])
})

it('keeps The Lead Investor completed but blocks replay until a legacy save finishes the inserted podcast', () => {
  const found: Job = { ...story[0], id: 'found' }
  const podcast: Job = { ...story[1], id: 'podcast' }
  const pitch: Job = { ...story[2], id: 'pitch', name: 'The Lead Investor' }
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ completed: [found.id, pitch.id] }),
    setItem: vi.fn(),
  })
  const career = new Career([found, podcast, pitch], [])
  const rows = () => campaignProgress(career).get('Act I')?.missions
  expect(rows()?.[1]).toMatchObject({ place: podcast, next: true, available: true })
  expect(rows()?.[2]).toMatchObject({ place: pitch, completed: true, available: false })

  career.complete(podcast, position, position.yaw)

  expect(rows()?.[2]).toMatchObject({ place: pitch, completed: true, available: true })
})

it.each(['independent', 'acquired'])('shows an %s outcome only after completing Act V', outcome => {
  const saved = { completed: story.slice(0, 24).map(job => job.id), outcome }
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved) })
  expect(campaignProgress(career()).get('Act V')?.outcome).toBeUndefined()
  saved.completed.push(story[24].id)
  expect(campaignProgress(career()).get('Act V')?.outcome).toBe(outcome === 'acquired' ? 'Acquired' : 'Independent')
})

it('counts only optional encounters using existing saved discoveries', () => {
  const a: Place = { ...story[0], id: 'founder-cafe', type: 'place' }
  const b: Place = { ...a, id: 'yacht' }
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ discovered: ['pier', a.id] }) })
  expect(encounterProgress([a, b], career().state.discovered)).toEqual({
    count: 1, entries: [{ place: a, found: true }, { place: b, found: false }],
  })
})

it('counts a discovery of Pier 14 as an optional encounter', () => {
  const { place } = new Pier14Founder()
  const gameCareer = new Career([], [place])
  expect(encounterProgress([place], gameCareer.state.discovered).count).toBe(0)
  expect(gameCareer.discover(place, place.yaw!)).toEqual(place)
  expect(encounterProgress([place], gameCareer.state.discovered)).toEqual({ count: 1, entries: [{ place, found: true }] })
})

it('reports recorded times and runs in progress without inventing a best time', () => {
  expect(hustleStatus({ place: gig, running: false })).toBe('No time recorded')
  expect(hustleStatus({ place: gig, running: true, best: 16.234 })).toBe('In progress · Best · 16.23 s')
  expect(hustleStatus({ place: gig, running: false, best: 16, bestLabel: 'Best scored' })).toBe('Best scored · 16.00 s')
  expect(hustleStatus({ place: gig, running: false, best: 21.75, rank: '#2/4' })).toBe('Best · 21.75 s · #2/4')
})
