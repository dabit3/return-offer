import { describe, expect, it } from 'vitest'
import { PhoneState, wirePosts, type PhoneContext } from '../src/founder-phone'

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

describe('SF Wire', () => {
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
    expect(next.find(post => post.detail)?.detail).toBe('Deck Drop 19.63 s · Coffee Run 14.24 s')
    expect(wirePosts({ ...fresh, heat: 1 })[2].headline).toContain('1 star of Virality Heat')
  })
})
