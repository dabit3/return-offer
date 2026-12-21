import { afterEach, expect, it, vi } from 'vitest'
import { Atlas } from '../src/atlas'
import { Street } from '../src/city'

afterEach(() => vi.unstubAllGlobals())

it('dispatches the lighting action once per L press in Controls', () => {
  const listeners = new EventTarget()
  const menu = { hidden: false, addEventListener: vi.fn(), querySelectorAll: () => [] }
  const canvas = { getContext: vi.fn(), addEventListener: vi.fn() }
  const hint = { classList: { toggle: vi.fn() } }
  vi.stubGlobal('window', listeners)
  vi.stubGlobal('ResizeObserver', class { observe() {} })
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

it('keeps the selected pin on the map when rotation leaves a short strip above the travel dock', () => {
  vi.stubGlobal('window', { devicePixelRatio: 2 })
  const canvas = { clientWidth: 1080, clientHeight: 828 }
  const selected = { x: -2900, z: -6600 }
  const atlas: Atlas = Object.assign(Object.create(Atlas.prototype), {
    menu: { hidden: false }, page: 'map', canvas, selected, overview: true,
    search: { clientWidth: 100 }, ctx: { setTransform: vi.fn() }, paint: vi.fn(),
  })
  for (const [clientWidth, clientHeight] of [[1080, 828], [298, 94], [390, 416]]) {
    Object.assign(canvas, { clientWidth, clientHeight })
    atlas['resize']()
    const { x, y } = atlas['project'](selected)
    expect(x).toBeGreaterThan(20)
    expect(x).toBeLessThan(clientWidth - 20)
    expect(y).toBeGreaterThan(20)
    expect(y).toBeLessThan(clientHeight - 20)
  }
})

it('distinguishes the direct distance from the drawn route including the walk to the road', () => {
  const trip = { textContent: '' }
  const row = { textContent: '' }
  const stops = { replaceChildren: vi.fn(), appendChild: vi.fn(), querySelectorAll: () => [] }
  vi.stubGlobal('document', {
    querySelector: (selector: string) => selector === '#trip-distance' ? trip : selector === '#stops' ? stops : {},
    createElement: (tag: string) => tag === 'small' ? row : {
      dataset: {}, setAttribute: vi.fn(), appendChild: vi.fn(), append: vi.fn(),
    },
  })
  const place = { id: 'wharf', name: 'The Second Shift', area: 'Torpedo Wharf', type: 'story' as const, x: 60, z: 80 }
  const street = new Street(['1', 'Waterfront', '', 3, 50, 15, 0, 40, 0, 240, 0])
  const find = vi.fn().mockReturnValueOnce([{ street, from: 0, to: 50 }]).mockReturnValue([])
  const atlas: Atlas = Object.assign(Object.create(Atlas.prototype), {
    options: { player: { x: 0, z: 0 } }, roads: { find }, boarding: {}, paint: vi.fn(), list: [place],
  })
  atlas['buildList']()
  atlas['select'](place, false)
  expect(row.textContent).toBe('100 m direct')
  expect(trip.textContent).toBe('Route 140 m')
  atlas['select'](place, false)
  expect(trip.textContent).toBe('100 m direct')
})

it('moves the 2 km scale away from the selected mission and leaves room for the zoom buttons', () => {
  const fillRect = vi.fn()
  const fillText = vi.fn()
  const atlas: Atlas = Object.assign(Object.create(Atlas.prototype), {
    scale: 390 / 12500, ctx: { fillRect, fillText },
  })
  const label = { left: 58, right: 206, top: 8 }
  atlas['scaleBar'](390, label)
  expect(fillText.mock.calls[0][0]).toBe('2.0 km')
  const [x, , width] = fillRect.mock.calls[0]
  expect(x).toBeGreaterThan(label.right)
  expect(x + width).toBeLessThan(390 - 54)
  fillText.mockClear()
  atlas['scaleBar'](320, { ...label, right: 310 })
  expect(fillText).not.toHaveBeenCalled()
})
