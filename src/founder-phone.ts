import { heatGuide } from './virality-heat'
import { isTyping } from './controls'
import { unsavedNotice } from './player-history'
import wireReaction from './sf-wire-reaction.webp'

export type PhoneContext = {
  opening: boolean
  mission: boolean
  dialogue: boolean
  viewer: boolean
  photo: boolean
  menu: boolean
  loading: boolean
}

export class PhoneState {
  open = false

  sync(context: PhoneContext) {
    const available = !Object.values(context).some(Boolean)
    if (!available) this.open = false
    return available
  }

  toggle(context: PhoneContext) {
    if (this.sync(context)) this.open = !this.open
    return this.open
  }
}

export type WireProgress = {
  rank: string
  completed: number
  total: number
  district: string
  heat: number
  jump?: number
  matcha?: { district: string, active: boolean }
  hustles: readonly { name: string, best?: number }[]
}

export type Garage = {
  cash: number
  rides: number
  stored: boolean
  onDuty: boolean
  items: readonly { id: string, name: string, detail: string, price: number, paint?: number, owned: boolean, equipped: boolean }[]
}

type WirePost = {
  source: string
  headline: string
  detail?: string
  reply?: { source: string, image: { src: string, alt: string } }
}

export function wirePosts({ rank, completed, total, district, heat, jump, hustles, matcha }: WireProgress): WirePost[] {
  const records = hustles.flatMap(({ name, best }) => best === undefined ? [] : [name + ' ' + best.toFixed(2) + ' s'])
  return [
    ...(matcha ? [{ source: '@matchacap', headline: matcha.active
      ? matcha.district + ' pop-up puts founder in FOUNDER MODE. Pre-revenue velocity jumps 25%.'
      : 'FOUNDER MODE wears off in ' + matcha.district + '. Investors downgrade outlook to “walking.”' }] : []),
    { source: '@blockcaptable', headline: district + ' founder: “Sidewalks were always meant to be freemium.”',
      reply: { source: '@bayareabystander',
        image: { src: wireReaction, alt: 'Cartoon of a man clinging to a giant bomb over a map of San Francisco.' } } },
    { source: 'Hacker Noise', headline: 'Ask HN: Is ' + rank + ' senior enough to delete the standup? (' + completed + '/' + total + ' missions shipped)' },
    { source: '@theheatmap', headline: heat
      ? heat + (heat === 1 ? ' star' : ' stars') + ' of Virality Heat. “Not an incident,” says the incident’s PR team.'
      : '0 stars of Virality Heat. Founder pivots to being offline; investors seek clarification.',
      detail: heatGuide + ' At 3 stars, a press drone follows you.' },
    { source: '@gradeventures', headline: jump === undefined
      ? 'Pre-flight startup still on the ground. Hill-jump deck calls this “pre-altitude.”'
      : jump.toFixed(1) + ' m of hill-jump airtime. Founder calls it runway; CFO insists it was burn.' },
    { source: '@gigcapital', headline: records.length
      ? 'Founder posts side-hustle PBs; board asks if seconds are recurring revenue.'
      : 'No side-hustle times on file. Investor memo lists revenue as “pre-stopwatch.”',
    detail: records.join(' · ') },
  ]
}

export type PhoneAction = 'rides' | 'valet' | 'weather' | 'radio' | 'photo' | 'tracker'
const dollars = (value: number) => '$' + value.toLocaleString('en-US')
const time = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit', hour12: false })

export class FounderPhone {
  private readonly state = new PhoneState()
  private readonly button = document.querySelector<HTMLButtonElement>('#phone-launch')!
  private readonly panel = document.querySelector<HTMLElement>('#founder-phone')!
  private readonly feed = this.panel.querySelector<HTMLElement>('.phone-feed')!
  private readonly clock = this.panel.querySelector('time')!
  private readonly valet = this.panel.querySelector<HTMLButtonElement>('[data-app=valet]')!
  private readonly radio = this.panel.querySelector<HTMLButtonElement>('[data-app=radio]')!
  private readonly weather = this.panel.querySelector('[data-app=weather] small')!
  private readonly toast = document.querySelector<HTMLElement>('#phone-toast')!
  private readonly rides = this.panel.querySelector<HTMLButtonElement>('[data-app=rides]')!
  private readonly garageButton = this.panel.querySelector<HTMLButtonElement>('[data-app=garage]')!
  private readonly heading = this.panel.querySelector('h3')!
  private readonly tag = this.panel.querySelector('.phone-tag')!
  private shopping = false
  private feedKey = ''
  private toastTimer?: number

  constructor(private readonly canvas: HTMLCanvasElement, private readonly context: () => PhoneContext,
    private readonly onOpen: (open: boolean) => void, onAction: (action: PhoneAction) => void,
    private readonly onBuy: (id: string) => void) {
    this.button.onclick = () => this.render(this.state.toggle(this.context()), true)
    this.panel.querySelector<HTMLButtonElement>('.phone-close')!.onclick = () => this.close()
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>('[data-app]')) {
      button.onclick = () => {
        if (!this.state.sync(this.context()) || !this.open) return this.sync()
        if (button.dataset.app === 'garage') {
          this.shopping = !this.shopping
          this.feed.scrollTop = 0
        } else onAction(button.dataset.app as PhoneAction)
      }
    }
    window.addEventListener('keydown', e => {
      if (e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return
      if (!this.open) {
        const focus = document.activeElement
        if (e.code !== 'Tab' || e.shiftKey || (focus && focus !== document.body && focus !== this.canvas) ||
          !this.state.sync(this.context())) return
      }
      if (this.open && !e.repeat && ['KeyM', 'KeyP', 'KeyJ'].includes(e.code)) {
        this.close()
        return
      }
      e.stopImmediatePropagation()
      // A held Enter would press Rides twice and confirm its own warning.
      if (e.repeat && e.key === 'Enter') e.preventDefault()
      else if (e.code === 'Tab' || e.code === 'Escape') {
        e.preventDefault()
        if (!e.repeat) this.render(e.code === 'Tab' && this.state.toggle(this.context()), true)
      } else if (e.code.startsWith('Arrow')) {
        e.preventDefault()
        const buttons = [this.feed, ...this.panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
        const i = buttons.indexOf(document.activeElement as HTMLElement)
        const step = e.code === 'ArrowLeft' || e.code === 'ArrowUp' ? -1 : 1
        buttons[i < 0 ? 0 : (i + step + buttons.length) % buttons.length].focus()
      } else if (e.code === 'PageDown' || e.code === 'PageUp') {
        e.preventDefault()
        const viewport = this.panel.scrollHeight > this.panel.clientHeight ? this.panel : this.feed
        viewport.scrollBy(0, (e.code === 'PageUp' ? -1 : 1) * viewport.clientHeight * .8)
      }
    }, { capture: true })
  }

  get open() { return this.state.open }

  sync(touch?: boolean, driving?: boolean) {
    const available = this.state.sync(this.context())
    if (!available) {
      this.render(false, false)
      this.toast.textContent = ''
    }
    if (touch !== undefined && driving !== undefined) {
      for (const item of [this.panel, this.button, this.toast]) {
        item.classList.toggle('phone-touch', touch)
        item.classList.toggle('phone-driving', driving)
      }
    }
    this.button.hidden = !available || this.open
  }

  close(restoreFocus = true) {
    this.render(false, restoreFocus)
  }

  notify(message: string) {
    window.clearTimeout(this.toastTimer)
    this.toast.textContent = message
    this.toastTimer = window.setTimeout(() => { this.toast.textContent = '' }, 4200)
  }

  update(progress: WireProgress, mood: string, radio: boolean, canValet: boolean, garage: Garage) {
    if (!this.open) return
    const current = time.format(Date.now())
    if (this.clock.textContent !== current) this.clock.textContent = current
    if (this.weather.textContent !== mood) this.weather.textContent = mood
    const checked = String(radio)
    if (this.radio.getAttribute('aria-pressed') !== checked) this.radio.setAttribute('aria-pressed', checked)
    if (this.valet.disabled === canValet) this.valet.disabled = !canValet
    const label = (button: HTMLElement, pressed: boolean, text: string) => {
      if (button.getAttribute('aria-pressed') !== String(pressed)) button.setAttribute('aria-pressed', String(pressed))
      const small = button.querySelector('small')!
      if (small.textContent !== text) small.textContent = text
    }
    label(this.rides, garage.onDuty, garage.onDuty ? 'On duty' : 'Drive for cash')
    label(this.garageButton, this.shopping, dollars(garage.cash) + ' to spend')
    if (this.shopping) return this.showGarage(garage)
    if (this.heading.textContent !== 'SF Wire') {
      this.heading.textContent = 'SF Wire'
      this.tag.textContent = 'LIVE FEED'
    }
    const posts = wirePosts(progress)
    const key = JSON.stringify(posts)
    if (key === this.feedKey) return
    this.feedKey = key
    this.feed.replaceChildren(...posts.map(({ source, headline, detail, reply }) => {
      const entry = document.createElement('li')
      const byline = document.createElement('span')
      byline.textContent = source
      const title = document.createElement('strong')
      title.textContent = headline
      entry.append(byline, title)
      if (detail) {
        const metrics = document.createElement('p')
        metrics.textContent = detail
        entry.append(metrics)
      }
      if (reply) {
        const reaction = document.createElement('div')
        reaction.className = 'phone-reply'
        const replyByline = document.createElement('span')
        replyByline.textContent = reply.source + ' · Reply'
        const image = document.createElement('img')
        image.alt = reply.image.alt
        image.loading = 'lazy'
        image.width = image.height = 144
        image.src = reply.image.src
        reaction.append(replyByline, image)
        entry.append(reaction)
      }
      return entry
    }))
  }

  private showGarage(garage: Garage) {
    const key = JSON.stringify(garage)
    if (key === this.feedKey) return
    this.feedKey = key
    this.heading.textContent = 'Garage'
    this.tag.textContent = dollars(garage.cash) + ' TO SPEND · ' + garage.rides + (garage.rides === 1 ? ' RIDE' : ' RIDES')
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.item
    const source = document.createElement('li')
    const hint = document.createElement('p')
    hint.textContent = 'Spend cash from rides, side jobs, timed routes and first visits to new places. Career earnings are separate and can’t be spent here.'
    source.append(hint)
    if (!garage.stored) {
      const warning = document.createElement('p')
      warning.className = 'phone-warning'
      warning.textContent = unsavedNotice
      source.prepend(warning)
    }
    this.feed.replaceChildren(source, ...garage.items.map(({ id, name, detail, price, paint, owned, equipped }) => {
      const entry = document.createElement('li')
      entry.className = 'phone-item'
      if (paint !== undefined) {
        const swatch = document.createElement('i')
        swatch.style.background = '#' + paint.toString(16).padStart(6, '0')
        entry.append(swatch)
      }
      const about = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = name
      const note = document.createElement('p')
      note.textContent = detail
      about.append(title, note)
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.item = id
      button.textContent = !owned ? dollars(price) : paint === undefined ? 'Owned' : equipped ? 'Remove' : 'Use'
      button.setAttribute('aria-label', (owned ? button.textContent : 'Buy for ' + dollars(price)) + ' · ' + name)
      button.disabled = owned ? paint === undefined : garage.cash < price
      button.onclick = () => this.onBuy(id)
      entry.append(about, button)
      return entry
    }))
    if (focused) {
      const button = this.feed.querySelector<HTMLButtonElement>('[data-item="' + focused + '"]')
      const target = button?.disabled ? this.garageButton : button
      target?.focus({ preventScroll: true })
    }
  }

  private render(open: boolean, restoreFocus: boolean) {
    this.state.open = open
    if (this.panel.hidden === !open) return
    this.panel.hidden = !open
    this.button.hidden = open || !this.state.sync(this.context())
    this.button.setAttribute('aria-expanded', String(open))
    this.onOpen(open)
    if (open) {
      this.feed.scrollTop = this.panel.scrollTop = 0
      this.panel.querySelector<HTMLButtonElement>('.phone-close')!.focus({ preventScroll: true })
    } else if (restoreFocus || this.panel.contains(document.activeElement)) this.canvas.focus({ preventScroll: true })
  }
}
