export const saveName = 'return-offer.progress.v1'
export const runPrefix = saveName + '.run.'
export const activeRun = 'return-offer.active-run.v1'
export const historyVersion = 'return-offer.history-version.v1'
export const walletKey = 'return-offer.wallet.v1'
export const unsavedNotice = 'Storage unavailable. Progress lasts for this session.'
const initialVersion = '0000000000000'

export function currentVersion(storage: Pick<Storage, 'getItem'> = localStorage) {
  const version = storage.getItem(historyVersion)
  return version === initialVersion ? null : version
}

export const recordKeys = {
  deckDrop: 'return-offer.deck-drop.best.v1',
  ferryDash: 'return-offer.ferry-dash.best.v1',
  lombard: 'return-offer.lombard-trial.best.v1',
  zeroDisengagement: 'return-offer.zero-disengagement.best.v1',
  drift: 'return-offer.twin-peaks-drift.best.v1',
  slalom: 'return-offer.scooter-slalom.v1',
  jumps: 'return-offer.stunt-jumps.v1',
}

function historyKeys() {
  const keys = [saveName, saveName + '.clear', activeRun, walletKey, ...Object.values(recordKeys)]
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(runPrefix) && /^\d+(?:\.clear)?$/.test(key.slice(runPrefix.length))) keys.push(key)
  }
  return keys
}

export async function eraseHistory(version: string | null) {
  if (currentVersion() !== version) throw new Error('Reload to use the latest save.')
  // Reserve the fixed-size marker before deleting anything on the server.
  // Writing the initial version doesn't invalidate saves in other tabs.
  localStorage.setItem(historyVersion, version ?? initialVersion)
  const response = await fetch('./api/history/erase', {
    method: 'POST', mode: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'erase' }), signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok || (await response.json()).erased !== true) throw new Error('History unavailable')
  // Another tab may already have erased history and started a new game.
  if (currentVersion() !== version) return
  const keys = historyKeys()
  localStorage.setItem(historyVersion, String(Date.now()).padStart(initialVersion.length, '0'))
  for (const key of keys) localStorage.removeItem(key)
}

export function confirmErase(panel: HTMLElement, erase: () => Promise<void>) {
  const dialog = document.createElement('dialog')
  dialog.setAttribute('aria-labelledby', 'erase-title')
  dialog.setAttribute('aria-describedby', 'erase-scope')
  const title = document.createElement('h2')
  title.id = 'erase-title'
  title.textContent = 'Erase history and restart?'
  const scope = document.createElement('p')
  scope.id = 'erase-scope'
  scope.textContent = 'This permanently deletes all Return Offer saves, runs, free-roam cash and personal bests in this browser profile, ' +
    'plus its server campaigns and fundraising receipts. Receipt links will stop working. ' +
    'Shared signed score links stay valid. Other players and settings aren’t affected.'
  const status = document.createElement('p')
  status.ariaLive = 'polite'
  const actions = document.createElement('div')
  const cancel = document.createElement('button')
  cancel.autofocus = true
  cancel.textContent = 'Cancel'
  cancel.onclick = () => dialog.close()
  const confirm = document.createElement('button')
  confirm.className = 'erase'
  confirm.textContent = 'Erase and restart'
  confirm.onclick = async () => {
    cancel.disabled = confirm.disabled = true
    status.textContent = 'Erasing history…'
    try {
      await erase()
      location.reload()
    } catch {
      status.textContent = 'Couldn’t finish erasing history. Check your connection and browser storage, then try again.'
      cancel.disabled = confirm.disabled = false
      cancel.focus()
    }
  }
  dialog.oncancel = event => { if (cancel.disabled) event.preventDefault() }
  dialog.onclose = () => dialog.remove()
  actions.append(cancel, confirm)
  dialog.append(title, scope, status, actions)
  panel.append(dialog)
  dialog.showModal()
}
