import type { Career } from './career'

export const rollSpeed = 46

export type Summary = Career['summary']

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
      ['Dev', 'Has a forecast. It’s fog.'],
      ['Mei', 'Never did read the deck'],
      ['Toni', 'Host, In Residence. Also lives there.'],
      ['Kim', 'Finally finished that rollback'],
      ['Carmen', 'Paid $500 and still got lunch twice'],
      ['Blake', savedBlake ? 'Last known good CEO' : 'Offboarded by the model'],
      ['The robotaxi', 'Left with the laptop. Twice.'],
      ['The sea lion', 'Still on the board'],
    ]],
    ['Made by', [
      ['Created by', 'Nader Dabit'],
      ['Voices', 'ElevenLabs'],
      ['Rendering', 'three.js'],
      ['Aerial imagery', 'USDA NAIP, via USGS'],
      ['Hand model', 'MakeHuman'],
      ['Typefaces', 'Barlow Condensed, Inter, IBM Plex Mono'],
    ]],
  ]
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag)
  node.textContent = text
  if (className) node.className = className
  return node
}

export function devinCredit() {
  const link = element('a', 'Built with ', 'devin-credit')
  link.href = 'https://devin.ai'
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.ariaDescription = 'Opens in a new tab'
  const logo = element('img')
  logo.src = import.meta.env.BASE_URL + 'art/devin.svg'
  logo.alt = 'Devin'
  link.append(logo)
  return link
}

export function creditsRoll(summary: Summary) {
  const sections = creditRows(summary).map(([heading, rows]) => {
    const section = element('section')
    const list = element('dl')
    for (const [name, text] of rows) list.append(element('dt', name), element('dd', text))
    section.append(element('h3', heading), list)
    return section
  })
  const logo = element('p', 'Return ', 'finish-logo')
  logo.append(element('em', 'Offer'))
  return [logo, ...sections, element('p', 'Thanks for playing.', 'finish-thanks')]
}

// The Career page's way back to the credits after leaving the finish screen.
export function creditsPanel(summary: Summary) {
  // Shares .score-runs so the D-pad can reach the button.
  const panel = element('fieldset', '', 'score-runs credits')
  panel.ariaLabel = 'Credits'
  const button = element('button', 'Roll credits')
  button.onclick = () => {
    const dialog = element('dialog')
    dialog.ariaLabel = 'Credits'
    const roll = element('div', '', 'finish-roll')
    roll.append(...creditsRoll(summary))
    const actions = element('div')
    const back = element('button', 'Back to Career')
    back.autofocus = true
    back.onclick = () => dialog.close()
    actions.append(back, devinCredit())
    dialog.append(roll, actions)
    dialog.onclose = () => dialog.remove()
    panel.append(dialog)
    dialog.showModal()
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) autoRoll(roll)
  }
  panel.append(element('p', 'Campaign complete.'), button)
  return panel
}

// Rolls until the player scrolls, by any means, or closes the dialog.
function autoRoll(roll: HTMLElement) {
  let at = 0
  let last = performance.now()
  const step = (now: number) => {
    if (!roll.isConnected || Math.abs(roll.scrollTop - at) > 2) return
    at = Math.min(at + rollSpeed * Math.min(Math.max(0, now - last), 100) / 1000, roll.scrollHeight - roll.clientHeight)
    last = now
    roll.scrollTop = at
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
