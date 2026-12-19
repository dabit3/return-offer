import './receipt.css'

function receipt(article: HTMLElement) {
  const path = '/api/fundraises/' + article.dataset.id
  const copy = article.querySelector<HTMLButtonElement>('#copy')!
  const output = article.querySelector('output')!
  const issue = article.querySelector<HTMLButtonElement>('#issue')
  const form = article.querySelector('form')
  const input = form?.querySelector('input')
  const button = issue ?? form!.querySelector('button')!

  copy.onclick = async () => {
    const link = location.origin + '/raise/' + article.dataset.id
    try {
      await navigator.clipboard.writeText(link)
      copy.textContent = 'Link copied'
    } catch {
      const field = document.createElement('input')
      field.readOnly = true
      field.setAttribute('aria-label', 'Fundraise link')
      field.value = link
      copy.replaceWith(field)
      field.select()
    }
  }

  async function check() {
    button.disabled = true
    output.value = ''
    try {
      const response = await fetch(path + (issue ? '/proof' : '/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input ? { code: input.value.trim() } : {}),
        signal: AbortSignal.timeout(6000),
      })
      if (!response.ok) throw new Error()
      const result = await response.json()
      if (issue) {
        output.value = result.code
        button.textContent = 'Replace code'
      } else {
        output.value = result.verified
          ? 'Verified. The code came from the browser that closed this round.'
          : 'Code invalid, expired or already used.'
        form!.reset()
      }
    } catch {
      output.value = 'Couldn’t check this raise. Refresh and try again.'
    } finally {
      button.disabled = false
    }
  }

  if (issue) issue.onclick = check
  if (form) form.onsubmit = event => {
    event.preventDefault()
    void check()
  }
  const details = article.querySelector('details')!
  details.ontoggle = () => {
    if (details.open) details.scrollIntoView({ block: 'nearest' })
  }
}

const article = document.querySelector<HTMLElement>('article[data-id]')
if (article) receipt(article)
