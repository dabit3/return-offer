import { dollars } from '../src/fundraising.ts'
import type { Receipt } from './ledger.ts'

const owner = `
  <p>Only this browser can generate a code for this raise. Send the code privately to the organizer. It works once and expires in 10 minutes.</p>
  <button id="issue" type="button">Get one-time code</button>`

const viewer = `
  <p>Ask the player for a one-time code from their original browser. A successful check uses the code.</p>
  <form>
    <input name="code" required pattern="[0-9a-fA-F]{16}" maxlength="16" placeholder="16-character code" aria-label="One-time code" autocomplete="off" spellcheck="false">
    <button>Check code</button>
  </form>`

// All values come from the ledger. Company is limited to the game's preset names.
function content(result: Receipt) {
  const { id, company, cash, lead, equity, checks, bonus, owned, rank, closed } = result
  const date = new Date(closed).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
  return `
    <article data-id="${id}">
      <div class="verified"><span aria-hidden="true">✓</span> Verified seed round</div>
      <h1>${dollars(cash)}</h1>
      <p class="company">${company}, Inc. <span>·</span> ${100 - equity}% founder ownership</p>
      <dl>
        <div><dt>Lead investor</dt><dd>${dollars(lead)}</dd></div>
        <div><dt>Other investors</dt><dd>${dollars(checks)}</dd></div>
        <div><dt>Speed bonus</dt><dd>${dollars(bonus)}</dd></div>
      </dl>
      <div class="meta">
        <strong>Rank #${rank.toLocaleString('en-US')}</strong>
        <time datetime="${new Date(closed).toISOString()}">${date}</time>
        <span>Run ${id.slice(0, 8)}</span>
      </div>
      <button id="copy" type="button" aria-live="polite">Copy fundraise link</button>
      <details>
        <summary>${owned ? 'Prove this raise is yours' : 'Verify a giveaway entry'}</summary>
        ${owned ? owner : viewer}
        <output aria-live="polite"></output>
      </details>
    </article>`
}

export function renderReceipt(template: string, result?: Receipt) {
  const title = result ? result.company + ' raised ' + dollars(result.cash) : 'Fundraise unavailable'
  const body = result ? content(result) : `
    <article>
      <h1 class="missing">Fundraise unavailable</h1>
      <p>Check the link or ask the founder for a new copy.</p>
    </article>`
  return template.replaceAll('__TITLE__', title + ' · Return Offer').replace('__RECEIPT__', body)
}
