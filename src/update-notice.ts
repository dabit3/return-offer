export interface Interruption {
  // A replay restarts the mission in this tab. The others need a reload.
  kind: 'update' | 'restart' | 'replay'
  completed: number
  // The server resumes this attempt without counting the interruption as an error.
  forgiven: boolean
  // The server verified the whole campaign. Only the score link is missing here.
  finished?: boolean
}

export const unsavedFinish = 'Your latest progress wasn’t saved. Keep this tab open.'

export function interruptionText({ kind, completed, forgiven, finished: verified }: Interruption, finished: boolean, canReload = true) {
  if (verified) return { title: 'Your finish is verified', body: canReload ? 'Reload, then open Career to get your score link.' : unsavedFinish }
  const missions = completed === 1 ? '1 verified mission is' : completed + ' verified missions are'
  const safe = completed ? 'Your ' + missions + ' safe. ' : ''
  const again = 'start this mission again with the time already on its clock.' +
    (forgiven ? ' The restart won’t count as an error.' : ' The restart may count as one error.')
  if (kind === 'replay') return {
    title: forgiven ? 'The score server restarted' : 'The score server lost this mission',
    body: safe + 'To keep your run verified, you’ll ' + again,
  }
  if (!canReload) return { title: 'Verification stopped', body: safe + unsavedFinish }
  const reload = kind === 'update' ? 'Reload to get the new version and keep your verified run going. '
    : 'Reload to pick your verified run back up. '
  return {
    title: kind === 'update' ? 'The game just got an update' : 'Lost touch with the score server',
    body: safe + reload + (finished
      ? 'This finish is saved on this device, but it still needs one more play to be verified.'
      : 'You’ll ' + again),
    later: 'Prefer to keep playing? Your progress still saves here. After a reload, you can replay those missions to verify them.',
  }
}

export function showInterruption(notice: Interruption, finished: boolean, reload: (() => void) | undefined, later: () => void) {
  const text = interruptionText(notice, finished, !!reload)
  const dialog = document.createElement('dialog')
  dialog.className = 'update-notice'
  dialog.setAttribute('aria-labelledby', 'update-title')
  dialog.setAttribute('aria-describedby', 'update-body')
  const title = document.createElement('h2')
  title.id = 'update-title'
  title.textContent = text.title
  const body = document.createElement('p')
  body.id = 'update-body'
  body.textContent = text.body
  const actions = document.createElement('div')
  const stay = document.createElement('button')
  stay.textContent = 'Keep playing'
  stay.onclick = () => dialog.close()
  const go = document.createElement('button')
  go.className = 'primary'
  dialog.onclose = () => {
    dialog.remove()
    later()
  }
  if (notice.kind === 'replay' || !reload) {
    go.textContent = notice.kind === 'replay' ? 'Start again' : stay.textContent
    go.onclick = stay.onclick
    actions.append(go)
  } else {
    go.textContent = 'Reload now'
    go.onclick = () => {
      stay.disabled = go.disabled = true
      reload()
    }
    actions.append(stay, go)
  }
  dialog.append(title, body)
  if (text.later) {
    const hint = document.createElement('p')
    hint.textContent = text.later
    dialog.append(hint)
  }
  dialog.append(actions)
  document.body.append(dialog)
  dialog.showModal()
  // A key held for the mission must not answer the notice before it's read.
  stay.disabled = go.disabled = true
  setTimeout(() => {
    stay.disabled = go.disabled = false
    go.focus()
  }, 700)
  return dialog
}
