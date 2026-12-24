import { clamp } from './math'
import { thumbSize } from './hud-layout'

type Finger = { id: number, x: number, y: number, dx: number, dy: number }

const padButtons = [
  [0, 'KeyE', 'A'], [1, 'KeyB', 'B'], [2, 'Space', 'X'], [3, 'KeyF', 'Y'],
  [4, 'KeyH', 'LB'], [5, 'ShiftLeft', 'RB'], [9, 'KeyM', 'Menu'],
] as const

type InputDevice = 'keyboard' | 'gamepad' | 'touch'
const atlasButtons = [
  [14, 'previousTab'], [15, 'nextTab'], [3, 'restart-game'], [0, 'travel'], [12, 'previous'], [13, 'next'],
] as const
export type AtlasInput = typeof atlasButtons[number][1]

export function isTyping(target: EventTarget | null) {
  return typeof HTMLElement !== 'undefined' && target instanceof HTMLElement
    && (target.matches('input, textarea, select') || target.isContentEditable)
}

export function stickInput(x: number, y: number, deadZone: number) {
  const length = Math.hypot(x, y)
  if (length <= deadZone) return [0, 0] as const
  const scale = clamp((length - deadZone) / (1 - deadZone), 0, 1) / length
  return [x * scale, y * scale] as const
}

// Steering and throttle share one thumb in a car. Shape the axes separately so
// turning hard doesn't lift off the gas, and keep the center fine.
export function driveInput(x: number, y: number) {
  const shape = (value: number, dead: number, full: number) => clamp((Math.abs(value) - dead) / (full - dead), 0, 1)
  return [Math.sign(x) * shape(x, .12, .92) ** 1.35, Math.sign(y) * shape(y, .22, .62)] as const
}

// Ease in for small corrections, with a faster turn at the edge of the stick.
function lookCurve(x: number, y: number) {
  const gain = .45 + .85 * Math.hypot(x, y) ** 2
  return [x * gain, y * gain] as const
}

export class Controls {
  held = new Set<string>()
  private presses = new Set<string>()
  lookX = 0
  lookY = 0
  zoom = 0
  touch = false
  gamepad = false
  phoneOpen = false
  driving = false
  onFootMission = false
  riding = false
  seat?: 'SEAT' | 'RAIL'
  choosing = false
  actionOnly = false
  result = false
  footerCue?: 'pager' | 'standard'
  compactFlight = false
  tape?: 'ready' | 'playing' | 'spent'
  useAct = false
  passenger = false
  choice?: number
  panel?: {
    x: number, y: number, width: number, step: number, count: number
    horizontal?: boolean, direct?: boolean, hold?: boolean, embeddedActions?: boolean
    confirm?: { y: number, h: number }
  }
  dragArea?: { x: number, y: number, width: number, height: number, top?: number }
  swipe?: { id: number, startX: number, startY: number, x: number, y: number, ended?: boolean }
  dialogue = false
  stick?: Finger
  private eye?: Finger
  private pinch?: Finger
  private buttons = new Map<number, string>()
  private touchKeys = new Set<string>()
  private padHeld = new Set<string>()
  private padPaused = false
  private padForward = 0
  private padSide = 0
  private padSprint = false
  private padStickHeld = false
  private pad?: Gamepad
  private padAnalog = [0, 0, 0, 0, 0, 0]
  private gamepadAllowed = true
  gamepadMenu = false
  gamepadAtlasInput?: AtlasInput
  gamepadAction = false
  private tapped = false
  private padButton = false
  // Any stick or trigger pushed past its dead zone this frame, apart from device-switch history.
  private padMoved = false
  private padAtlasHeld = new Set<number>()
  private padActionNeedsRelease = false
  private drag = false
  onAction?: (code?: string) => void
  onBlur?: () => void

  constructor(canvas: HTMLCanvasElement) {
    this.touch = matchMedia('(pointer: coarse)').matches
    window.addEventListener('keydown', e => {
      if (e.altKey && e.code !== 'AltLeft' || e.metaKey || e.ctrlKey) return
      if (isTyping(e.target)) return
      if (e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
      if (e.repeat) return
      this.setDevice('keyboard')
      this.onAction?.(e.code)
      this.held.add(e.code)
      this.presses.add(e.code)
    })
    window.addEventListener('keyup', e => { this.held.delete(e.code) })
    window.addEventListener('blur', () => {
      this.reset()
      this.onBlur?.()
    })
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    // MENU can open between touchstart and the browser's synthetic click.
    // Keep a tap on the HUD from also pressing Resume underneath it.
    canvas.addEventListener('touchend', e => {
      // Some mobile browsers only allow audio during the native touch gesture.
      if (!this.phoneOpen) this.onAction?.()
      if (e.cancelable) e.preventDefault()
    }, { passive: false })
    canvas.addEventListener('wheel', e => {
      e.preventDefault()
      if (this.phoneOpen) return
      this.setDevice('keyboard')
      this.zoom += Math.sign(e.deltaY)
    }, { passive: false })
    canvas.addEventListener('pointerdown', e => {
      if (this.phoneOpen) return
      const touchButtonsVisible = this.touch
      this.setDevice(e.pointerType === 'mouse' ? 'keyboard' : 'touch')
      this.onAction?.()
      this.tapped = true
      canvas.setPointerCapture(e.pointerId)
      const { clientX: x, clientY: y, pointerId: id } = e
      const panel = this.panel
      if (panel && x >= panel.x && x <= panel.x + panel.width) {
        const band = Math.floor((y - panel.y) / panel.step)
        const confirm = panel.confirm ? y >= panel.confirm.y && y < panel.confirm.y + panel.confirm.h : band === panel.count
        const index = panel.horizontal
          ? band === 0 ? Math.floor((x - panel.x) * panel.count / panel.width) : -1
          : band
        if ((index >= 0 && index < panel.count) || confirm) {
          if (confirm && panel.direct) this.choice = panel.count
          else if (!confirm) this.choice = index
          if (confirm || panel.direct) this.presses.add('KeyE')
          if (confirm && panel.hold) {
            this.buttons.set(id, 'KeyE')
            this.touchKeys.add('KeyE')
          }
          return
        }
      }
      const area = this.dragArea
      const sliding = area && y >= area.y && y <= area.y + area.height && x >= area.x && x <= area.x + area.width
      if (touchButtonsVisible && e.pointerType !== 'mouse' && !sliding) {
        for (const [code, button] of this.touchLayout()) {
          // Don't spend the tape on a drag starting just outside its circle.
          const hit = this.tape && code === 'Space' ? button.radius : button.radius * 1.25
          if (Math.hypot(button.x - x, button.y - y) > hit) continue
          this.buttons.set(id, code)
          this.touchKeys.add(code)
          this.presses.add(code)
          return
        }
      }
      if (sliding) {
        const startX = (x - area.x) / area.width, startY = (y - area.y) / area.height
        if (!this.swipe || this.swipe.ended) this.swipe = { id, startX, startY, x: startX, y: startY }
        return
      }
      if (e.pointerType === 'mouse') {
        this.drag = true
        return
      }
      const finger = { id, x, y, dx: 0, dy: 0 }
      if (x < innerWidth * 0.45 && !this.stick) this.stick = finger
      else if (!this.eye) this.eye = finger
      else if (!this.pinch) this.pinch = finger
    })
    const slide = (e: PointerEvent) => {
      const area = this.dragArea, swipe = this.swipe
      if (!area || !swipe || swipe.id !== e.pointerId) return false
      swipe.x = (e.clientX - area.x) / area.width
      swipe.y = (e.clientY - area.y) / area.height
      return true
    }
    canvas.addEventListener('pointermove', e => {
      if (slide(e)) return
      if (e.pointerType === 'mouse') {
        if (this.drag || document.pointerLockElement === canvas) {
          if (e.movementX || e.movementY) this.setDevice('keyboard')
          this.lookX += e.movementX * 0.0032
          this.lookY += e.movementY * 0.0029
        }
      } else if (e.pointerId === this.stick?.id) {
        this.setDevice('touch')
        this.stick.dx = clamp((e.clientX - this.stick.x) / 49, -1, 1)
        this.stick.dy = clamp((e.clientY - this.stick.y) / 49, -1, 1)
      } else if (this.eye && this.pinch) {
        // Keep the steering thumb independent of the two camera touches.
        const a = this.eye, b = this.pinch
        if (e.pointerId !== a.id && e.pointerId !== b.id) return
        this.setDevice('touch')
        const finger = e.pointerId === a.id ? a : b
        const start = Math.hypot(a.x - b.x, a.y - b.y)
        finger.x = e.clientX
        finger.y = e.clientY
        const end = Math.hypot(a.x - b.x, a.y - b.y)
        this.zoom += (start - end) / clamp(Math.min(innerWidth, innerHeight) * .031, 9, 21)
      } else if (e.pointerId === this.eye?.id) {
        this.setDevice('touch')
        this.lookX += (e.clientX - this.eye.x) * 0.005
        this.lookY += (e.clientY - this.eye.y) * 0.004
        this.eye.x = e.clientX
        this.eye.y = e.clientY
      }
    })
    const end = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.type === 'pointerup') this.onAction?.()
      if (this.swipe?.id === e.pointerId) {
        if (e.type === 'pointerup') slide(e)
        this.swipe.ended = true
      }
      if (e.pointerType === 'mouse') this.drag = false
      if (e.pointerId === this.stick?.id) this.stick = undefined
      if (e.pointerId === this.eye?.id) {
        this.eye = this.pinch
        this.pinch = undefined
      } else if (e.pointerId === this.pinch?.id) this.pinch = undefined
      const key = this.buttons.get(e.pointerId)
      if (key) this.touchKeys.delete(key)
      this.buttons.delete(e.pointerId)
    }
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)
  }

  pollGamepad(dt: number, paused = false, atlas = false) {
    const held = this.padHeld
    const atlasHeld = this.padAtlasHeld
    this.padAtlasHeld = new Set()
    this.padHeld = new Set()
    this.padPaused = paused
    this.padForward = this.padSide = 0
    this.gamepadMenu = false
    this.gamepadAtlasInput = undefined
    this.gamepadAction = false
    let pad: Gamepad | null | undefined
    if (this.gamepadAllowed) {
      try {
        const pads = navigator.getGamepads?.()
        pad = pads && Array.from(pads).find(pad => pad?.connected && pad.mapping === 'standard')
      } catch (error) {
        if (!(error instanceof DOMException) || error.name !== 'SecurityError') throw error
        this.gamepadAllowed = false
      }
    }
    this.pad = pad ?? undefined
    this.padButton = !!pad?.buttons.some(button => button.pressed)
    if (!pad) {
      this.padSprint = this.padStickHeld = false
      this.padAnalog.fill(0)
      this.padMoved = false
      this.padActionNeedsRelease = false
      return
    }
    if (!pad.buttons[0]?.pressed) this.padActionNeedsRelease = false
    else if (paused) this.padActionNeedsRelease = true
    for (const [index, action] of atlasButtons) {
      if (!pad.buttons[index]?.pressed) continue
      this.padAtlasHeld.add(index)
      if (atlas && !atlasHeld.has(index) && !this.gamepadAtlasInput) {
        this.gamepadAtlasInput = action
        this.setDevice('gamepad')
      }
    }
    const x = pad.axes[0] ?? 0, y = -(pad.axes[1] ?? 0)
    const [side, forward] = this.driving ? driveInput(x, y) : stickInput(x, y, 0.16)
    const [lookX, lookY] = lookCurve(...stickInput(pad.axes[2] ?? 0, pad.axes[3] ?? 0, 0.2))
    const trigger = (index: number) => clamp(((pad.buttons[index]?.value ?? 0) - 0.05) / 0.95, 0, 1)
    const accelerator = this.driving ? trigger(7) : 0, brake = this.driving ? trigger(6) : 0
    const analog = [side, forward, lookX, lookY, accelerator, brake]
    this.padMoved = !paused && analog.some(value => value !== 0)
    if (!paused && analog.some((value, i) => value !== 0 && Math.abs(value - this.padAnalog[i]) >= 0.08)) {
      this.setDevice('gamepad')
      this.padAnalog = analog
    } else {
      this.padAnalog = analog.map((value, i) => paused || value === 0 ? value : this.padAnalog[i])
    }
    if (!paused) {
      this.padForward = this.driving && (accelerator || brake) ? accelerator - brake : forward
      this.padSide = side
      this.lookX += lookX * dt * 2.2
      this.lookY += lookY * dt * 1.8
    }
    // Click the left stick once to run until it returns to the center.
    const click = !!pad.buttons[10]?.pressed
    if (click && !this.padStickHeld && !paused && !this.driving) {
      this.padSprint = !this.padSprint
      this.setDevice('gamepad')
    }
    this.padStickHeld = click
    if (this.driving || Math.hypot(side, forward) < .3) this.padSprint = false
    for (const [index, code] of padButtons) {
      if (!pad.buttons[index]?.pressed) continue
      const fresh = !held.has(code)
      this.padHeld.add(code)
      if (fresh && code === 'KeyM') this.gamepadMenu = true
      if (fresh && (!paused || code === 'KeyM')) this.setDevice('gamepad')
      if (paused || !fresh) continue
      if (code === 'KeyE') this.gamepadAction = true
      this.presses.add(code)
      this.onAction?.(code)
    }
  }

  private setDevice(device: InputDevice) {
    this.touch = device === 'touch'
    this.gamepad = device === 'gamepad'
  }

  label(code: string, touchLabel?: string) {
    const key = code.replace(/^Key/, '').replace(/^ShiftLeft$/, 'Shift')
    if (this.gamepad) return padButtons.find(([, binding]) => binding === code)?.[2] ?? key
    if (this.touch) return touchLabel ?? this.touchLayout().get(code)?.text ?? key
    return key
  }

  get actionLabel() { return this.label('KeyE', this.driving ? 'HORN' : 'ACT') }

  get choiceLabel() { return this.gamepad || this.touch ? this.label('Space', 'NEXT') : 'A/D ←/→' }

  get shortScreen() { return innerHeight <= 320 }

  // A caption at the bottom of a landscape phone would cover a fixed overhead set.
  get lowScreen() { return this.shortScreen || innerHeight < 480 && innerWidth > innerHeight }

  get compactTouchLayout() { return this.shortScreen && innerWidth > innerHeight }

  get pagerDock() {
    if (this.footerCue !== 'pager' || !this.shortScreen) return
    if (this.compactTouchLayout) {
      // Use the gap between rows, at least one button pitch below MENU.
      const thumb = thumbSize(innerWidth, innerHeight)
      const pitch = thumb + 10
      if (!thumb || innerHeight < 3 * pitch) return
      return { y: Math.max(1.5 * pitch, innerHeight * .45), radius: Math.min(thumb, 39) / 2 }
    }
    // Fit both controls between the bottom row of boxes and the footer.
    const radius = clamp((innerHeight / 3 - 28) / 2, 12, Math.min(innerWidth / 8, 37))
    return { x: innerWidth - radius - 8, y: innerHeight - radius - 22, radius }
  }

  touchLayout() {
    const x = innerWidth, y = innerHeight
    if (this.compactFlight) {
      const radius = clamp((y - 88) / 2, 16, 32)
      return new Map([
        ['KeyE', { x: x - radius - 16, y: y - radius - 20, radius, text: 'ACT' }],
        ['KeyM', { x: x - 42, y: 39, radius: 23, text: 'MENU' }],
      ])
    }
    const thumb = thumbSize(x, y)
    const short = this.compactTouchLayout || (x <= 492 && y < 430 && !this.actionOnly && !this.choosing)
    const stackedView = !this.compactTouchLayout && x <= 492
    // On very short landscape screens, HORN fits under the speedometer and EXIT under the mission card.
    const low = this.driving && this.compactTouchLayout && y < 174
    const horn = low ? clamp((y - 98) / 2, 18, 32) : short ? 32 : 37
    const row = !short ? 117 : low ? clamp(y - 100, 33, 52) : 52
    const buttons = new Map([
      [this.driving ? 'KeyH' : 'KeyE', { x: x - (short ? 48 : 61), y: y - (low ? horn + 4 : short ? Math.min(52, y * .28) : 73), radius: horn, text: this.driving ? 'HORN' : 'ACT' }],
      ['Space', { x: x - (short ? 128 : 139), y: y - row, radius: 28, text: this.choosing ? 'NEXT' : this.driving ? 'BRAKE' : this.riding ? 'STOP' : 'JUMP' }],
      ['KeyF', { x: x - (short ? 202 : 59), y: y - (short ? row : 164), radius: 27, text: this.seat ?? (this.driving ? 'EXIT' : 'CAR') }],
      ['KeyM', { x: x - 32, y: 32, radius: 22, text: 'MENU' }],
      ['KeyB', { x: x - (stackedView ? 32 : 132), y: stackedView ? 132 : 32, radius: 22, text: 'VIEW' }],
    ])
    if (this.riding) buttons.set('KeyH', {
      x: x - (short ? 274 : 138), y: y - (short ? 52 : 188), radius: 26, text: 'BELL',
    })
    if (this.tape) {
      const action = buttons.get('KeyE')!
      const tape = buttons.get('Space')!
      buttons.delete('KeyB')
      buttons.delete('KeyF')
      if (this.tape !== 'ready') buttons.delete('Space')
      else if (this.useAct) tape.text = 'TAPE'
      else buttons.set('Space', !short ? { ...action, text: 'TAPE' } : { x: x - 27, y: y - 28, radius: 24, text: 'TAPE' })
      if (!this.useAct) buttons.delete('KeyE')
    } else if (this.result || this.panel?.embeddedActions || (this.dialogue && !this.actionOnly)) {
      for (const key of buttons.keys()) if (key !== 'KeyM') buttons.delete(key)
    } else if (this.choosing || this.actionOnly) {
      buttons.delete('KeyF')
      buttons.delete('KeyB')
      if (!this.choosing) buttons.delete('Space')
      else if (x <= 550) buttons.set('Space', { x: 61, y: y - 73, radius: 37, text: 'NEXT' })
    } else if (this.passenger) {
      buttons.delete('KeyF')
      buttons.delete('Space')
    } else if (this.onFootMission || (this.riding && !this.seat)) buttons.delete('KeyF')
    if (thumb) {
      const pitch = thumb + 10
      let column = 0
      for (const [key, button] of buttons) {
        if (this.tape && !this.useAct && key === 'Space') continue
        const utility = key === 'KeyM' || key === 'KeyB'
        const slot = utility ? key === 'KeyM' ? 0 : 2 : column++
        button.x = x - (slot + .5) * pitch
        button.y = utility ? pitch / 2 : y - pitch / 2
        button.radius = Math.min(thumb, 39) / 2
      }
    }
    const act = buttons.get('KeyE')
    if (this.footerCue && act) {
      const dock = this.pagerDock
      if (dock) Object.assign(act, dock)
      else act.y = Math.min(act.y, y - act.radius - 20)
    }
    return buttons
  }

  down(...codes: string[]) {
    return codes.some(code => this.held.has(code) || this.touchKeys.has(code) ||
      (!this.padPaused && this.padHeld.has(code) && (code !== 'KeyE' || !this.padActionNeedsRelease)))
  }

  pressed(...codes: string[]) {
    return codes.some(code => this.presses.has(code))
  }

  get anyInput() {
    return this.presses.size > 0 || this.tapped || !!this.forward || !!this.side || this.padMoved || this.padButton
  }

  // Drop this frame's presses, so a skip tap on a hidden button does nothing else.
  consume() {
    this.presses.clear()
  }

  private get thumb() {
    if (!this.stick) return
    const { dx, dy } = this.stick
    return this.driving ? driveInput(dx, -dy) : stickInput(dx, -dy, 0.13)
  }

  get forward() {
    const keys = Number(this.down('KeyW', 'ArrowUp')) - Number(this.down('KeyS', 'ArrowDown'))
    return keys || (this.thumb?.[1] ?? this.padForward)
  }

  get side() {
    const keys = Number(this.down('KeyD', 'ArrowRight')) - Number(this.down('KeyA', 'ArrowLeft'))
    return keys || (this.thumb?.[0] ?? this.padSide)
  }

  get steering() {
    return this.side
  }

  get turn() {
    return this.driving ? 0 : Number(this.down('KeyO')) - Number(this.down('KeyI'))
  }

  get sprint() {
    return this.down('ShiftLeft', 'ShiftRight') || this.padSprint || !!this.stick && Math.hypot(this.side, this.forward) > 0.82
  }

  // Feel a hit through the controller, or the phone while playing by touch.
  rumble(strength: number, seconds: number) {
    const power = clamp(strength, 0, 1), duration = Math.round(seconds * 1000)
    if (power <= 0) return
    if (this.gamepad) {
      void this.pad?.vibrationActuator?.playEffect?.('dual-rumble', {
        duration, strongMagnitude: power, weakMagnitude: power * .6,
      }).catch(() => {})
    } else if (this.touch) navigator.vibrate?.(Math.round(duration * (.2 + .3 * power)))
  }

  endFrame() {
    if (this.swipe?.ended || !this.dragArea) this.swipe = undefined
    this.choice = undefined
    this.presses.clear()
    this.tapped = false
    this.lookX = 0
    this.lookY = 0
    this.zoom = 0
  }

  reset() {
    if (this.padHeld.has('KeyE')) this.padActionNeedsRelease = true
    this.panel = undefined
    this.dragArea = this.swipe = undefined
    this.held.clear()
    this.touchKeys.clear()
    this.buttons.clear()
    this.stick = this.eye = this.pinch = undefined
    this.drag = false
    this.endFrame()
  }
}
