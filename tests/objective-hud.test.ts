import { afterEach, expect, it, vi } from 'vitest'
import type { Objective } from '../src/assignment'
import { Controls } from '../src/controls'
import { Hud, type Display } from '../src/hud'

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
    c, box, controls, arrow: vi.fn(), marker: vi.fn(), soundButton: { dataset: { state: 'on' } },
    canvas: { parentElement: { style: { setProperty: vi.fn() } } },
  })
  const text = vi.fn<Hud['text']>()
  hud['text'] = text
  hud['resize']()
  return { hud, controls, box, text, c, scale: hud['scale'] }
}

function draw(task: Objective, width = 1016, height = 645, display: Partial<Display> = {}) {
  const { hud, controls, box, text, c } = setup(task, width, height)
  hud['mission']({ title: task.title, missionLabel: 'Act II · 13/25', person: { x: 0, z: 0 }, yaw: 0, ...display } as Display, task)
  const [, top, , h] = box.mock.calls[0]
  const lines = text.mock.calls.slice(2)
  return { hud, controls, box, text, lines, bottom: top + h, panel: c.fillRect.mock.calls[0],
    boxes: box.mock.calls, scale: hud['scale'] }
}

it.each([[1016, 645], [667, 262], [480, 176]])('wraps the full briefing above the radar at %i×%i', (width, height) => {
  const goal = 'Run the live flagship product demo through escalating timed windows while backstage chaos hits.'
  const { lines, bottom, scale } = draw({ title: 'The Keynote', goal }, width, height)
  expect(lines.map(([line]) => line).join(' ')).toBe(goal)
  for (const [i, [line, , y, font, , , max]] of lines.entries()) {
    expect(font).toBe('600 18px Inter, sans-serif')
    expect(line.length * 9).toBeLessThanOrEqual(Math.min(365, max ?? Infinity))
    if (i) expect(y - lines[i - 1][2]).toBeGreaterThanOrEqual(18)
    expect(y + 9).toBeLessThan(bottom)
  }
  expect(bottom).toBeLessThan(height / scale - 63 - 2 * 69)
})

it('keeps details, bold feedback, progress and countdown below wrapped lines', () => {
  const goal = 'Aim ahead of green cart 02.'
  const detail = '1 / 3 landed · 1 / 3 misses'
  const feedback = 'Overload! Pull back farther and aim for the next green cart.'
  const { lines, bottom, boxes } = draw({ title: 'Controlled Launch', goal, detail, feedback, progress: 0.5, seconds: 20 })
  const [, progress, timer] = boxes
  expect(lines[0][0]).toBe(goal)
  expect(lines[1][0]).toBe(detail)
  const warnings = lines.slice(2, -1)
  expect(warnings.map(([line]) => line).join(' ')).toBe(feedback)
  for (const [line, , y, font, color] of warnings) {
    expect(line.length * 11).toBeLessThanOrEqual(365)
    expect(font).toBe('700 18px Inter, sans-serif')
    expect(color).toBe('#ff8469')
    expect(y).toBeGreaterThan(lines[1][2])
    expect(y + 9).toBeLessThan(bottom)
  }
  expect(progress[1]).toBe(bottom)
  expect(timer[1]).toBeGreaterThan(bottom + progress[3])
  expect(lines.at(-1)![2]).toBeCloseTo(timer[1] + 21)
})

it('leaves the walkout reason to the failure banner and keeps retry at 430×260', () => {
  const goal = '36 crews walked. Boost before the queue fills.'
  const task = { title: 'Runway Weather', goal, prompt: 'Retry mission' }
  const { hud, text, scale, bottom } = draw(task, 430, 260, { failure: goal })
  hud['challenge'](task, (260 - 106) / scale)
  const labels = text.mock.calls.map(([label]) => label)
  expect(labels).toContain('RUNWAY WEATHER')
  expect(labels).toContain('Retry mission')
  expect(labels.join(' ')).not.toContain(goal)
  expect(bottom * scale).toBeLessThan(260 * .24)
  const other = draw(task, 430, 260, { failure: 'Side hustle failed' })
  expect(other.text.mock.calls.map(([label]) => label).join(' ')).toContain(goal)
})

it('fits the drone briefing, forecast and next route between radar, turn and buttons at 480×176', () => {
  const destination = { x: 170, z: 0 }
  const turn = { at: 36, name: 'Marine Dr', angle: 1 }
  const tasks: Objective[] = [
    { title: 'Not a Feature', goal: 'Pilot Mei’s drone. Test two fixes or sell a slot for $120k.', destination, direct: true },
    { title: 'Runway Weather', goal: 'Run a quarter of live demand with Mei.', destination, direct: true },
    { title: 'The Second Shift', goal: 'Follow the route to Torpedo Wharf.', destination },
  ]
  for (const task of tasks) {
    const routed = task.destination && !task.direct
    const { hud, text, scale, panel: [x, y, w, h] } = draw(task, 480, 176, routed ? { turn, remaining: 170 } : {})
    const body = text.mock.calls.filter(([, , , font]) => font.includes('18px Inter'))
    expect(body.map(([value]) => value).join(' ')).toBe([task.goal, task.detail].filter(Boolean).join(' '))
    for (const [line, left, , , , , max] of body) {
      expect(left + line.length * 9).toBeLessThan(x + w)
      expect(max).toBeUndefined()
    }
    expect(y + h + 4).toBeLessThan(176 / scale - 211)
    expect((x + w) * scale).toBeLessThan(480 - 171)
    if (routed) expect(x).toBeGreaterThan(38 + 2 * 69 + 47 / 2)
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
  const { panel, boxes, text, scale, controls } = draw(task, width, height)
  const lines = text.mock.calls.filter(([, , , font]) => font.includes('18px Inter'))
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
  const line = { speaker: 'Priya', text: 'Nobody sleeps through another outage. Pull a plug, trace the red pulse, and patch in a different post. Forty-five seconds for all three.' }
  const task = { ...patchLead, goal: 'Trace the red pulse to its box.', prompt: undefined, seconds: 45,
    cue: { text: 'JOBS LOST  /  BOTTOM CENTER', footer: true,
      caption: { heading: 'TRACE', text: 'Priya: ' + line.text, progress: 0 } } }
  const { hud, text, box, c, scale } = setup(task, width, height)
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
    const [left, , span] = c.fillRect.mock.calls[0]
    for (const [label, x, , , , , max] of caption) {
      expect(max).toBeUndefined()
      expect((x - center - room! / 2) * scale).toBeGreaterThan(5)
      expect(x + label.length * 11).toBeLessThanOrEqual(left + span)
      seen.add(label)
    }
    // MAP and ACT render last, in unscaled screen coordinates.
    for (const [, y, , h] of [...c.fillRect.mock.calls, ...box.mock.calls.slice(0, -2)]) {
      expect((y + h) * scale < 32 || y * scale > 150).toBe(true)
    }
  }
  expect([...seen].join(' ').replaceAll('- ', '-')).toBe('Priya: ' + line.text)
})

it('keeps controller staffing guidance clear of the radar and rings at 480×176', () => {
  const task = { title: 'The Board Has Notes', goal: 'Place 2 staffing tokens', fixedView: true,
    detail: 'Stack for both waves or split for wave 1. Keep 1 in reserve.',
    cue: { text: 'LEFT STICK TO A GOLD RING', footer: true } }
  const { hud, controls, text, c, scale } = setup(task, 480, 176)
  Object.assign(controls, { touch: false, gamepad: true })
  hud['radar'] = vi.fn()
  hud.draw({ objective: task, title: task.title, sound: 'on' } as Display)
  expect(hud['radar']).not.toHaveBeenCalled()
  const [, top, , height] = c.fillRect.mock.calls[0]
  expect((top + height) * scale).toBeLessThan(60)
  const cue = text.mock.calls.find(([label]) => label === task.cue.text)!
  expect(cue[2] * scale).toBeGreaterThan(150)
})

it('replaces the idle MOVE pad with the held stick instead of drawing both', () => {
  const task = { title: 'The Board Has Notes', goal: 'Place 2 staffing tokens', fixedView: true,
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
    for (const prompt of [undefined, 'Take Jobs lead', 'Patch Jobs to Toni', 'Swap Outage for Audit']) {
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

it('keeps the pager action badge clear of a high portrait grip', () => {
  const { hud, controls, box, scale } = setup(patchLead, 390, 844)
  controls.stick = { id: 1, x: 98, y: 705, dx: 1, dy: 0 }
  hud['challenge']({ ...patchLead, cue: { text: 'PATCH OUTAGE TO TONI', footer: false } }, 708 / scale)
  const [, [left, , width]] = box.mock.calls
  expect(left * scale).toBeGreaterThan(98 + 38 + 19)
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

it.each([[480, 176], [667, 262], [320, 180]])('keeps pager directions and actions below both rows at %i×%i', (width, height) => {
  const { hud, controls, text, box, scale } = setup(patchLead, width, height)
  const act = controls.touchLayout().get('KeyE')!
  const bottom = (height - (width <= 550 ? 136 : 106)) / scale
  for (const [direction, prompt] of [
    ['DOWN + RIGHT / TAKE JOBS', undefined],
    ['NOT OUTAGE / RIGHT TO JOBS', undefined],
    ['KIM LOST JOBS · TAKE LEAD', 'Take Jobs lead'],
    ['PATCH / UP TO TONI', undefined],
    ['PATCH JOBS TO TONI', 'Patch Jobs to Toni'],
    ['FULL  /  TAKE THE OLD LEAD', 'Swap Jobs for Outage'],
  ] as const) {
    box.mockClear()
    text.mockClear()
    hud['challenge']({ ...patchLead, prompt, cue: { text: direction, footer: true } }, bottom)
    expect(text.mock.calls.map(([label]) => label)).toEqual(prompt ? ['ACT', prompt] : [direction])
    for (const [x, y, w, h] of box.mock.calls) {
      expect(y * scale).toBeGreaterThan(act.y + act.radius)
      expect((y + h) * scale).toBeLessThanOrEqual(height)
      expect(x).toBeGreaterThanOrEqual(0)
      expect((x + w) * scale).toBeLessThanOrEqual(width)
    }
  }
})

it.each([
  { task: backpack, width: 320, height: 180 },
  { task: backpack, width: 280, height: 157 },
  { task: backpack, width: 240, height: 135 },
  { task: patchLead, width: 320, height: 176 },
  { task: patchLead, width: 300, height: 170 },
  { task: patchLead, width: 240, height: 135 },
])('keeps $task.prompt clear of the objective at $width×$height', ({ task, width, height }) => {
  const { hud, controls, text, box, c, scale } = setup(task, width, height)
  hud.draw({ objective: task, title: task.title, person: { x: 0, z: 0 }, yaw: 0, sound: 'on' } as Display)
  const labels = text.mock.calls.map(([label]) => label)
  const promptText = text.mock.calls.find(([label]) => label === task.prompt)!
  expect(promptText[6]).toBeGreaterThanOrEqual(task.prompt.length * 11)
  expect(labels.join(' ')).toContain(task.goal)
  if ('locator' in task) expect(labels).toContain('HERE')
  const promptIndex = box.mock.calls.findIndex(([x, y, , h]) => x + 65 === promptText[1] && y + h / 2 + 1 === promptText[2])
  const [x, y, w, h] = box.mock.calls[promptIndex]
  expect(x).toBeGreaterThanOrEqual(0)
  expect(y).toBeGreaterThanOrEqual(0)
  expect((x + w) * scale).toBeLessThanOrEqual(width)
  expect((y + h) * scale).toBeLessThanOrEqual(height)
  for (const [left, top, span, depth] of [c.fillRect.mock.calls[0], ...box.mock.calls.slice(0, promptIndex)]) {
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

it.each([[240, 135], [240, 350], [320, 180], [390, 844], [956, 440]])(
  'shows the full one-use warning above WIDE and labels the TAPE button at %i×%i', (width, height) => {
    const task: Objective = {
      title: 'The Keynote', goal: 'Retry: drag WIDE box to gold.',
      detail: 'TAPE ×1: skip shot, erase 1 miss. Air both robots & old date.',
      feedback: 'Gold cut off · 2 misses left', monitor: true, tape: 'ready', actionOnly: true,
    }
    const { hud, controls, text, c, scale } = setup(task, width, height)
    hud.draw({ objective: task, title: task.title, sound: 'on' } as Display)
    const labels = text.mock.calls.map(([label]) => label)
    expect(labels.join(' ')).toContain(task.goal)
    expect(labels.join(' ')).toContain(task.detail)
    expect(labels).toContain('SKIP ×1')
    const [x, y, w, h] = c.fillRect.mock.calls[0]
    const factor = Math.min(scale, height / 320)
    expect((x + w) * factor).toBeLessThan(width - 116)
    expect((y + h) * factor).toBeLessThan(controls.dragArea!.y)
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
    { title: 'Whiteboard Interview', goal: 'Flip when the pointer hits green.', prompt: 'Invert tree', timing },
    { title: 'Paid Pilot', goal: 'Walk forward alongside Kim.', detail: 'Signature  ·  20%', progress: 0.2,
      prompt: 'Keep holding', cue: { text: 'PAUSED  /  MOVE FORWARD', warning: true } },
    { title: 'Series A Room', goal: 'Drag or use the stick. Release on a table.', seconds: 25, actionOnly: true,
      progress: 0.1, cue: { text: 'LEFT  /  RELEASE NOW' } },
    { title: 'Acqui-Hire Rumor', goal: 'Dev stayed  ·  Toni +6s', detail: '1 / 3 safe   ·   Kim leaves next',
      seconds: 13, progress: 1 / 3, cue: { text: 'CATCH KIM NEXT' } },
    { title: 'Everything Is Fine', goal: 'Jammed! Let go and try again.', detail: 'Stop the feed on the left to play safe.',
      seconds: 20, actionOnly: true },
    { title: 'Everything Is Fine', goal: 'Stop the printer to prevent jams.', detail: 'Or go right for a faster rollback.',
      seconds: 19, actionOnly: true, prompt: 'Hold to stop feed', progress: 0 },
    { title: 'Everything Is Fine', goal: 'Drag the switch to LAST GOOD.', detail: 'Feed stopped  ·  No more jams',
      seconds: 15, actionOnly: true, prompt: 'Keep holding and move left', progress: 0.7 },
    { title: 'Local Changes', goal: 'Follow the signal to your backpack.', seconds: 39.6,
      locator: { point: { x: 56, z: 0 }, pulse: 0.5 } },
    backpack,
    { title: 'The Keynote', goal: 'Retry: drag WIDE box to gold.', detail: 'TAPE ×1: skip shot, erase 1 miss. Air both robots & old date.',
      monitor: true, tape: 'ready', actionOnly: true, progress: 0, feedback: 'Gold cut off · 2 misses left',
      cue: { text: 'SHOT 2/4 · PAN RIGHT', footer: true } },
    { title: 'The Keynote', goal: 'Backup rolling. One miss erased.', detail: '40,000 people saw that.',
      monitor: true, tape: 'playing', actionOnly: true, cue: { text: 'YESTERDAY · DEC 19, 2026', footer: true }, progress: 0.1 },
    { title: 'The Keynote', goal: 'Drag on WIDE. Gold only, 3s.', detail: 'Tape spent.',
      monitor: true, tape: 'spent', actionOnly: true, progress: .25, cue: { text: 'SHOT 2/4 · TWO ROBOTS · PAN RIGHT', footer: true } },
    { title: 'Controlled Launch', goal: 'Aim ahead of green cart 02.', detail: '1 / 3 landed · 1 / 3 misses',
      feedback: 'Overload! Aim for the next cart.', actionOnly: true, monitor: true, progress: 1 / 3,
      cue: { text: 'Stick: aim & pull back   ·   ACT launch', footer: true } },
  ]
  for (const task of tasks) {
    const { hud, panel, boxes, text, scale, controls, box } = draw(task, width, height)
    const buttons = controls.touchLayout()
    const obstacles: number[][] = [[(width - 116) / scale, 17 / scale, 44 / scale, 44 / scale]]
    if (!task.monitor) obstacles.push([19, height / scale - 211, 176, 211])
    for (const { x, y, radius: r } of buttons.values()) {
      obstacles.push([(x - r) / scale, (y - r) / scale, 2 * r / scale, 2 * r / scale])
    }
    const prompt = (height - (width <= 550 && (controls.actionOnly || controls.choosing) ? 136 : 106)) / scale
    const mission = [panel, ...boxes]
    if (width === 480 && !task.monitor && (task.choices || task.timing)) {
      expect(panel[0] * scale).toBeGreaterThan(width / 2 + 40)
    }
    for (const [line, x, y, font, , , max] of text.mock.calls) {
      if (!font.includes('18px Inter')) continue
      const length = line.length * (font.startsWith('700') ? 11 : 9)
      expect(length).toBeLessThanOrEqual(max ?? Infinity)
      expect(x + length).toBeLessThan(panel[0] + panel[2])
      expect(y + 9).toBeLessThanOrEqual(panel[1] + panel[3])
    }
    const words = text.mock.calls.filter(([, , , font]) => font.includes('18px Inter')).map(([line]) => line)
    expect(words.join(' ')).toBe([task.goal, task.detail, task.feedback].filter(Boolean).join(' '))
    if (task.locator) {
      const labels = text.mock.calls.map(([value]) => value)
      expect(labels).toEqual(expect.arrayContaining(['PROD', task.prompt ? 'HERE' : '56 m']))
      const [, timer, locator] = boxes
      expect(timer[1]).toBeGreaterThanOrEqual(panel[1] + panel[3])
      expect(timer[0] + timer[2]).toBeLessThan(locator[0])
      expect(timer[1]).toBe(locator[1])
    }
    if (task.seconds !== undefined) expect(text.mock.calls.some(([value]) => /^0:\d\d\.\d$/.test(value))).toBe(true)
    box.mockClear()
    hud['challenge'](task, prompt)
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
