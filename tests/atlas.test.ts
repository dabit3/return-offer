import { afterEach, expect, it, vi } from 'vitest'
import { Atlas } from '../src/atlas'
import { Street } from '../src/city'

afterEach(() => vi.unstubAllGlobals())

it.each([
  { layout: 'beside', width: 154, height: 129, cardLeft: 154 },
  { layout: 'over', width: 308, height: 278, cardLeft: 9 },
  { layout: 'below', width: 308, height: 184, cardLeft: 0 },
  { layout: 'below', width: 390, height: 387, cardLeft: 0, buttonsTop: 333 },
])('frames the transit line and stop label with the boarding card $layout the map', ({ width, height, cardLeft, buttonsTop }) => {
  const top = cardLeft === width ? 0 : cardLeft ? height - 105 : height
  const card = { getBoundingClientRect: () => ({ left: cardLeft, top }) }
  vi.stubGlobal('document', { querySelector: () => card })
  const points = [{ x: 0, z: 0 }, { x: 2000, z: 300 }]
  const line = { track: { points }, stops: [[0, 'Polk St']] }
  const selected = { ...points[0], name: 'California Cable Car', type: 'place', platform: { line, s: 0 } }
  const ctx = {
    save: vi.fn(), translate: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), stroke: vi.fn(), fill: vi.fn(),
    restore: vi.fn(), measureText: () => ({ width: 60 }), fillRect: vi.fn(), fillText: vi.fn(),
  }
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    canvas: { clientWidth: width, clientHeight: height, getBoundingClientRect: () => ({ right: width, top: 0, width, height }) },
    ctx, selected, paint: vi.fn(), magnify: { offsetTop: buttonsTop },
  })
  atlas.frameService(line)
  const start = atlas.project(points[0]), end = atlas.project(points[1])
  expect(start.x).toBeGreaterThanOrEqual(20)
  expect(start.y).toBeGreaterThanOrEqual(46)
  expect(end.x).toBeLessThanOrEqual(width - 20)
  expect(end.y + 20).toBeLessThanOrEqual(buttonsTop ?? (cardLeft >= width ? height : top))
  expect(end.x - start.x).toBeGreaterThan(width / 2)
  const label = atlas.pin(selected)
  expect(ctx.fillText).toHaveBeenCalledExactlyOnceWith('Polk St', expect.any(Number), expect.any(Number))
  expect(label.top).toBeGreaterThanOrEqual(0)
  expect(label.left).toBeGreaterThanOrEqual(0)
  expect(label.right).toBeLessThanOrEqual(width)
})

it.each([
  { x: 55, y: 61, showScale: false },
  { x: 155, y: 61, showScale: true },
  { x: 55, y: 116, showScale: true },
])('keeps the scale clear of the selected stop at ($x, $y)', ({ x, y, showScale }) => {
  const ctx = {
    fillRect: vi.fn(), drawImage: vi.fn(), strokeText: vi.fn(), fillText: vi.fn(),
    measureText: () => ({ width: 52 }), save: vi.fn(), restore: vi.fn(), translate: vi.fn(),
    rotate: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), stroke: vi.fn(), fill: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(),
  }
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    ctx, canvas: { clientWidth: 204, clientHeight: 203 }, magnify: {}, menu: { hidden: false }, page: 'map',
    scale: 0.07, center: { x: 0, z: 0 }, options: { player: { x: 0, z: 0 }, yaw: 0 },
    list: [], transitLine: vi.fn(),
  })
  atlas.selected = { ...atlas.unproject(x, y), type: 'place', platform: { s: 0, line: { stops: [[0, 'Pier 39']] } } }
  atlas.paint()
  expect(ctx.fillText).toHaveBeenCalledWith('Pier 39', x, y - 34)
  expect(ctx.fillText.mock.calls.some(([text]) => text === '1.0 km')).toBe(showScale)
})

function menuInputs() {
  const listeners = new EventTarget()
  const menu = Object.assign(new EventTarget(), { hidden: false, querySelectorAll: () => [] })
  const canvas = { getContext: vi.fn(), addEventListener: vi.fn() }
  const hint = { classList: { toggle: vi.fn() } }
  const restart = { focus: vi.fn(), click: vi.fn(), matches: () => true }
  const panel = { scrollIntoView: vi.fn() }
  const elements: Record<string, object> = {
    '#menu': menu, '#career .restart-game': panel, '#career .restart-game .new-save': restart,
  }
  vi.stubGlobal('window', listeners)
  vi.stubGlobal('ResizeObserver', class { observe() {} })
  vi.stubGlobal('document', {
    get activeElement() { return restart.focus.mock.calls.length ? restart : null },
    querySelector: (selector: string) => elements[selector] ?? (selector.endsWith('kbd') ? hint : canvas),
  })
  const action = vi.fn()
  const atlas = new Atlas({} as ConstructorParameters<typeof Atlas>[0], {} as HTMLImageElement,
    {} as ConstructorParameters<typeof Atlas>[2], [], action)
  const press = (code: string, repeat = false) => listeners.dispatchEvent(Object.assign(
    new Event('keydown', { cancelable: true }), { key: code.replace('Key', ''), code, repeat },
  ))
  return { atlas, action, press, menu, panel, restart }
}

it('dispatches the lighting action once per L press in Controls', () => {
  const { atlas, action, press } = menuInputs()
  Object.assign(atlas, { page: 'help', options: { locked: false } })
  press('KeyL')
  press('KeyL', true)

  expect(action).toHaveBeenCalledExactlyOnceWith('lighting', undefined)
})

it.each(['header', 'keyboard', 'controller'])('reveals the safe restart choice from the map via %s without activating it', source => {
  const { atlas, action, press, menu, panel, restart } = menuInputs()
  Object.assign(atlas, { options: { locked: true } })
  if (source === 'header') {
    Object.assign(menu, { closest: () => ({ dataset: { action: 'restart-game' } }) })
    menu.dispatchEvent(new Event('click'))
  } else if (source === 'controller') atlas.gamepadInput('restart-game')
  else {
    press('KeyN')
    press('KeyN', true)
  }
  expect(atlas['page']).toBe('career')
  expect(panel.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'center' })
  expect(restart.focus).toHaveBeenCalledOnce()
  expect(press('Enter', true)).toBe(false)
  expect(restart.click).not.toHaveBeenCalled()
  expect(action).not.toHaveBeenCalled()
})

it('cycles tabs in atlas order and does not confirm travel outside Map', () => {
  const scrollBy = vi.fn()
  const show = vi.fn()
  const selectAction = vi.fn()
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    page: 'map', show, selectAction, setGamepadHint: vi.fn(),
    menu: { querySelectorAll: (selector: string) => selector === '[data-page]'
      ? ['map', 'tracker', 'career', 'help'].map(page => ({ dataset: { page } })) : [] },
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

it('keeps controller input inside the history warning and never confirms on a direction alone', () => {
  const doc = { activeElement: null as object | null }
  vi.stubGlobal('document', doc)
  const buttons = ['cancel', 'erase'].map(() => ({
    focus() { doc.activeElement = this }, click: vi.fn(),
  }))
  const dialog = { querySelectorAll: () => buttons, querySelector: () => null }
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    page: 'career', setGamepadHint: vi.fn(), show: vi.fn(),
    menu: { querySelectorAll: () => [dialog] },
  })
  buttons[0].focus()
  atlas.gamepadInput('restart-game')
  expect(doc.activeElement).toBe(buttons[0])
  atlas.gamepadInput('travel')
  expect(buttons[0].click).toHaveBeenCalledOnce()
  atlas.gamepadInput('nextTab')
  expect(atlas.show).not.toHaveBeenCalled()
  expect(doc.activeElement).toBe(buttons[1])
  expect(buttons[1].click).not.toHaveBeenCalled()
  atlas.gamepadInput('travel')
  expect(buttons[1].click).toHaveBeenCalledOnce()
})

it('scrolls the credits vertically and selects Back or the credit link horizontally', () => {
  const doc = { activeElement: null as object | null }
  vi.stubGlobal('document', doc)
  const [back, link] = ['button', 'a'].map(() => ({
    focus() { doc.activeElement = this }, click: vi.fn(),
  }))
  const roll = { scrollBy: vi.fn() }
  const dialog = {
    querySelectorAll: (selector: string) => selector.includes('a[href]') ? [back, link] : [back],
    querySelector: () => roll,
  }
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    page: 'career', setGamepadHint: vi.fn(), show: vi.fn(),
    menu: { querySelectorAll: () => [dialog] },
  })
  back.focus()
  atlas.gamepadInput('next')
  atlas.gamepadInput('previous')
  atlas.gamepadInput('nextTab')
  expect(roll.scrollBy.mock.calls).toEqual([[0, 120], [0, -120]])
  expect(atlas.show).not.toHaveBeenCalled()
  expect(doc.activeElement).toBe(link)
  expect(link.click).not.toHaveBeenCalled()
  atlas.gamepadInput('travel')
  expect(link.click).toHaveBeenCalledOnce()
  expect(back.click).not.toHaveBeenCalled()
  atlas.gamepadInput('previousTab')
  atlas.gamepadInput('travel')
  expect(back.click).toHaveBeenCalledOnce()
})

it('focuses save actions on D-pad input, confirms only visible selections and still scrolls history', () => {
  const page = { scrollTop: 0, scrollBy: vi.fn(), getBoundingClientRect: () => ({ top: 20, bottom: 140 }) }
  const doc = { activeElement: null as object | null, querySelector: () => page }
  vi.stubGlobal('document', doc)
  const buttons = ['start', 'resume'].map(() => ({
    focus() { doc.activeElement = this }, blur() { doc.activeElement = null },
    click: vi.fn(), scrollIntoView: vi.fn(), getBoundingClientRect: vi.fn(() => ({ top: 50, bottom: 94 })),
  }))
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    page: 'career', setGamepadHint: vi.fn(),
    menu: { querySelectorAll: (s: string) => s === '#career .score-runs button:enabled' ? buttons : [] },
  })
  atlas.gamepadInput('next')
  expect(doc.activeElement).toBe(buttons[0])
  atlas.gamepadInput('next')
  expect(doc.activeElement).toBe(buttons[1])
  buttons[1].getBoundingClientRect.mockReturnValueOnce({ top: -65, bottom: -21 })
  atlas.gamepadInput('travel')
  expect(buttons[1].click).not.toHaveBeenCalled()
  expect(buttons[1].scrollIntoView).toHaveBeenCalledTimes(2)
  atlas.gamepadInput('travel')
  expect(buttons[1].click).toHaveBeenCalledOnce()
  atlas.gamepadInput('previous')
  atlas.gamepadInput('travel')
  expect(buttons[0].click).toHaveBeenCalledOnce()
  atlas.gamepadInput('next')
  atlas.gamepadInput('next')
  expect(doc.activeElement).toBeNull()
  page.scrollTop = 140
  atlas.gamepadInput('next')
  expect(page.scrollBy).toHaveBeenCalledTimes(2)
})

it('keeps the selected pin on the map when rotation leaves a short strip above the travel dock', () => {
  vi.stubGlobal('window', { devicePixelRatio: 2 })
  const canvas = { clientWidth: 1080, clientHeight: 828 }
  const selected = { x: -2900, z: -6600 }
  const atlas: Atlas = Object.assign(Object.create(Atlas.prototype), {
    menu: { hidden: false }, page: 'map', canvas, selected, overview: true,
    search: { clientWidth: 100 }, ctx: { setTransform: vi.fn() }, paint: vi.fn(), magnify: {},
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

it.each([[372, 299], [397, 339], [415, 344], [310, 320], [700, 420]])(
  'opens a %i×%i map with the whole city beside a column of zoom buttons', (clientWidth, clientHeight) => {
    vi.stubGlobal('window', { devicePixelRatio: 1 })
    const offsetLeft = clientWidth - 50
    const atlas: Atlas = Object.assign(Object.create(Atlas.prototype), {
      menu: { hidden: false }, page: 'map', canvas: { clientWidth, clientHeight }, overview: true,
      magnify: { offsetLeft, offsetTop: 4, offsetWidth: 46, offsetHeight: 134 },
      selected: { x: 0, z: -2900 }, search: { clientWidth: 100 }, ctx: { setTransform: vi.fn() }, paint: vi.fn(),
    })
    atlas['resize']()
    expect(atlas['project']({ x: 5580, z: -2000 }).x).toBeLessThan(offsetLeft - 8)
    expect(atlas['project']({ x: -5670, z: 0 }).x).toBeGreaterThan(8)
  })

it('distinguishes the direct distance from the drawn route including the walk to the road', () => {
  const trip = { textContent: '' }
  const row = { textContent: '' }
  const stops = { replaceChildren: vi.fn(), append: vi.fn(), querySelectorAll: () => [] }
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
    options: { pay: () => '', player: { x: 0, z: 0 }, kinds: { done: new Set(), runs: new Set(), encounters: new Set() } },
    roads: { find }, boarding: {}, search: { value: '' }, paint: vi.fn(), list: [place],
  })
  atlas['buildList']()
  atlas['select'](place, false)
  expect(row.textContent).toBe('100 m direct')
  expect(trip.textContent).toBe('Route 140 m')
  atlas['select'](place, false)
  expect(trip.textContent).toBe('100 m direct')
})

it.each([
  { layout: 'a row', canvas: [243, 153], buttons: [107, 4, 132, 44], at: [121, 66] },
  { layout: 'a column', canvas: [396, 298], buttons: [348, 8, 44, 132], at: [336, 60] },
  { layout: 'a column with no room beside it', canvas: [397, 299], buttons: [347, 4, 46, 134], at: [327, 61], text: 361 },
])('moves the selected name out from under $layout of zoom buttons', ({ canvas, buttons, at, text = 74 }) => {
  const [clientWidth, clientHeight] = canvas
  const [offsetLeft, offsetTop, offsetWidth, offsetHeight] = buttons
  const ctx: Record<string, any> = {
    save: vi.fn(), translate: vi.fn(), rotate: vi.fn(), beginPath: vi.fn(), roundRect: vi.fn(), arc: vi.fn(), stroke: vi.fn(),
    fill: vi.fn(), restore: vi.fn(), font: '', measureText: () => ({ width: text * (ctx.font.includes('13px') ? 13 / 15 : 1) }), fillRect: vi.fn(), fillText: vi.fn(),
  }
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    ctx, canvas: { clientWidth, clientHeight }, magnify: { offsetLeft, offsetTop, offsetWidth, offsetHeight },
    scale: 0.12, center: { x: 0, z: 0 },
  })
  atlas.selected = { ...atlas.unproject(at[0], at[1]), type: 'story', name: 'Localhost' }
  const label = atlas.pin(atlas.selected)
  expect(label.right <= offsetLeft || label.top >= offsetTop + offsetHeight).toBe(true)
  expect(label.left).toBeGreaterThanOrEqual(0)
  expect(label.bottom).toBeLessThanOrEqual(clientHeight)
})

it('moves the 2 km scale away from the selected mission and leaves room for the zoom buttons', () => {
  const fillRect = vi.fn()
  const fillText = vi.fn()
  const atlas: Atlas = Object.assign(Object.create(Atlas.prototype), {
    scale: 390 / 12500, ctx: { fillRect, fillText, measureText: () => ({ width: 44 }) },
  })
  const label = { left: 58, right: 206, top: 8, bottom: 32 }
  atlas['scaleBar'](390, label)
  expect(fillText.mock.calls[0][0]).toBe('2.0 km')
  const [x, , width] = fillRect.mock.calls[0]
  expect(x).toBeGreaterThan(label.right)
  expect(x + width).toBeLessThan(390 - 54)
  fillText.mockClear()
  atlas['scaleBar'](320, { ...label, right: 310 })
  expect(fillText).not.toHaveBeenCalled()
})
