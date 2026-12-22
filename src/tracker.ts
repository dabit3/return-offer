import './tracker.css'
import type { Career } from './career'
import type { Place } from './locations'

export interface TimedHustle {
  place: Place
  title?: string
  best?: number
  bestLabel?: string
  rank?: string
  running: boolean
}

export function campaignProgress(career: Career, current?: Place) {
  const available = new Set(career.available)
  const next = career.next
  const acts = new Map<string, { missions: {
    place: Place, number: number, completed: boolean, current: boolean, next: boolean, available: boolean
  }[], outcome?: string }>()

  for (const job of career.jobs) {
    const mission = career.mission(job)
    if (!mission?.act) continue
    const act = acts.get(mission.act) ?? { missions: [] }
    const completed = career.done(job)
    act.missions.push({
      place: job, number: mission.number, completed,
      current: current?.id === job.id, next: current?.id !== job.id && next === job,
      available: available.has(job),
    })
    acts.set(mission.act, act)
  }

  const finale = acts.get('Act V')
  const outcome = career.state.outcome
  if (finale?.missions.every(row => row.completed) && outcome) {
    finale.outcome = outcome === 'acquired' ? 'Acquired' : 'Independent'
  }
  return acts
}

export function encounterProgress(places: readonly Place[], discovered: readonly string[]) {
  const visited = new Set(discovered)
  const entries = places.map(place => ({ place, found: visited.has(place.id) }))
  return { entries, count: entries.filter(entry => entry.found).length }
}

export function hustleStatus({ best, bestLabel = 'Best', rank, running }: TimedHustle) {
  const record = best === undefined ? 'No time recorded' : bestLabel + ' · ' + best.toFixed(2) + ' s' + (rank ? ' · ' + rank : '')
  return running ? 'In progress · ' + record : record
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}

export function trackerPanel(career: Career, current: Place | undefined, hustles: TimedHustle[],
  places: readonly Place[], locked: boolean, travel: (place: Place) => void, visitable: ReadonlySet<string>,
  stunts: readonly { place: Place, best?: number }[], totalJumps: number, driveHint: string, stakes?: string) {
  const acts = campaignProgress(career, current)
  const { entries, count } = encounterProgress(places, career.state.discovered)
  const missions = [...acts.values()].flatMap(act => act.missions)
  const completed = missions.filter(row => row.completed).length
  const root = node('div', 'tracker-shell')
  const intro = node('div', 'tracker-intro')
  intro.append(node('p', 'tracker-kicker', 'FIELD LOG  /  SAN FRANCISCO'), node('h2', '', 'Campaign & SF Discovery'))
  const pages = node('div', 'tracker-tabs')
  pages.setAttribute('role', 'group')
  pages.setAttribute('aria-label', 'Tracker sections')
  root.append(intro, pages)
  if (stakes) root.append(node('p', 'tracker-note', 'Traveling cancels your ' + stakes + ' with no payout.'))

  const panels: { button: HTMLButtonElement, panel: HTMLElement }[] = []
  const tab = (title: string, tally: string, id: string) => {
    const button = node('button', '', title)
    button.append(node('small', '', tally))
    button.setAttribute('aria-controls', id)
    const panel = node('section', 'tracker-panel')
    panel.id = id
    panel.setAttribute('aria-label', title)
    button.onclick = () => {
      for (const option of panels) {
        const active = option.button === button
        option.panel.hidden = !active
        option.button.setAttribute('aria-pressed', String(active))
      }
    }
    panels.push({ button, panel })
    pages.append(button)
    root.append(panel)
    return panel
  }

  const travelButton = (place: Place, label: string, available = true, title = place.name) => {
    if (stakes && available) label = 'Cancel ' + stakes + ' & go'
    const button = node('button', 'tracker-travel', label)
    button.disabled = locked || !available
    button.setAttribute('aria-label', label + ' · ' + title)
    button.onclick = () => travel(place)
    return button
  }

  const missionPanel = tab('Campaign', completed + '/' + missions.length, 'tracker-campaign')
  const grid = node('div', 'tracker-acts')
  if (locked) missionPanel.append(node('p', 'tracker-note', 'Fast travel unlocks after this story sequence.'))
  missionPanel.append(grid)
  for (const [label, act] of acts) {
    const card = node('section', 'tracker-card')
    const title = node('div', 'tracker-card-title')
    title.append(node('h3', '', label))
    if (act.outcome) title.append(node('span', 'tracker-badge', act.outcome))
    title.append(node('span', 'tracker-tally', act.missions.filter(row => row.completed).length + '/' + act.missions.length))
    const list = node('ul', 'tracker-list')
    for (const row of act.missions) {
      const item = node('li', 'tracker-row')
      const number = node('span', 'tracker-number', String(row.number).padStart(2, '0'))
      const detail = node('div', 'tracker-detail')
      const status = row.current ? 'Active mission' : row.next ? 'Next mission' : ''
      detail.append(node('b', '', row.place.name), node('small', '', [row.place.area, status].filter(Boolean).join(' · ')))
      if (row.current || row.next) item.classList.add(row.current ? 'tracker-active' : 'tracker-next')
      if (row.current) item.setAttribute('aria-current', 'step')
      const mark = node('span', 'tracker-mark', row.completed ? '✓' : '—')
      mark.setAttribute('role', 'img')
      mark.setAttribute('aria-label', row.completed ? 'Completed' : 'Not completed')
      item.append(number, detail, mark, travelButton(row.place,
        !row.available ? 'Locked' : row.completed ? 'Replay' : 'Fast travel', row.available))
      list.append(item)
    }
    card.append(title, list)
    grid.append(card)
  }

  const runs = tab('Side Hustles', String(hustles.length), 'tracker-hustles')
  runs.append(node('p', 'tracker-note', 'Timed routes pay cash, and faster finishes pay more. Travel to the starting line to begin a run.'))
  if (locked) runs.append(node('p', 'tracker-note', 'Fast travel unlocks after this story sequence.'))
  const hustleList = node('ul', 'tracker-list tracker-board')
  for (const hustle of hustles) {
    const item = node('li', 'tracker-row')
    const detail = node('div', 'tracker-detail')
    const title = hustle.title ?? hustle.place.name
    detail.append(node('b', '', title), node('small', '', hustle.place.area))
    item.append(detail, node('span', 'tracker-tally', hustleStatus(hustle)), travelButton(hustle.place, 'Fast travel', true, title))
    hustleList.append(item)
  }
  runs.append(hustleList)

  const encounters = tab('Encounters', count + '/' + entries.length, 'tracker-encounters')
  encounters.append(node('p', 'tracker-note', count + ' of ' + entries.length + ' discovered · Visit the locations to check them off.'))
  const checklist = node('ul', 'tracker-list tracker-board tracker-checklist')
  for (const { place, found } of entries) {
    const item = node('li', 'tracker-row')
    const mark = node('span', 'tracker-mark', found ? '✓' : '○')
    mark.setAttribute('aria-hidden', 'true')
    const detail = node('div', 'tracker-detail')
    detail.append(node('b', '', place.name), node('small', '', place.area))
    item.append(mark, detail, node('span', 'tracker-tally', found ? 'Discovered' : 'Undiscovered'))
    if (visitable.has(place.id)) item.append(travelButton(place, 'Fast travel'))
    checklist.append(item)
  }
  encounters.append(checklist)

  const jumps = tab('Stunt Jumps', stunts.filter(jump => jump.best !== undefined).length + '/' + stunts.length, 'tracker-stunts')
  jumps.append(node('p', 'tracker-note', 'SF Stunt Jumps · ' + totalJumps + (totalJumps === 1 ? ' clean landing' : ' clean landings') +
    ' · ' + driveHint + ' for a car and accelerate through the amber chevrons.'))
  if (locked) jumps.append(node('p', 'tracker-note', 'Fast travel unlocks after this story sequence.'))
  const jumpList = node('ul', 'tracker-list tracker-board')
  for (const { place, best } of stunts) {
    const item = node('li', 'tracker-row')
    const mark = node('span', 'tracker-mark', best === undefined ? '○' : '✓')
    mark.setAttribute('aria-label', best === undefined ? 'Incomplete' : 'Completed')
    const detail = node('div', 'tracker-detail')
    detail.append(node('b', '', place.name), node('small', '', place.area))
    item.append(mark, detail, node('span', 'tracker-tally', best === undefined ? 'Not completed' : 'Best ' + Math.round(best) + ' m'),
      travelButton(place, 'Fast travel'))
    jumpList.append(item)
  }
  jumps.append(jumpList)
  panels[0].button.click()
  return root
}
