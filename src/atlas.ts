import './atlas.css'
import type { City, RailLine } from './city'
import { isTyping, type AtlasInput } from './controls'
import { clamp, distance } from './math'
import type { Point } from './math'
import type { Place } from './locations'
import { atStop, metric } from './locations'
import { placeSections, sectionOf, type PlaceKinds, type SectionId } from './place-list'
import { Directions, Route } from './directions'
import { moodNames, type Mood } from './weather'

export type Page = 'map' | 'tracker' | 'career' | 'help'

export type MenuAction = 'close' | 'travel' | 'route' | 'restart' | 'roam' | 'quality' | 'sound' | 'lighting' | 'weather' | 'photo'

export interface SessionMap {
  player: Point
  yaw: number
  driving: boolean
  activities: Place[]
  kinds: PlaceKinds
  pay: (place: Place) => string
  target?: Place
  locked: boolean
  stakes?: string
  career: HTMLElement
  tracker: (travel: (place: Place) => void) => HTMLElement
  quality: string
  muted: boolean
  mood: Mood
}

const districts: [string, number, number, number][] = [
  ['Presidio', -1560, -4130, 0],
  ['Golden Gate Park', -3190, -1050, 0],
  ['Richmond', -3220, -2220, 0],
  ['Sunset', -3340, 560, 0],
  ['SoMa', 4200, -2110, 0],
  ['Mission', 2850, 400, 0],
  ['Twin Peaks', 140, 1120, 0],
  ['Marina', 1130, -4650, 0],
  ['Pacific Heights', 1290, -3360, 0],
  ['North Beach', 3450, -4700, 0],
  ['Financial District', 4330, -3570, 0],
  ['Potrero Hill', 4320, 190, 0.08],
  ['Nob Hill', 3050, -3730, 0.12],
  ['Castro', 1300, 8, 0.08],
  ['Haight-Ashbury', 270, -1500, 0.1],
  ['Dogpatch', 5140, 200, 0.17],
  ['Crissy Field', -930, -4980, 0.17],
  ['Chinatown', 3930, -4050, 0.22],
  ['Fisherman’s Wharf', 2960, -5240, 0.13],
  ['Bernal Heights', 3000, 1980, 0],
  ['Bayview', 5310, 3050, 0],
  ['Excelsior', 1160, 3640, 0],
  ['Lake Merced', -3650, 4020, 0],
  ['Treasure Island', 6960, -6710, 0.1],
  ['Outer Sunset', -4680, 1130, 0.14],
  ['Ocean Beach', -5510, 1710, 0.1],
  ['Civic Center', 2790, -2230, 0.14],
  ['Hayes Valley', 1930, -1660, 0.19],
]
const colors = { story: '#ffc34f', gig: '#89f5c7', place: '#e1eae6', pin: '#8cd3ff' }
const badges = { story: '◆', gig: '✦', place: '○', pin: '●' }
const dark = '#0d1316'
const focus = { x: 100, z: -1360 }

function directDistance(from: Point, to: Point) {
  return metric(distance(from, to)) + ' direct'
}

function element<T extends HTMLElement = HTMLElement>(selector: string) {
  return document.querySelector<T>(selector)!
}

export function dialogInput(dialog: HTMLDialogElement, action: AtlasInput) {
  const choices = dialog.querySelectorAll<HTMLElement>('button:enabled, a[href]')
  if (action === 'travel') {
    for (const choice of choices) {
      if (choice === document.activeElement) choice.click()
    }
  } else choices[action === 'previous' || action === 'previousTab' ? 0 : 1]?.focus()
}

export class Atlas {
  private menu = element('#menu')
  private canvas = element<HTMLCanvasElement>('#streets')
  private magnify = element('#magnify')
  private ctx = this.canvas.getContext('2d')!
  private city: City
  private map: HTMLImageElement
  private roads: Directions
  private landmarks: Place[]
  private expanded?: SectionId
  private list: Place[] = []
  private options!: SessionMap
  private selected!: Place
  private search = element<HTMLInputElement>('#search')
  private boarding = element<HTMLSelectElement>('#boarding')
  private platforms: Place[] = []
  private route?: Route
  private center = { ...focus }
  private scale = 0
  private overview = true
  private pan?: { id: number, start: Point, origin: Point }
  private isMoving = false
  private page: Page = 'map'
  private action: (act: MenuAction, place: Place) => void

  constructor(city: City, map: HTMLImageElement, roads: Directions, landmarks: Place[], action: (act: MenuAction, place: Place) => void) {
    this.city = city
    this.map = map
    this.roads = roads
    this.landmarks = landmarks
    this.action = action
    this.boarding.addEventListener('change', () => {
      const stop = this.platforms[this.boarding.selectedIndex]
      if (stop) this.select(stop, true)
    })
    this.search.addEventListener('input', () => {
      const matches = this.filter()
      if (matches.length) this.select(matches[0], true)
    })
    element('#stops').addEventListener('click', e => {
      const summary = (e.target as HTMLElement).closest('summary')
      if (!summary || this.search.value.trim()) return
      e.preventDefault()
      const { section } = summary.parentElement!.dataset
      this.expanded = this.expanded === section ? undefined : section as SectionId
      this.filter()
      summary.scrollIntoView({ block: 'nearest' })
    })
    this.menu.addEventListener('click', e => {
      const button = (e.target as HTMLElement).closest('button')
      if (!button) return
      if (button.dataset.page) this.show(button.dataset.page as Page)
      if (button.dataset.action) this.selectAction(button.dataset.action)
      if (button.dataset.id) {
        const place = this.list.find(item => item.id === button.dataset.id)
        if (place) this.select(place, true)
      }
    })
    this.canvas.addEventListener('pointerdown', e => {
      this.canvas.setPointerCapture(e.pointerId)
      this.pan = { id: e.pointerId, start: { x: e.offsetX, z: e.offsetY }, origin: this.center }
      this.isMoving = false
    })
    this.canvas.addEventListener('pointermove', e => {
      if (!this.pan || this.pan.id !== e.pointerId) return
      const { start, origin } = this.pan
      const dx = start.x - e.offsetX
      const dz = start.z - e.offsetY
      if (Math.hypot(dx, dz) > 4) this.isMoving = true
      if (this.isMoving) this.moveCenter(origin.x + dx / this.scale, origin.z + dz / this.scale)
    })
    this.canvas.addEventListener('pointerup', e => {
      if (this.pan?.id !== e.pointerId) return
      this.pan = undefined
      if (!this.isMoving) this.pick(this.unproject(e.offsetX, e.offsetY))
    })
    this.canvas.addEventListener('pointercancel', () => { this.pan = undefined })
    this.canvas.addEventListener('wheel', e => {
      e.preventDefault()
      const factor = Math.exp(clamp(-e.deltaY * 0.0026, -0.5, 0.5))
      this.zoom(factor, this.unproject(e.offsetX, e.offsetY))
    }, { passive: false })
    new ResizeObserver(() => this.resize()).observe(this.canvas)
    window.addEventListener('keydown', e => {
      if (!this.visible) return
      e.stopImmediatePropagation()
      this.setGamepadHint(false)
      // Holding Enter on the shortcut must not activate the newly focused button.
      if (e.repeat && e.key === 'Enter') return e.preventDefault()
      if (this.confirmation) {
        const step = ['ArrowDown', 'KeyS'].includes(e.code) ? 1 : ['ArrowUp', 'KeyW'].includes(e.code) ? -1 : 0
        if (step && this.scrollCredits(step)) e.preventDefault()
        return
      }
      if (e.key === 'Tab') return
      if (e.target === this.boarding && e.key !== 'Escape') return
      if (e.target === this.search) {
        if (e.key === 'Enter' && this.filter().length) {
          this.search.blur()
          this.select(this.filter()[0], true)
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          this.search.value = ''
          this.filter()
          this.search.blur()
        }
        return
      }
      if (isTyping(e.target) && e.code !== 'Escape') return
      if (e.code === 'Enter' && document.activeElement?.matches('button, a, summary')) return
      if (e.code === 'Space' && document.activeElement?.matches('button, summary')) return
      if (e.ctrlKey || e.metaKey) return
      if (this.page === 'tracker' && /^(Arrow|Page|Home|End|Space)/.test(e.code)) return
      e.preventDefault()
      if (e.repeat && !e.code.startsWith('Arrow')) return
      if (e.code === 'Escape') this.selectAction('close')
      if (e.code === 'KeyP') this.selectAction('photo')
      if (e.code === 'KeyN') this.selectAction('restart-game')
      if (e.code === 'KeyM') {
        if (this.page === 'map') this.selectAction('close')
        else this.show('map')
      }
      if (e.code === 'KeyJ') {
        if (this.page === 'tracker') this.selectAction('close')
        else this.show('tracker')
      }
      if (e.code === 'KeyL') this.selectAction('lighting')
      if (e.code === 'KeyV') this.selectAction('weather')
      if (this.page !== 'map' || !this.visible) return
      if (e.code === 'Enter') this.selectAction('travel')
      if (e.code === 'KeyG') this.selectAction('route')
      if (e.code === 'Backspace') this.selectAction('roam')
      if (e.code === 'KeyC') this.selectAction('home')
      if (e.code === 'Equal') this.selectAction('in')
      if (e.code === 'Minus') this.selectAction('out')
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
        this.cycle(e.code === 'ArrowDown' ? 1 : -1)
      }
    }, true)
  }

  get visible() { return !this.menu.hidden }
  get confirmation() { return this.menu.querySelectorAll<HTMLDialogElement>('#career dialog[open]')[0] }

  setGamepadHint(gamepad: boolean) {
    for (const [action, key, pad] of [['travel', 'Enter', 'A'], ['close', 'Esc', 'Menu'], ['restart-game', 'N', 'Y']]) {
      const hint = element('[data-action="' + action + '"] kbd')
      hint.textContent = gamepad ? pad : key
      hint.classList.toggle('gamepad', gamepad)
    }
    for (const hint of this.menu.querySelectorAll<HTMLElement>('[data-pad-tabs]')) hint.hidden = !gamepad
  }

  gamepadInput(action: AtlasInput) {
    this.setGamepadHint(true)
    const dialog = this.confirmation
    if (action === 'restart-game') {
      if (!dialog) this.selectAction(action)
      return
    }
    if (dialog) {
      if ((action === 'previous' || action === 'next') && this.scrollCredits(action === 'next' ? 1 : -1)) return
      dialogInput(dialog, action)
      return
    }
    if (action === 'previousTab' || action === 'nextTab') {
      const tabs = [...this.menu.querySelectorAll<HTMLElement>('[data-page]')].map(tab => tab.dataset.page as Page)
      const delta = action === 'nextTab' ? 1 : -1
      this.show(tabs[(tabs.indexOf(this.page) + delta + tabs.length) % tabs.length])
    } else if (this.page === 'career' && this.saveInput(action)) {
      return
    } else if (action === 'travel') {
      if (this.page === 'map') this.selectAction('travel')
    } else {
      const delta = action === 'next' ? 1 : -1
      if (this.page === 'map') this.cycle(delta)
      else element('#' + this.page).scrollBy(0, delta * 140)
    }
  }

  private scrollCredits(step: number) {
    const roll = this.confirmation?.querySelector('.finish-roll')
    roll?.scrollBy(0, step * 120)
    return !!roll
  }

  private saveInput(action: AtlasInput) {
    const buttons = [...this.menu.querySelectorAll<HTMLButtonElement>('#career .score-runs button:enabled')]
    if (!buttons.length) return false
    const page = element('#career')
    const index = buttons.findIndex(button => button === document.activeElement)
    const current = buttons[index]
    if (action === 'travel' && current) {
      const bounds = page.getBoundingClientRect()
      const rect = current.getBoundingClientRect()
      if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) current.scrollIntoView({ block: 'nearest' })
      else current.click()
      return true
    }
    // Beyond the save actions, keep the usual D-pad scroll through history.
    if (!current && page.scrollTop > 0 && action !== 'travel') return false
    const delta = action === 'previous' ? -1 : 1
    const next = current ? buttons[index + delta] : delta < 0 ? buttons.at(-1) : buttons[0]
    if (!next) {
      current.blur()
      return false
    }
    next.focus({ preventScroll: true })
    next.scrollIntoView({ block: 'nearest' })
    return true
  }

  private cycle(delta: number) {
    const matches = this.filter()
    if (!matches.length) return
    const index = matches.indexOf(this.selected)
    this.select(matches[(index + delta + matches.length) % matches.length], true)
  }

  open(page: Page, options: SessionMap) {
    this.options = options
    this.menu.hidden = false
    this.search.value = ''
    this.list = [...options.activities, ...this.landmarks.slice().sort((a, b) => distance(a, options.player) - distance(b, options.player))]
    if (options.target?.type === 'pin') this.list.unshift(options.target)
    this.buildList()
    element('#career').replaceChildren(options.career)
    element('#career').scrollTop = 0
    element('#tracker').replaceChildren()
    element('#tracker').scrollTop = 0
    this.setOptions(options.quality, options.muted, options.mood)
    for (const name of ['route', 'travel', 'roam']) {
      element<HTMLButtonElement>('[data-action="' + name + '"]').disabled = options.locked
    }
    element('[data-action="travel"]').lastChild!.textContent = options.stakes ? ' Cancel ' + options.stakes + ' & travel' : ' Fast travel'
    element('[data-action="restart"]').textContent = options.stakes ? 'Cancel ' + options.stakes + ' & start mission' : 'Restart mission'
    this.scale = 0
    this.overview = true
    this.center = { ...focus }
    this.show(page)
    const target = this.list.find(item => item.id === options.target?.id)
    this.select(options.target?.platform ? options.target : target ?? options.activities[0] ?? this.list[0], false)
    this.resize()
  }

  setOptions(quality: string, muted: boolean, mood: Mood) {
    element('[data-action="sound"]').textContent = muted ? 'Sound off' : 'Sound on'
    element('[data-action="quality"]').textContent = 'Graphics · ' + quality
    element('[data-action="weather"]').textContent = 'Weather · ' + moodNames[mood]
  }

  close() {
    this.menu.hidden = true
    this.pan = undefined
    element('#hud').focus({ preventScroll: true })
  }

  locate(place: Place) {
    this.search.value = ''
    this.filter()
    this.show('map')
    this.select(place, true)
  }

  private filter() {
    const query = this.search.value.trim().toLowerCase().replace(/[-–]/g, ' ')
    const matches = this.list.filter(item => {
      const terms = item.platform ? 'Muni transit' : item.keywords ?? ''
      return [item.name, item.area, terms].join(' ').toLowerCase().replace(/[-–]/g, ' ').includes(query)
    })
    const ids = new Set(matches.map(item => item.id))
    for (const section of element('#stops').querySelectorAll('details')) {
      const buttons = [...section.querySelectorAll('button')]
      for (const button of buttons) button.hidden = !ids.has(button.dataset.id!)
      const count = buttons.filter(button => !button.hidden).length
      section.hidden = !count
      section.open = !!query || section.dataset.section === this.expanded
      section.querySelector('summary small')!.textContent = String(count)
    }
    return matches
  }

  private show(page: Page) {
    this.page = page
    const tracker = element('#tracker')
    if (page === 'tracker' && !tracker.firstChild) {
      tracker.append(this.options.tracker(place => {
        if (!this.options.locked) this.action('travel', place)
      }))
    }
    for (const tab of this.menu.querySelectorAll<HTMLElement>('[data-page]')) {
      const active = tab.dataset.page === page
      tab.classList.toggle('active', active)
      if (active) tab.setAttribute('aria-current', 'page')
      else tab.removeAttribute('aria-current')
      element('#' + tab.dataset.page).hidden = !active
    }
    if (page === 'tracker') tracker.focus({ preventScroll: true })
    this.resize()
  }

  private buildList() {
    const stops = element('#stops')
    stops.replaceChildren()
    const sections = placeSections(this.list, this.options.kinds)
    this.list = sections.flatMap(section => section.places)
    for (const { id, title, places } of sections) {
      const section = document.createElement('details')
      section.dataset.section = id
      const heading = document.createElement('summary')
      const icon = document.createElement('b')
      icon.textContent = id === 'done' ? '✓' : badges[places[0].type]
      icon.setAttribute('aria-hidden', 'true')
      const count = document.createElement('small')
      heading.append(icon, title, count)
      section.append(heading, ...places.map(place => this.row(place)))
      stops.append(section)
    }
    this.filter()
  }

  private row(place: Place) {
    const button = document.createElement('button')
    button.dataset.type = place.type
    button.dataset.id = place.id
    const name = document.createElement('span')
    name.append(place.name)
    const area = place.platform ? 'Muni' : place.area
    const facts = [area !== place.name && area, this.options.pay(place)].filter(Boolean)
    if (facts.length) {
      const detail = document.createElement('sub')
      detail.textContent = facts.join(' · ')
      name.append(detail)
    }
    const label = document.createElement('small')
    label.textContent = directDistance(this.options.player, place)
    button.append(name, label)
    return button
  }

  private selectAction(action: string) {
    if (action === 'restart-game') {
      this.show('career')
      element('#career .restart-game').scrollIntoView({ block: 'center' })
      element('#career .restart-game .new-save').focus()
      return
    }
    if (action === 'in') return this.zoom(1.65)
    if (action === 'out') return this.zoom(1 / 1.65)
    if (action === 'home') {
      this.scale = Math.max(0.35, this.scale)
      return this.moveCenter(this.options.player.x, this.options.player.z)
    }
    if (this.options.locked && ['route', 'travel', 'roam'].includes(action)) return
    this.action(action as MenuAction, this.selected)
  }

  private showStops(place: Place) {
    this.boarding.hidden = !place.platform
    if (!place.platform) return
    const { line, s } = place.platform
    if (this.platforms[0]?.id !== place.id) {
      this.boarding.replaceChildren()
      this.platforms = []
      for (const route of this.city.lines) {
        if (route.name !== line.name) continue
        const group = document.createElement('optgroup')
        group.label = 'To ' + route.towards
        for (const station of route.stops) {
          const platform = atStop(route, station)
          this.platforms.push(platform)
          group.append(new Option(platform.area))
        }
        this.boarding.append(group)
      }
    }
    this.boarding.selectedIndex = this.platforms.findIndex(p => p.platform?.line === line && p.platform.s === s)
    const index = this.list.findIndex(item => item.id === place.id)
    if (index >= 0) {
      this.list[index] = place
      const row = [...element('#stops').querySelectorAll('button')].find(button => button.dataset.id === place.id)
      const label = row?.querySelector('small')
      if (label) label.textContent = directDistance(this.options.player, place)
    }
  }

  private select(place: Place, center: boolean) {
    this.selected = place
    this.showStops(place)
    const me = this.options.player
    this.route = new Route(this.roads.find(me, place, this.options.driving), place)
    const { points, length } = this.route
    element('#place').textContent = place.name
    element('#area').textContent = place.platform ? 'Muni' : place.area
    element('#trip-distance').textContent = points.length > 1
      ? 'Route ' + metric(distance(me, points[0]) + length)
      : directDistance(me, place)
    this.expanded = sectionOf(place, this.options.kinds)
    this.filter()
    for (const button of element('#stops').querySelectorAll('button')) {
      const current = button.dataset.id === place.id
      button.classList.toggle('selected', current)
      if (current) button.setAttribute('aria-current', 'location')
      else button.removeAttribute('aria-current')
      if (current) button.scrollIntoView({ block: 'nearest' })
    }
    if (center && place.platform) this.frameService(place.platform.line)
    else if (center) {
      this.scale = Math.max(this.scale, this.fit * 2.8)
      this.moveCenter(place.x, place.z)
    } else this.paint()
  }

  private frameService(line: RailLine) {
    const xs = line.track.points.map(p => p.x)
    const zs = line.track.points.map(p => p.z)
    const left = Math.min(...xs), right = Math.max(...xs)
    const top = Math.min(...zs), bottom = Math.max(...zs)
    // The travel card can sit over, below or beside the map.
    const map = this.canvas.getBoundingClientRect()
    const card = element('#destination').getBoundingClientRect()
    const beside = card.left >= map.right
    // On tall phones the zoom buttons sit under the line instead of beside it.
    const { offsetTop } = this.magnify
    const height = beside ? map.height : Math.min(map.height, card.top - map.top, offsetTop > map.height / 2 ? offsetTop : Infinity)
    const width = beside ? map.width - 48 : Math.max(map.width * .6, map.width - 140)
    const span = beside ? height - 90 : Math.max(height * .6, height - 90)
    const fit = Math.min(width / (right - left), span / (bottom - top))
    this.scale = Math.max(this.fit, fit)
    this.moveCenter((left + right) / 2, (top + bottom) / 2 + (this.midY - height / 2 - 14) / this.scale)
  }

  private pick(p: Point) {
    let closest: Place | undefined
    let d = 19 / this.scale
    const line = this.selected.platform?.line
    if (line) {
      for (const station of line.stops) {
        const span = distance(line.track.sample(station[0]), p)
        if (span < d) {
          d = span
          closest = atStop(line, station)
        }
      }
    }
    for (const item of this.list) {
      const span = distance(item, p)
      if (span < d) {
        closest = item
        d = span
      }
    }
    if (closest) return this.select(closest, false)
    if (this.city.ground(p) < Math.max(0.3, this.city.waterLevel(p) + 0.1) ||
        Math.abs(p.x) > 7940 || p.z > 5700 || p.z < -6380) return
    const street = this.city.closestStreet(p, undefined, 125)
    const pin: Place = {
      id: 'pin', type: 'pin', x: p.x, z: p.z,
      name: street?.street.name ?? 'Dropped pin',
      area: street?.street.area ?? 'San Francisco',
    }
    this.list = [pin, ...this.list.filter(item => item.type !== 'pin')]
    this.search.value = ''
    this.buildList()
    this.select(pin, false)
  }

  // The map's width without the strip a column of zoom buttons covers.
  private get openWidth() {
    const { clientWidth } = this.canvas
    const { offsetLeft, offsetWidth, offsetHeight } = this.magnify
    return offsetHeight > offsetWidth ? Math.min(clientWidth, offsetLeft - 10) : clientWidth
  }

  private get fit() {
    return Math.min(this.openWidth / 12500, this.canvas.clientHeight / 11300)
  }

  private get midX() { return this.openWidth * 0.5 }
  private get midY() {
    const h = this.canvas.clientHeight
    return h < 130 ? (h + 36) / 2 : h * .43
  }

  private resize() {
    if (!this.visible || this.page !== 'map') return
    const ratio = Math.min(window.devicePixelRatio, 2)
    this.canvas.width = this.canvas.clientWidth * ratio
    this.canvas.height = this.canvas.clientHeight * ratio
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    if (this.selected?.platform) return this.frameService(this.selected.platform.line)
    const h = this.canvas.clientHeight
    this.search.placeholder = this.search.clientWidth < 180 ? 'Search' : 'Search places and jobs'
    if (this.overview && this.selected) {
      // On a very short map the whole-city overview is a pile of pins.
      const local = h < 260
      this.scale = local ? Math.max(this.fit, .12) : this.fit
      const target = this.selected
      this.center = local ? { x: target.x, z: target.z } : { ...focus }
      const p = this.project(target)
      this.center.x += (p.x - clamp(p.x, 24, this.openWidth - 24)) / this.scale
      if (!local) this.center.z += (p.y - clamp(p.y, 54, h - 24)) / this.scale
    } else this.scale = Math.max(this.scale, this.fit)
    this.paint()
  }

  private unproject(x: number, y: number) {
    return { x: (x - this.midX) / this.scale + this.center.x, z: (y - this.midY) / this.scale + this.center.z }
  }

  private project(p: Point) {
    return { x: this.midX + (p.x - this.center.x) * this.scale, y: this.midY + (p.z - this.center.z) * this.scale }
  }

  private moveCenter(x: number, z: number) {
    this.overview = false
    this.center = { x: clamp(x, -6250, 7720), z: clamp(z, -7040, 5600) }
    this.paint()
  }

  private zoom(factor: number, anchor: Point = this.center) {
    const previous = this.scale
    this.scale = clamp(previous * factor, this.fit, 4.6)
    const ratio = previous / this.scale
    this.moveCenter(anchor.x + (this.center.x - anchor.x) * ratio, anchor.z + (this.center.z - anchor.z) * ratio)
  }

  private paint() {
    if (!this.scale || !this.selected || !this.visible || this.page !== 'map') return
    const c = this.ctx
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight
    c.fillStyle = '#162d39'
    c.fillRect(0, 0, w, h)
    const top = this.project({ x: -8192, z: -8192 })
    c.drawImage(this.map, top.x, top.y, 16384 * this.scale, 16384 * this.scale)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = c.lineCap = 'round'
    const used: Point[] = []
    c.font = '700 ' + clamp(10 + 15 * this.scale, 10, 17) + 'px Inter'
    c.strokeStyle = '#0e181bba'
    c.fillStyle = '#d8e5e9dd'
    c.lineWidth = 3.4
    for (const [text, x, z, min] of districts) {
      if (this.scale < min) continue
      const p = this.project({ x, z })
      if (p.x < -60 || p.x > w + 60 || p.y < 0 || p.y > h) continue
      if (used.some(q => Math.abs(q.x - p.x) < 116 && Math.abs(q.z - p.y) < 22)) continue
      used.push({ x: p.x, z: p.y })
      c.strokeText(text.toUpperCase(), p.x, p.y)
      c.fillText(text.toUpperCase(), p.x, p.y)
    }
    if (this.scale > 0.54) this.streetNames()
    const you = this.project(this.options.player)
    if (this.route) {
      c.beginPath()
      c.moveTo(you.x, you.y)
      for (const point of this.route.points) {
        const p = this.project(point)
        c.lineTo(p.x, p.y)
      }
      c.lineWidth = 7
      c.strokeStyle = '#0a1415bf'
      c.stroke()
      c.strokeStyle = colors[this.selected.type]
      c.lineWidth = 4
      c.stroke()
    }
    for (const place of this.list.slice().reverse()) if (place !== this.selected) this.pin(place)
    if (this.selected.platform) this.transitLine(this.selected.platform.line)
    const label = this.pin(this.selected)
    c.save()
    c.translate(you.x, you.y)
    c.rotate(this.options.yaw)
    c.beginPath()
    c.moveTo(0, -13)
    c.lineTo(9, 10)
    c.lineTo(0, 6)
    c.lineTo(-9, 10)
    c.closePath()
    c.lineWidth = 4
    c.strokeStyle = dark
    c.stroke()
    c.fillStyle = '#fff'
    c.fill()
    c.restore()
    if (h < 150 || w < 300 && !this.selected.platform) return
    this.scaleBar(w, label)
  }

  private scaleBar(width: number, label?: { left: number, right: number, top: number, bottom: number }) {
    const c = this.ctx
    const measure = [10, 25, 50, 100, 200, 500, 1000, 2000].find(v => v * this.scale >= 48) ?? 2000
    const span = measure * this.scale
    const caption = metric(measure)
    c.font = '500 11px "IBM Plex Mono"'
    const room = Math.max(span, c.measureText(caption).width)
    const positions = width < 300 ? [22] : [22, width - 90 - room]
    const x = positions.find(left => left + room + 8 <= width && (!label || label.top > 48 || label.bottom < 14 ||
      label.right < left - 10 || label.left > left + room + 10))
    if (x === undefined) return
    c.fillStyle = '#0a151dcc'
    c.fillRect(x - 8, 14, room + 16, 33)
    c.fillStyle = '#fffdf3'
    c.fillRect(x + (room - span) / 2, 22, span, 2)
    c.fillText(caption, x + room / 2, 36)
  }

  private transitLine(line: RailLine) {
    const c = this.ctx
    c.beginPath()
    for (const point of line.track.points) {
      const p = this.project(point)
      c.lineTo(p.x, p.y)
    }
    c.strokeStyle = dark
    c.lineWidth = 7
    c.stroke()
    c.strokeStyle = line.electric ? '#ff835f' : '#59e6c1'
    c.lineWidth = 4
    c.stroke()
    c.fillStyle = '#fff'
    c.lineWidth = 2
    for (const [s] of line.stops) {
      const p = this.project(line.track.sample(s))
      c.beginPath()
      c.arc(p.x, p.y, clamp(this.scale * 23, 2.6, 5.4), 0, 2 * Math.PI)
      c.fill()
      c.stroke()
    }
  }

  private streetNames() {
    const c = this.ctx
    const displayed = new Set<string>()
    const roads = this.city.nearby(this.center, Math.min(1700, (this.canvas.clientWidth - this.midX) / this.scale + 150))
    c.font = '600 12px Inter'
    c.fillStyle = '#ebf0ef'
    c.strokeStyle = '#142327'
    c.lineWidth = 3
    for (const block of roads) {
      for (const street of block.streets) {
        if (displayed.has(street.name) || street.length * this.scale < 100) continue
        const mid = street.sample(street.length / 2)
        const p = this.project(mid)
        if (p.x < 10 || p.x > this.canvas.clientWidth - 10 || p.y < 12 || p.y > this.canvas.clientHeight - 10) continue
        c.save()
        c.translate(p.x, p.y)
        c.rotate(Math.atan2(-Math.cos(mid.yaw), Math.sin(mid.yaw)) + (Math.sin(mid.yaw) < 0 ? Math.PI : 0))
        c.strokeText(street.name, 0, 0)
        c.fillText(street.name, 0, 0)
        c.restore()
        displayed.add(street.name)
      }
    }
  }

  private pin(place: Place) {
    const { x, y } = this.project(place)
    const selected = place === this.selected
    const highlighted = place.type !== 'place'
    const size = selected ? (this.canvas.clientHeight < 84 ? 9 : 12) : highlighted ? 8 : clamp(this.scale * 26, 3.5, 6)
    const c = this.ctx
    c.save()
    c.translate(x, y)
    if (selected) {
      c.beginPath()
      c.arc(0, 0, size + 8, 0, Math.PI * 2)
      c.lineWidth = 2
      c.strokeStyle = colors[place.type]
      c.stroke()
    }
    c.beginPath()
    if (highlighted) {
      c.rotate(Math.PI / 4)
      c.roundRect(-size, -size, size * 2, size * 2, 2)
    } else c.arc(0, 0, size, 0, Math.PI * 2)
    c.strokeStyle = dark
    c.fillStyle = colors[place.type]
    c.lineWidth = 5
    c.stroke()
    c.fill()
    if (selected || highlighted) {
      c.beginPath()
      c.arc(0, 0, 3, 0, Math.PI * 2)
      c.fillStyle = dark
      c.fill()
    }
    c.restore()
    if (y < size + 34 || this.canvas.clientHeight < 150 && !(selected && place.platform)) return
    if (!selected && (this.scale < 0.23 || this.selected.platform)) return
    const stop = place.platform
    const text = stop?.line.stops.find(([s]) => s === stop.s)?.[1] ?? place.name
    const measure = (font: string) => {
      c.font = font
      return c.measureText(text).width + 16
    }
    const room = this.canvas.clientWidth - 8
    let width = selected ? 0 : measure('600 12px Inter')
    let spot: number[] | undefined
    if (selected) {
      // A long name may only clear the zoom buttons in smaller type.
      for (const px of [15, 13, 12]) {
        width = measure('700 ' + px + 'px Inter')
        if (spot = this.labelSpot(x, y, size, width)) break
      }
      if (!spot) width = measure('700 15px Inter')
    }
    if (!spot) {
      if (width > room) return
      const cx = clamp(x, width / 2 + 4, room + 4 - width / 2)
      if (Math.abs(cx - x) > width / 2) return
      spot = [cx, y - size - 34]
    }
    const [cx, top] = spot
    c.fillStyle = selected ? dark : '#12191ad9'
    const left = cx - width / 2
    c.fillRect(left, top, width, 24)
    c.fillStyle = colors[place.type]
    c.fillText(text, cx, top + 12)
    if (selected) return { left, top, right: left + width, bottom: top + 24 }
  }

  // Where the selected place's name fits, clear of the zoom buttons.
  private labelSpot(x: number, y: number, size: number, width: number) {
    const { clientWidth, clientHeight } = this.canvas
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = this.magnify
    const cx = clamp(x, width / 2 + 4, clientWidth - width / 2 - 4)
    const beside = offsetLeft - width / 2 - 4
    const above = y - size - 34, below = y + size + 12
    if (width > clientWidth - 8) return
    const covered = (cx: number, top: number) => cx + width / 2 > offsetLeft - 2 && cx - width / 2 < offsetLeft + offsetWidth + 2 &&
      top < offsetTop + offsetHeight + 2 && top + 24 > offsetTop - 2
    return [[cx, above], [cx, below], [beside, above], [beside, below]].find(([cx, top]) => !covered(cx, top) &&
      cx >= width / 2 + 4 && Math.abs(cx - x) <= width / 2 && top + 24 <= clientHeight)
  }
}
