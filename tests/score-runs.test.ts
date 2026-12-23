import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Career, type Job } from '../src/career'
import { campaignScore } from '../src/scoring'
import { activeRun, currentVersion, historyVersion, recordKeys, runPrefix, walletKey } from '../src/player-history'
import type { Sound } from '../src/sound'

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
  disabled = false
  autofocus = false
  isConnected = true
  closest = () => null
  setAttribute() {}
  showModal = vi.fn()
  close = vi.fn()
  focus = vi.fn()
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

function restartControls(career = load(), inMission = false) {
  const profile = career.profile(vi.fn(), { inMission }) as unknown as Element
  const panel = profile.children.find(child => child.className.includes('restart-game'))!
  const [notice, restart, erase] = panel.children
  function open() {
    erase.onclick!()
    const dialog = panel.children.at(-1)!
    const [, scope, status, actions] = dialog.children
    const [cancel, confirm] = actions.children
    return { dialog, scope, status, cancel, confirm }
  }
  return { notice, restart, open }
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

it('restarts in a separate save without verification and can return to either career', async () => {
  const old = load()
  const { restart, notice } = restartControls(old, true)
  expect(notice.textContent).toContain('interrupts')
  expect(restart.textContent).toBe('Restart game')
  localStorage.setItem(recordKeys.slalom, '[14]')
  restart.onclick!()
  expect(location.reload).toHaveBeenCalledOnce()
  expect(fetch).not.toHaveBeenCalledWith('./api/history/erase', expect.anything())
  expect(localStorage.getItem(original)).toBe(legacy)
  expect(localStorage.getItem(recordKeys.slalom)).toBe('[14]')
  const run = load()
  expect(run.state).toEqual({ completed: [], discovered: [] })
  expect(run.next).toBe(jobs[0])
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ enabled: false }))
  await run.campaign.connect(run)
  expect(run.campaign.online).toBe(false)
  run.startAttempt(jobs[0]).activeMs = 12000
  run.complete(jobs[0], { x: 1, z: 2 }, 0)
  expect(load().state).toEqual(run.state)
  controls().action.onclick!()
  expect(load().state).toEqual(old.state)
  controls().runs[0].onclick!()
  expect(load().state).toEqual(run.state)
})

it('keeps an active verified run and its recovery data when restarting again', async () => {
  vi.spyOn(Date, 'now').mockReturnValueOnce(100).mockReturnValue(200)
  await controls().action.onclick!()
  const run = load()
  const key = runPrefix + localStorage.getItem(activeRun)
  const saved = localStorage.getItem(key)
  localStorage.setItem(key + '.clear', 'recovery')
  restartControls(run).restart.onclick!()
  expect(localStorage.getItem(key)).toBe(saved)
  expect(localStorage.getItem(key + '.clear')).toBe('recovery')
  expect(load().state).toEqual({ completed: [], discovered: [] })
  controls().action.onclick!()
  expect(controls().runs).toHaveLength(2)
  controls().runs[0].onclick!()
  expect(load().state.campaign).toBe(fresh.id)
})

it('rolls back the new slot if storage fills while selecting it', () => {
  const write = localStorage.setItem
  vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (key === activeRun) throw Error('Full')
    write(key, value)
  })
  const { restart, notice } = restartControls()
  restart.onclick!()
  expect(notice.textContent).toContain('storage')
  expect(location.reload).not.toHaveBeenCalled()
  expect(localStorage.length).toBe(1)
  expect(localStorage.getItem(original)).toBe(legacy)
})

it('does not erase on opening or cancelling the warning, even mid-mission', () => {
  const { dialog, scope, cancel } = restartControls(load(), true).open()
  expect(dialog.showModal).toHaveBeenCalledOnce()
  expect(cancel.autofocus).toBe(true)
  expect(scope.textContent).toMatch(/browser profile.*receipts.*signed score links stay valid/)
  cancel.onclick!()
  expect(dialog.close).toHaveBeenCalledOnce()
  expect(fetch).not.toHaveBeenCalledWith('./api/history/erase', expect.anything())
  expect(localStorage.getItem(original)).toBe(legacy)
  expect(location.reload).not.toHaveBeenCalled()
})

it('erases only gameplay records and prevents old tabs, pagehide and recovery writes from restoring them', async () => {
  const old = load()
  await controls(old).action.onclick!()
  const run = load()
  const key = runPrefix + localStorage.getItem(activeRun)
  const other = [original + '.clear', key + '.clear', runPrefix + '5', runPrefix + '14.clear', walletKey, ...Object.values(recordKeys)]
  const keep = ['return-offer-weather', 'another-game', original + '.other', runPrefix + '5.notes']
  for (const name of [...other, ...keep]) localStorage.setItem(name, 'value')
  run.startAttempt(jobs[0]).activeMs = 12000
  await run.campaign.connect(run)
  await confirm(run, 12000)
  const { confirm: erase } = restartControls(run, true).open()
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ erased: true }))
  await erase.onclick!()
  expect(fetch).toHaveBeenLastCalledWith('./api/history/erase', expect.objectContaining({
    method: 'POST', mode: 'same-origin', body: '{"confirm":"erase"}',
  }))
  expect(location.reload).toHaveBeenCalledTimes(2)
  expect(run.erased && old.erased).toBe(true)
  run.interrupt(jobs[0])
  run.complete(jobs[0], { x: 12, z: 0 }, 1)
  old.recordFailure(jobs[3])
  old.checkpoint({ x: 2, z: 3 }, 0)
  for (const name of [original, key, activeRun, ...other]) expect(localStorage.getItem(name)).toBeNull()
  for (const name of keep) expect(localStorage.getItem(name)).toBe('value')
  const next = load()
  expect(next.state).toEqual({ completed: [], discovered: [] })
  expect(next.isScoreRun).toBe(false)
  next.checkpoint({ x: 1, z: 3 }, 4)
  old.complete(jobs[4], { x: 0, z: 3 }, 0)
  expect(load().state).toEqual(next.state)
})

it('prevents a previously empty tab from re-saving an interrupted opening after erasure', async () => {
  localStorage.removeItem(original)
  const empty = load()
  empty.startAttempt(jobs[0]).activeMs = 400
  const { confirm } = restartControls().open()
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ erased: true }))
  await confirm.onclick!()
  empty.interrupt(jobs[0])
  expect(localStorage.getItem(original)).toBeNull()
})

it('does not delete server records when browser storage cannot hold the reset marker', async () => {
  const old = load()
  const { confirm, status } = restartControls().open()
  const write = localStorage.setItem
  vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (key === historyVersion) throw new DOMException('Full', 'QuotaExceededError')
    write(key, value)
  })
  await confirm.onclick!()
  expect(fetch).not.toHaveBeenCalledWith('./api/history/erase', expect.anything())
  expect(status.textContent).toContain('storage')
  expect(localStorage.getItem(original)).toBe(legacy)
  expect(old.erased).toBe(false)
  expect(location.reload).not.toHaveBeenCalled()
})

it.each(['server', 'bad reply', 'offline'])('keeps local saves when deletion fails: %s', async reason => {
  const before = currentVersion()
  const old = load()
  const { confirm, cancel, status } = restartControls().open()
  if (reason === 'offline') vi.mocked(fetch).mockRejectedValueOnce(new Error('Offline'))
  else vi.mocked(fetch).mockResolvedValueOnce(Response.json({}, { status: reason === 'server' ? 500 : 200 }))
  const pending = confirm.onclick!()
  expect(cancel.disabled && confirm.disabled).toBe(true)
  await pending
  expect(status.textContent).toContain('try again')
  expect(cancel.disabled || confirm.disabled).toBe(false)
  expect(location.reload).not.toHaveBeenCalled()
  expect(currentVersion()).toBe(before)
  expect(old.erased).toBe(false)
  expect(localStorage.getItem(original)).toBe(legacy)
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

it('does not suggest a reload in Career after a disconnected score run failed to save', async () => {
  await controls().action.onclick!()
  const run = load()
  run.campaign.notice = { kind: 'restart', completed: 0, forgiven: false }
  run.campaign.message = 'Reload to keep your verified run going. Your progress is saved here.'
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw Error('Full') })
  run.complete(jobs[0], { x: 1, z: 2 }, 0)
  const { notice } = controls(run)
  expect(notice.textContent).toContain('Keep this tab open')
  expect(notice.textContent).not.toMatch(/reload|is saved/i)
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

it('preserves a newer original checkpoint and receipt when a stale tab saves after a switch', async () => {
  const older = load()
  const newer = load()
  const receipt = 'c'.repeat(32)
  newer.complete(jobs[2], { x: 40, z: 42 }, 1, false, { round: 1, receipt })
  const latest = localStorage.getItem(original)
  await controls(newer).action.onclick!()
  older.checkpoint({ x: 2, z: 3 }, 0)
  older.complete(jobs[3], { x: 1, z: 3 }, 0)
  controls().action.onclick!()
  expect(localStorage.getItem(original)).toBe(latest)
  expect(load().state.receipt).toBe(receipt)
  expect(older.stored).toBe(false)
})

it('does not rewind the run after another tab returns to Career and resumes it', async () => {
  await controls().action.onclick!()
  const older = load()
  const tab = load()
  controls(tab).action.onclick!()
  controls().runs[0].onclick!()
  const resumed = load()
  resumed.startAttempt(jobs[0]).activeMs = 14000
  resumed.complete(jobs[0], { x: 50, z: 54 }, 1)
  const latest = load().state
  older.checkpoint({ x: 0, z: 0 }, 0)
  older.startAttempt(jobs[0]).activeMs = 30000
  older.interrupt(jobs[0])
  expect(load().state).toEqual(latest)
  expect(older.stored).toBe(false)
  expect(localStorage.getItem(original)).toBe(legacy)
})

it('does not let a stale unload replace a newer attempt in the same run', async () => {
  await controls().action.onclick!()
  const older = load()
  const newer = load()
  newer.startAttempt(jobs[0]).activeMs = 5700
  newer.interrupt(jobs[0])
  older.startAttempt(jobs[0]).activeMs = 8000
  older.interrupt(jobs[0])
  expect(load().state.attempt).toEqual({ id: jobs[0].id, activeMs: 5700, errors: 1 })
})

it('merges only a stale skip unlock and lets the newer tab keep saving', () => {
  const stale = load()
  const active = load()
  active.checkpoint({ x: 4, z: 8 }, 1)
  stale.startAttempt(jobs[3]).activeMs = 9000
  stale.recordFailure(jobs[3])
  expect(load().state.attempt).toBeUndefined()
  active.checkpoint({ x: 5, z: 9 }, 2)
  expect(active.stored).toBe(true)
  expect(load().state).toMatchObject({ failed: ['firsthire'], position: { x: 5, z: 9, yaw: 2 } })
  stale.checkpoint({ x: 6, z: 10 }, 3)
  expect(controls(stale).notice.textContent).toContain('Reload')
  expect(load().state.position?.yaw).toBe(2)
})

it('keeps a verified clear and discoveries when another tab checkpoints free roam', async () => {
  await controls().action.onclick!()
  const playing = load()
  await playing.campaign.connect(playing)
  playing.startAttempt(jobs[0]).activeMs = 13000
  const roaming = load()
  roaming.state.discovered.push('pier')
  roaming.checkpoint({ x: 12, z: 2 }, 1)
  playing.complete(jobs[0], { x: 16, z: 4 }, 2)
  const saved = load()
  expect(saved.state).toMatchObject({ discovered: ['pier'], completed: ['localhost'], campaign: fresh.id })
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ...fresh, completed: 1, performance: playing.performance }))
  await saved.campaign.connect(saved)
  expect(saved.campaign.online).toBe(true)
})

it('keeps the other tab’s replay checkpoint alongside a new verified clear', async () => {
  await controls().action.onclick!()
  const playing = load()
  await playing.campaign.connect(playing)
  playing.startAttempt(jobs[0]).activeMs = 13000
  playing.complete(jobs[0], { x: 16, z: 4 }, 2)
  playing.state.assignment = jobs[1].id
  const attempt = playing.startAttempt(jobs[1])
  playing.checkpoint({ x: 30, z: 42 }, 1)
  const replay = load()
  replay.state.assignment = jobs[0].id
  replay.startAttempt(jobs[0])
  replay.checkpoint({ x: 12, z: 2 }, 3)
  attempt.activeMs = 8000
  playing.complete(jobs[1], { x: 32, z: 46 }, 2)
  const saved = load()
  expect(saved.state).toMatchObject({ completed: ['localhost', 'found'], assignment: 'localhost',
    position: { x: 12, z: 2, yaw: 3 } })
  expect(saved.performance).toEqual(playing.performance)
  expect(playing.state.assignment).toBeUndefined()
  expect(localStorage.getItem(original)).toBe(legacy)
})

it('accepts a clear after a replay unlock reorders legacy save fields', () => {
  const playing = load()
  const replay = load()
  replay.recordFailure(jobs[0])
  playing.complete(jobs[3], { x: 90, z: 42 }, 1)
  expect(load().state).toMatchObject({ completed: playing.state.completed, failed: [jobs[0].id] })
})

it.each(['story', 'gig'])('keeps independent gig rewards and a verified story clear when %s finishes first', async first => {
  await controls().action.onclick!()
  const gig = { ...jobs[4], id: 'routine' }
  const resume = () => new Career([...jobs, gig], [])
  const playing = resume()
  await playing.campaign.connect(playing)
  playing.startAttempt(jobs[0]).activeMs = 13000
  const other = resume()
  other.state.assignment = gig.id
  other.checkpoint({ x: 7, z: 8 }, 1)
  const finishGig = () => other.complete(gig, { x: 22, z: 3 }, 2, true)
  if (first === 'gig') finishGig()
  playing.complete(jobs[0], { x: 12, z: 41 }, 1)
  if (first === 'story') finishGig()
  const merged = resume()
  expect(merged.state.completed).toEqual(expect.arrayContaining(['localhost', 'routine']))
  expect(merged.state.outfit).toBe('saltlake')
  expect(merged.state.assignment).toBeUndefined()
  expect(merged.performance).toEqual(playing.performance)
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ...fresh, completed: 1, performance: playing.performance }))
  await merged.campaign.connect(merged)
  expect(merged.campaign.online).toBe(true)
  playing.checkpoint({ x: 62, z: 2 }, 3)
  expect(resume().state).toMatchObject({ completed: merged.state.completed, outfit: 'saltlake',
    position: { x: 62, z: 2, yaw: 3 } })
  expect(localStorage.getItem(original)).toBe(legacy)
})

it('keeps a changed side-job choice when the other tab verifies the next mission', async () => {
  await controls().action.onclick!()
  const gig = { ...jobs[4], id: 'exit' }
  const resume = () => new Career([...jobs, gig], [])
  const playing = resume()
  await playing.campaign.connect(playing)
  playing.complete(gig, { x: 10, z: 2 }, 1)
  playing.startAttempt(jobs[0]).activeMs = 15000
  resume().complete(gig, { x: 4, z: 2 }, 2, true)
  playing.complete(jobs[0], { x: 12, z: 1 }, 2)
  playing.checkpoint({ x: 13, z: 2 }, 2)
  expect(resume().state).toMatchObject({ completed: ['exit', 'localhost'], angel: 2000 })
  expect(resume().performance).toEqual(playing.performance)
})

it.each(['routine', 'exit'])('keeps a replayed %s choice across an unrelated checkpoint and verified clear', async id => {
  await controls().action.onclick!()
  const gig = { ...jobs[4], id }
  const resume = () => new Career([...jobs, gig], [])
  const playing = resume()
  await playing.campaign.connect(playing)
  playing.complete(gig, { x: 10, z: 2 }, 1)
  const roaming = resume()
  roaming.checkpoint({ x: 5, z: 2 }, 2)
  playing.complete(gig, { x: 20, z: 4 }, 3, true)
  const choice = id === 'routine' ? { outfit: 'saltlake' } : { angel: 2000 }
  expect(resume().state).toMatchObject({ ...choice, position: { x: 5, z: 2, yaw: 2 } })
  roaming.checkpoint({ x: 6, z: 2 }, 2)
  expect(resume().state).toMatchObject({ ...choice, position: { x: 6, z: 2, yaw: 2 } })
  playing.startAttempt(jobs[0]).activeMs = 15000
  playing.complete(jobs[0], { x: 12, z: 1 }, 2)
  expect(resume().state).toMatchObject({ ...choice, completed: [id, 'localhost'] })
})

it.each(['replay', 'story'])('merges a renewed receipt and the next verified story clear when %s finishes first', async first => {
  await controls().action.onclick!()
  const playing = load()
  await playing.campaign.connect(playing)
  for (const job of jobs.slice(0, 3)) {
    playing.startAttempt(job).activeMs = 10000
    playing.complete(job, { x: 4, z: 5 }, 0, false, job.id === 'pitch'
      ? { round: 1, raised: 5_000_000, receipt: 'c'.repeat(32) } : {})
  }
  playing.state.assignment = 'firsthire'
  const attempt = playing.startAttempt(jobs[3])
  playing.checkpoint({ x: 6, z: 5 }, 0)
  const replay = load()
  replay.state.assignment = 'pitch'
  replay.checkpoint({ x: 21, z: 4 }, 1)
  const renewed = { round: 0, raised: 2_000_000, receipt: 'd'.repeat(32) }
  const earn = () => replay.complete(jobs[2], { x: 21, z: 4 }, 1, false, renewed)
  if (first === 'replay') earn()
  attempt.activeMs = 23000
  playing.complete(jobs[3], { x: 8, z: 6 }, 2)
  if (first === 'story') earn()
  expect(load().state).toMatchObject({ ...renewed, best: 5_000_000, completed: playing.state.completed })
  playing.checkpoint({ x: 9, z: 7 }, 2)
  const saved = load()
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ...fresh, completed: 4, performance: playing.performance }))
  await saved.campaign.connect(saved)
  expect(saved.campaign.online).toBe(true)
  expect(saved.state).toMatchObject({ ...renewed, position: { x: 9, z: 7 } })
  expect(localStorage.getItem(original)).toBe(legacy)
})

it('does not mix the newer receipt with a conflicting replay’s round, cash or personal best', () => {
  const stale = load()
  const current = load()
  const renewed = { round: 0, raised: 2_200_000, receipt: 'c'.repeat(32) }
  current.complete(jobs[2], { x: 3, z: 2 }, 1, false, renewed)
  const latest = localStorage.getItem(original)
  stale.complete(jobs[2], { x: 1, z: 2 }, 2, false, { round: 1, raised: 7_000_000, receipt: 'd'.repeat(32) })
  stale.checkpoint({ x: 3, z: 4 }, 3)
  expect(localStorage.getItem(original)).toBe(latest)
  expect(load().state).toMatchObject({ ...renewed, best: 4_800_000 })
})

it('keeps independent rewards after a conflicting story save without importing its clear', () => {
  const routine = { ...jobs[4], id: 'routine' }
  const exit = { ...jobs[4], id: 'exit' }
  const resume = () => new Career([...jobs, routine, exit], [])
  const stale = resume()
  resume().checkpoint({ x: 21, z: 4 }, 1)
  stale.complete(jobs[3], { x: 40, z: 8 }, 2)
  expect(stale.stored).toBe(false)
  stale.complete(routine, { x: 41, z: 7 }, 2, true)
  stale.complete(exit, { x: 42, z: 8 }, 2, true)
  const receipt = 'c'.repeat(32)
  stale.complete(jobs[2], { x: 43, z: 9 }, 2, false, { round: 1, receipt })
  expect(resume().state).toMatchObject({
    completed: ['localhost', 'found', 'pitch', 'gig', 'routine', 'exit'],
    position: { x: 21, z: 4 }, outfit: 'saltlake', angel: 2000, receipt,
  })
})

it('does not resubmit a saved replay choice after a newer replay restores the original', async () => {
  await controls().action.onclick!()
  const gig = { ...jobs[4], id: 'routine' }
  const resume = () => new Career([...jobs, gig], [])
  const playing = resume()
  await playing.campaign.connect(playing)
  playing.complete(gig, { x: 10, z: 2 }, 1)
  resume().checkpoint({ x: 14, z: 4 }, 2)
  playing.complete(gig, { x: 31, z: 4 }, 2, true)
  expect(resume().state.outfit).toBe('saltlake')
  resume().complete(gig, { x: 17, z: 5 }, 1)
  const key = original + '.run.' + localStorage.getItem('return-offer.active-run.v1')
  const latest = localStorage.getItem(key)
  playing.checkpoint({ x: 32, z: 4 }, 2)
  expect(localStorage.getItem(key)).toBe(latest)
  playing.startAttempt(jobs[0]).activeMs = 10000
  playing.complete(jobs[0], { x: 42, z: 5 }, 2)
  expect(resume().state).toMatchObject({ completed: ['routine', 'localhost'], outfit: 'chicago' })
})

it('merges independent progress from two initially empty local careers, but not between campaigns', () => {
  localStorage.removeItem(original)
  const first = load()
  const second = load()
  const unrelated = load()
  first.checkpoint({ x: 3, z: 5 }, 1)
  second.complete(jobs[4], { x: 5, z: 8 }, 2)
  second.recordFailure(jobs[0])
  expect(load().state).toMatchObject({ completed: ['gig'], failed: ['localhost'], position: { x: 3, z: 5 } })
  first.state.campaign = fresh.id
  first.checkpoint({ x: 4, z: 6 }, 1)
  const latest = localStorage.getItem(original)
  unrelated.recordFailure(jobs[1])
  expect(localStorage.getItem(original)).toBe(latest)
  expect(load().state).toMatchObject({ campaign: fresh.id, completed: ['gig'], failed: ['localhost'] })
})

async function confirm(career: Career, activeMs: number, errors = 0) {
  const runs = [...Object.values(career.state.runs ?? {}), { activeMs, errors }]
  const status = { ...fresh, sequence: runs.length, completed: runs.length, performance: campaignScore(runs) }
  vi.mocked(fetch).mockResolvedValueOnce(Response.json(status))
  const sound = { endedCues: 0 } as Sound
  career.campaign.begin(career.next!, career, sound)
  career.campaign['frames'] = [[0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0]]
  career.campaign.flush(sound, 'ready')
  await career.campaign.uploaded
  return status
}

it.each(['confirmed', 'not uploaded', 'different score'])('only retires a competing attempt for a matching server clear: %s', async mode => {
  await controls().action.onclick!()
  const playing = load()
  await playing.campaign.connect(playing)
  const other = load()
  const restart = { id: jobs[0].id, activeMs: 39000, errors: 1 }
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ...fresh, phase: 'running', restart }))
  await other.campaign.connect(other)
  other.checkpoint({ x: 2, z: 6 }, 1)
  const attempt = playing.startAttempt(jobs[0])
  attempt.activeMs = 42100
  if (mode !== 'not uploaded') await confirm(playing, attempt.activeMs, Number(mode === 'different score'))
  playing.complete(jobs[0], { x: 8, z: 9 }, 2)
  if (mode === 'confirmed') {
    other.interrupt(jobs[0])
    expect(load().state).toMatchObject({ completed: ['localhost'], runs: { localhost: { activeMs: 42100, errors: 0 } } })
    expect(load().state.attempt).toBeUndefined()
  } else {
    expect(load().state).toMatchObject({ completed: [], attempt: restart })
    expect(playing.stored).toBe(false)
  }
})

it.each(['accepted', 'pending', 'wrong score', 'older response', 'another campaign'])('recovers a clear when a racing save lands last: %s', async mode => {
  await controls().action.onclick!()
  const playing = load()
  await playing.campaign.connect(playing)
  playing.startAttempt(jobs[0]).activeMs = 42100
  const upload = confirm(playing, 42100)
  if (mode !== 'pending') await upload
  const key = original + '.run.' + localStorage.getItem('return-offer.active-run.v1')
  const late = { completed: ['gig'], discovered: ['pier'], position: { x: 4, z: 8, yaw: 1 },
    campaign: mode === 'another campaign' ? 'b'.repeat(32) : fresh.id,
    attempt: { id: 'localhost', activeMs: 38500, errors: 1 } }
  // Two tabs can both read the old value before either calls setItem.
  const write = localStorage.setItem
  const race = vi.spyOn(localStorage, 'setItem').mockImplementation((name, raw) => {
    write(name, raw)
    if (name === key) write(key, JSON.stringify(late))
  })
  playing.complete(jobs[0], { x: 32, z: 4 }, 2)
  race.mockRestore()
  const accepted = await upload
  const reloaded = load()
  expect(reloaded.state.completed).toEqual(['gig'])
  const status = { ...accepted, id: late.campaign, sequence: mode === 'older response' ? 0 : accepted.sequence,
    performance: mode === 'wrong score' ? campaignScore([{ activeMs: 39000, errors: 0 }]) : accepted.performance }
  vi.mocked(fetch).mockResolvedValueOnce(Response.json(status))
  await reloaded.campaign.connect(reloaded)
  if (mode === 'accepted' || mode === 'pending') {
    expect(reloaded.campaign.online).toBe(true)
    const saved = load()
    expect(saved.performance).toEqual(accepted.performance)
    expect(saved.state).toMatchObject({ completed: ['gig', 'localhost'], discovered: ['pier'], position: late.position })
    expect(saved.state.attempt).toBeUndefined()
  } else {
    expect(reloaded.campaign.online).toBe(false)
    expect(load().state).toEqual(late)
  }
  expect(localStorage.getItem(original)).toBe(legacy)
})

it.each(['accepted', 'restart'])('recovers consecutive clears after a late checkpoint: second mission %s', async mode => {
  await controls().action.onclick!()
  const playing = load()
  await playing.campaign.connect(playing)
  const key = original + '.run.' + localStorage.getItem('return-offer.active-run.v1')
  const late = { completed: ['gig'], discovered: ['pier'], campaign: fresh.id,
    attempt: { id: 'localhost', activeMs: 38500, errors: 1 } }
  playing.startAttempt(jobs[0]).activeMs = 42100
  const first = await confirm(playing, 42100)
  playing.complete(jobs[0], { x: 32, z: 4 }, 2)
  localStorage.setItem(key, JSON.stringify(late))

  playing.startAttempt(jobs[1]).activeMs = 17000
  const pending = confirm(playing, 17000)
  if (mode === 'accepted') await pending
  playing.complete(jobs[1], { x: 14, z: 5 }, 1, false, { company: 'SyncHole' })
  const accepted = await pending
  const restart = { id: jobs[1].id, activeMs: 16000, errors: 1 }
  vi.mocked(fetch).mockResolvedValueOnce(Response.json(mode === 'accepted' ? accepted : { ...first, restart, phase: 'running' }))
  const reloaded = load()
  await reloaded.campaign.connect(reloaded)
  expect(reloaded.campaign.online).toBe(true)
  const saved = load()
  if (mode === 'accepted') {
    expect(reloaded.next).toBe(jobs[2])
    expect(saved.state).toMatchObject({ completed: ['gig', 'localhost', 'found'], discovered: ['pier'],
      company: 'SyncHole', runs: playing.state.runs })
    expect(saved.performance).toEqual(accepted.performance)
  } else {
    expect(reloaded.next).toBe(jobs[1])
    expect(reloaded.state.attempt).toEqual(restart)
    expect(saved.state.completed).toEqual(['gig', 'localhost'])
    expect(saved.performance).toEqual(first.performance)
  }
  expect(saved.state.attempt).toBeUndefined()
  expect(localStorage.getItem(original)).toBe(legacy)
})

it('tells a career that is already verified to keep playing, not to start again for a score', async () => {
  localStorage.removeItem(original)
  const career = load()
  await career.campaign.connect(career)
  expect(career.isScoreRun).toBe(false)
  career.state.completed = ['localhost', 'found', 'pitch', 'firsthire']
  const { notice, action } = controls(career)
  expect(notice.textContent).toBe('This career is already verified. Keep playing it to raise your score. A separate run starts at Mission 1.')
  expect(action.textContent).toBe('Start separate run')
})
