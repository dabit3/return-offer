import { afterEach, expect, it, vi } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import type { Objective } from '../src/assignment'
import { Controls } from '../src/controls'
import { Hud, type Display } from '../src/hud'
import { clamp } from '../src/math'

afterEach(() => vi.unstubAllGlobals())

function setup(task: Objective, width: number, height: number) {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  const box = vi.fn<Hud['box']>()
  const controls: Controls = Object.assign(Object.create(Controls.prototype), {
    touch: true, onFootMission: true, choosing: !!task.choices, actionOnly: !!(task.actionOnly || task.timing),
    tape: task.tape,
  })
  const c = {
    font: '', setTransform: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn<CanvasRenderingContext2D['fillRect']>(),
    save: vi.fn(), restore: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), stroke: vi.fn(),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    measureText: (s: string) => ({ width: s.length * (c.font.startsWith('700') ? 11 : 9) }),
  }
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    c, box, controls, arrow: vi.fn(), marker: vi.fn(), touchButton: vi.fn(),
    soundButton: { dataset: { state: 'on' }, getBoundingClientRect: () => ({ left: width, bottom: 0 }) },
    canvas: { parentElement: { style: { setProperty: vi.fn() } } },
  })
  const text = vi.fn<Hud['text']>()
  hud['text'] = text
  hud['resize']()
  return { hud, controls, box, text, c, scale: hud['scale'] }
}

function draw(task: Objective, width = 1016, height = 645, display: Partial<Display> = {}) {
  const { hud, controls, box, text } = setup(task, width, height)
  hud['mission']({ title: task.title, missionLabel: 'Act II · 13/25', person: { x: 0, z: 0 }, yaw: 0, ...display } as Display, task)
  const [, top, , h] = box.mock.calls[0]
  const lines = text.mock.calls.filter(([, , , font, color]) =>
    (font.includes('px Inter') || task.tape && font.startsWith('600 ')) && color !== '#89f5c7')
    .filter(([value]) => value !== 'PROD')
  const [panel, ...boxes] = box.mock.calls.map(([x, y, w, h]) => [x, y, w, h])
  return { hud, controls, box, text, lines, bottom: top + h, panel, boxes, scale: hud['scale'] }
}

it.each([[1016, 645], [667, 262], [480, 176]])('wraps the full briefing above the radar at %i×%i', (width, height) => {
  const goal = 'Run the live flagship product demo through escalating timed windows while backstage chaos hits.'
  const { hud, lines, bottom, scale, panel } = draw({ title: 'The Keynote', goal }, width, height)
  expect(lines.map(([line]) => line).join(' ')).toBe(goal)
  for (const [i, [line, x, y, font, , , max]] of lines.entries()) {
    expect(font).toMatch(/^600 [\d.]+px Inter, sans-serif$/)
    const size = parseFloat(font.split(' ')[1])
    expect(size * scale).toBeGreaterThanOrEqual(12)
    expect(max).toBeUndefined()
    expect(x + line.length * 9).toBeLessThan(panel[0] + panel[2])
    if (i) expect(y - lines[i - 1][2]).toBeGreaterThanOrEqual(size)
    expect(y + size / 2).toBeLessThan(bottom)
  }
  const radar = hud['radarRadius']
  expect(bottom).toBeLessThan(height / scale - (radar ? 91 + 2 * radar : 0))
})

it.each([['keyboard', 'E'], ['gamepad', 'A']])(
  'keeps staffing tokens and the reserve visible above %s prompts at 480×176', (device, action) => {
    const task = { title: 'The Board Has Notes', goal: 'Hire for the longest line', actionOnly: true, fixedView: true }
    const { hud, controls, text, box, scale } = setup(task, 480, 176)
    Object.assign(controls, { touch: false, gamepad: device === 'gamepad' })
    for (const [goal, customer, prompt] of [
      [task.goal, 'Pier Deli', 'Fund Support'],
      ['Place 1 more token', 'Hayes Café', 'Stack on Support'],
    ]) {
      const detail = 'Covers ' + customer + ' · 1 in reserve'
      const objective = { ...task, goal, detail, prompt }
      text.mockClear()
      box.mockClear()
      hud.draw({ title: task.title, missionLabel: 'Act II · 12/25', objective, sound: 'on' } as Display)
      expect(hud['radarRadius']).toBe(0)
      const labels = text.mock.calls.map(([s]) => s).join(' ')
      expect(labels).toContain(goal + ' ' + detail)
      expect(labels).toContain(action + ' ' + prompt)
      const [, y, , h] = box.mock.calls[1]
      expect(y).toBeGreaterThan(hud['missionBottom'])
      expect((y + h) * scale).toBeLessThanOrEqual(176)
    }
  },
)

it('keeps details and bold feedback between the countdown and progress bar', () => {
  const goal = 'Aim ahead of green cart 02.'
  const detail = '1 / 3 landed · 1 / 3 misses'
  const feedback = 'Overload! Pull back farther and aim for the next green cart.'
  const { lines, bottom, boxes, text, panel } = draw({ title: 'Controlled Launch', goal, detail, feedback, progress: 0.5, seconds: 20 })
  const [track, progress] = boxes.filter(([, , , h]) => h === 4)
  expect(lines[0][0]).toBe(goal)
  expect(lines[1][0]).toBe(detail)
  const warnings = lines.slice(2)
  expect(warnings.map(([line]) => line).join(' ')).toBe(feedback)
  for (const [line, x, y, font, color] of warnings) {
    expect(x + line.length * 11).toBeLessThan(panel[0] + panel[2])
    expect(font).toMatch(/^700 [\d.]+px Inter, sans-serif$/)
    expect(color).toBe('#ff9779')
    expect(y).toBeGreaterThan(lines[1][2])
    expect(y + 9).toBeLessThan(bottom)
  }
  expect(progress[2]).toBeCloseTo(track[2] / 2)
  expect(progress[1]).toBeGreaterThan(warnings.at(-1)![2] + 9)
  expect(progress[1] + progress[3]).toBeCloseTo(bottom + 1)
  const timer = text.mock.calls.find(([value]) => value === '0:20.0')!
  expect(timer[2]).toBeGreaterThan(panel[1])
  expect(timer[2]).toBeLessThan(lines[0][2] - 18)
})

it.each([[480, 176], [320, 176], [667, 262], [800, 450], [1280, 720]])(
  'keeps the launcher readout outside the moving carts and aim ring at %i×%i', (width, height) => {
    const task = { title: 'Controlled Launch', goal: 'Aim ahead of green cart 03.',
      detail: '2 / 3 landed · 1 / 3 misses', feedback: 'Overload! Aim for the next cart.',
      monitor: true, actionOnly: true, progress: 2 / 3, cue: { footer: true, text: 'Stick: aim & pull back   ·   ACT launch' } }
    const { panel, scale, text } = draw(task, width, height)
    expect(text.mock.calls.map(([s]) => s).join(' ')).toContain([task.goal, task.detail, task.feedback].join(' '))
    expect((panel[0] + panel[2]) * scale).toBeLessThanOrEqual((width - height) / 2 + .01)
    expect((panel[1] + panel[3] + 32) * scale).toBeLessThan(height)
  },
)

it.each([[480, 176], [320, 176], [390, 844], [844, 390]])('keeps ACT in place for a cart retry at %i×%i', (width, height) => {
  const task = { title: 'Controlled Launch', goal: 'Aim ahead of green cart 02.', actionOnly: true, monitor: true }
  const cue = { text: 'Stick: aim & pull back   ·   ACT launch', footer: true }
  const { hud, controls, text } = setup(task, width, height)
  const display = { title: task.title, sound: 'on' } as Display
  hud.draw({ ...display, objective: { ...task, cue } })
  const act = controls.touchLayout().get('KeyE')!
  expect(act.text).toBe('ACT')
  expect(controls.pagerDock).toBeUndefined()
  const failure = 'Three misses. Tap ACT to retry cart 02.'
  text.mockClear()
  hud.draw({ ...display, failure, objective: { ...task, goal: 'Short. Pull farther back.', prompt: 'Retry cart 02' } })
  expect(text.mock.calls.map(([s]) => s).join(' ')).toContain(failure)
  expect(controls.touchLayout().get('KeyE')).toEqual(act)
  expect(controls.panel).toBeUndefined()
  hud.draw({ ...display, objective: { ...task, cue } })
  expect(controls.touchLayout().get('KeyE')).toEqual(act)
})

it.each([[384, 140], [380, 135], [320, 176], [240, 135]])(
  'keeps the sprint deadline visible while Kim is speaking at %i×%i', (width, height) => {
    const task = { title: 'Paid Pilot', goal: 'Sprint to Carmen before #204 ships twice.',
      seconds: 7.8, cue: { text: 'COFFEE GAP OPEN' } }
    const { hud, text } = setup(task, width, height)
    for (const line of ['Signed! Beat that robot back to Carmen!', 'All yours. Get to Carmen before the robot does!', '']) {
      text.mockClear()
      hud.draw({ title: '', sound: 'on', objective: task, line: line ? { speaker: 'Kim', text: line } : undefined } as Display)
      const labels = text.mock.calls.map(([s]) => s)
      if (line) expect(labels.join(' ')).toContain(line)
      expect(labels).toContain(task.cue.text)
      expect(labels.filter(s => s === '0:07.8')).toHaveLength(1)
    }
  },
)

it.each(['Badges', 'Wi-Fi devices'])('keeps the %s car count and clock through VERIFIED and opening at 320×150', source => {
  const task = { title: 'Return to Office', goal: source + '   0      ·      Cars   0 / 4', seconds: 17.6, progress: 0 }
  const { hud, text, box, scale, controls } = setup(task, 320, 150)
  const verified = { ...task, prompt: 'Raise gate on green', cue: { text: 'VERIFIED' } }
  hud.draw({ title: '', sound: 'on', objective: verified } as Display)
  const labels = text.mock.calls.map(([s]) => s)
  expect(labels).toEqual(expect.arrayContaining([verified.cue.text, verified.prompt, '0:17.6', source + ' 0', 'Cars 0 / 4']))
  const badge = box.mock.calls.find(([, , , h, color]) => h === hud['cueHeight'] && color === '#89f5c7')!
  expect(hud['missionBottom']).toBeLessThan(badge[1])
  const view = controls.touchLayout().get('KeyB')!
  expect((box.mock.calls[0][0] + box.mock.calls[0][2]) * scale).toBeLessThan(view.x - view.radius)
  text.mockClear()
  const count = source === 'Badges' ? 1 : 2
  const opened = { ...task, seconds: 17.4, progress: .25, goal: source + '   ' + count + '      ·      Cars   1 / 4' }
  hud.draw({ title: '', sound: 'on', objective: opened } as Display)
  const updated = text.mock.calls.map(([s]) => s)
  expect(updated).toContain('0:17.4')
  expect(updated.join(' ').replace(/ +/g, ' ')).toContain('Cars 1 / 4')
  expect(updated).not.toContain(verified.cue.text)
})

it.each([[240, 135], [320, 176], [384, 140], [480, 176], [235, 235], [390, 844], [568, 320], [667, 340], [667, 375], [740, 360], [844, 390], [932, 430], [1024, 500], [1024, 600], [1280, 720]])(
  'reserves room for Fast travel and Share fundraise below a scored act at %i×%i', (width, height) => {
    const { hud, controls, box, text, scale } = setup({ title: 'Pitch', goal: '' }, width, height)
    const completion = '$3,500,000 raised   ·   New personal best'
    const scorecard = { heading: '+568,210,457 pts   /   +$8,400 bonus', detail: '22.800s active   ·   2 errors   ·   5,220,004,579 pts total',
      better: [{ label: 'No errors', gain: '+181,820,149 pts   /   +$4,545' }, { label: 'No errors, 10s faster', gain: '+306,820,149 pts   /   +$7,670' }],
      outlook: 'Worth +$7,670 by mission 25' }
    hud.draw({ title: '', sound: 'on', completion, scorecard, actComplete: 'Act I complete' } as Display)
    const labels = text.mock.calls.map(([s]) => s).join(' ').replace(/ +[·/] +| +/g, ' ')
    const summary = ['MISSION COMPLETE', completion, scorecard.heading.toUpperCase(), scorecard.detail, 'ACT I COMPLETE']
      .join(' ').replace(/ +[·/] +| +/g, ' ')
    expect(labels.startsWith(summary)).toBe(true)
    expect(labels).toContain('No errors, 10s faster')
    expect(labels).toContain('+306,820,149 pts +$7,670')
    const [left, top, w, h] = box.mock.calls[0]
    const map = controls.touchLayout().get('KeyM')!
    expect((left + w) * scale < map.x - map.radius || top * scale > map.y + map.radius).toBe(true)
    const style = hud.canvas.parentElement!.style
    const [, value] = vi.mocked(style.setProperty).mock.calls.find(([name]) => name === '--mission-actions-top')!
    const y = parseFloat(value!)
    expect(y).toBeGreaterThan((top + h) * scale)
    expect(y + (hud['layout'].thumb || 44)).toBeLessThanOrEqual(height)
    expect(text.mock.calls.at(-1)![2]).toBeLessThan(top + h)
  },
)

it.each([[320, 568], [390, 844], [568, 320], [844, 390], [1280, 720]])('explains the side job bonus on the result card at %i×%i', (width, height) => {
  const { hud, box, text, scale } = setup({ title: '', goal: '' }, width, height)
  const scorecard = { heading: '+521,130,697 pts', detail: '27.570s active   ·   0 errors   ·   56,866,722,703 pts total', better: [],
    outlook: '+39,000,000,000 pts for finishing all 15 side jobs' }
  hud.draw({ title: '', sound: 'on', completion: 'Ferry Dash cleared · Course result 25.57 s (−2 s for a clean run) · Best 25.57 s · #4/4', scorecard } as unknown as Display)
  const labels = text.mock.calls.map(([s]) => s).join(' ').replace(/\s+/g, ' ')
  expect(labels).toContain(scorecard.outlook)
  expect(labels).not.toContain('A BETTER RUN')
  const [, top, , h] = box.mock.calls[0]
  expect(text.mock.calls.at(-1)![2]).toBeLessThan(top + h)
  expect((top + h) * scale).toBeLessThanOrEqual(height)
})

it.each([[240, 135], [320, 568], [390, 844], [844, 390], [1024, 649], [1280, 720]])('keeps result times and side job counts whole, with no separator at a row end, at %i×%i', (width, height) => {
  const { hud, text } = setup({ title: '', goal: '' }, width, height)
  const scorecard = { heading: '+637,390,509 pts', detail: '17.070s active   ·   0 errors   ·   69,637,360,048 pts total', better: [] }
  const words = (value: string) => value.replace(/[\s·]+/g, ' ')
  // Different lengths put the line break at every point in the result.
  for (let i = 0; i < 40; i++) {
    for (const completion of ['Course result 17.07 s · Best 17.07 s · #1/4   ·   Garage cash +$145',
      'Course result 25.57 s (−2 s for a clean run)  ·  Best 25.57 s  ·  #4/4']) {
      text.mockClear()
      const outlook = 'x'.repeat(i) + ' +39,000,000,000 pts for finishing all 15 side jobs'
      hud.draw({ title: '', sound: 'on', completion: 'x'.repeat(i) + ' ' + completion, scorecard: { ...scorecard, outlook } } as unknown as Display)
      const lines = text.mock.calls.map(([s]) => s)
      expect(lines.some(line => line.replace(/\s/g, ' ').includes('15 side jobs'))).toBe(true)
      expect(words(lines.join(' '))).toContain(words(completion))
      expect(words(lines.join(' '))).toContain(words(scorecard.detail))
      for (const line of lines) {
        expect(line).not.toMatch(/^s\b/)
        expect(line).not.toMatch(/\bBest$/)
        expect(line).not.toMatch(/^·|·$/)
      }
    }
  }
})

it.each(['completion', 'failure'] as const)('hides scene text behind the %s card', key => {
  const { hud, box } = setup({ title: 'Whiteboard Interview', goal: '' }, 1280, 720)
  hud.draw({ title: '', sound: 'on', [key]: 'Software engineer' } as Partial<Display> as Display)
  expect(box.mock.calls[0][4]).toMatch(/^#[0-9a-f]{6}$/)
})

it.each([[320, 568, 266, 104], [390, 660, 336, 104], [568, 320, 514, 104], [667, 340, 563, 54], [740, 360, 636, 54]])(
  'keeps result cards clear of the sound button at %i×%i', (width, height, soundLeft, soundBottom) => {
    const scorecard = { heading: '+40,938 pts   /   +$11,867 bonus', detail: '33.28s active   ·   1 error   ·   695,478 pts total',
      better: [{ label: 'No errors', gain: '+6,469 pts   /   +$841' }, { label: 'No errors, 10s faster', gain: '+15,366 pts   /   +$1,998' }],
      outlook: 'Worth +$3,842 by mission 25' }
    for (const touch of [true, false]) {
      for (const result of [{ completion: 'Service restored  ·  Feed stopped  ·  This\u00a0try\u00a09.3\u00a0s', scorecard, actComplete: 'Act II complete' },
        { failure: 'The outage spread. Stop the feed or pull left between bursts.' }]) {
        const { hud, controls, box, text, scale } = setup({ title: '', goal: '' }, width, height)
        controls.touch = touch
        hud.soundButton.getBoundingClientRect = () => ({ left: soundLeft, bottom: soundBottom }) as DOMRect
        hud.draw({ title: '', sound: 'on', ...result } as Display)
        const [left, top, w] = box.mock.calls[0]
        expect(left).toBeGreaterThan(0)
        expect((left + w) * scale <= soundLeft - 7.99 || top * scale >= soundBottom + 7.99).toBe(true)
        expect(text.mock.calls.filter(([s]) => s.startsWith('MISSION'))).toHaveLength(1)
      }
    }
  },
)

it.each([[320, 568], [360, 800], [390, 844], [430, 932]])('centers result cards below the sound button at %i×%i', (width, height) => {
  const scorecard = { heading: '+40,938 pts   /   +$11,867 bonus', detail: '33.28s active   ·   1 error   ·   695,478 pts total',
    better: [{ label: 'No errors', gain: '+6,469 pts   /   +$841' }] }
  const objective = { title: '', goal: '', prompt: 'Retry rollback' }
  const line = { speaker: 'Kim', text: 'Service is back.' }
  for (const touch of [true, false]) {
    for (const result of [{ completion: 'Service restored', scorecard }, { completion: 'Service restored', scorecard, actComplete: 'Act II complete' },
      { completion: 'Service restored', scorecard, line }, { failure: 'The outage spread.', objective }]) {
      const { hud, controls, box, scale } = setup({ title: '', goal: '' }, width, height)
      const action = vi.spyOn(hud as unknown as { actionButton: Hud['actionButton'] }, 'actionButton')
      const subtitle = vi.spyOn(hud as unknown as { subtitle: Hud['subtitle'] }, 'subtitle').mockReturnValue(height / scale)
      controls.touch = touch
      hud.soundButton.getBoundingClientRect = () => ({ left: width - 54, bottom: 104 }) as DOMRect
      hud.draw({ title: '', sound: 'on', ...result } as unknown as Display)
      const [left, top, w] = box.mock.calls[0]
      const actions = vi.mocked(hud.canvas.parentElement!.style.setProperty).mock.calls.find(([name]) => name === '--mission-actions-x')!
      expect(parseFloat(actions[1]!)).toBeCloseTo((left + w / 2) * scale)
      if (top * scale < 112) {
        expect((left + w) * scale).toBeLessThanOrEqual(width - 61.99)
        continue
      }
      expect((left + w / 2) * scale).toBeCloseTo(width / 2)
      expect(subtitle).toHaveBeenCalledTimes('line' in result ? 1 : 0)
      if ('failure' in result) {
        const [, x, , span] = action.mock.calls[0]
        expect((x + span / 2) * scale).toBeCloseTo(width / 2)
      }
    }
  }
})

it.each([[320, 480], [360, 400], [390, 480], [390, 844]])('keeps failure cards clear of active touch targets at %i×%i', (width, height) => {
  for (const objective of [undefined, { title: '', goal: '', prompt: 'Retry' },
    { title: '', goal: '', prompt: 'Launch', monitor: true, actionOnly: true }]) {
    const { hud, controls, box, scale } = setup({ title: '', goal: '', actionOnly: objective && 'actionOnly' in objective }, width, height)
    controls.onFootMission = false
    hud.draw({ title: '', sound: 'on', objective, failure: 'The car is gone.' } as unknown as Display)
    const [left, top, w, h] = box.mock.calls[0]
    const targets = controls.touchLayout()
    expect(targets.has('KeyB')).toBe(!objective)
    for (const [key, { x, y, radius }] of targets) {
      if (key !== 'KeyM' && key !== 'KeyB') continue
      expect((left + w) * scale <= x - radius || top * scale >= y + radius || (top + h) * scale <= y - radius).toBe(true)
    }
  }
})

it('leaves the walkout reason to the failure banner and keeps retry at 430×260', () => {
  const goal = '3 crews walked out. Run to the red countdown first, and use a cloud burst when two lines wait.'
  const task = { title: 'Runway Weather', goal, prompt: 'Retry quarter' }
  const { hud, text, controls, box, scale } = setup(task, 430, 260)
  hud.draw({ title: task.title, objective: task, failure: goal, sound: 'on' } as Display)
  const labels = text.mock.calls.map(([label]) => label)
  expect(labels).toContain('MISSION FAILED')
  expect(labels).toContain('Retry quarter')
  expect(labels.join(' ').split(goal)).toHaveLength(2)
  const [, top, , h] = box.mock.calls[0]
  expect(controls.panel!.y).toBeGreaterThan((top + h) * scale)
  expect(controls.panel!.y + controls.panel!.step).toBeLessThan(260)
  const other = draw(task, 430, 260, { failure: 'Side hustle failed' })
  expect(other.text.mock.calls.map(([label]) => label).join(' ')).toContain(goal)
})

it.each([[390, 844], [430, 932], [360, 740], [320, 568]])('keeps a failure caption full width below Retry at %i×%i', (width, height) => {
  const task = { title: 'The Renewal', goal: 'Both crews hung up.', prompt: 'Retry second crew' }
  const line = { speaker: 'Pilot support line', text: 'I’ve been on hold so long I know the flute part. Cancel the renewal.' }
  const { hud, controls, box, text, scale } = setup(task, width, height)
  hud.draw({ title: task.title, objective: task, failure: 'You ran out of time. Stay in one ring until its bar fills.', line, sound: 'on' } as Display)
  const [x, y, w, h] = box.mock.calls.at(-1)!
  const { panel } = controls
  expect(y * scale).toBeGreaterThanOrEqual(panel!.y + panel!.step)
  expect((y + h) * scale).toBeLessThanOrEqual(height)
  expect(w * scale).toBeGreaterThan(width * .75)
  const words = text.mock.calls.filter(([, left, top]) => left > x && left < x + w && top > y).map(([value]) => value)
  expect(words.join(' ')).toContain(line.text)
})

it('fits the drone briefing, forecast and next route between radar, turn and buttons at 480×176', () => {
  const destination = { x: 170, z: 0 }
  const turn = { at: 36, name: 'Marine Dr', angle: 1 }
  const tasks: Objective[] = [
    { title: 'Not a Feature', goal: 'Pilot Mei’s drone. Test two fixes or sell a slot for $120k.', destination, direct: true },
    { title: 'Runway Weather', goal: 'Keep Mei’s crews served for a quarter.', destination, direct: true },
    { title: 'The Second Shift', goal: 'Follow the route to Torpedo Wharf.', destination },
  ]
  for (const task of tasks) {
    const routed = task.destination && !task.direct
    const { hud, lines: body, scale, controls, panel: [x, y, w, h] } = draw(task, 480, 176, routed ? { turn, remaining: 170 } : {})
    expect(body.map(([value]) => value).join(' ')).toBe([task.goal, task.detail].filter(Boolean).join(' '))
    for (const [line, left, , , , , max] of body) {
      expect(left + line.length * 9).toBeLessThan(x + w)
      expect(max).toBeUndefined()
    }
    expect(hud['radarRadius']).toBe(0)
    expect((x + w) * scale).toBeLessThan(480 - 104)
    for (const button of controls.touchLayout().values()) {
      expect((x + w) * scale < button.x - button.radius || (y + h) * scale < button.y - button.radius).toBe(true)
    }
    if (task.destination) expect(hud['marker']).toHaveBeenCalled()
  }
})

const timedChoices = {
  title: 'Everything Is Fine', seconds: 24,
  goal: 'The bad build is still serving traffic. The previous build passed the release drill. (2 mistakes left.)',
  choices: { items: ['Double capacity', 'Ship another change', 'Restore last good build'], selected: 0 },
  prompt: 'Apply incident action',
}
const timing = { cursor: 0.8, center: 0.34, tolerance: 0.115 }

it.each([
  { width: 280, height: 157, task: { title: 'Local Changes', goal: 'Follow the signal to your backpack.', seconds: 39.6,
    locator: { point: { x: 56, z: 0 }, pulse: 0.5 } } },
  { width: 240, height: 135, task: { title: 'Series A Room', goal: 'Drag or use the stick. Release on a table.',
    seconds: 25, actionOnly: true, progress: 0.1, cue: { text: 'LEFT  /  RELEASE NOW' } } },
])('keeps the objective and timer on screen at $width×$height', ({ width, height, task }) => {
  const { panel, boxes, text, scale, controls, lines } = draw(task, width, height)
  expect(lines.map(([value]) => value).join(' ')).toBe(task.goal)
  expect(lines.length).toBeLessThanOrEqual(3)
  expect(text.mock.calls.some(([value]) => /^0:\d\d\.\d$/.test(value))).toBe(true)
  if (task.locator) expect(text.mock.calls.map(([value]) => value)).toContain('56 m')
  for (const [x, y, w, h] of [panel, ...boxes]) {
    expect(w).toBeGreaterThan(0)
    expect((x + w) * scale).toBeLessThanOrEqual(width)
    expect((y + h) * scale).toBeLessThanOrEqual(height)
    for (const button of controls.touchLayout().values()) {
      const { x: cx, y: cy, radius } = button
      expect((x + w) * scale <= cx - radius || x * scale >= cx + radius ||
        (y + h) * scale <= cy - radius || y * scale >= cy + radius).toBe(true)
    }
  }
})

const backpack = { title: 'Local Changes', goal: 'Follow the signal to your backpack.', seconds: 4.2,
  prompt: 'Open backpack', locator: { point: { x: 1, z: 0 }, pulse: 0.8 } }
const patchLead = { title: 'The Second Shift', goal: 'Run Outage to another post.', seconds: 24, actionOnly: true,
  progress: 1 / 3, prompt: 'Patch Outage to Toni', cue: { text: 'ONE SPARE SOCKET PER POST' } }

it.each([[480, 176], [320, 180]])('pages Priya’s briefing above the posts without squeezing text at %i×%i', (width, height) => {
  const line = { speaker: 'Priya', text: 'The last time the server crashed, Dev was at Burning Man. He says he felt it. Unplug a pager, follow the red pulse to its box, and run that cable to someone else’s post. You’ve got forty-five seconds for all three.' }
  const task = { ...patchLead, goal: 'Trace the red pulse to its box.', prompt: undefined, seconds: 45,
    cue: { text: 'JOBS LOST  /  BOTTOM CENTER', footer: true,
      caption: { heading: 'TRACE', text: 'Priya: ' + line.text, progress: 0 } } }
  const { hud, text, box, scale } = setup(task, width, height)
  hud['radar'] = vi.fn()
  const seen = new Set<string>()
  for (let step = 0; step <= 10; step++) {
    task.cue.caption.progress = step / 10
    text.mockClear()
    box.mockClear()
    hud.draw({ objective: task, line, title: task.title, sound: 'on' } as Display)
    const labels = text.mock.calls.map(([label]) => label)
    expect(labels).toEqual(expect.arrayContaining(['TRACE', '0:45.0', task.cue.text]))
    const [heading, center, , , , align, room] = text.mock.calls[0]
    expect(align).toBe('center')
    expect(room).toBeGreaterThanOrEqual(heading.length * 9)
    const caption = text.mock.calls.filter(([, , , font]) => font.startsWith('700 18px'))
    expect(caption).toHaveLength(2)
    const [left, , span] = box.mock.calls[0]
    for (const [label, x, , , , , max] of caption) {
      expect(max).toBeUndefined()
      expect((x - center - room! / 2) * scale).toBeGreaterThan(5)
      expect(x + label.length * 11).toBeLessThanOrEqual(left + span)
      seen.add(label)
    }
    for (const [, y, , h] of box.mock.calls) {
      expect((y + h) * scale < 32 || y * scale > 150).toBe(true)
    }
  }
  expect([...seen].join(' ').replaceAll('- ', '-')).toBe('Priya: ' + line.text)
})

it('keeps controller staffing guidance clear of the radar and rings at 480×176', () => {
  const task = { title: 'The Board Has Notes', goal: 'Hire for the longest line', fixedView: true,
    detail: 'You run the last window. Save 1 credit for the tour bus.',
    cue: { text: 'LEFT STICK TO A GOLD RING', footer: true } }
  const { hud, controls, text, box, scale } = setup(task, 480, 176)
  Object.assign(controls, { touch: false, gamepad: true })
  hud['radar'] = vi.fn()
  hud.draw({ objective: task, title: task.title, sound: 'on' } as Display)
  expect(hud['radar']).not.toHaveBeenCalled()
  const [, top, , height] = box.mock.calls[0]
  expect(text.mock.calls.map(([label]) => label).join(' ')).toContain(task.goal + ' ' + task.detail)
  expect((top + height) * scale).toBeLessThan(60)
  const cue = text.mock.calls.find(([label]) => label === task.cue.text)!
  expect(cue[2] * scale).toBeGreaterThan(150)
})

it('replaces the idle MOVE pad with the held stick instead of drawing both', () => {
  const task = { title: 'The Board Has Notes', goal: 'Hire for the longest line', fixedView: true,
    cue: { text: 'HOLD LEFT SIDE · SLIDE TO MOVE MILES', stickHint: true, footer: true } }
  const { hud, controls, text, box } = setup(task, 667, 262)
  const display = { objective: task, title: task.title, sound: 'on' } as Display
  hud.draw(display)
  expect(text.mock.calls.map(([label]) => label)).toContain('MOVE')
  expect(box.mock.calls.some(([, , , , color]) => color === '#fffc')).toBe(false)

  controls.stick = { id: 1, x: 81, y: 190, dx: 0, dy: -1 }
  text.mockClear()
  box.mockClear()
  hud.draw(display)
  expect(text.mock.calls.map(([label]) => label)).not.toContain('MOVE')
  expect(box.mock.calls.some(([, , , , color]) => color === '#fffc')).toBe(true)
})

it.each([[320, 180, 66], [320, 180, 143], [480, 176, 165]])(
  'keeps pager cues and prompts clear of the held stick at %i×%i from x=%i', (width, height, x) => {
    const { hud, controls, box, scale } = setup(patchLead, width, height)
    controls.stick = { id: 1, x, y: height - 48, dx: 1, dy: 1 }
    for (const prompt of [undefined, 'Take Jobs cable', 'Patch Jobs to Toni', 'Swap Outage for Audit']) {
      box.mockClear()
      hud['challenge']({ ...patchLead, prompt, cue: { text: 'JOBS LOST  /  BOTTOM CENTER', footer: true } }, 0)
      const [left, top, w, h] = box.mock.calls[0]
      expect(left * scale).toBeGreaterThan(x + 38 + 19)
      expect((left + w) * scale).toBeLessThanOrEqual(width)
      expect(top * scale).toBeGreaterThan(height - 20)
      expect((top + h) * scale).toBeLessThanOrEqual(height)
    }
  },
)

it.each([[844, 390], [667, 375], [667, 262]])('keeps the sprint cue clear of a stick held anywhere at %i×%i', (width, height) => {
  const task = { title: 'Acqui-Hire Rumor', goal: 'Run', cue: { text: 'PUSH STICK FULLY TO SPRINT' } }
  const { hud, controls, box, scale } = setup(task, width, height)
  const cue = () => {
    box.mockClear()
    hud['challenge'](task, hud['promptY'](hud['height']))
    return box.mock.calls[0].slice(0, 4).map(v => v as number * scale)
  }
  const [, , natural] = cue()
  for (let x = 40; x < width * .45; x += 20) {
    for (const y of [height - 20, height - 60, height - 130]) {
      controls.stick = { id: 1, x, y, dx: 0, dy: -.6 }
      const [left, top, w, h] = cue()
      expect(left >= x + 57 || left + w <= x - 57 || top >= y + 57 || top + h <= y - 57, x + ',' + y).toBe(true)
      expect(left).toBeGreaterThanOrEqual(0)
      expect(w).toBeGreaterThan(natural * .6)
      for (const button of controls.touchLayout().values()) {
        expect(left + w <= button.x - button.radius || top >= button.y + button.radius || top + h <= button.y - button.radius).toBe(true)
      }
    }
  }
})

it.each([[98, 705], [146, 664]])('keeps the pager action clear of a high portrait grip at %i,%i', (x, y) => {
  const { hud, controls, box, scale } = setup(patchLead, 390, 844)
  controls.stick = { id: 1, x, y, dx: 1, dy: 0 }
  hud['challenge']({ ...patchLead, cue: { text: 'PATCH OUTAGE TO TONI', footer: false } }, 708 / scale)
  const [left, , width] = box.mock.calls[0]
  expect(left * scale).toBeGreaterThan(x + 38 + 19)
  expect((left + width) * scale).toBeLessThanOrEqual(390)
})

it('shows the active retry label for a monitor footer, including on compact touch', () => {
  const task = { title: 'Controlled Launch', goal: 'Short. Pull farther back.', prompt: 'Retry cart 02',
    actionOnly: true, monitor: true, cue: { text: 'Short. Pull farther back.', footer: true } }
  const { hud, controls, text, box, scale } = setup(task, 480, 262)
  for (const [touch, gamepad, label] of [[true, false, 'ACT'], [false, false, 'E'], [false, true, 'A']] as const) {
    Object.assign(controls, { touch, gamepad, monitor: true })
    text.mockClear()
    box.mockClear()
    hud['challenge'](task, 126 / scale)
    expect(text.mock.calls.map(([value]) => value)).toEqual([label, task.prompt])
    const [, y, , height] = box.mock.calls[0]
    expect(y * scale).toBeGreaterThan(242)
    expect((y + height) * scale).toBeLessThanOrEqual(262)
  }
})

it('changes the cart retry action with the device without hiding the live touch control', () => {
  const failure = 'Three misses. The invites are all over the park.'
  const prompt = 'Retry cart 02'
  const guide = 'Three misses. Tap ACT to retry cart 02.'
  const task = { title: 'Controlled Launch', goal: failure, prompt,
    actionOnly: true, monitor: true, cue: { text: 'Short. Pull farther back.', footer: true } }
  const { hud, controls, text } = setup(task, 320, 176)
  for (const [touch, gamepad, label] of [[false, true, 'A'], [true, false, 'ACT'], [false, false, 'E']] as const) {
    Object.assign(controls, { touch, gamepad })
    text.mockClear()
    const objective = { ...task, goal: touch ? guide : failure }
    hud.draw({ title: task.title, objective, failure, sound: 'on' } as Display)
    const labels = text.mock.calls.map(([s]) => s)
    if (touch) {
      expect(labels.join(' ')).toContain(guide)
      expect(controls.touchLayout().get('KeyE')?.text).toBe(label)
      expect(controls.panel).toBeUndefined()
    } else {
      expect(labels.join(' ')).toContain(failure)
      expect(labels).toEqual(expect.arrayContaining([label, prompt]))
      expect(labels.join(' ')).not.toContain('ACT')
    }
  }
})

it.each(['touch', 'gamepad'])('keeps the minimap off the pager boxes with %s at 667×375', input => {
  const objective = { ...patchLead, cue: { text: 'DOWN + LEFT / TAKE OUTAGE', footer: true } }
  const { hud, controls } = setup(objective, 667, 375)
  Object.assign(controls, { touch: input === 'touch', gamepad: input === 'gamepad' })
  hud['radar'] = vi.fn()
  const display = { title: objective.title, sound: 'on' } as Display
  hud.draw({ ...display, objective })
  expect(hud['radar']).not.toHaveBeenCalled()
  hud.draw(display)
  expect(hud['radar']).toHaveBeenCalledOnce()
})

it('keeps the 235px square pager action below the deck when switching away from touch', () => {
  const { hud, controls, text, box, scale } = setup(patchLead, 235, 235)
  const objective = { ...patchLead, cue: { text: 'PATCH OUTAGE TO TONI', footer: true } }
  for (const touch of [true, false, true]) {
    Object.assign(controls, { touch, gamepad: !touch })
    text.mockClear()
    box.mockClear()
    hud.draw({ title: objective.title, objective, sound: 'on' } as Display)
    expect(text.mock.calls.map(([s]) => s).join(' ')).toContain((touch ? 'ACT ' : 'A ') + objective.prompt)
    expect(hud['missionBottom'] * scale).toBeLessThan(235 / 3)
    expect(box.mock.calls.at(-2)![1] * scale).toBeGreaterThan(235 * 2 / 3)
  }
})

it.each([
  [176, 54, 124, 'Audit', 'right'], [176, 44, 80, 'Audit', 'right'],
  [176, 54, 124, 'Outage', 'left'], [176, 44, 80, 'Outage', 'left'],
  [180, 54, 124, 'Audit', 'right'],
] as const)('keeps the stick high and the direction above the deck at 320×%i, grip (%i,%i), %s', (height, x, y, alert, side) => {
  const { hud, controls, box, text, scale } = setup(patchLead, 320, height)
  const goal = 'Take the ' + alert + ' cable · bottom ' + side
  const objective = { ...patchLead, goal, prompt: 'Take ' + alert + ' cable', cue: { text: 'TAKE ' + alert, footer: true } }
  controls.stick = { id: 1, x, y, dx: 1, dy: 1 }
  hud.draw({ title: objective.title, objective, sound: 'on' } as Display)
  const header = text.mock.calls.filter(([, , top]) => top < hud['missionBottom'])
  expect(header.map(([label]) => label).join(' ')).toContain(goal)
  expect(hud['missionBottom'] * scale).toBeLessThan(height / 4)
  expect(text.mock.calls.map(([label]) => label).join(' ')).toContain('ACT ' + objective.prompt)
  const buttons = controls.touchLayout()
  const act = buttons.get('KeyE')!, map = buttons.get('KeyM')!
  // The near row starts just below 5/8 of the overhead view.
  const row = height * 5 / 8
  expect(act.radius).toBe(map.radius)
  expect(act.y - 30).toBeGreaterThan(map.y + map.radius)
  expect(act.y + 30).toBeLessThan(row)
  const [, ringTop, , diameter] = box.mock.calls.at(-2)!
  expect(ringTop + diameter / 2).toBeCloseTo(act.y)
  for (const [, top, , h] of box.mock.calls.slice(-2)) {
    expect(top + h).toBeLessThan(row)
  }
})

it.each([[235, 95, 184], [320, 130, 250]])('keeps both pager rows clear on a %i px square with the stick held', (size, x, y) => {
  const { hud, controls, box, text, scale } = setup(patchLead, size, size)
  controls.stick = { id: 1, x, y, dx: 0, dy: -1 }
  for (const [goal, direction, prompt] of [
    ['Take the Audit cable · bottom right', 'DOWN + RIGHT / TAKE AUDIT', undefined],
    ['Take the Audit cable · bottom right', 'TONI LOST AUDIT · TAKE CABLE', 'Take Audit cable'],
    ['Run Jobs to Toni or Dev', 'PATCH JOBS TO TONI', 'Patch Jobs to Toni'],
    ['Run Outage to Kim', 'PATCH OUTAGE TO KIM', 'Patch Outage to Kim'],
  ] as const) {
    box.mockClear()
    text.mockClear()
    const cue = { text: direction, footer: controls.shortScreen }
    const objective = { ...patchLead, goal, prompt, cue }
    hud.draw({ title: objective.title, objective, sound: 'on' } as Display)
    const labels = text.mock.calls.map(([value]) => value).join(' ')
    expect(labels).toContain('0:24.0')
    expect(labels).toContain(goal)
    expect(labels).toContain(prompt ? 'ACT ' + prompt : direction)

    // The labels occupy the middle third of the square overhead camera.
    expect(hud['missionBottom'] * scale).toBeLessThan(size * .33)
    const act = controls.touchLayout().get('KeyE')!
    expect(act.y - act.radius).toBeGreaterThan(size * 2 / 3)
    const [ring, thumb] = box.mock.calls.slice(-2)
    const footer = box.mock.calls.slice(0, -2).filter(([, top]) => top >= hud['missionBottom'])
    expect(footer).toHaveLength(prompt ? 2 : 1)
    for (const [left, top, w, h] of footer) {
      expect(left).toBeGreaterThanOrEqual(0)
      expect((left + w) * scale).toBeLessThanOrEqual(size)
      expect(top * scale).toBeGreaterThan(act.y + act.radius)
      expect((top + h) * scale).toBeLessThanOrEqual(size)
    }
    for (const [, top, , h] of [ring, thumb]) {
      expect(top).toBeGreaterThan(size * 2 / 3)
      expect(top + h).toBeLessThan(footer[0][1] * scale)
    }
  }
})

it.each([[844, 390], [667, 375], [480, 176], [667, 262], [320, 180], [320, 176], [240, 135]])('keeps pager directions and actions below both rows at %i×%i', (width, height) => {
  const { hud, controls, text, box, scale } = setup(patchLead, width, height)
  hud['radar'] = vi.fn()
  const line = { speaker: 'Priya', text: 'Follow the pulse.' }
  for (const [direction, prompt] of [
    ['DOWN + RIGHT / TAKE JOBS', undefined],
    ['NOT OUTAGE / RIGHT TO JOBS', undefined],
    ['KIM LOST JOBS · TAKE CABLE', 'Take Jobs cable'],
    ['PATCH / UP TO TONI', undefined],
    ['PATCH JOBS TO TONI', 'Patch Jobs to Toni'],
    ['FULL  /  TAKE THE OLD CABLE', 'Swap Jobs for Outage'],
  ] as const) {
    box.mockClear()
    text.mockClear()
    const caption = { heading: 'PATCH', text: line.text, progress: .5 }
    const objective = { ...patchLead, prompt, cue: { text: direction, footer: true, caption } }
    hud.draw({ objective, line, title: objective.title, sound: 'on' } as Display)
    const act = controls.touchLayout().get('KeyE')!
    expect(controls.panel).toBeUndefined()
    const labels = text.mock.calls.map(([label]) => label).join(' ')
    expect(labels).toBe([caption.heading, '0:24.0', line.text, prompt ? 'ACT ' + prompt : direction].join(' '))
    const footer = box.mock.calls.filter(([, y]) => y >= hud['missionBottom'])
    expect(footer).toHaveLength(prompt ? 2 : 1)
    for (const [x, y, w, h] of footer) {
      expect(y * scale).toBeGreaterThan(act.y + act.radius)
      expect((y + h) * scale).toBeLessThanOrEqual(height)
      expect(x).toBeGreaterThanOrEqual(0)
      expect((x + w) * scale).toBeLessThanOrEqual(width)
    }
  }
})

it.each([[480, 176], [320, 176], [235, 235], [320, 320]])('keeps the clock and ACT when a pager caption gives way to the goal at %i×%i', (width, height) => {
  const { hud, controls, text } = setup(patchLead, width, height)
  const original = controls.touchLayout().get('KeyE')!
  const line = { speaker: 'Priya', text: 'All three.' }
  const caption = { heading: 'PATCH', text: line.text, progress: .8 }
  const cue = { ...patchLead.cue, footer: true }
  const display = { title: patchLead.title, sound: 'on' } as Display
  hud.draw({ ...display, line, objective: { ...patchLead, cue: { ...cue, caption } } })
  const act = controls.touchLayout().get('KeyE')!
  expect(text.mock.calls.map(([label]) => label).join(' ')).toBe('PATCH 0:24.0 All three. ACT Patch Outage to Toni')
  text.mockClear()
  hud.draw({ ...display, objective: { ...patchLead, seconds: 23.6, cue } })
  expect(text.mock.calls.map(([label]) => label).join(' ')).toBe('THE SECOND SHIFT 0:23.6 Run Outage to another post. ACT Patch Outage to Toni')
  expect(controls.touchLayout().get('KeyE')).toEqual(act)
  hud.draw({ ...display, objective: patchLead })
  expect(controls.touchLayout().get('KeyE')).toEqual(original)
})

it('keeps the portrait pager direction below the clock and the radar off the stick', () => {
  const objective = { ...patchLead, goal: 'Trace the red pulse to its box.',
    cue: { text: 'JOBS LOST  /  BOTTOM CENTER', footer: false, warning: true } }
  const { hud, controls, text, scale } = setup(objective, 390, 844)
  hud['radar'] = vi.fn()
  controls.stick = { id: 1, x: 74, y: 794, dx: 0, dy: -1 }
  const display = { title: objective.title, sound: 'on' } as Display
  for (const prompt of [undefined, 'Take Jobs cable']) {
    text.mockClear()
    hud.draw({ ...display, objective: { ...objective, prompt } })
    expect(hud['radar']).not.toHaveBeenCalled()
    const labels = text.mock.calls.map(([label]) => label)
    expect(labels).toContain('0:24.0')
    const [, , cueY] = text.mock.calls.find(([label]) => label === objective.cue.text)!
    expect(cueY - hud['cueHeight'] / 2).toBeGreaterThan(hud['missionBottom'])
    expect((cueY + hud['cueHeight'] / 2) * scale).toBeLessThan(844 / 4)
    if (prompt) expect(labels).toEqual(expect.arrayContaining(['ACT', prompt]))
  }
  hud.draw({ ...display, objective: patchLead })
  expect(hud['radar']).toHaveBeenCalledOnce()
})

it.each([
  { task: backpack, width: 320, height: 180 },
  { task: backpack, width: 280, height: 157 },
  { task: backpack, width: 240, height: 135 },
  { task: patchLead, width: 320, height: 176 },
  { task: patchLead, width: 300, height: 170 },
  { task: patchLead, width: 240, height: 135 },
])('keeps $task.prompt clear of the objective at $width×$height', ({ task, width, height }) => {
  const { hud, controls, text, box, scale } = setup(task, width, height)
  hud.draw({ objective: task, title: task.title, person: { x: 0, z: 0 }, yaw: 0, sound: 'on' } as Display)
  const labels = text.mock.calls.map(([label]) => label)
  const promptText = text.mock.calls.find(([label]) => label === task.prompt)!
  expect(promptText[6]).toBeUndefined()
  expect(labels.join(' ')).toContain(task.goal)
  if ('locator' in task) expect(labels).toContain('HERE')
  const promptIndex = box.mock.calls.findIndex(([x, y, w, h]) =>
    x < promptText[1] && x + w >= promptText[1] + task.prompt.length * 11 && y + h / 2 === promptText[2])
  expect(promptIndex).toBeGreaterThan(0)
  const [x, y, w, h] = box.mock.calls[promptIndex]
  expect(x).toBeGreaterThanOrEqual(0)
  expect(y).toBeGreaterThanOrEqual(0)
  expect((x + w) * scale).toBeLessThanOrEqual(width)
  expect((y + h) * scale).toBeLessThanOrEqual(height)
  for (const [left, top, span, depth] of box.mock.calls.slice(0, promptIndex)) {
    expect(x + w <= left || x >= left + span || y + h <= top || y >= top + depth,
      task.prompt + ' overlaps ' + [left, top, span, depth]).toBe(true)
  }
  for (const { x: cx, y: cy, radius: r } of controls.touchLayout().values()) {
    const boxes = 'locator' in task ? box.mock.calls.slice(0, promptIndex + 1) : [box.mock.calls[promptIndex]]
    for (const [left, top, span, depth] of boxes) {
      expect((left + span) * scale <= cx - r || left * scale >= cx + r ||
        (top + depth) * scale <= cy - r || top * scale >= cy + r).toBe(true)
    }
  }
})

it.each([[240, 135], [240, 350], [320, 176], [320, 180], [390, 844], [480, 176], [956, 440]])(
  'keeps the shot, tape trade and TAPE button readable at %i×%i', (width, height) => {
    const task: Objective = {
      title: 'The Keynote', goal: 'Shot 2/4  Stick: run and block the copy. Keep it out of the square.',
      detail: 'One backup tape (TAPE): skips this shot and a miss, but scores it as the full 18s and airs yesterday’s date. Misses 1/3.',
      feedback: 'Two robots on air · 2 misses left', monitor: true, tape: 'ready', actionOnly: true,
    }
    const { hud, text, box, scale } = setup(task, width, height)
    hud['touchButton'] = Hud.prototype['touchButton']
    hud.draw({ objective: task, title: task.title, sound: 'on' } as Display)
    const labels = text.mock.calls.map(([label]) => label)
    expect(labels.join(' ')).toContain(task.goal)
    expect(labels.join(' ')).toContain(task.detail)
    expect(labels).toContain('TAPE')
    expect(labels).toContain('SKIP ×1')
    expect(labels).not.toContain('ACT')
    const [x, y, w, h] = box.mock.calls[0]
    expect((x + w) * scale).toBeLessThanOrEqual(width)
    expect((y + h) * scale).toBeLessThan(height)
  },
)

it.each([undefined, 'Retry cart 02'])('keeps ACT on a monitor without a tape (prompt: %s)', prompt => {
  const task: Objective = {
    title: 'Controlled Launch', goal: 'Aim ahead.', monitor: true, actionOnly: true, prompt,
    cue: prompt ? undefined : { text: 'Stick: aim & pull back   ·   ACT launch', footer: true },
  }
  const { controls, hud, box, scale } = setup(task, 320, 180)
  const layout = controls.touchLayout()
  const act = layout.get('KeyE')!
  expect(act.text).toBe('ACT')
  expect(layout.has('Space')).toBe(false)
  if (task.cue) {
    hud['challenge'](task, 0)
    const [[x, , w]] = box.mock.calls
    expect((x + w) * scale).toBeLessThan(act.x - act.radius)
  }
})

it.each([[480, 176], [667, 262]])('keeps active objectives clear of touch controls and the radar at %i×%i', (width, height) => {
  const tasks: Objective[] = [
    timedChoices,
    { title: 'Whiteboard Interview', goal: 'Sprint after the whiteboard!', detail: 'Board 12 m ahead  ·  83 m of hill left',
      progress: .6, cue: { text: 'PUSH STICK FULLY UP TO SPRINT', warning: true } },
    { title: 'Whiteboard Interview', goal: 'Flip when the pointer hits green.', prompt: 'Invert tree', timing },
    { title: 'Paid Pilot', goal: 'Walk forward alongside Kim.', detail: 'Signature  ·  20%', progress: 0.2,
      prompt: 'Keep holding', cue: { text: 'PAUSED  /  MOVE FORWARD', warning: true } },
    { title: 'Series A Room', goal: 'Drag or use the stick. Release on a table.', seconds: 25, actionOnly: true,
      progress: 0.1, cue: { text: 'LEFT  /  RELEASE NOW' } },
    { title: 'Acqui-Hire Rumor', goal: 'Dev stayed  ·  Toni +6s', detail: '1 / 3 safe   ·   Kim leaves next',
      seconds: 13, progress: 1 / 3, cue: { text: 'CATCH KIM NEXT' } },
    { title: 'Acqui-Hire Rumor', goal: 'Run to whoever leaves next', detail: '0 / 3 safe   ·   Dev leaves next',
      seconds: 16, progress: 0, cue: { text: 'PUSH STICK FULLY TO SPRINT' } },
    { title: 'Everything Is Fine', goal: 'Jammed! Let go and try again.', detail: 'Or go left and stop the feed.',
      seconds: 20, actionOnly: true },
    { title: 'Everything Is Fine', goal: '← Stop the feed first, then roll back.', detail: 'Or roll back now: faster, but it can jam.',
      seconds: 19, actionOnly: true, prompt: 'Hold to stop feed', progress: 0 },
    { title: 'Everything Is Fine', goal: 'Hold the switch while you move left.', detail: 'Feed stopped  ·  No more jams',
      seconds: 15, actionOnly: true, prompt: 'Hold and move left', progress: 0.7 },
    { title: 'Local Changes', goal: 'Follow the signal to your backpack.', seconds: 39.6,
      locator: { point: { x: 56, z: 0 }, pulse: 0.5 } },
    backpack,
    { title: 'The Keynote', goal: 'Shot 2/4  Stick: run and block the copy. Keep it out of the square.', detail: 'One backup tape (TAPE): skips this shot and a miss, but scores it as the full 18s and airs yesterday’s date. Misses 1/3.',
      monitor: true, tape: 'ready', actionOnly: true, progress: 0, feedback: 'Two robots on air · 2 misses left',
      cue: { text: 'BLOCK RIGHT' } },
    { title: 'The Keynote', goal: 'Backup rolling. One miss erased.', detail: '40,000 people saw that.',
      monitor: true, tape: 'playing', actionOnly: true, cue: { text: 'YESTERDAY · DEC 19, 2026' }, progress: 0.1 },
    { title: 'The Keynote', goal: 'Shot 3/4  Stick circles gold. Keep the copy out of your camera cone.', detail: 'Backup tape used.',
      monitor: true, tape: 'spent', actionOnly: true, progress: .25, cue: { text: 'TWO ROBOTS  ·  CIRCLE RIGHT', warning: true } },
    { title: 'Controlled Launch', goal: 'Aim ahead of green cart 02.', detail: '1 / 3 landed · 1 / 3 misses',
      feedback: 'Overload! Aim for the next cart.', actionOnly: true, monitor: true, progress: 1 / 3,
      cue: { text: 'Stick: aim & pull back   ·   ACT launch', footer: true } },
  ]
  for (const task of tasks) {
    const { hud, panel, boxes, text, scale, controls, box, lines } = draw(task, width, height)
    const obstacles: number[][] = [[(width - 104) / scale, 10 / scale, 44 / scale, 44 / scale]]
    expect(hud['radarRadius']).toBe(0)
    const mission = [panel, ...boxes]
    for (const [line, x, y, font, , , max] of lines) {
      const length = line.length * (font.startsWith('700') ? 11 : 9)
      expect(max).toBeUndefined()
      expect(x + length).toBeLessThan(panel[0] + panel[2])
      expect(y + parseFloat(font.split(' ')[1]) / 2).toBeLessThanOrEqual(panel[1] + panel[3])
    }
    const words = lines.map(([line]) => line)
    expect(words.join(' ')).toBe([task.goal, task.detail, task.feedback].filter(Boolean).join(' '))
    if (task.locator) {
      const labels = text.mock.calls.map(([value]) => value)
      expect(labels).toEqual(expect.arrayContaining(['PROD', task.prompt ? 'HERE' : '56 m']))
      const timer = text.mock.calls.find(([label]) => /^0:\d\d\.\d$/.test(label))!
      const locator = text.mock.calls.find(([label]) => label === (task.prompt ? 'HERE' : '56 m'))!
      expect(locator[2] > panel[1] + panel[3] || locator[1] + locator[0].length * 11 < timer[1] - timer[0].length * 11).toBe(true)
    }
    if (task.seconds !== undefined) expect(text.mock.calls.some(([value]) => /^0:\d\d\.\d$/.test(value))).toBe(true)
    box.mockClear()
    hud['challenge'](task, hud['promptY'](hud['height']))
    for (const { x, y, radius: r } of controls.touchLayout().values()) {
      obstacles.push([(x - r) / scale, (y - r) / scale, 2 * r / scale, 2 * r / scale])
    }
    for (const [x, y, w, h] of box.mock.calls) obstacles.push([x, y, w, h])
    for (const [x, y, w, h] of mission) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0)
      expect((x + w) * scale).toBeLessThanOrEqual(width)
      expect((y + h) * scale).toBeLessThanOrEqual(height)
      for (const [left, top, span, depth] of obstacles) {
        expect(x + w <= left || x >= left + span || y + h <= top || y >= top + depth,
          task.title + ' overlaps ' + [left, top, span, depth]).toBe(true)
      }
    }
  }
})

it.each([[480, 400], [844, 390], [1280, 720], [2560, 1080]])('draws the launcher keys at a readable size at %i×%i', (width, height) => {
  const keys = [
    { caps: ['A', 'D'], label: 'Aim', active: false }, { caps: ['S'], label: 'Pull back', active: true },
    { caps: ['W'], label: 'Ease', active: false }, { caps: ['E'], label: 'Launch', active: false },
  ]
  const task = { title: 'Controlled Launch', goal: 'Pull back to reach cart 01.', monitor: true, actionOnly: true,
    cue: { text: '', footer: true, keys } }
  const { hud, controls, box, text, scale } = setup(task, width, height)
  controls.touch = false
  hud['challenge'](task, 0)
  expect(text.mock.calls.map(([s]) => s)).toEqual(['A', 'D', 'Aim', 'S', 'Pull back', 'W', 'Ease', 'E', 'Launch'])
  const [x, y, w, h] = box.mock.calls[0]
  expect(h * scale).toBeGreaterThan(32)
  expect(x).toBeGreaterThanOrEqual(0)
  expect((x + w) * scale).toBeLessThanOrEqual(width)
  expect((y + h) * scale).toBeLessThan(height)
  expect(box.mock.calls.filter(([, , , , color]) => color === '#89f5c7')).toHaveLength(1)
})

it.each([[320, 568], [390, 844]])('keeps the launcher instruction readable under the mission panel at %i×%i', (width, height) => {
  for (const cue of ['Pull the stick back', 'Steer onto the outline']) {
    const task = { title: 'Controlled Launch', goal: 'Pull back to reach cart 01.', monitor: true, actionOnly: true,
      cue: { text: cue, footer: true } }
    const { hud, controls, box, text, scale } = setup(task, width, height)
    controls.stick = { id: 1, x: 90, y: height * .6, dx: 0, dy: 50 }
    hud['missionBounds'] = { x: 12, y: 12, w: 300, h: 110 }
    hud['challenge'](task, 0)
    const [x, y, w, h] = box.mock.calls[0]
    expect(y).toBeGreaterThan(122)
    expect((y + h) * scale).toBeLessThan(height * .35)
    expect(x).toBeGreaterThanOrEqual(0)
    expect((x + w) * scale).toBeLessThanOrEqual(width)
    const [value, , , font] = text.mock.calls[0]
    expect(value).toBe(cue)
    expect(parseFloat(font.slice(4)) * scale).toBeGreaterThan(12)
  }
})

it.each([[844, 390], [390, 844], [667, 375]])('shows alerts, but not key hints, clear of the touch buttons and speedometer at %i×%i', (width, height) => {
  const { hud, controls, text, box, scale } = setup({ title: 'Pick up Kim', goal: '' }, width, height)
  Object.assign(controls, { onFootMission: false, driving: true })
  hud['radar'] = vi.fn()
  const show = (alert: boolean) => {
    text.mockClear()
    box.mockClear()
    hud.draw({ tip: 'Boxed in   ·   Traffic is making room. Hold stick down to back out', alert, sound: 'on',
      drive: { speed: 3, gear: 1, name: 'Sedan' } } as Display)
    return text.mock.calls.filter(([, , , , , align]) => align === 'center').map(([line]) => line).join(' ')
  }
  expect(show(false)).not.toContain('Boxed in')
  expect(show(true)).toContain('Boxed in · Traffic is making room. Hold stick down to back out')
  const [x, y, w, h] = box.mock.calls.map(call => call.slice(0, 4).map(n => Number(n) * scale)).at(-1)!
  expect(x).toBeGreaterThanOrEqual(0)
  expect(x + w).toBeLessThanOrEqual(width)
  const speed = Object.values(hud['speedBounds']!).map(n => n * scale)
  expect(x + w <= speed[0] || y + h <= speed[1] || y >= speed[1] + speed[3]).toBe(true)
  for (const button of controls.touchLayout().values()) {
    const dx = Math.max(x - button.x, 0, button.x - x - w), dy = Math.max(y - button.y, 0, button.y - y - h)
    expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(button.radius)
  }
})

it.each([
  [390, 844, true], [390, 844, false], [360, 640, true], [360, 640, false], [320, 440, true],
  [667, 375, true], [667, 375, false], [844, 390, true], [844, 390, false],
])('keeps a passenger’s caption, the speedometer and the phone button apart at %i×%i (touch %s)', (width, height, touch) => {
  const { hud, controls, box, scale } = setup({ title: 'Series B Founder', goal: '' }, width, height)
  Object.assign(controls, { onFootMission: false, driving: true, touch })
  hud['radar'] = vi.fn()
  const setProperty = vi.mocked(hud['canvas'].parentElement!.style.setProperty)
  const text = 'This starter’s older than my company, and it’s the only one that’s growing. Take the corners gently.'
  const show = (line?: { speaker: string, text: string }) => {
    box.mockClear()
    hud.draw({ tip: 'Passenger aboard · EXIT again to cancel the ride with no fare', alert: true, sound: 'on', line,
      drive: { speed: 3, gear: 1, name: 'Sport Coupe' } } as unknown as Display)
    const lift = parseFloat(setProperty.mock.calls.findLast(([name]) => name === '--banner-lift')![1]!)
    return { lift, boxes: box.mock.calls.filter(call => call[5] === 8).map(call => call.slice(0, 4).map(Number)) }
  }
  show()
  expect(hud['speedBounds']).toBeDefined()
  const { lift, boxes: [caption, alert] } = show({ speaker: 'Sourdough Founder', text })
  const speed = hud['speedBounds']
  const [x, y, w, h] = caption
  expect(!speed || x + w <= speed.x || y + h <= speed.y || y >= speed.y + speed.h).toBe(true)
  if (width < height) {
    expect(speed).toBeUndefined()
    if (height > 480) {
      expect(alert[1] + alert[3]).toBeLessThanOrEqual(y)
      expect(height - lift).toBeLessThan(alert[1] * scale)
    }
  } else expect(lift).toBe(0)
})

const passengerLine = 'This starter’s older than my company, and it’s the only one that’s growing. Take the corners gently.'

function passengerHud(width: number, height: number) {
  const { hud, controls, box, scale } = setup({ title: 'Sourdough Founder', goal: '' }, width, height)
  Object.assign(controls, { onFootMission: false, driving: true })
  const { marker } = Hud.prototype as unknown as { marker: Hud['marker'] }
  const c = hud['c'] as unknown as Record<string, unknown>
  const translate = vi.fn(), rotate = vi.fn()
  Object.assign(c, { translate, rotate, moveTo: vi.fn(), lineTo: vi.fn() })
  Object.assign(hud, { radar: vi.fn(), marker, city: { ground: () => 0 } })
  const camera = new PerspectiveCamera(50, width / height)
  camera.position.set(0, 2, 8)
  camera.updateMatrixWorld()
  const setProperty = vi.mocked(hud['canvas'].parentElement!.style.setProperty)
  const show = (text?: string, alert = true, x = 0) => {
    box.mockClear(); translate.mockClear(); rotate.mockClear()
    hud.draw({ tip: 'Passenger aboard · EXIT again to cancel the ride with no fare', alert, sound: 'on', camera, yaw: 0, time: 0, missionLabel: 'Series A Founder',
      person: { x: 0, z: 0 }, line: text ? { speaker: 'Sourdough Founder', text } : undefined,
      objective: { title: 'Sourdough Founder', goal: 'The Castro · $115 + $170 tip', detail: 'The tip shrinks with time and every bump.',
        destination: { x, z: -90 }, seconds: 77 },
      drive: { speed: 3, gear: 1, name: 'Sport Coupe' } } as unknown as Display)
    const boxes = box.mock.calls.filter(call => call[5] === 8 && call[1] > hud['missionBottom'])
      .map(call => call.slice(0, 4).map(n => Number(n) * scale))
    return { boxes, controls: setProperty.mock.calls.findLast(([name]) => name === '--crowded-controls')![1],
      pin: translate.mock.calls[0]?.map(n => Number(n) * scale), turn: rotate.mock.calls[0]?.[0] }
  }
  return { hud, controls, camera, scale, show }
}

it.each([[320, 440], [420, 440], [480, 440], [500, 440]])('keeps the ride card, caption, exit warning and route marker apart on a %i×%i touch screen', (width, height) => {
  const { hud, controls, scale, show } = passengerHud(width, height)
  for (const alert of [true, false]) {
    const shown = show(passengerLine, alert)
    expect(shown.boxes).toHaveLength(alert ? 2 : 1)
    expect(shown.controls).toBe('hidden')
    const [caption, warning] = shown.boxes, [px, py] = shown.pin
    expect(py - 52 * scale).toBeGreaterThanOrEqual(caption[1] + caption[3])
    if (warning) expect(warning[1] >= py || warning[1] + warning[3] <= caption[1]).toBe(true)
    for (const [x, y, w, h] of [...shown.boxes, [px - 20, py - 52 * scale, 40, 52 * scale]]) {
      for (const button of controls.touchLayout().values()) {
        const dx = button.x - Math.min(Math.max(button.x, x), x + w), dy = button.y - Math.min(Math.max(button.y, y), y + h)
        expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(button.radius)
      }
    }
  }
  expect(show(undefined).controls).toBe('')
  expect(hud['speedBounds']).toBeDefined()
})

it.each([[320, 440, 0], [320, 440, 12], [320, 440, 200], [320, 430, 200], [360, 480, 12]])(
  'keeps the speed clear of the phone button, EXIT and route distance on a %i×%i touch screen (target x %i)', (width, height, x) => {
    const { hud, controls, scale, show } = passengerHud(width, height)
    const { pin } = show(undefined, false, x)
    hud.radioBounds = { left: 10, right: 157, top: hud['missionBottom'] * scale + 108, bottom: hud['missionBottom'] * scale + 160 }
    expect(show(undefined, false, x).pin).toEqual(pin)
    const speed = hud['speedBounds']!, half = ('90 m'.length * 9.5 + 19) / 2 * scale
    const radioTop = hud['missionBottom'] * scale + 60
    const [left, top, right, bottom] = [speed.x, speed.y, speed.x + speed.w, speed.y + speed.h].map(n => n * scale)
    expect(top).toBeGreaterThanOrEqual(204)
    expect(right).toBeLessThanOrEqual(width)
    for (const button of controls.touchLayout().values()) {
      const dx = button.x - Math.min(Math.max(button.x, left), right), dy = button.y - Math.min(Math.max(button.y, top), bottom)
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(button.radius)
    }
    expect(pin[0] + half <= left || pin[1] <= top || pin[1] - 52 * scale >= bottom).toBe(true)
    expect(pin[0] - half >= 157 || pin[1] <= radioTop || pin[1] - 52 * scale >= radioTop + 44).toBe(true)
  })

it.each([
  [320, 440, false], [320, 440, true], [320, 430, true], [360, 480, true], [360, 640, true], [390, 844, false], [390, 844, true], [480, 440, true], [500, 440, false], [500, 440, true],
])('slides the route marker around the buttons, speed and neighborhood name on a %i×%i touch screen (name showing %s)', (width, height, named) => {
  const { hud, controls, scale } = passengerHud(width, height)
  const camera = new PerspectiveCamera(50, width / height)
  const { translate } = hud['c'] as unknown as { translate: ReturnType<typeof vi.fn> }
  const project = vi.spyOn(Vector3.prototype, 'project')
  let last: number[] | undefined, time = 0, opening = false
  let line: { speaker: string, text: string } | undefined, heat: object | undefined
  const frame = (across: number, down: number) => {
    project.mockReturnValueOnce(new Vector3(2 * across - 1, 1 - 2 * down, .9))
    translate.mockClear()
    hud.draw({ sound: 'on', camera, yaw: 0, time: time += 1 / 60, line, heat, missionLabel: 'Series A Founder', person: { x: 0, z: 0 },
      neighborhoodBanner: named ? { name: 'THE CASTRO', tagline: 'The street has better lighting than your deck', alpha: 1 } : undefined,
      objective: { title: 'Sourdough Founder', goal: 'The Castro', destination: { x: 0, z: -90 } },
      drive: { speed: 3, gear: 1, name: 'Sport Coupe' } } as unknown as Display)
    const [x, y] = translate.mock.calls[0].map(n => Number(n) * scale), half = ('90 m'.length * 9.5 + 19) / 2 * scale
    const left = x - half, right = x + half, top = y - 52 * scale, bottom = y + 18 * scale
    const clear = (b: { x: number, y: number, w: number, h: number }) => right <= b.x || left >= b.x + b.w || bottom <= b.y || top >= b.y + b.h
    const bounds = [hud['speedBounds'], hud['bannerBounds'], hud['missionBounds'], hud['heatBounds'], hud['crowded']].filter(b => !!b)
      .map(b => ({ x: b.x * scale, y: b.y * scale, w: b.w * scale, h: b.h * scale }))
    const buttons = [...controls.touchLayout().values()].map(({ x, y, radius }) => ({ x: x - radius, y: y - radius, w: 2 * radius, h: 2 * radius }))
    const radio = { x: width <= 492 ? 12 : 148, y: hud['missionBottom'] * scale + (width <= 492 ? 60 : 8), w: width <= 492 ? 146 : 44, h: 44 }
    const bulletin = hud.radioBounds
    const panel = bulletin ? [{ x: bulletin.left, y: bulletin.top, w: bulletin.right - bulletin.left, h: bulletin.bottom - bulletin.top }] : []
    for (const box of time > .1 && !opening ? [...bounds, ...buttons, ...panel, ...line ? [] : [radio]] : []) {
      expect(clear(box), JSON.stringify({ across, down, marker: { left, right, top, bottom }, box })).toBe(true)
    }
    expect(left).toBeGreaterThanOrEqual(0)
    expect(right).toBeLessThanOrEqual(width)
    if (last) expect(Math.hypot(x - last[0], y - last[1]), JSON.stringify({ across, down, last, x, y })).toBeLessThan(width / 18)
    last = [x, y]
  }
  for (const across of [.05, .3, .5, .7, .95]) for (let down = .08; down < .92; down += .004) frame(across, down)
  for (const down of [.2, .4, .6, .8]) for (let across = .05; across < .95; across += .01) frame(across, down)
  // Cards that open over the marker move it aside at the same speed.
  const settle = (across: number, down: number) => { for (let i = 0; i < 40; i++) frame(across, down) }
  const sweep = () => { for (const across of [.3, .95]) for (let down = .08; down < .92; down += .01) frame(across, down) }
  const open = (change: () => void) => { opening = true; change(); settle(.95, .6); opening = false }
  settle(.95, .6)
  if (width <= 492) {
    // The star card's own drawing needs a full canvas, so keep only its place.
    Object.assign(hud, { virality: () => {
      const { right, top } = hud['viralityPlace'](true), w = 184 / scale, h = 44 / scale
      hud['heatBounds'] = { x: right - w, y: top, w, h }
      return top + h
    } })
    open(() => { heat = { stars: 1, maxStars: 5, heat: 10, label: 'Subtweeted', pulse: 0, cooling: false } })
    sweep()
    open(() => { heat = undefined })
  }
  const top = hud['missionBottom'] * scale + (width <= 492 ? 108 : 56)
  open(() => { hud.radioBounds = { left: 12, right: width <= 492 ? width - 84 : width - 140, top, bottom: top + 90 } })
  sweep()
  open(() => { line = { speaker: 'Sourdough Founder', text: passengerLine }; hud.radioBounds = undefined })
  sweep()
  open(() => { line = undefined })
  project.mockRestore()
})

it.each([[320, 440], [320, 430], [360, 480], [480, 440]])('keeps the exit warning off the speed, route distance and buttons after the caption on a %i×%i touch screen', (width, height) => {
  const { hud, controls, scale, show } = passengerHud(width, height)
  const { boxes: [[x, y, w, h]], pin } = show(undefined)
  const speed = hud['speedBounds']!, half = ('90 m'.length * 9.5 + 19) / 2 * scale
  const radio = hud['missionBottom'] * scale + 60
  for (const [left, top, right, bottom] of [
    [speed.x * scale, speed.y * scale, (speed.x + speed.w) * scale, (speed.y + speed.h) * scale],
    [pin[0] - half, pin[1] - 52 * scale, pin[0] + half, pin[1]],
    [10, radio, 157, radio + 44],
    [width - 54, 160, width - 10, 204],
  ]) expect(x + w <= left || x >= right || y + h <= top || y >= bottom).toBe(true)
  for (const button of controls.touchLayout().values()) {
    const dx = button.x - Math.min(Math.max(button.x, x), x + w), dy = button.y - Math.min(Math.max(button.y, y), y + h)
    expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(button.radius)
  }
})

it.each([[320, 440], [360, 480]])('shows the neighborhood name clear of the speed and buttons on a %i×%i touch screen', (width, height) => {
  const { hud, controls, scale } = passengerHud(width, height)
  const camera = new PerspectiveCamera(50, width / height)
  hud.draw({ sound: 'on', camera, yaw: 0, time: 0, missionLabel: 'Series A Founder', person: { x: 0, z: 0 },
    objective: { title: 'Pick up Sourdough Founder', goal: 'To The Castro · $115 + tip', destination: { x: 0, z: -90 } },
    neighborhoodBanner: { name: 'THE CASTRO', tagline: 'The street has better lighting than your deck', alpha: 1 },
    drive: { speed: 46, gear: 6, name: 'Sport Coupe' } } as unknown as Display)
  const speed = hud['speedBounds']!, banner = hud['bannerBounds']!
  const bulletin = { left: 0, right: banner.x * scale + 20, top: banner.y * scale - 20, bottom: banner.y * scale + 10 }
  expect(hud.coversText(bulletin)).toBe(true)
  expect(hud.coversText({ ...bulletin, right: banner.x * scale })).toBe(false)
  expect(banner.x + banner.w <= speed.x || banner.y >= speed.y + speed.h || banner.y + banner.h <= speed.y).toBe(true)
  const [left, top, right, bottom] = [banner.x, banner.y, banner.x + banner.w, banner.y + banner.h].map(n => n * scale)
  expect(left).toBeGreaterThanOrEqual(0)
  for (const button of controls.touchLayout().values()) {
    const dx = button.x - Math.min(Math.max(button.x, left), right), dy = button.y - Math.min(Math.max(button.y, top), bottom)
    expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(button.radius)
  }
})

it.each([
  [320, 568, true], [360, 640, true], [390, 844, true], [430, 932, true], [500, 440, true],
  [320, 568, false], [360, 640, false], [390, 844, false], [430, 932, false], [500, 440, false],
])('shows the neighborhood name with the whole speedometer on a %i×%i phone (touch %s)', (width, height, touch) => {
  const { hud, controls, scale } = passengerHud(width, height)
  Object.assign(controls, { touch })
  hud['radar'] = vi.fn()
  const setProperty = vi.mocked(hud['canvas'].parentElement!.style.setProperty)
  hud.draw({ sound: 'on', camera: new PerspectiveCamera(50, width / height), yaw: 0, time: 0, missionLabel: 'Series A Founder', person: { x: 0, z: 0 },
    objective: { title: 'Pick up Sourdough Founder', goal: 'To The Castro · $115 + tip', destination: { x: 0, z: -90 } },
    neighborhoodBanner: { name: 'THE CASTRO', tagline: 'The street has better lighting than your deck', alpha: 1 },
    drive: { speed: 9, gear: 1, name: 'Sport Coupe' } } as unknown as Display)
  const speed = hud['speedBounds']!, banner = hud['bannerBounds']!
  expect(banner.x + banner.w <= speed.x || banner.y >= speed.y + speed.h || banner.y + banner.h <= speed.y).toBe(true)
  expect(banner.y).toBeGreaterThan(hud['missionBottom'])
  if (touch) expect(banner.y * scale >= 206 || (banner.x + banner.w) * scale <= width - 54).toBe(true)
  else expect(height - parseFloat(setProperty.mock.calls.findLast(([name]) => name === '--banner-lift')![1]!)).toBeLessThan(banner.y * scale)
})

it.each([
  [320, 568, true], [390, 844, true], [430, 932, true], [320, 568, false], [390, 844, false], [430, 932, false],
])('keeps the street-fight loss notice clear of the phone button and controls on a %i×%i phone (touch %s)', (width, height, touch) => {
  const { hud, controls, box, scale } = setup({ title: '', goal: '' }, width, height)
  Object.assign(controls, { onFootMission: false, touch })
  hud['radar'] = vi.fn()
  const setProperty = vi.mocked(hud['canvas'].parentElement!.style.setProperty)
  hud.draw({ tip: 'You got jumped. Your AirPods are gone.', alert: true, sound: 'on' } as Display)
  const [x, y, w, h] = box.mock.calls.findLast(call => call[5] === 8)!.slice(0, 4).map(n => Number(n) * scale)
  const lift = parseFloat(setProperty.mock.calls.findLast(([name]) => name === '--banner-lift')![1]!)
  if (touch) {
    for (const button of controls.touchLayout().values()) {
      const dx = button.x - Math.min(Math.max(button.x, x), x + w), dy = button.y - Math.min(Math.max(button.y, y), y + h)
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(button.radius)
    }
  } else expect(height - lift).toBeLessThan(y)
})

it('points a marker moved beside the buttons toward the drop-off', () => {
  const { show } = passengerHud(320, 440)
  // The chevron points down at 0, so its tip is at (-sin, cos). The caption covers the drop-off, up and to the right.
  for (const x of [0, 24]) {
    const { turn } = show(passengerLine, false, x)
    expect(-Math.sin(turn)).toBeGreaterThan(0)
    expect(Math.cos(turn)).toBeLessThan(0)
  }
})

it('points the arrow up at a drop-off just above a marker that a caption pushed down', () => {
  const { camera, show } = passengerHud(320, 440)
  camera.rotation.x = 0.06983241274151204
  camera.updateMatrixWorld()
  const { turn } = show(passengerLine, false, -12)
  expect(Math.cos(turn)).toBeLessThan(0)
})

it('reports a radio bulletin that would cover a passenger’s caption at 320×568, until the caption closes', () => {
  const { hud, show } = passengerHud(320, 568)
  const { boxes: [[x, y]] } = show(passengerLine, false)
  const bulletin = { left: 12, right: 236, top: y - 26, bottom: y + 26 }
  expect(hud.showsText).toBe(true)
  expect(hud.coversText(bulletin)).toBe(true)
  expect(hud.coversText({ ...bulletin, top: y - 52, bottom: y })).toBe(false)
  expect(hud.coversText({ ...bulletin, left: 0, right: x })).toBe(false)
  show(undefined, false)
  expect(hud.showsText).toBe(false)
  expect(hud.coversText(bulletin)).toBe(false)
})

it.each([[480, 320], [568, 320], [667, 375], [844, 390]])(
  'leaves the radio and phone buttons up and the exit warning off the caption on a %i×%i touch screen', (width, height) => {
    const { boxes, controls } = passengerHud(width, height).show(passengerLine)
    expect(controls).toBe('')
    const [caption, warning] = boxes.length > 1 ? boxes : [boxes[0]]
    if (warning) expect(warning[1] >= caption[1] + caption[3] || warning[1] + warning[3] <= caption[1]
      || warning[0] >= caption[0] + caption[2] || warning[0] + warning[2] <= caption[0]).toBe(true)
  })

it.each([
  { name: 'an investor beside his board', target: { x: -5, z: 1 }, shown: 'on the grass' },
  { name: 'an investor out of view', target: { x: 40, z: 0 }, shown: 'low at the edge' },
])('keeps the distance marker off the prices for $name', ({ target, shown }) => {
  const camera = new PerspectiveCamera(54, 16 / 9)
  camera.position.set(0, 5, 10)
  camera.lookAt(0, 1.4, -2)
  camera.updateMatrixWorld()
  const translate = vi.fn()
  const c = new Proxy({ translate } as Record<string, unknown>, { get: (o, k) => o[k as string] ?? vi.fn(), set: () => true })
  Hud.prototype['marker'].call({
    c, city: { ground: () => 0 }, width: 1280, height: 720, layout: {}, box: vi.fn(), text: vi.fn(),
  } as never, { person: { x: 5, z: -1 }, yaw: 0, camera, time: 0, objective: { goal: '', staged: true } } as never, target, .3)
  const [x, y] = translate.mock.calls[0]
  if (shown === 'on the grass') expect(x).toBeLessThan(640)
  else expect(Math.abs(x - 640)).toBe(582)
  expect(y).toBeGreaterThan(400)
})

it.each([[844, 390], [667, 375], [390, 844], [1280, 720]])('keeps the camera frame and readout off the objective at %i×%i', (width, height) => {
  const task: Objective = { title: 'Local Changes', goal: 'Get Casey and the Painted Ladies.', viewfinder: true, actionOnly: true, prompt: 'Take photo' }
  const { hud, box, c } = setup(task, width, height)
  const translate = vi.fn(), moveTo = vi.fn()
  Object.assign(c, { translate, moveTo, lineTo: vi.fn() })
  hud['mission']({ title: task.title, missionLabel: 'Engineering intern', person: { x: 0, z: 0 }, yaw: 0 } as Display, task)
  const [px, py, pw, ph] = box.mock.calls[0]
  box.mockClear()
  hud['viewfinder'](true)
  const [cx, cy] = translate.mock.calls[0]
  const [x, y] = box.mock.calls[0]
  const clear = (left: number, top: number) => left >= px + pw || top >= py + ph
  expect(clear(cx + x, cy + y)).toBe(true)
  expect(clear(cx + moveTo.mock.calls[0][0] - 32, cy + moveTo.mock.calls[0][1])).toBe(true)
  const bottom = cy + Math.max(...moveTo.mock.calls.map(call => call[1]))
  expect(bottom).toBeLessThan(hud['promptLayout']('Take photo', hud['promptY'](hud['height'])).top)
})

it.each([[240, 135], [256, 144], [280, 140], [320, 150], [320, 176], [380, 176], [384, 140], [480, 176], [568, 320], [667, 375]])(
  'keeps the rows of an in-car result apart and clear of the buttons at %i×%i', (width, height) => {
    for (const [key, value, words, headline] of [
      ['completion', 'Ferry Dash cleared · Course result 22.97 s (−2 s for a clean run) · Best 22.30 s · #3/4  ·  +$95',
        ['Ferry Dash cleared', '22.97 s', 'Best 22.30 s', '#3/4', '+$95']],
      ['failure', 'Ferry Dash clock expired · Try again at Pier 14', ['Ferry Dash clock expired', 'Try again at Pier 14']],
      ['completion', 'Fort Point Historic Brick Archway · $140 fare + $210 tip', ['$140 fare', '$210 tip'], '+$350'],
    ] as const) {
      const { hud, controls, text, c, scale } = setup({ title: '', goal: '' }, width, height)
      Object.assign(controls, { onFootMission: false, driving: true })
      // Close to the widths of Inter 600.
      const wide = (letter: string) => /[ .·()’]/.test(letter) ? .3 : /\d/.test(letter) ? .64 : .58
      c.measureText = s => ({ width: [...s].reduce((sum, letter) => sum + wide(letter), 0) * parseFloat(c.font.match(/([\d.]+)px/)![1]) })
      const { thumb } = hud['layout']
      hud.soundButton.getBoundingClientRect = () => (thumb ? { left: width - 2 * thumb - 15, bottom: thumb + 5 } : { left: width - 104, bottom: 54 }) as DOMRect
      hud.draw({ title: '', sound: 'on', drive: { speed: 12, name: 'Sport coupe', gear: 2, yaw: 0 }, headline, [key]: value } as unknown as Display)
      const gauge = hud['speedBounds']!
      expect(gauge).toBeDefined()
      expect(text.mock.calls.map(([s]) => s)).toEqual(expect.arrayContaining(['D2', '27', 'MPH']))
      const { x, y, w, h } = hud['resultBounds']!
      const rows = text.mock.calls.filter(([, , , font]) => font.startsWith('600 '))
      expect(x < gauge.x + gauge.w && x + w > gauge.x && y < gauge.y + gauge.h && y + h > gauge.y).toBe(false)
      const size = parseFloat(rows[0][3].split(' ')[1])
      rows.forEach(([, , row], i) => { if (i) expect(row - rows[i - 1][2]).toBeGreaterThanOrEqual(size) })
      expect(rows[0][2] - size / 2).toBeGreaterThan(y + 4)
      expect(rows.at(-1)![2] + size / 2).toBeLessThanOrEqual(y + h)
      const shown = rows.map(([s]) => s).join(' ').replace(/[\s·]+/g, ' ')
      for (const word of words) expect(shown).toContain(word)
      if (headline) expect(text.mock.calls.map(([s]) => s).join(' ')).toContain(headline)
      for (const button of [...controls.touchLayout().values(), ...thumb ? [{ x: width - 3.5 * (thumb + 10), y: thumb / 2 + 5, radius: thumb / 2 }] : [{ x: width - 182, y: 32, radius: 22 }]]) {
        const nx = Math.max(x * scale, Math.min(button.x, (x + w) * scale)), ny = Math.max(y * scale, Math.min(button.y, (y + h) * scale))
        expect(Math.max(Math.abs(nx - button.x), Math.abs(ny - button.y))).toBeGreaterThanOrEqual(button.radius)
      }
    }
  },
)

it.each([[320, 440], [320, 568], [360, 640], [390, 844], [430, 932], [480, 176], [568, 320], [667, 375], [844, 390]])(
  'keeps an in-car result clear of the speed, stars, caption and buttons at %i×%i', (width, height) => {
    const scorecard = { heading: '+552,470,428 pts', detail: '24.300s active   ·   0 errors   ·   552,470,428 pts total', better: [],
      outlook: 'Finish 14 more side jobs for +39,000,000,000 pts' }
    const line = { speaker: 'VC passenger', text: 'You beat the ferry. I’m calling it a liquidity event, and so will my limited partners on Monday.' }
    for (const result of [
      { completion: 'Ferry Dash cleared · Course result 22.97 s (−2 s for a clean run) · Best 22.30 s · #3/4  ·  +$95' },
      { failure: 'Ferry Dash clock expired · Try again at Pier 14' },
      { completion: 'Ferry Dash cleared', scorecard },
    ]) {
      for (const spoken of [undefined, line]) {
        const { hud, controls, box, scale } = setup({ title: '', goal: '' }, width, height)
        Object.assign(controls, { onFootMission: false, driving: true })
        const speed = vi.spyOn(hud as unknown as { speedometer: Hud['speedometer'] }, 'speedometer')
        const virality = vi.spyOn(hud as unknown as { virality: Hud['virality'] }, 'virality').mockReturnValue(0)
        const wide = width > 492 || controls.compactTouchLayout, { thumb } = hud['layout']
        hud.soundButton.getBoundingClientRect = () => (!wide ? { left: width - 54, bottom: 104 }
          : thumb ? { left: width - 2 * thumb - 15, bottom: thumb + 5 } : { left: width - 104, bottom: 54 }) as DOMRect
        hud.draw({ title: '', sound: 'on', drive: { speed: 12, name: 'Sport coupe', gear: 2, yaw: 0 }, heat: { stars: 5 },
          line: spoken, ...result } as unknown as Display)
        const { x, y, w, h } = hud['resultBounds']!
        const later = box.mock.calls.slice(box.mock.calls.findIndex(([left, top]) => left === x && top === y) + 2)
        for (const [left, top, wide, high] of later) {
          expect(left < x + w && left + wide > x && top < y + h && top + high > y).toBe(false)
        }
        expect(speed).toHaveBeenCalledOnce()
        expect(virality).not.toHaveBeenCalled()
        // The phone button is fourth from the right along the top.
        if (wide && !('scorecard' in result)) expect((x + w) * scale).toBeLessThanOrEqual(width - (thumb ? 4 * thumb + 35 : 204))
        for (const button of controls.touchLayout().values()) {
          const nx = Math.max(x * scale, Math.min(button.x, (x + w) * scale)), ny = Math.max(y * scale, Math.min(button.y, (y + h) * scale))
          expect(Math.max(Math.abs(nx - button.x), Math.abs(ny - button.y))).toBeGreaterThanOrEqual(button.radius)
        }
        if (!('scorecard' in result) && !spoken) expect(hud['speedBounds']).toBeDefined()
      }
    }
  },
)

it.each([[384, 140], [402, 135], [412, 160], [420, 172], [568, 150]])(
  'keeps the driving buttons clear of the speedometer and mission card at %i×%i', (width, height) => {
    const task = { title: 'Free roam', goal: 'The city is yours.' }
    const { hud, controls, scale } = setup(task, width, height)
    Object.assign(controls, { onFootMission: false, driving: true })
    hud.draw({ title: '', sound: 'on', objective: task, drive: { speed: 12, name: 'Sport coupe', gear: 2 } } as unknown as Display)
    const buttons = controls.touchLayout(), horn = buttons.get('KeyH')!, gauge = hud['speedBounds']!
    expect(horn.radius).toBeGreaterThanOrEqual(18)
    expect(horn.y - horn.radius).toBeGreaterThan((gauge.y + gauge.h) * scale)
    for (const code of ['KeyH', 'Space', 'KeyF']) {
      const { x, y, radius } = buttons.get(code)!
      expect(y + radius).toBeLessThanOrEqual(height)
      for (const card of [gauge, hud['missionBounds']!]) {
        const nx = clamp(x, card.x * scale, (card.x + card.w) * scale), ny = clamp(y, card.y * scale, (card.y + card.h) * scale)
        expect(Math.hypot(nx - x, ny - y)).toBeGreaterThan(radius)
      }
    }
  },
)
