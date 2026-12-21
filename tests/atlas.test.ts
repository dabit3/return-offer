import { afterEach, expect, it, vi } from 'vitest'
import { Atlas } from '../src/atlas'

afterEach(() => vi.unstubAllGlobals())

it('dispatches the lighting action once per L press in Controls', () => {
  const listeners = new EventTarget()
  const menu = { hidden: false, addEventListener: vi.fn(), querySelectorAll: () => [] }
  const canvas = { getContext: vi.fn(), addEventListener: vi.fn() }
  const hint = { classList: { toggle: vi.fn() } }
  vi.stubGlobal('window', listeners)
  vi.stubGlobal('document', {
    querySelector: (selector: string) => selector === '#menu' ? menu : selector.endsWith('kbd') ? hint : canvas,
  })
  const action = vi.fn()
  const atlas = new Atlas({} as ConstructorParameters<typeof Atlas>[0], {} as HTMLImageElement,
    {} as ConstructorParameters<typeof Atlas>[2], [], action)
  Object.assign(atlas, { page: 'help', options: { locked: false } })
  const press = (repeat: boolean) => listeners.dispatchEvent(Object.assign(
    new Event('keydown', { cancelable: true }), { key: 'l', code: 'KeyL', repeat },
  ))

  press(false)
  press(true)

  expect(action).toHaveBeenCalledExactlyOnceWith('lighting', undefined)
})

it('cycles tabs in atlas order and does not confirm travel outside Map', () => {
  const scrollBy = vi.fn()
  const show = vi.fn()
  const selectAction = vi.fn()
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    page: 'map', show, selectAction, setGamepadHint: vi.fn(),
    menu: { querySelectorAll: () => ['map', 'tracker', 'career', 'help'].map(page => ({ dataset: { page } })) },
  })
  show.mockImplementation(page => { atlas.page = page })
  vi.stubGlobal('document', { querySelector: () => ({ scrollBy }) })
  atlas.gamepadInput('nextTab')
  atlas.gamepadInput('nextTab')
  expect(show.mock.calls).toEqual([['tracker'], ['career']])
  atlas.gamepadInput('travel')
  expect(selectAction).not.toHaveBeenCalled()
  atlas.gamepadInput('next')
  expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 140)
  atlas.gamepadInput('previousTab')
  atlas.gamepadInput('previousTab')
  expect(atlas.page).toBe('map')
  atlas.gamepadInput('travel')
  expect(selectAction).toHaveBeenCalledExactlyOnceWith('travel')
})
