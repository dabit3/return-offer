import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Career, type Job } from '../src/career'
import { campaignScore } from '../src/scoring'

const original = 'return-offer.progress.v1'
const legacy = JSON.stringify({
  completed: ['localhost', 'found', 'pitch', 'gig'], discovered: ['wharf'],
  runs: { localhost: { activeMs: 35000, errors: 2 } }, position: { x: 15, z: 30, yaw: 1 },
  company: 'SyncHole', round: 1, raised: 4_800_000, receipt: 'b'.repeat(32), assignment: 'firsthire',
})
const jobs = ['localhost', 'found', 'pitch', 'firsthire', 'gig'].map(id =>
  ({ id, type: id === 'gig' ? 'gig' : 'story', payout: 100 } as Job))
const load = () => new Career(jobs, [])
const fresh = { id: 'a'.repeat(32), phase: 'ready', completed: 0, sequence: 0, link: null, performance: campaignScore([]) }
const api = './api/campaigns'

class Element {
  className = ''
  textContent = ''
  children: Element[] = []
  isConnected = true
  closest = () => null
  onclick?: () => void | Promise<void>
  append(...items: Element[]) { this.children.push(...items) }
  appendChild(item: Element) { this.append(item) }
  addEventListener() {}
}

function controls(career = load(), inMission = false) {
  const profile = career.profile(vi.fn(), { inMission }) as unknown as Element
  const panel = profile.children.find(child => child.className === 'score-runs')!
  const [notice, action, ...runs] = panel.children
  return { panel, notice, action, runs }
}

beforeEach(() => {
  const store = new Map([[original, legacy]])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null, setItem: store.set.bind(store),
    removeItem: store.delete.bind(store), key: (index: number) => [...store.keys()][index],
    get length() { return store.size },
  })
  vi.stubGlobal('location', { reload: vi.fn() })
  vi.stubGlobal('document', { createElement: () => new Element() })
  vi.stubGlobal('fetch', vi.fn(async (path: string) => Response.json(path.startsWith(api) ? fresh : {})))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('starts at Mission 1 with only a fresh handle and keeps both checkpoints across switches and reloads', async () => {
  const old = load()
  await old.campaign.connect(old)
  expect(old.campaign.online).toBe(false)
  expect(fetch).not.toHaveBeenCalled()
  const { action } = controls(old)
  expect(action.textContent).toBe('Start verified run')
  await action.onclick!()
  expect(fetch).toHaveBeenCalledWith(api, expect.objectContaining({ method: 'POST', body: '{}' }))
  expect(location.reload).toHaveBeenCalledOnce()
  const run = load()
  expect(run.next).toBe(jobs[0])
  expect(run.state).toEqual({ campaign: fresh.id, completed: [], discovered: [] })
  await run.campaign.connect(run)
  expect(run.campaign.online).toBe(true)
  expect(fetch).toHaveBeenLastCalledWith(api + '/' + fresh.id, expect.anything())
  run.startAttempt(jobs[0]).activeMs = 42000
  run.complete(jobs[0], { x: 7, z: 2 }, 1)
  const reloaded = load()
  expect(reloaded.state).toEqual(run.state)
  const back = controls(reloaded, true).action
  expect(back.textContent).toBe('Return to original career')
  reloaded.startAttempt(jobs[1]).activeMs = 300
  back.onclick!()
  // The departing game can still save during pagehide, after selecting the other slot.
  reloaded.interrupt(jobs[1])
  const restored = load()
  expect(restored.state).toEqual(old.state)
  expect(restored.next?.id).toBe('firsthire')
  expect(restored.state.receipt).toBe('b'.repeat(32))
  expect(localStorage.getItem(original)).toBe(legacy)
  const [resume] = controls(restored).runs
  expect(resume.textContent).toContain('1/4 cleared')
  resume.onclick!()
  expect(load().state).toMatchObject({ campaign: fresh.id, completed: ['localhost'],
    attempt: { id: 'found', errors: 1, activeMs: 300 } })
  expect(localStorage.getItem(original)).toBe(legacy)
})

it.each(['disabled', 'no cookie', 'quota', 'closed menu'])('keeps the original selected on %s', async reason => {
  const { panel, notice, action } = controls()
  if (reason === 'disabled') vi.mocked(fetch).mockResolvedValueOnce(Response.json({ enabled: false }))
  if (reason === 'no cookie') vi.mocked(fetch).mockResolvedValueOnce(Response.json(fresh))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
  if (reason === 'quota') vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw Error('Full') })
  const starting = action.onclick!()
  if (reason === 'closed menu') panel.isConnected = false
  await starting
  expect(location.reload).not.toHaveBeenCalled()
  expect(localStorage.length).toBe(1)
  expect(localStorage.getItem(original)).toBe(legacy)
  expect(load().isScoreRun).toBe(false)
  if (reason !== 'closed menu') expect(notice.textContent).toMatch(/unavailable|storage/)
})

it('never overwrites an unreadable career, even if storage becomes available later', () => {
  vi.spyOn(localStorage, 'getItem').mockImplementationOnce(() => { throw Error('Blocked') })
  const session = load()
  session.complete(jobs[0], { x: 1, z: 2 }, 0)
  expect(session.stored).toBe(false)
  expect(localStorage.getItem(original)).toBe(legacy)
})

it('does not let switching interrupt a live mission in the original career', () => {
  const { action, notice } = controls(load(), true)
  expect(action).toBeUndefined()
  expect(notice.textContent).toContain('free roam')
})
