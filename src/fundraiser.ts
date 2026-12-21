import { dollars, openBook, takeBid } from './fundraising'
import type { Book, Result } from './fundraising'
import type { Milestone } from './meeting-seats'

const pick = (count: number) => Math.floor(Math.random() * count)

async function post(path: string, body: object) {
  const response = await fetch('./api/fundraises' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4000),
  })
  if (!response.ok) throw new Error('Fundraise unavailable')
  return response.json()
}

// Each pitch owns its own requests. Leaving or retrying a mission cannot apply
// a response to a later pitch, even if the network delivers them out of order.
export class Fundraiser {
  book: Book = { extra: 0, bonus: 0 }
  receipt?: string
  private requests = 0
  private online = true
  private queued: Promise<void>
  private id?: string
  private opened = 0

  get attemptId() { return this.online ? this.id : undefined }

  constructor(company: string) {
    this.queued = post('', { company }).then(result => {
      this.id = result.id
      this.opened = performance.now()
    }).catch(() => { this.online = false })
  }

  get elapsed() {
    return performance.now() - this.opened
  }

  get pending() {
    return this.requests > 0
  }

  play(...[step, choice]: [Milestone, string] | ['open'] | [number | 'sign', number]) {
    this.requests++
    const elapsed = this.elapsed
    this.queued = this.queued.then(async () => {
      if (this.online) {
        try {
          const result = await post('/' + this.id, { step, choice: choice ?? 0 })
          this.book = result.book
          this.receipt = result.receipt
        } catch {
          this.online = false
        }
      }
      if (!this.online) {
        if (step === 'open') this.book = openBook(pick)
        if (typeof step === 'number') this.book = takeBid(this.book, choice, elapsed, pick)
      }
      this.opened = performance.now()
      this.requests--
    })
  }
}

function shareRow(result: Result, label: string) {
  const row = document.createElement('div')
  const title = document.createElement('div')
  const detail = document.createElement('small')
  title.textContent = dollars(result.cash)
  detail.textContent = label + '   /   ' + result.company + '   /   Rank #' + result.rank
  title.append(detail)
  row.append(title, ...shareActions('./raise/' + result.id, 'View receipt', 'Fundraise link'))
  return row
}

export function shareActions(url: string, label: string, description: string) {
  const view = document.createElement('a')
  const copy = document.createElement('button')
  view.href = url
  view.textContent = label
  view.target = '_blank'
  view.rel = 'noopener noreferrer'
  copy.className = 'primary'
  copy.textContent = 'Copy link'
  copy.setAttribute('aria-live', 'polite')
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(view.href)
      copy.textContent = 'Copied'
    } catch {
      const input = document.createElement('input')
      input.setAttribute('aria-label', description)
      input.readOnly = true
      input.value = view.href
      copy.replaceWith(input)
      input.select()
    }
  }
  return [view, copy]
}

export function fundingPanel(best: number, receipt?: string) {
  const panel = document.createElement('section')
  panel.className = 'fundraising'
  const summary = document.createElement('p')
  const personal = 'Personal best   ' + dollars(best)
  summary.textContent = personal + '   ·   Checking results…'
  panel.append(summary)
  // Only the server can label a result verified or return its public URL.
  const query = receipt ? '?receipt=' + receipt : ''
  fetch('./api/fundraises' + query, { signal: AbortSignal.timeout(5000) }).then(async response => {
    if (!response.ok) throw new Error()
    const results: { current?: Result, best?: Result } = await response.json()
    if (results.current && results.current.id !== results.best?.id) {
      panel.append(shareRow(results.current, 'Verified raise'))
    }
    if (results.best) panel.append(shareRow(results.best, 'Verified best'))
    if (results.current && results.best && results.best.cash >= best) summary.remove()
    else summary.textContent = personal + ' on this device   ·   Replay The Lead Investor online to verify a new raise.'
  }).catch(() => {
    summary.textContent = personal + ' on this device   ·   Reopen Career online to check for verified results.'
  })
  return panel
}
