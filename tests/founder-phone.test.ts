import { afterEach, describe, expect, it, vi } from 'vitest'
import { FounderPhone, PhoneState, wirePosts, type PhoneContext } from '../src/founder-phone'

afterEach(() => vi.unstubAllGlobals())

const roam: PhoneContext = {
  opening: false, mission: false, dialogue: false, viewer: false, photo: false, menu: false, loading: false,
}

describe('Founder Phone state', () => {
  it('opens and closes in free roam', () => {
    const phone = new PhoneState()
    expect(phone.toggle(roam)).toBe(true)
    expect(phone.toggle(roam)).toBe(false)
  })

  it.each(Object.keys(roam))('suppresses the phone during %s and does not reopen on return', blocker => {
    const phone = new PhoneState()
    phone.toggle(roam)
    expect(phone.sync({ ...roam, [blocker]: true })).toBe(false)
    expect(phone.open).toBe(false)
    expect(phone.toggle({ ...roam, [blocker]: true })).toBe(false)
    expect(phone.sync(roam)).toBe(true)
    expect(phone.open).toBe(false)
  })
})

it('leaves Tab alone on other HUD controls, opens from the game, closes from the phone and ignores a held Enter', () => {
  const canvas = { focus: vi.fn() }
  const body = {}
  const launcher = { setAttribute: vi.fn() }
  const close = { focus: vi.fn() }
  const panel = { hidden: true, querySelector: (selector: string) => selector === '.phone-close' ? close : {},
    querySelectorAll: () => [], contains: () => false }
  const document = { body, activeElement: launcher as object, querySelector: (selector: string) =>
    selector === '#founder-phone' ? panel : launcher }
  const addEventListener = vi.fn()
  vi.stubGlobal('document', document)
  vi.stubGlobal('window', { addEventListener })
  const phone = new FounderPhone(canvas as unknown as HTMLCanvasElement, () => roam, vi.fn(), vi.fn(), vi.fn())
  const onKeydown = addEventListener.mock.calls[0][1]
  const pressTab = () => {
    const event = { code: 'Tab', target: document.activeElement, preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() }
    onKeydown(event)
    return event.preventDefault
  }
  expect(pressTab()).not.toHaveBeenCalled()
  expect(phone.open).toBe(false)
  document.activeElement = body
  expect(pressTab()).toHaveBeenCalledOnce()
  expect(phone.open).toBe(true)
  document.activeElement = close
  for (const repeat of [false, true]) {
    const enter = { code: 'Enter', key: 'Enter', repeat, target: close, preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() }
    onKeydown(enter)
    expect(enter.preventDefault).toHaveBeenCalledTimes(repeat ? 1 : 0)
  }
  expect(pressTab()).toHaveBeenCalledOnce()
  expect(phone.open).toBe(false)
})

it.each([[true, false], [false, true]])('warns in the Garage only while cash is not being saved (saved: %s)', (stored, warned) => {
  class Element {
    children: Element[] = []
    dataset: Record<string, string> = {}
    style = {}
    className = ''
    textContent = ''
    append(...items: Element[]) { this.children.push(...items) }
    prepend(...items: Element[]) { this.children.unshift(...items) }
    replaceChildren(...items: Element[]) { this.children = items }
    setAttribute() {}
    get text(): string { return this.textContent + this.children.map(child => child.text).join(' ') }
  }
  vi.stubGlobal('document', { activeElement: null, createElement: () => new Element() })
  const feed = new Element()
  const phone = Object.assign(Object.create(FounderPhone.prototype), { feed, heading: new Element(), tag: new Element() })
  phone.showGarage({ cash: 50, rides: 0, stored, onDuty: false, items: [] })
  expect(feed.text.includes('Storage unavailable. Progress lasts for this session.')).toBe(warned)
})

describe('SF Wire', () => {
  it('threads the meme reaction under the local founder’s cringe post', () => {
    const posts = wirePosts({ rank: 'Intern', completed: 0, total: 25, district: 'North Beach', heat: 0, hustles: [] })
    expect(posts.filter(post => post.reply)).toEqual([{
      source: '@blockcaptable',
      headline: 'North Beach founder: “Sidewalks were always meant to be freemium.”',
      reply: {
        source: '@bayareabystander',
        image: { src: expect.stringMatching(/sf-wire-reaction\.webp$/), alt: expect.stringContaining('San Francisco') },
      },
    }])
  })

  it('writes fresh headlines based on progress and live location instead of fixed records', () => {
    const fresh = { rank: 'Intern', completed: 0, total: 25, district: 'Presidio', heat: 0, hustles: [] }
    const first = wirePosts(fresh)
    expect(first.map(post => post.headline).join(' ')).toContain('Intern')
    expect(first.map(post => post.headline).join(' ')).toContain('No side-hustle times')
    const next = wirePosts({
      ...fresh, rank: 'Founder', district: 'North Beach', completed: 12, heat: 3, jump: 26.24,
      hustles: [
        { name: 'Deck Drop', best: 19.628 }, { name: 'Scooter Slalom' }, { name: 'Coffee Run', best: 14.24 },
      ],
    })
    const headlines = next.map(post => post.headline).join(' ')
    for (const value of ['Founder', 'North Beach', '12/25', '3 stars', '26.2 m']) expect(headlines).toContain(value)
    expect(next.find(post => post.source === '@gigcapital')?.detail).toBe('Deck Drop 19.63 s · Coffee Run 14.24 s')
    expect(wirePosts({ ...fresh, heat: 1 })[2].headline).toContain('1 star of Virality Heat')
  })
})
