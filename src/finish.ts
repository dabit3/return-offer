import './finish.css'
import type { PerspectiveCamera } from 'three'
import type { BetterRun, Career } from './career'
import type { Controls } from './controls'
import { dealSplit } from './deal'
import { dollars } from './fundraising'
import { clamp, smoothstep } from './math'

// Taps left over from ringing the bell must not press a button that just appeared.
const guard = 1
const rollSpeed = 46

type Summary = Career['summary']

export function endingCopy({ outcome, terms }: Pick<Summary, 'outcome' | 'terms'>) {
  if (!outcome) return { title: 'Return offer delivered', detail: 'Asha starts with equity.' }
  const sold = outcome === 'acquired'
  const title = sold ? 'Acquired by Apex' : 'Still independent'
  const deal = sold ? 'Strategic exit.' : 'Series B signed.'
  if (!terms) return { title, detail: deal }
  const { founder, team, teamDays } = dealSplit(outcome, terms)
  return {
    title, detail: deal + ' You took ' + dollars(founder) + '. The team ' +
      (teamDays ? 'waits ' + teamDays + ' days for ' : 'got ') + dollars(team) + (teamDays ? '.' : ' today.'),
  }
}

export function creditRows({ rank, savedBlake, fastest, toughest, clean, scored }: Summary): [string, [string, string][]][] {
  const run: [string, string][] = [['Clean clears', clean + ' of ' + scored]]
  if (fastest) run.unshift(['Fastest clear', fastest.name + '  ·  ' + fastest.time])
  if (toughest) run.push(['Hardest lesson', toughest.name + '  ·  ' + toughest.errors + (toughest.errors === 1 ? ' error' : ' errors')])
  return [
    ['Your run', run],
    ['Cast', [
      ['Miles Chen', 'Engineering intern to ' + rank.toLowerCase().replace(/\b(ai|series [ab])\b/g, word =>
        word === 'ai' ? 'AI' : 'Series ' + word.at(-1)!.toUpperCase())],
      ['Priya', 'Has another call'],
      ['Asha', 'Return offer, with equity'],
      ['Gabe', 'Hired Miles. Put him on call.'],
      ['Casey', '99% accurate. Seated the sea lion.'],
      ['Dev', 'Last extension cord'],
      ['Mei', 'Asked for the transcript'],
      ['Toni', 'Host, In Residence. Also lives there.'],
      ['Kim', 'Still has your take-home'],
      ['Carmen', 'Paid $500. Expected one delivery.'],
      ['Blake', savedBlake ? 'Last known good chief executive' : 'Offboarded by the model'],
      ['The robotaxi', 'Left with the laptop. Twice.'],
      ['The sea lion', 'Still on the board'],
    ]],
    ['Made by', [
      ['Created by', 'Nader Dabit'],
      ['Built with', 'Devin'],
      ['Voices', 'ElevenLabs'],
      ['Rendering', 'three.js'],
      ['Aerial imagery', 'USDA NAIP, via USGS'],
      ['Hand model', 'MakeHuman'],
      ['Typefaces', 'Barlow Condensed, Inter, IBM Plex Mono'],
    ]],
  ]
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag)
  node.textContent = text
  if (className) node.className = className
  return node
}

// Stays over the bell shot until the player leaves it. The world keeps running behind.
export class Finish {
  private root = document.querySelector<HTMLElement>('#finish')!
  private results = this.root.querySelector<HTMLElement>('.finish-results')!
  private credits = this.root.querySelector<HTMLElement>('.finish-credits')!
  private roll = this.credits.querySelector<HTMLElement>('.finish-roll')!
  private hint = this.root.querySelector<HTMLElement>('.finish-hint')!
  private points?: HTMLElement
  private score = 0
  private age = 0
  private scroll = 0
  private rolling = false
  private pushed = false
  private focused?: HTMLElement

  constructor(private leave: () => void, private openCareer: () => void) {
    this.root.addEventListener('click', event => {
      const action = (event.target as HTMLElement).closest('button')?.dataset.finish
      if (action === 'credits') this.show(true)
      else if (action === 'results') this.show(false)
      else if (action === 'career') this.openCareer()
      else if (action === 'leave') this.leave()
    })
    this.root.addEventListener('keydown', event => {
      if (event.target instanceof HTMLInputElement && event.code === 'Escape') event.target.blur()
    })
    for (const type of ['wheel', 'pointerdown'] as const) {
      this.roll.addEventListener(type, () => { this.rolling = false }, { passive: true })
    }
  }

  get visible() { return !this.root.hidden }

  open(career: Career, first: boolean, better?: BetterRun) {
    const { summary } = career
    const { title, detail } = endingCopy(summary)
    const { score, scored, missions, time, errors, earned, bonus } = summary
    this.score = score
    const find = (name: string) => this.results.querySelector<HTMLElement>('.finish-' + name)!
    find('title').textContent = title
    find('detail').textContent = detail
    this.points = find('points')
    find('score').setAttribute('aria-label', 'Final score ' + score.toLocaleString('en-US') + ' points')
    find('stats').replaceChildren(...[['Active time', time], ['Errors', String(errors)], ['Earned', dollars(earned)]]
      .map(([label, value]) => {
        const stat = element('dl')
        stat.append(element('dt', label), element('dd', value))
        return stat
      }))
    find('note').textContent = scored < missions
      ? scored + '/' + missions + ' missions scored. Earlier clears on this save have no recorded time.'
      : first ? 'Includes ' + dollars(bonus) + ' score bonus' : 'Replay finished. Your campaign score is unchanged.'
    find('better').textContent = first && better ? better.label + ': ' + better.gain.replace(/ +/g, ' ') : ''
    const sharing = career.campaign.panel(career)
    find('share').replaceChildren(...(sharing ? [sharing] : []))
    if (sharing && !career.isScoreRun) void career.campaign.uploaded.then(() => {
      if (sharing.querySelector('a')) return
      const button = element('button', 'Start a verified run')
      button.dataset.finish = 'career'
      const row = element('div')
      row.append(button)
      sharing.append(row)
    })
    this.fillCredits(summary)
    this.root.hidden = false
    this.root.inert = true
    this.age = 0
    this.pushed = true
    this.show(false)
    this.count()
  }

  close() {
    this.root.hidden = true
    this.focused = undefined
  }

  // The pause menu opens on top. Keep Tab and screen readers off the buttons under it until the next frame().
  cover() {
    this.root.inert = true
  }

  private fillCredits(summary: Summary) {
    const sections = creditRows(summary).map(([heading, rows]) => {
      const section = element('section')
      const list = element('dl')
      for (const [name, text] of rows) list.append(element('dt', name), element('dd', text))
      section.append(element('h3', heading), list)
      return section
    })
    const logo = element('p', 'Return ', 'finish-logo')
    logo.append(element('em', 'Offer'))
    this.roll.replaceChildren(logo, ...sections, element('p', 'Thanks for playing.', 'finish-thanks'))
  }

  private show(credits: boolean) {
    this.results.hidden = credits
    this.credits.hidden = !credits
    this.focused = undefined
    if (!credits) return
    this.scroll = this.roll.scrollTop = 0
    this.rolling = !matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  private get choices() {
    const page = this.credits.hidden ? this.results : this.credits
    return [...page.querySelectorAll<HTMLElement>('button, a, input')]
  }

  private focus(target?: HTMLElement) {
    this.focused = target
    target?.focus()
  }

  private count() {
    const shown = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : smoothstep(.7, 2.3, this.age)
    this.points!.textContent = Math.round(this.score * shown).toLocaleString('en-US')
  }

  frame(controls: Controls, dt: number) {
    this.age += dt
    if (this.age < 3) this.count()
    if (this.age < guard) return
    this.root.inert = false
    const hint = controls.touch ? '' : controls.gamepad ? 'D-pad  choose   ·   A  select   ·   Menu  back'
      : 'A D or ← →  choose   ·   E  select   ·   Esc  back'
    if (this.hint.textContent !== hint) this.hint.textContent = hint

    const { activeElement } = document
    const { choices } = this
    if (!activeElement || activeElement === document.body || activeElement.id === 'hud') {
      const kept = this.focused && choices.includes(this.focused) ? this.focused : undefined
      this.focus(kept ?? choices.find(choice => choice.matches('.primary')) ?? choices[0])
    } else if (this.root.contains(activeElement)) this.focused = activeElement as HTMLElement

    if (controls.pressed('Escape') || controls.gamepadMenu || (controls.gamepad && controls.pressed('KeyB'))) {
      if (this.credits.hidden) this.leave()
      else this.show(false)
      return
    }
    if (controls.pressed('KeyE')) {
      this.focused?.click()
      return
    }
    const pad = controls.gamepadAtlasInput
    const reading = !this.credits.hidden
    const [side, forward] = controls.gamepad ? [controls.side, controls.forward] : [0, 0]
    const push = reading || Math.abs(side) > Math.abs(forward) ? side : -forward
    const flicked = Math.abs(push) > .5 && !this.pushed
    this.pushed = Math.abs(push) > (this.pushed ? .3 : .5)
    const previous = controls.pressed('KeyA', 'ArrowLeft') || pad === 'previousTab' || (flicked && push < 0) ||
      (!reading && (controls.pressed('KeyW', 'ArrowUp') || pad === 'previous'))
    const next = controls.pressed('KeyD', 'ArrowRight') || pad === 'nextTab' || (flicked && push > 0) ||
      (!reading && (controls.pressed('KeyS', 'ArrowDown') || pad === 'next'))
    if (previous !== next && choices.length) {
      const index = choices.indexOf(this.focused!)
      this.focus(choices[(index + (next ? 1 : -1) + choices.length) % choices.length])
    }
    if (reading) this.rollCredits(controls, dt)
  }

  private rollCredits(controls: Controls, dt: number) {
    const { roll } = this
    const pad = controls.gamepadAtlasInput
    const nudge = pad === 'next' ? 120 : pad === 'previous' ? -120 : -controls.forward * dt * 420
    if (nudge) this.rolling = false
    // scrollTop rounds to pixels. Keep the fraction, but follow a wheel or finger.
    if (!this.rolling && Math.abs(roll.scrollTop - this.scroll) > 2) this.scroll = roll.scrollTop
    this.scroll = clamp(this.scroll + (this.rolling ? rollSpeed * dt : nudge), 0, roll.scrollHeight - roll.clientHeight)
    if (this.rolling || nudge) roll.scrollTop = this.scroll
  }

  // Slide the bell shot out from behind the panel on wide screens.
  frameShot(camera: PerspectiveCamera) {
    const t = smoothstep(0, 1.4, this.age)
    // Slide the whole ceremony into the space above the panel, or pull back to fit it beside.
    if (camera.aspect < 1.2) return camera.setViewOffset(camera.aspect, 1, 0, .24 * t, camera.aspect, 1)
    const zoom = 1 + .34 * t
    camera.setViewOffset(camera.aspect, 1, -.51 * camera.aspect * t, (1 - zoom) / 2, camera.aspect * zoom, zoom)
  }
}
