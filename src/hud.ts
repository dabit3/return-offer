import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Controls } from './controls'
import type { Turn } from './directions'
import { metric } from './locations'
import type { Objective } from './assignment'
import { aimHeight, flightPoint } from './sprint-fleet'
import { buyer, launch, radius, type SprintFlight, type Trial } from './sprint-flight'
import type { Line, Sound } from './sound'
import type { StreetLine } from './street-banter'
import type { Point } from './math'
import { bearing, clamp, distance } from './math'
import { moodNames, type Mood } from './weather'
import { heatGuideShort, type HeatDisplay } from './virality-heat'
import type { NeighborhoodBannerDisplay } from './neighborhood-banner'
import type { JumpTelemetry } from './stunt-jumps'
import { founderModeToast } from './matcha-carts'
import { viewfinderSize } from './viewfinder'
import { drawReceipt, receiptBounds, receiptLayout } from './receipt-projection'
import { hudLayout, wrap } from './hud-layout'
import type { Scorecard } from './career'
import { decisionSheet, type DecisionSheet } from './decision-sheet'
import { drawMeeting } from './meeting-screen'
import { ReconnectNotice } from './reconnect-notice'
import { unsavedFinish } from './update-notice'

type Subtitle = Pick<Line, 'speaker' | 'text'>
type Bounds = { x: number, y: number, w: number, h: number }

export interface Display {
  telescope?: { bearing: number, power: number, title?: string, caption?: string }
  obscura: boolean
  camera: T.PerspectiveCamera
  person: Point
  yaw: number
  objective?: Objective
  line?: Subtitle
  streetLine?: StreetLine
  route: Point[]
  ready: boolean
  flyover?: boolean
  turn?: Turn
  remaining: number
  drive?: { speed: number, gear: number, name: string, yaw: number, cockpit: boolean }
  title: string
  missionLabel?: string
  actComplete?: string
  scorecard?: Scorecard
  street: string
  district: string
  mood: Mood
  transit?: 'Boarding' | 'On board' | 'Stop requested' | 'Bell rung'
  tip?: string
  alert?: boolean
  reconnecting?: boolean
  sound: Sound['state']
  completion?: string
  headline?: string
  failure?: string
  heat?: HeatDisplay
  founderMode?: { seconds: number, toast: boolean }
  neighborhoodBanner?: NeighborhoodBannerDisplay
  stunt?: JumpTelemetry
  stuntCompleted?: boolean
  time: number
}

const yellow = '#ffc34f'
const white = '#fffdf3'
const mint = '#89f5c7'
const black = 'rgba(10,21,29,0.92)'
const ink = '#0a151d'
const muted = '#bdcdd4'
const coral = '#ff9779'
const mono = '"IBM Plex Mono", monospace'
const condensed = '"Barlow Condensed", sans-serif'
const sans = 'Inter, sans-serif'
const circle = Math.PI * 2
const tipTop = 39, tipHeight = 43
const bannerGap = 10
const stickTravel = 38, thumbRadius = 19
const radarLeft = 40, radarBottom = 91

function missionClock(seconds: number) {
  const tenths = Math.max(0, Math.round(seconds * 10))
  const time = Math.floor(tenths / 600) + ':' + (tenths % 600 / 10).toFixed(1).padStart(4, '0')
  return { time, color: tenths < 50 ? coral : mint }
}

export class Hud {
  readonly soundButton = document.querySelector<HTMLButtonElement>('#sound')!
  private readonly travelButton = document.querySelector<HTMLButtonElement>('#fast-travel')
  readonly canvas: HTMLCanvasElement
  readonly c: CanvasRenderingContext2D
  private map: HTMLImageElement
  private devinLogo: HTMLImageElement
  private city: City
  private controls: Controls
  private width = 0
  private height = 0
  private scale = 1
  private layout!: ReturnType<typeof hudLayout>
  private missionBounds?: Bounds
  private markerBounds?: Bounds
  private speedBounds?: Bounds
  private resultBounds?: Bounds
  private crowded?: Bounds
  private captionBounds?: Bounds
  private noticeBounds?: Bounds
  private heatBounds?: Bounds
  // The radio bulletin is a page element, so these are CSS pixels.
  radioBounds?: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>
  private streetAnchor = new T.Vector3()
  private bannerBounds?: Bounds
  // Where the neighborhood name was drawn in the last frame.
  private bannerTop?: number
  private markerSpot?: { x: number, y: number } & { floor: number, time: number, target: Point }
  private cueBounds?: Bounds
  private stuntBounds?: Bounds
  private reconnectNotice = new ReconnectNotice()

  constructor(canvas: HTMLCanvasElement, assets: Assets, city: City, controls: Controls) {
    this.canvas = canvas
    this.c = canvas.getContext('2d')!
    this.map = assets.map
    this.devinLogo = assets.devinLogo
    this.city = city
    this.controls = controls
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  private resize() {
    const dpi = Math.min(devicePixelRatio, 2)
    this.canvas.width = innerWidth * dpi
    this.canvas.height = innerHeight * dpi
    this.scale = clamp(Math.min(innerWidth / 1290, innerHeight / 865), 0.58, 2.4)
    this.layout = hudLayout(innerWidth, innerHeight, this.scale)
    this.canvas.parentElement!.style.setProperty('--hud-edge', this.layout.edge * this.scale + 'px')
    this.canvas.parentElement!.style.setProperty('--hud-scale', String(this.scale))
    this.canvas.parentElement!.style.setProperty('--thumb', this.layout.thumb + 'px')
    this.width = innerWidth / this.scale
    this.height = innerHeight / this.scale
    this.c.setTransform(dpi * this.scale, 0, 0, dpi * this.scale, 0, 0)
    this.c.textBaseline = 'middle'
    this.c.lineJoin = this.c.lineCap = 'round'
  }

  private box(x: number, y: number, w: number, h: number, color: string, r = 3) {
    const c = this.c
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }

  private lines(value: string, font: string, width: number) {
    this.c.font = font
    return wrap(value, width, line => this.c.measureText(line).width)
  }

  private text(value: string, x: number, y: number, font: string, color = white, align: CanvasTextAlign = 'left', max?: number) {
    const c = this.c
    c.font = font
    c.textAlign = align
    c.fillStyle = color
    if (max !== undefined) {
      const width = c.measureText(value).width
      if (width > max) c.font = font.replace(/[\d.]+px/, size => parseFloat(size) * max / width + 'px')
    }
    c.fillText(value, x, y)
  }

  private routeLabel(label: string, x: number, y: number, unit: number, color = yellow) {
    this.box(x, y - 6 * unit, 12 * unit, 12 * unit, color, 6 * unit)
    this.box(x + 3 * unit, y - 3 * unit, 6 * unit, 6 * unit, ink, 3 * unit)
    this.box(x + 11 * unit, y - unit, 13 * unit, 2 * unit, color)
    this.text(label, x + 32 * unit, y, '500 ' + 14 * unit + 'px ' + mono, color)
  }

  private arrow(x: number, y: number, yaw: number, size: number, color = white) {
    const c = this.c
    c.save()
    c.translate(x, y)
    c.rotate(yaw)
    c.fillStyle = color
    c.strokeStyle = '#10161b'
    c.lineWidth = 2.35
    c.beginPath()
    c.moveTo(0, -size)
    c.lineTo(size * 0.66, size * 0.79)
    c.lineTo(0, size * 0.47)
    c.lineTo(-size * 0.66, size * 0.79)
    c.closePath()
    c.stroke()
    c.fill()
    c.restore()
  }

  private get radarRadius() {
    if (this.layout.short || this.controls.choosing || this.controls.dialogue) return 0
    if (this.controls.touch) return this.layout.narrow && innerHeight < 540 ? 0 : 72
    return this.width < 800 ? 0 : 90
  }

  private get missionBottom() {
    return this.missionBounds ? this.missionBounds.y + this.missionBounds.h : this.layout.edge
  }

  private radar(data: Display) {
    const c = this.c
    const radius = this.radarRadius
    if (!radius) return
    const x = radius + radarLeft
    const y = this.height - radius - radarBottom
    const clearance = this.missionBottom + 60 / this.scale
    if (y - radius < clearance || data.line && this.layout.narrow) return
    const scale = data.drive ? 0.56 - clamp(Math.abs(data.drive.speed) / 105, 0, 0.25) : 0.87
    const p = data.person
    c.save()
    c.translate(x, y)
    c.beginPath()
    c.arc(0, 0, radius, 0, circle)
    c.strokeStyle = ink
    c.lineWidth = 12
    c.stroke()
    c.fillStyle = '#24373a'
    c.fill()
    c.clip()
    c.rotate(-data.yaw)
    c.drawImage(this.map, -(8192 + p.x) * scale, -(8192 + p.z) * scale, 16384 * scale, 16384 * scale)
    if (data.route.length) {
      c.beginPath()
      c.moveTo(0, 0)
      for (const q of data.route) c.lineTo((q.x - p.x) * scale, (q.z - p.z) * scale)
      c.strokeStyle = '#2e291a'
      c.lineWidth = 7
      c.stroke()
      c.lineWidth = 4
      c.strokeStyle = yellow
      c.stroke()
    }
    const destination = data.objective?.destination
    if (destination) {
      const k = Math.min(scale, (radius - 11) / Math.max(1, distance(p, destination)))
      c.save()
      c.translate((destination.x - p.x) * k, (destination.z - p.z) * k)
      c.rotate(Math.PI / 4 + data.yaw)
      this.box(-8, -8, 16, 16, '#321e12', 2)
      this.box(-6, -6, 12, 12, yellow, 1)
      c.restore()
    }
    c.restore()
    c.save()
    c.translate(x, y)
    c.strokeStyle = '#fffdf379'
    c.lineWidth = 1.6
    c.beginPath()
    c.arc(0, 0, radius, 0, circle)
    for (let i = 0; i < 32; i++) {
      c.moveTo(radius + 1, 0)
      c.lineTo(radius + (i % 4 ? 2 : 5), 0)
      c.rotate(circle / 32)
    }
    c.stroke()
    c.restore()
    this.arrow(x, y, data.drive ? data.drive.yaw - data.yaw : 0, 14)
    const nx = x - Math.sin(data.yaw) * radius
    const ny = y - Math.cos(data.yaw) * radius
    this.box(nx - 12, ny - 12, 24, 24, ink, 12)
    this.text('N', nx, ny + 1, '700 17px ' + sans, yellow, 'center')
    const labelWidth = radius * 2 + 50
    this.box(x - labelWidth / 2, y + radius + 16, labelWidth, 56, black, 7)
    this.text(data.street || data.district, x, y + radius + 33, '700 18px ' + sans, white, 'center', labelWidth - 14)
    const area = (data.street ? data.district : moodNames[data.mood]).toUpperCase()
    c.font = '500 17px ' + mono
    if (c.measureText(area).width <= labelWidth - 12) {
      this.text(area, x, y + radius + 56, c.font, muted, 'center')
    } else {
      this.text(moodNames[data.mood].toUpperCase(), x, y + radius + 56, c.font, muted, 'center')
    }
    if (data.turn && data.remaining > 40 && y - radius - 87 > clearance) {
      const w = radius * 2 + 47
      const top = y - radius - 81
      this.box(x - w / 2, top, w, 57, black, 4)
      this.arrow(x - w / 2 + 26, top + 27, data.turn.angle, 13, yellow)
      this.text(metric(data.turn.at), x - w / 2 + 49, top + 18, '700 16px ' + sans, yellow)
      this.text(data.turn.name, x - w / 2 + 49, top + 39, '600 16px ' + sans, white, 'left', w - 56)
    }
  }

  private marker(data: Display, target: Point, height: number) {
    const c = this.c
    const d = distance(data.person, target)
    if (data.objective?.prompt) return
    const delta = bearing(data.person, target) - data.yaw
    const screen = new T.Vector3(target.x, this.city.ground(target) + height, target.z).project(data.camera)
    const staged = data.objective?.staged
    const off = !staged && Math.cos(delta) < -0.14 || screen.z > 1 || Math.abs(screen.x) > 0.92 || Math.abs(screen.y) > 0.86
    const left = Math.sin(delta) < 0
    let turn = off ? left ? Math.PI / 2 : -Math.PI / 2 : 0
    let x = off ? left ? 58 : this.width - 58 : (0.5 + screen.x / 2) * this.width
    let y = off ? this.height * (staged ? .76 : .5) : (0.5 - screen.y / 2) * this.height
    const text = metric(data.objective?.beeline ? d : data.remaining || d)
    const w = text.length * 9.5 + 19
    if (this.tightTouch) {
      const shown = this.glide(data, target, { x, y }, w)
      // A caption can push the marker below its target. The chevron is drawn 10 above the marker's point.
      const caption = this.crowded, tip = shown.y - 10, below = caption && shown.y > caption.y + caption.h && y < tip
      if (!off) turn = -Math.atan2(x - shown.x, below ? y - tip : Math.max(0, y - shown.y) + 58)
      x = shown.x
      y = shown.y
    } else {
      const panel = this.missionBounds
      const safe = panel && x - 58 < panel.x + panel.w ? panel.y + panel.h + 64 : 81
      y = Math.max(safe, y)
      if (this.layout.short && y > this.height - 90) return
      // The star card is drawn later, so this is its place in the last frame.
      const heat = this.heatBounds
      if (heat && x + w / 2 > heat.x && x - w / 2 < heat.x + heat.w && y > heat.y && y - 52 < heat.y + heat.h) {
        if (off) x = heat.x - w / 2 - 10
        else y = heat.y + heat.h + 58
      }
      const radio = this.radioBounds, k = this.scale
      if (radio && x + w / 2 > radio.left / k && x - w / 2 < radio.right / k && y > radio.top / k && y - 52 < radio.bottom / k) {
        const below = radio.bottom / k + 58
        if (below < this.height - 60) y = below
      }
    }
    if (data.streetLine) {
      // Include the bobbing chevron, which can turn sideways at the screen edge.
      const radius = Math.max(w / 2, 26)
      this.markerBounds = { x: x - radius, y: y - 52, w: 2 * radius, h: turn ? 78 : 53 }
    }
    c.save()
    c.translate(x, y)
    this.box(-w / 2, -52, w, 26, black)
    this.text(text, 0, -38, '700 16px ' + sans, white, 'center')
    if (turn) c.rotate(turn)
    c.translate(0, -8 + Math.sin(data.time * 4) * 2.6)
    c.beginPath()
    c.moveTo(-13, -6)
    c.lineTo(0, 2)
    c.lineTo(13, -6)
    c.strokeStyle = '#2b1b0a'
    c.lineWidth = 8
    c.stroke()
    c.strokeStyle = yellow
    c.lineWidth = 5.2
    c.stroke()
    c.restore()
  }

  // Move the marker at most three screen widths a second, so it slides around the HUD instead of jumping.
  private glide(data: Display, target: Point, aim: { x: number, y: number }, w: number) {
    const last = this.markerSpot, dt = last ? data.time - last.time : 0
    const moving = !!last && dt > 0 && dt < .25 && distance(target, last.target) < 30
    const step = this.width * 3 * dt
    const ground = this.markerFloor()
    const floor = moving ? clamp(ground, last.floor - step, last.floor + step) : ground
    let spot = this.markerLane(data, aim, w, floor)
    if (moving) {
      const dx = spot.x - last.x, dy = spot.y - last.y
      let share = Math.min(1, step / (Math.hypot(dx, dy) || 1))
      // Going around an obstacle adds sideways movement, so shorten the move until it all fits.
      for (let i = 0; i < 5; i++, share /= 2) {
        spot = this.markerLane(data, { x: last.x + dx * share, y: last.y + dy * share }, w, floor)
        if (Math.hypot(spot.x - last.x, spot.y - last.y) <= step) break
      }
      // A card that just opened over the marker moves it a long way, so cross over at the same speed.
      const x = spot.x - last.x, y = spot.y - last.y, far = Math.hypot(x, y)
      if (far > step) spot = { x: last.x + x * step / far, y: last.y + y * step / far }
    }
    this.markerSpot = { ...spot, floor, time: data.time, target: { x: target.x, z: target.z } }
    return spot
  }

  // The lowest the marker can go: above the driving buttons and the neighborhood name.
  private markerFloor() {
    let floor = this.bannerTop ?? this.height
    for (const [code, { y, radius }] of this.controls.touchLayout()) {
      if (code !== 'KeyM' && code !== 'KeyB') floor = Math.min(floor, (y - radius) / this.scale)
    }
    return floor - 24
  }

  // The marker covers 52 above its point and, with the chevron turned sideways, 20 below.
  private markerLane(data: Display, { x, y }: { x: number, y: number }, w: number, floor: number): { x: number, y: number } {
    const caption = this.crowded, k = this.scale
    if (caption) {
      // Stay below the passenger's caption, so the marker never crosses its text.
      const { x: start, w: free } = this.besideButtons, top = caption.y + caption.h + 58
      return { x: clamp(x, start + w / 2, start + free - w / 2), y: Math.max(top, Math.min(y, floor)) }
    }
    type Side = { edge: number, top: number, bottom: number }
    const lefts: Side[] = [{ edge: 4, top: 0, bottom: this.height }]
    const rights: Side[] = [{ edge: this.width - 4, top: 0, bottom: this.height }]
    const stacked = innerWidth <= 492
    rights.push({ edge: this.width - (stacked ? 58 : 208) / k, top: 0, bottom: (stacked ? 206 : 58) / k })
    if (data.drive) {
      const top = this.missionBottom + (stacked ? 60 : 8) / k
      lefts.push({ edge: (stacked ? 162 : 198) / k, top, bottom: top + 44 / k })
      if (!data.drive.cockpit) {
        const gauge = this.speedometerBox()
        rights.push({ edge: gauge.x - 4, top: gauge.y, bottom: gauge.y + gauge.h })
      }
    }
    const radio = this.radioBounds, heat = this.heatBounds
    if (radio) lefts.push({ edge: radio.right / k + 4, top: radio.top / k, bottom: radio.bottom / k })
    if (heat) rights.push({ edge: heat.x - 4, top: heat.y, bottom: heat.y + heat.h })
    const highest = this.missionBottom + 56
    // Where two sides leave no room to pass between them, stay above the lower one.
    for (const l of lefts) for (const r of rights) {
      const top = Math.max(l.top, r.top)
      if (r.edge - l.edge < w && top - Math.min(l.bottom, r.bottom) < 132) floor = Math.min(floor, top - 24)
    }
    const reached = (side: Side) => side.top < Math.max(floor, highest) + 20
    y = Math.max(highest, Math.min(y, floor))
    // Open up gradually over the 60 above and below each obstacle.
    const room = (side: Side) => clamp(Math.max(side.top - y - 20, y - 52 - side.bottom) / 60, 0, 1)
    const min = 4 + w / 2, max = this.width - 4 - w / 2
    let from = min, to = max
    for (const l of lefts.filter(reached)) from = Math.max(from, l.edge + w / 2 + (min - l.edge - w / 2) * room(l))
    for (const r of rights.filter(reached)) to = Math.min(to, r.edge - w / 2 + (max - r.edge + w / 2) * room(r))
    return { x: from < to ? clamp(x, from, to) : (from + to) / 2, y }
  }

  // Keep the middle of the overhead view clear for both rows of pagers.
  private pagerHeader(task: Objective, available: number) {
    const caption = task.cue?.caption
    const x = this.layout.edge, y = 4 / this.scale, w = Math.min(available, 560)
    const column = Math.min(caption ? 100 : 158, w * .41)
    const font = '700 18px ' + condensed
    const lines = this.lines(caption?.text ?? task.goal, font, w - column - 20)
    const page = caption ? Math.floor(caption.progress * lines.length / 2) : 0
    const first = clamp(page * 2, 0, Math.max(0, lines.length - 2))
    const rows = caption ? lines.slice(first, first + 2) : lines
    const h = Math.max(2, rows.length) * 20 + 6
    this.missionBounds = { x, y, w, h }
    this.box(x, y, w, h, black, 6)
    this.text(caption?.heading ?? task.title.toUpperCase(), x + column / 2, y + 11,
      'italic 800 20px ' + condensed, yellow, 'center', column - 10)
    if (task.seconds !== undefined) {
      const { time, color } = missionClock(task.seconds)
      this.text(time, x + column / 2, y + 31, '500 20px ' + mono, color, 'center')
    }
    rows.forEach((line, i) => this.text(line, x + column + 10, y + h / 2 - 1 + (i - (rows.length - 1) / 2) * 20, font))
    if (task.progress !== undefined) this.box(x, y + h - 3, w * task.progress, 3, mint, 1)
  }

  private cameraHeader(task: Objective, available: number) {
    const x = this.layout.edge, y = x
    const w = Math.min(available, 460)
    const limit = this.height - y * 2 - (task.cue ? this.cueHeight + bannerGap : 0)
    const rows = [
      [task.goal, white], [task.detail, task.tape === 'ready' ? yellow : muted], [task.feedback, coral],
    ] as const
    let zoom = 1
    const wrapRows = () => rows.flatMap(([text, color]) =>
      this.lines(text ?? '', '600 18px ' + condensed, (w - 12) / zoom).map(line => ({ line, color })))
    let lines = wrapRows()
    while (zoom > .6 && 12 + lines.length * 20 * zoom > limit) {
      zoom -= .05
      lines = wrapRows()
    }
    const h = 12 + lines.length * 20 * zoom
    this.missionBounds = { x, y, w, h }
    this.box(x, y, w, h, black, 6)
    lines.forEach(({ line, color }, i) =>
      this.text(line, x + 6, y + 6 + (i + .5) * 20 * zoom, '600 ' + 18 * zoom + 'px ' + condensed, color))
    if (task.progress !== undefined) this.box(x, y + h - 3, w * task.progress, 3, mint, 1)
  }

  private mission(data: Display, task: Objective) {
    const c = this.c
    if (task.invoiceTotal) {
      const ink = '#163029', stamp = '#087358'
      c.save()
      c.translate(this.width / 2, 122)
      c.rotate(-0.035)
      this.box(-154, -90, 320, 192, '#11171666')
      this.box(-160, -96, 320, 192, '#fffbe9')
      this.text(task.title.toUpperCase(), -138, -68, '500 17px ' + mono, ink)
      this.text(task.invoiceTotal, -138, -25, 'italic 800 57px ' + condensed, ink)
      for (let x = -138; x < 138; x += 12) this.box(x, 12, 7, 2, '#a5aa96')
      this.text(task.goal, -138, 38, '700 21px ' + sans, ink)
      if (task.detail) this.text(task.detail, -138, 67, '500 18px ' + mono, ink)
      c.translate(82, -38)
      c.rotate(0.16)
      c.lineWidth = 3
      c.strokeStyle = stamp
      c.strokeRect(-52, -24, 104, 48)
      this.text('PAID', 0, 0, 'italic 800 36px ' + condensed, stamp, 'center')
      c.restore()
      return
    }
    const { short, tiny, compact, edge, unit, thumb } = this.layout
    const { touch } = this.controls
    const waypoint = short && data.drive && !task.prompt && task.destination
    const x = edge, y = edge
    const label = (data.transit ? 'MUNI  /  ' + data.transit : data.missionLabel ?? data.title).toUpperCase()
    const accent = data.transit && data.transit !== 'Stop requested' ? mint : yellow
    const header = short || innerHeight < 400 && this.layout.narrow
    const stacked = innerWidth <= 492 && !short
    const actions = task.timing || this.controls.actionOnly || this.controls.choosing || this.controls.dialogue || data.line && task.prompt
    const rail = thumb ? (thumb + 10) * (!touch ? 1 : actions ? 2 : task.locator || this.controls.onFootMission ? 3 : 4) :
      !touch || stacked ? 66 : actions ? 112 : 212
    const available = this.width - edge - rail / this.scale
    if (this.controls.footerCue === 'pager') return this.pagerHeader(task, available)
    if (task.tape && touch && tiny) {
      return this.cameraHeader(task, this.width - edge - 118 / this.scale)
    }
    if (thumb && data.line && !task.locator && !task.timing && !waypoint) return
    if (thumb && task.choices && innerHeight < 160) return
    const compactStats = tiny && task.cue && task.prompt && task.seconds !== undefined
    const sideClock = compactStats || tiny && task.choices && task.seconds !== undefined
    // In landscape the carts and the full sweep of the reticle fit inside the center square.
    const launcher = task.monitor && !task.tape && task.cue?.footer
    const margin = (this.width - this.height) / 2 - edge
    const column = task.tape && touch ? this.width - edge - 118 / this.scale : launcher && margin >= 80 ? margin : available
    const w = Math.min(column, (sideClock ? 620 : header ? 415 : 375) * unit)
    const dense = launcher && (w < 200 * unit || margin < 80 && innerHeight < 480)
    const pad = (dense ? 5 : thumb ? 8 : compact ? 12 : 18) * unit
    const span = w - 2 * pad - (sideClock ? 89 * unit : 0)
    const size = compact ? 18 : 19
    const font = dense ? '700 18px ' + condensed : '600 ' + size * unit + 'px ' + sans
    const caption = Math.max((size - 1) * unit, 10 / this.scale)
    const detail = dense ? font : '500 ' + caption + 'px ' + sans
    const feedback = dense ? font : '700 ' + caption + 'px ' + sans
    // Stack the verified gate counters as complete labels beside the clock.
    const fields = compactStats ? task.goal.split('·').map(s => s.trim().replace(/ +/g, ' ')) : [task.goal]
    const goal = fields.flatMap(field => this.lines(field, font, span))
      .map(text => ({ text, font, color: white }))
    const lines = [
      ...goal,
      ...this.lines(task.detail ?? '', detail, span).map(text => ({ text, font: detail, color: task.tape === 'ready' ? yellow : muted })),
      ...this.lines(task.feedback ?? '', feedback, span).map(text => ({ text, font: feedback, color: coral })),
    ]
    const row = dense ? 20 : (compactStats ? 20 : short ? 22 : 25) * unit
    const compactLocator = !!task.locator && tiny
    let limit = Infinity
    if (tiny && task.cue && !task.cue.footer && !task.timing) {
      const below = data.line ? this.subtitleLayout(data.line).y - bannerGap
        : task.prompt ? this.promptLayout(task.prompt, this.promptY(this.height)).top - 9 * unit
        : this.bottomLane().bottom
      limit = below - this.cueHeight - bannerGap
    }
    const title = (header ? 20 : 54) * unit
    const head = title + (header ? 14 : 22) * unit
    const foot = (header ? 7 : 14) * unit
    const hideTitle = dense || sideClock || short && task.fixedView || task.tape && compact || thumb && (task.timing || !actions || compactLocator || innerHeight < 160) ||
      y + head + lines.length * row + foot > limit
    const top = sideClock || hideTitle && !waypoint && task.seconds === undefined ? 6 * unit : head
    const visible = y + top + lines.length * row + foot > limit ? goal : lines
    const h = top + visible.length * row + foot
    if (y + h > limit) return
    this.missionBounds = { x, y, w, h }
    this.box(x, y, w, h, black, 9)
    const left = x + pad, right = x + w - pad
    const timed = task.seconds !== undefined
    if (!header && !hideTitle) this.routeLabel(label, left, y + 21 * unit, unit, accent)
    const inline = !waypoint && !hideTitle && header && !timed && span > 330 * unit && label.length <= 18
    if (inline) this.text(label, right, y + title, '500 ' + 15 * unit + 'px ' + mono, muted, 'right')
    let titleWidth = span - (inline ? label.length * 9.1 + 10 : header && timed ? 89 : 0) * unit
    // Short driving layouts have no radar. Keep the next maneuver in the card, away from the pedals.
    if (waypoint) {
      const angle = data.turn?.angle ?? bearing(data.person, waypoint) - data.yaw
      const meters = metric(data.turn?.at ?? (!data.objective?.beeline && data.remaining || distance(data.person, waypoint)))
      c.font = '700 ' + caption + 'px ' + sans
      const width = c.measureText(meters).width
      if (titleWidth >= width + 32 * unit) {
        this.text(meters, left + titleWidth, y + title, c.font, yellow, 'right')
        titleWidth -= width + 6 * unit
      }
      this.arrow(left + titleWidth - 10 * unit, y + title, angle, 10 * unit, yellow)
      titleWidth -= 27 * unit
    }
    if (!hideTitle && !compactLocator && titleWidth > 80 * unit) this.text(task.title.toUpperCase(), left, y + title, 'italic 800 ' + (header ? 25 : 34) * unit + 'px ' + condensed,
      header ? accent : white, 'left', titleWidth)
    visible.forEach(({ text, font, color }, i) =>
      this.text(text, left, y + top + row * (i + .5), font, color))
    if (task.progress !== undefined) {
      this.box(x, y + h - 3, w, 4, '#34515e', 2)
      this.box(x, y + h - 3, w * clamp(task.progress, 0, 1), 4, mint, 2)
    }
    if (task.seconds !== undefined) {
      const { time, color } = missionClock(task.seconds)
      this.text(time, right, y + (compactStats ? h / 2 : 21 * unit), '500 ' + 20 * unit + 'px ' + mono, color, 'right')
    }
    this.crowded = this.crowdedCaption(data)
    if (task.destination && !waypoint && !(tiny && data.line)) this.marker(data, task.destination, task.lift ?? 2)
    if (task.locator) {
      const { point, pulse } = task.locator
      const d = distance(data.person, point)
      const angle = bearing(data.person, point) - data.yaw
      if (compactLocator) {
        const mid = y + title
        this.arrow(left + 10 * unit, mid, angle, 9 * unit, mint)
        const showDevice = span >= 235 * unit
        if (showDevice) this.text('PROD', left + 26 * unit, mid, '700 ' + 18 * unit + 'px ' + sans, coral)
        const offset = (showDevice ? 88 : 26) * unit
        this.text(d < 2.2 ? 'HERE' : Math.round(d) + ' m', left + offset, mid,
          '700 ' + 18 * unit + 'px ' + sans, mint, 'left', span - offset - 90 * unit)
        return
      }
      const top = y + h + 8
      this.box(x, top, 223, 43, black, 6)
      this.arrow(x + 24, top + 21.5, angle, 10, mint)
      c.save()
      c.globalAlpha = clamp(1 - pulse, 0, 1)
      c.strokeStyle = mint
      c.lineWidth = 2
      c.beginPath()
      c.arc(x + 24, top + 21.5, 10 + 10 * pulse, 0, Math.PI * 2)
      c.stroke()
      c.restore()
      this.box(x + 50, top + 9, 58, 25, '#bc4119', 3)
      this.text('PROD', x + 79, top + 22, '700 17px ' + sans, white, 'center')
      this.text(d < 2.2 ? 'HERE' : Math.round(d) + ' m', x + 208, top + 22, '700 19px ' + mono, white, 'right', 83)
      this.missionBounds.h += 51
    }
  }

  private devin(choices: NonNullable<Objective['choices']>, action: string) {
    const { items, selected, devin } = choices
    if (!devin) return
    const { repo, message, patch } = devin
    const c = this.c
    const w = 484
    const step = 54
    const top = 143 + (patch ? patch.length * 25 + 27 : 0)
    const h = top + (items.length + 1) * step + 14
    const zoom = Math.min(Math.max(1, 0.87 / this.scale), (this.width - 32) / w, (this.height - 48) / h)
    const narrow = this.width < w * zoom * 1.75
    const left = narrow ? (this.width - w * zoom) / 2 : this.width * 0.925 - w * zoom
    const y = narrow && this.height > this.width ? this.height - h * zoom - 72 : (this.height - h * zoom) / 2
    this.controls.panel = {
      x: (left + 16 * zoom) * this.scale, y: (y + top * zoom) * this.scale,
      width: (w - 32) * zoom * this.scale, step: step * zoom * this.scale, count: items.length,
    }
    c.save()
    c.translate(left, y)
    c.scale(zoom, zoom)
    c.shadowBlur = 28
    c.shadowColor = '#06091266'
    this.box(0, 0, w, h, '#0e131cf5', 19)
    c.shadowBlur = 0
    this.box(0, 0, w, 61, '#ffffff09', 19)
    const logoHeight = 26
    const logoWidth = logoHeight * this.devinLogo.naturalWidth / this.devinLogo.naturalHeight
    c.drawImage(this.devinLogo, 20, 17, logoWidth, logoHeight)
    this.text(repo, w - 21, 32, '500 15px ' + mono, '#b5c5d8', 'right', w - 157)
    this.text(message[0], 21, 86, '600 19px ' + sans, white, 'left', w - 42)
    this.text(message[1], 21, 114, '500 18px ' + sans, '#c9d6e9', 'left', w - 42)
    if (patch) {
      this.box(16, 140, w - 32, top - 153, '#15352e', 8)
      patch.forEach((line, i) => {
        this.text('+ ' + line, 30, 163 + i * 25, '500 16px ' + mono, '#a2f4c8', 'left', w - 60)
      })
    }
    items.forEach((item, i) => {
      const row = top + step * i
      const active = selected === i
      this.box(16, row, w - 32, step - 7, active ? '#223d64' : '#202735', 10)
      if (active) {
        c.lineWidth = 1.5
        c.strokeStyle = '#79b4ff'
        c.stroke()
      }
      this.box(32, row + 16, 15, 15, active ? '#82bbff' : '#586479', 8)
      this.box(35, row + 19, 9, 9, active ? '#e2f2ff' : '#202735', 5)
      this.text(item, 59, row + 24, '600 17px ' + sans, active ? white : '#cad2df', 'left', w - 89)
    })
    const last = top + items.length * step
    this.box(16, last + 2, w - 32, 47, '#3271da', 10)
    const hint = this.panelAction(action)
    this.text(hint, w / 2, last + 26, '700 18px ' + sans, white, 'center')
    if (!this.controls.touch) this.text(this.controls.choiceLabel + '   Select', 30, last + 26, '500 13px ' + mono, '#d9eaff')
    c.restore()
  }

  private podcast(cue: NonNullable<Objective['boom']>) {
    const { direction, target, hint, waveform, progress, rehearsal } = cue
    const c = this.c
    const ink = '#101b1b'
    const color = direction ? yellow : mint
    const zoom = Math.min(Math.max(1, .85 / this.scale), (this.width - 20) / 475, this.height * .34 / 148)
    const w = Math.min(680, (this.width - 24) / zoom)
    const h = waveform ? 178 : 148
    const span = w - 36
    c.save()
    c.translate((this.width - w * zoom) / 2, this.height - (h + 15) * zoom)
    c.scale(zoom, zoom)
    this.box(0, 0, w, h, '#101b1bf2', 13)
    this.box(18, 15, 10, 10, cue.live ? '#ff715c' : yellow, 5)
    this.text(cue.live ? 'ON AIR' : rehearsal ? 'PRACTICE' : hint ? 'RETAKE' : 'GET SET', 36, 21, '600 15px ' + mono, white)
    this.text(cue.number + ' / ' + cue.total, 122, 21, '500 15px ' + mono, '#b3cbc6')
    const controls = this.controls.touch ? 'Stick or right-side drag, release on green'
      : this.controls.gamepad ? 'Left stick to swing, release on green'
      : w < 540 ? 'Hold ←/→ or A/D, release on green' : 'Hold ←/→ or A/D, release on green · Drag to aim'
    const correction = waveform && hint
    const lesson = rehearsal && 'Not scored. The tape waits for you.'
    this.text(correction || lesson || controls, w - 18, 21, '500 16px ' + sans,
      correction ? '#ffa58b' : lesson ? mint : '#d6e7e2', 'right', w - 209)

    this.box(18, 40, 120, 34, color, 5)
    this.text(target.toUpperCase(), 78, 57, '800 24px ' + condensed, ink, 'center')
    const motion = direction < 0 ? '← SWING LEFT' : direction > 0 ? 'SWING RIGHT →'
      : target === 'Grinder' ? 'MASKING NAME' : target === 'Miles' && this.controls.steering ? 'RELEASE' : 'HOLD STEADY'
    this.text(motion, 151, 57, '800 25px ' + condensed, color)
    if (waveform) {
      const { start, end, peaks } = waveform
      const left = 18 + span * start
      const width = span * (end - start)
      this.box(18, 82, span, 29, '#314342', 4)
      this.box(left, 82, width, 29, '#75432e', 3)
      peaks.forEach((peak, i) => {
        const t = i / peaks.length
        const height = 2 + peak * 29
        this.box(18 + t * span, 96 - height / 2, 2.6, height, t >= start && t <= end ? '#ffc38c' : '#adc6c5', 1)
      })
      this.box(16 + progress * span, 79, 4, 35, white)
      this.text('Our first customer is', 18, 129, '600 17px ' + sans, white, 'left', span * start - 9)
      this.text('Parallax Research', left + width / 2, 129, '700 17px ' + sans, '#ffc38c', 'center', width)
      const steps = ['Miles', 'Grinder', 'Toni']
      const tab = (span - 16) / 3
      steps.forEach((step, i) => {
        const x = 18 + i * (tab + 8)
        const active = step === target
        this.box(x, 143, tab, 26, active ? color : '#314342', 4)
        this.text(i + 1 + '  ' + step.toUpperCase(), x + tab / 2, 156, '800 18px ' + condensed,
          active ? ink : i < steps.indexOf(target) ? mint : '#b3cbc6', 'center')
      })
    } else {
      this.text(cue.caption, 18, 95, '600 22px ' + sans, white, 'left', span)
      this.box(18, 114, span, 3, '#405450')
      this.box(18, 114, progress * span, 3, color)
      this.text(hint || 'Next: ' + cue.next, 18, 132, '500 16px ' + sans, hint ? '#ffa58b' : '#bbd4ce', 'left', span)
    }
    c.restore()
  }

  private decision(sheet: DecisionSheet, selected: number) {
    const { c, controls, scale } = this
    const { heading, rows, detail, action } = sheet
    const { touch } = controls
    const edge = innerHeight < 160 ? 3 : 6
    const portrait = innerHeight >= 480 && innerWidth < innerHeight
    const available = innerWidth - edge - (portrait ? edge : this.layout.thumb ? this.layout.thumb + 10 : 62)
    const w = Math.min(available, 485)
    const tiny = w < 235
    const gap = tiny ? 8 : 12, span = w - gap * 2
    const small = innerHeight < 235 || w < 320 && !portrait
    const font = '700 ' + (tiny ? 10.5 : small ? 12 : 14) + 'px ' + sans
    const caption = '500 ' + (tiny ? 10 : small ? 11 : 12) + 'px ' + sans
    const line = tiny ? 11 : small ? 14 : 17
    const header = this.lines(heading, font, span)
    const notes = detail?.split('\n').flatMap(value => this.lines(value, caption, span)) ?? []
    const inset = tiny ? 3 : 5
    const top = 2 * inset + (header.length + notes.length) * line
    const labels = rows.map(({ label: title, note }) => {
      c.font = font
      const titleWidth = c.measureText(title).width
      c.font = caption
      const inline = note && titleWidth + c.measureText(note).width + 28 <= span
      const lines = this.lines(title, font, span - 4)
      const below = !inline && note ? this.lines(note, caption, span - 4) : []
      if (tiny && below.length > 1) {
        const both = (title + ' · ' + note).replace(/ +/g, ' ')
        return { lines: this.lines(both, caption, span - 4), below: [], dense: true }
      }
      return { lines, below, right: inline && note }
    })
    const count = rows.length
    const maxLines = Math.max(1, ...labels.map(item => item.lines.length + item.below.length))
    c.font = font
    const showHint = !touch && count > 0 && c.measureText(action).width + 140 < span
    const captionText = (touch ? '' : controls.actionLabel + '   ') + action
    const button = this.lines(captionText, font, span - (showHint ? 100 : 0))
    const space = innerHeight - 2 * edge - top - inset
    const step = Math.max(maxLines * line + (tiny ? 3 : 5), Math.min(49, space / (count + 1)))
    const confirm = Math.max(button.length * line + 5, Math.min(step, space - count * step))
    const bottom = top + count * step
    const h = bottom + confirm + inset
    const zoom = Math.min(1, (innerHeight - 2 * edge - (portrait ? 60 : 0)) / h)
    const x = edge + (available - w * zoom) / 2
    const y = portrait ? innerHeight - h * zoom - edge : (innerHeight - h * zoom) / 2
    controls.panel = {
      x: x + 6 * zoom, y: y + top * zoom, width: (w - 12) * zoom, step: step * zoom,
      count, embeddedActions: true,
      confirm: { y: y + bottom * zoom, h: confirm * zoom },
    }
    c.save()
    c.translate(x / scale, y / scale)
    c.scale(zoom / scale, zoom / scale)
    this.box(0, 0, w, h, '#0a151df7', 11)
    header.forEach((text, i) => this.text(text, gap, inset + (i + .5) * line, font, white))
    notes.forEach((text, i) => this.text(text, gap, inset + (header.length + i + .5) * line, caption, muted))
    labels.forEach(({ lines, below, right, dense }, i) => {
      const active = i === selected
      const row = top + i * step
      this.box(6, row, w - 12, step - 2, active ? mint : '#21343f', 6)
      const mid = row + step / 2 - 1
      const first = mid - (lines.length + below.length - 1) * line / 2
      lines.forEach((text, j) => this.text(text, gap + 2, first + j * line, dense ? caption : font, active ? ink : white))
      below.forEach((text, j) => this.text(text, gap + 2, first + (lines.length + j) * line, caption, active ? ink : muted))
      if (right) this.text(right, w - gap, mid, caption, active ? ink : muted, 'right')
    })
    this.box(6, bottom, w - 12, confirm - 2, yellow, 6)
    const mid = bottom + confirm / 2 - 1
    if (showHint) this.text(controls.choiceLabel + '   Select', gap, mid, caption, ink)
    button.forEach((text, i) => this.text(text, showHint ? w - gap : w / 2,
      mid + (i - (button.length - 1) / 2) * line, font, ink, showHint ? 'right' : 'center'))
    c.restore()
  }

  private choicePanel(top: number, count: number, { step = 50, direct = false, embeddedActions = false } = {}) {
    const c = this.c
    const w = 476
    const bottom = top + count * step
    const h = bottom + step + 14
    const rail = innerWidth >= innerHeight && innerHeight < 480
    const available = this.width - (rail ? 62 / this.scale : 0)
    const zoom = Math.min(Math.max(1, 0.86 / this.scale), (available - 32) / w,
      (this.height - (rail ? 24 : 106)) / h)
    const portrait = this.height > this.width
    const right = rail ? available : this.width * 0.944
    const left = portrait ? (this.width - w * zoom) / 2 : right - w * zoom
    const y = portrait ? this.height - h * zoom - 48 : (this.height - h * zoom) / 2 + (rail ? 0 : 24)
    this.controls.panel = {
      x: (left + 12 * zoom) * this.scale, y: (y + top * zoom) * this.scale,
      width: (w - 24) * zoom * this.scale, step: step * zoom * this.scale, count, direct,
      embeddedActions: direct || embeddedActions,
    }
    c.save()
    c.translate(left, y)
    c.scale(zoom, zoom)
    c.shadowBlur = 26
    c.shadowColor = '#0e15157a'
    return { w, h, step, bottom }
  }

  private sprintFlight(run: SprintFlight, cam: T.PerspectiveCamera, label: string) {
    const { width, height, scale, c } = this
    const { touch, gamepad, actionLabel, compactTouchLayout: compact } = this.controls
    const ink = '#0a2129ed', muted = '#c5d7d8', lock = '#4dff88'
    const small = innerHeight < 480, portrait = height > width
    const short = small || portrait
    // Keep the three callouts in boat order, left of sound and MENU, even as the camera pans.
    const right = width - 120 / scale
    const column = Math.min(164, right / 3)
    const center = Math.min(width / 2, right - column * 1.5)
    const project = (p: Point, y = aimHeight) => {
      const world = flightPoint(p)
      const n = new T.Vector3(world.x, y, world.z).project(cam)
      return { x: (1 + n.x) * width / 2, y: (1 - n.y) * height / 2 }
    }
    const outlined = (lineWidth: number, color: string) => {
      c.lineWidth = lineWidth + 5
      c.strokeStyle = ink
      c.stroke()
      c.lineWidth = lineWidth
      c.strokeStyle = color
      c.stroke()
    }
    const pin = (id: Trial | 'home', p: Point, name: string, value: string, tint: string, progress = 0) => {
      const { x, y } = project(p)
      const rx = project({ ...p, x: p.x + radius }).x - x
      const ry = project({ ...p, z: p.z + radius }).y - y
      if (rx <= 0 || ry <= 0) return
      const done = id !== 'home' && run.slots.has(id)
      const skipped = id !== 'home' && run.full && !done
      const color = done ? mint : skipped ? muted : tint
      const locked = run.locked === p
      c.beginPath()
      c.ellipse(x, y, rx, ry, 0, 0, circle)
      outlined(locked ? 5 : 3, locked ? lock : color)
      if (id === 'home') return
      const w = compact ? column - 6 : Math.min(width * .227, short ? 154 : 178)
      const left = compact ? center + (id === 'dispatch' ? -column : id === 'shift' ? column : 0) - w / 2
        : clamp(x - w / 2, 6, width - w - 6)
      const top = compact ? 32 : project(p, 5.35).y - 52
      if (compact) {
        c.beginPath()
        c.moveTo(left + w / 2, top + 52)
        c.lineTo(x, y - ry)
        c.lineWidth = 2
        c.stroke()
        if (w < 140 && id !== 'buyer') name = id === 'dispatch' && run.chase ? 'COPY #204' : id.toUpperCase()
      } else this.box(x - 1, top + 52, 2, y - ry - top - 52, color)
      this.box(left, top, w, 52, ink, 6)
      this.text(name, left + w / 2, top + 15, '800 21px ' + condensed, color, 'center', w - 8)
      const status = done ? 'TESTED' : skipped ? id === 'buyer' ? 'PASSED' : 'DEFERRED' : value
      this.text(status, left + w / 2, top + 37, '600 17px ' + sans, white, 'center', w - 8)
      if (progress) this.box(left, top + 49, w * progress, 4, mint)
    }
    const { crews } = run.demand
    pin('dispatch', run.dispatch, run.chase ? 'DUPLICATE #204' : 'DISPATCH',
      run.chase ? run.chase.toFixed(1) + 's left' : crews.dispatch + ' crews', '#ff9571')
    pin('shift', run.shift, 'SHIFT BACKUP', crews.shift + ' crews', '#80dfff', run.relay)
    pin('buyer', buyer, 'BUYER DEMO', '+$120k', yellow, run.feed)
    if (run.full) pin('home', launch, '', '', mint)
    const cursor = project(run.drone)
    const reach = project({ ...run.drone, x: run.drone.x + 1.5 }).x - cursor.x
    const corner = reach * .4
    c.beginPath()
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const x = cursor.x + sx * reach, y = cursor.y + sy * reach * .75
      c.moveTo(x - sx * corner, y)
      c.lineTo(x, y)
      c.lineTo(x, y - sy * corner)
    }
    c.moveTo(cursor.x + 2, cursor.y)
    c.ellipse(cursor.x, cursor.y, 2, 2, 0, 0, circle)
    outlined(4, run.locked ? lock : white)

    const action = run.full && run.near(launch) ? 'Ship' : run.undoable ? 'Undo' : 'Test'
    const slots = run.slots.size + ' / 2 SLOTS'
    const fly = touch || gamepad ? 'LEFT STICK' : 'WASD / Arrows'
    if (compact) {
      // Use the strips above MENU and below ACT rather than covering the H pad.
      const narrow = innerWidth < 380
      const detail = narrow ? 138 : 204
      const font = '700 21px ' + condensed
      this.box(0, 0, width, 27, ink, 0)
      this.text('BAY TRIAL', 9, 13, font, mint)
      this.text(narrow ? run.slots.size + '/2' : slots, 96, 13, font, mint)
      this.text(run.impact, detail, 13, font, run.slots.has('buyer') ? yellow : white, 'left', width - detail - 8)
      const hint = action === 'Ship' && this.controls.down('KeyE', 'Enter')
        ? 'Release, then tap ' + actionLabel + ' to ship' : run.hint
      const actionX = touch ? 92 : 132, hintX = touch ? 177 : 191
      const verb = run.full && action === 'Test' ? 'at H' : action
      this.box(0, height - 32, width, 32, ink, 0)
      this.text(touch ? 'STICK Fly' : fly, 9, height - 16, font, muted, 'left', actionX - 14)
      this.text(actionLabel + ' ' + verb, actionX, height - 16, font, mint, 'left', hintX - actionX - 5)
      this.text(hint, hintX, height - 16, '700 22px ' + condensed, white, 'left', width - hintX - 8)
      return
    }
    const left = short ? 14 : 38, top = short ? 12 : 36
    const w = Math.min(short ? 412 : 505, width - (touch ? 117 : 76) / scale - left)
    this.box(left, top, w, 75, ink, 6)
    this.box(left, top, 4, 75, mint)
    this.text(label.toUpperCase() + '  /  BAY TRIAL', left + 15, top + 21, '600 17px ' + mono, mint, 'left', w - 152)
    this.text(slots, left + w - 14, top + 21, '600 17px ' + mono, white, 'right')
    this.text(run.impact, left + 15, top + 51, '600 18px ' + sans, run.slots.has('buyer') ? yellow : white, 'left', w - 28)

    const span = Math.min(560, width - (small && touch ? 222 / scale : 30))
    const y = height - (portrait && touch ? 136 / scale : small ? 11 : 22) - 77
    this.box((width - span) / 2, y, span, 77, ink, 8)
    this.text(fly + '   Fly     ·     ' + actionLabel + '   ' + action,
      width / 2, y + 20, '600 16px ' + mono, muted, 'center', span - 22)
    this.text(run.hint, width / 2, y + 50, '700 23px ' + sans, white, 'center', span - 22)
  }

  private meetup(choices: NonNullable<Objective['choices']>, action: string) {
    const { items, selected, meetup } = choices
    if (!meetup) return
    const { screen, question } = meetup
    const post = screen === 'post', books = screen === 'books'
    const top = post ? 216 : 119
    const { w, h, step, bottom } = this.choicePanel(top, items.length)
    const accent = post ? '#0a66c2' : books ? '#8d4726' : '#1c4a37'
    const ink = '#17201e', paper = books ? '#fcf9ef' : '#fafbfc'
    this.box(0, 0, w, h, paper, 15)
    this.c.shadowBlur = 0
    this.text(post ? 'LinkedIn' : books ? 'South Park Book Swap' : 'Personal account', 22, 32,
      books ? 'bold 24px Georgia, serif' : '700 23px ' + sans, accent)
    this.text(post ? 'DRAFT' : books ? 'SAT  /  11 AM' : 'PRE-SEED', w - 22, 32, '500 15px ' + mono, accent, 'right')
    this.box(20, 55, w - 40, 1, '#192f3428')
    this.text(question, 22, 79, '700 20px ' + sans, ink, 'left', w - 44)
    if (post) {
      this.text('Exited founder  ·  Angel investor', 22, 103, '500 16px ' + sans, '#59656b')
      const copy = ['Humbled to announce that following my first', 'exit, I’m now writing small checks. Thrilled', 'to be backing @Isaac. My DMs are open.']
      copy.forEach((line, i) => this.text(line, 22, 139 + i * 25, '500 19px ' + sans, ink, 'left', w - 44))
    } else {
      this.text(books ? 'Find the signed agreement in Zero to One.' : 'Extension sale    +$2,000.00', 22, 103,
        '500 16px ' + sans, accent, 'left', w - 44)
    }
    items.forEach((item, i) => {
      const y = top + step * i
      this.box(12, y + 3, w - 24, step - 6, i === selected ? accent + '20' : '#1c313809', 6)
      this.box(25, y + 17, 16, 16, i === selected ? accent : '#cad0d2', 8)
      this.box(29, y + 21, 8, 8, paper, 4)
      this.text(item, 54, y + 25, '600 19px ' + sans, ink, 'left', w - 76)
    })
    this.box(12, bottom + 4, w - 24, step - 4, accent, post ? 24 : 8)
    const center = this.controls.touch || post
    if (!center) this.text(this.controls.choiceLabel + '   Select', 26, bottom + 27, '500 14px ' + mono, paper)
    this.text(this.panelAction(action), center ? w / 2 : w - 30,
      bottom + 27, '700 18px ' + sans, white, center ? 'center' : 'right')
    this.c.restore()
  }

  private sheet(choices: NonNullable<Objective['choices']>, action: string) {
    const { items, selected, sheet } = choices
    if (!sheet) return
    const { question, rows, shared } = sheet
    const c = this.c
    const top = rows ? 124 : 89
    const { w, h, step, bottom } = this.choicePanel(top, items.length)
    const paper = '#f8faf7', ink = '#163327', accent = '#087a51'
    this.box(0, 0, w, h, paper, 17)
    c.shadowBlur = 0
    if (rows || shared) {
      this.box(16, 15, 18, 21, accent, 3)
      for (const offset of [22, 26, 30]) this.box(20, offset, 10, 1, paper)
      this.text('Dating  /  San Francisco', 44, 26, '600 17px ' + sans, ink)
      this.text(shared ? 'SHARED' : 'PRIVATE', w - 18, 26, '500 14px ' + mono, shared ? '#ab3730' : accent, 'right')
    } else {
      this.text('Trattoria Lina', 17, 26, 'italic 600 21px Georgia, serif', '#923633')
      this.text('TABLE 6', w - 18, 26, '500 14px ' + mono, '#923633', 'right')
    }
    this.text(question, 16, 63, '700 20px ' + sans, ink, 'left', w - 32)
    const x = [49, 129, 206, 326, w - 11]
    if (rows) {
      this.box(12, 87, w - 24, 37, '#e2e9e5', 3)
      ;['Name', 'When', 'Place', 'Notes'].forEach((label, k) => {
        this.text(label, x[k], 106, '600 15px ' + sans, '#465d54')
      })
    }
    items.forEach((item, i) => {
      const y = top + i * step
      const active = i === selected
      this.box(12, y, w - 24, step - 1, active ? '#cef0de' : '#edf1ef', rows ? 0 : 5)
      if (active) this.box(12, y, 4, step - 1, accent)
      this.text(String(i + 1), 30, y + 25, '500 13px ' + mono, '#677b72', 'center')
      if (rows) {
        const cells = [item, ...rows[i]]
        cells.forEach((cell, k) => {
          this.box(x[k] - 8, y, 1, step - 1, '#c8d4cc')
          this.text(cell, x[k], y + 25, (active ? '600 ' : '500 ') + '17px ' + sans, ink, 'left', x[k + 1] - x[k] - 14)
        })
      } else {
        this.text(item, x[0], y + 25, '600 18px ' + sans, ink)
      }
    })
    this.box(12, bottom + 4, w - 24, step - 4, accent, 8)
    if (!this.controls.touch) this.text(this.controls.choiceLabel + '   Select', 26, bottom + 27, '500 14px ' + mono, paper)
    this.text(this.panelAction(action), this.controls.touch ? w / 2 : w - 30,
      bottom + 27, '700 18px ' + sans, white, this.controls.touch ? 'center' : 'right')
    c.restore()
  }

  private panelAction(action: string) {
    return this.controls.touch ? action : this.controls.actionLabel + '    ' + action
  }

  private get cueHeight() {
    return (this.layout.short ? 34 : 46) * this.layout.unit
  }

  private portraitPager(task?: Objective) {
    // The pager drill sets footer to false when directions belong under the objective.
    return task?.cue?.footer === false && this.controls.touch && this.layout.narrow && this.height > this.width
  }

  private get pagerLeft() {
    const { stick } = this.controls
    return stick ? (stick.x + stickTravel + thumbRadius + 3) / this.scale : this.layout.edge
  }

  private keyBar(keys: NonNullable<NonNullable<Objective['cue']>['keys']>) {
    const u = Math.min(this.layout.unit * 1.12, (this.width - 2 * this.layout.edge) / 620)
    const h = 54 * u, gap = 6 * u, y = this.height - h - 12 * u
    const cap = (s: string) => (s.length > 1 ? 50 : 34) * u
    const font = '700 ' + 25 * u + 'px ' + condensed
    this.c.font = font
    const widths = keys.map(({ caps, label }) =>
      caps.reduce((w, s) => w + cap(s) + gap, 0) + this.c.measureText(label).width + 22 * u)
    const w = widths.reduce((sum, v) => sum + v, gap)
    let x = (this.width - w) / 2
    this.box(x, y, w, h, black, 9)
    x += gap / 2
    keys.forEach(({ caps, label, active }, i) => {
      if (active) this.box(x, y + gap, widths[i], h - 2 * gap, mint, 6)
      let at = x + 9 * u
      for (const s of caps) {
        this.box(at, y + 10 * u, cap(s), h - 20 * u, active ? ink : yellow, 5)
        this.text(s, at + cap(s) / 2, y + h / 2 + u, '700 ' + 22 * u + 'px ' + condensed, active ? white : ink, 'center')
        at += cap(s) + gap
      }
      this.text(label, at + 2 * u, y + h / 2 + u, font, active ? ink : white)
      x += widths[i]
    })
  }

  private footerStrip(cue: NonNullable<Objective['cue']>, prompt?: string, k = 1) {
    // A landscape grip can still reach the strip even when the stick is docked.
    let left = this.controls.compactTouchLayout || !this.controls.pagerDock ? this.pagerLeft : this.layout.edge
    let right = this.width - this.layout.edge
    let y = this.height - (k > 1 ? 31 * k + 10 : 32)
    if (this.controls.touch) {
      const button = this.controls.touchLayout().get('KeyE')
      // On a narrow portrait phone only the space under the mission panel is clear of the board and both thumbs.
      if (k > 1 && this.missionBounds && innerWidth <= 550 && innerHeight > innerWidth) {
        y = this.missionBounds.y + this.missionBounds.h + 8
        left = this.layout.edge
      } else if (button && button.y + button.radius > y * this.scale) right = (button.x - button.radius - 3) / this.scale
    }
    const available = right - left
    const cap = prompt ? 34 * k : 0
    this.c.font = '700 ' + 21 * k + 'px ' + condensed
    const message = prompt ?? cue.text
    const natural = this.c.measureText(message).width
    const w = Math.min(available, natural + cap + 16 * k)
    const x = clamp((this.width - w) / 2, left, right - w)
    const span = w - cap - 10 * k
    const twoRows = natural * 15 / 21 > span
    const font = '700 ' + (twoRows ? 15 : 21) * k + 'px ' + condensed
    const [first, ...rest] = twoRows ? this.lines(message, font, span) : [message]
    this.box(x, y, w, 31 * k, prompt ? black : cue.warning ? coral : mint, 5)
    if (prompt) {
      this.box(x + 3 * k, y + 3 * k, cap - 2 * k, 25 * k, yellow, 4)
      this.text(this.controls.actionLabel, x + cap / 2 + 2 * k, y + 16 * k, '700 ' + 18 * k + 'px ' + condensed, ink, 'center')
    }
    const center = x + (w + cap) / 2, color = prompt ? white : ink
    this.text(first, center, y + (rest.length ? 8 : 16) * k, font, color, 'center', span)
    if (rest.length) this.text(rest.join(' '), center, y + 23 * k, font, color, 'center', span)
  }

  private challenge(task: Objective, bottom: number, bannerBottom = this.height) {
    const { compact, unit } = this.layout
    if (task.cue?.footer) {
      const launcher = task.monitor && !task.tape && !this.layout.short
      if (launcher && task.cue.keys && !task.prompt) return this.keyBar(task.cue.keys)
      return this.footerStrip(task.cue, task.prompt, launcher ? 1.5 * unit : 1)
    }
    const key = this.controls.actionLabel
    if (task.choices?.items.length) {
      this.choiceRow(task.choices, task.prompt ?? 'Confirm', bottom)
      return
    }
    const lane = this.bottomLane()
    lane.bottom = Math.min(lane.bottom, bannerBottom)
    if (task.timing || task.monitor) {
      const { timing, cue } = task
      const color = cue?.warning ? coral : mint
      const w = Math.min(460 * unit, lane.w)
      const x = lane.x + (lane.w - w) / 2
      const small = compact && this.width > this.height
      const badge = (small ? 34 : 48) * unit
      const meter = (small ? 32 : 46) * unit
      const h = badge + (timing ? meter : 0)
      const y = (small || task.monitor ? lane.bottom : Math.min(lane.bottom, bottom + badge / 2)) - h
      const pad = 10 * unit
      this.box(x, y, w, h, black, 9)
      const showPrompt = task.prompt && (!cue || w > 280 * unit) && !(task.monitor && small)
      if (cue) {
        const width = showPrompt ? w * .4 : w
        this.box(x, y, width, badge, color, 7)
        this.text(cue.text, x + width / 2, y + badge / 2, 'italic 800 ' + (small ? 23 : 30) * unit + 'px ' + condensed,
          ink, 'center', width - pad)
      }
      if (showPrompt) {
        const width = cue ? w * .6 : w
        const left = x + w - width
        this.text(key, left + 25 * unit, y + badge / 2, '700 ' + 17 * unit + 'px ' + sans, yellow, 'center')
        this.text(task.prompt!, left + 50 * unit, y + badge / 2, '700 ' + 18 * unit + 'px ' + sans, white, 'left', width - 60 * unit)
      }
      if (timing) {
        const { center, cursor, tolerance } = timing
        const span = w - 2 * pad, left = x + pad
        const top = y + badge + meter * .26
        const height = meter * .43
        this.box(left, top, span, height, '#445463', 3)
        this.box(left + (center - tolerance) * span, top, 2 * tolerance * span, height, '#39d997', 2)
        this.box(left + cursor * span - 3, top - 5, 6, height + 10, white, 2)
      }
      return
    }
    const left = task.cue?.footer === false ? this.pagerLeft : 0
    const promptTop = task.prompt ? this.prompt(key, task.prompt, bottom, left) : lane.bottom
    if (task.cue) {
      const panel = this.missionBounds
      const font = 'italic 800 ' + (compact ? 24 : 29) * unit + 'px ' + condensed
      this.c.font = font
      const natural = Math.min(420 * unit, this.c.measureText(task.cue.text).width + 40 * unit)
      let w = Math.min(lane.w, natural)
      const h = this.cueHeight
      const center = this.width / 2
      const beside = !compact && (!panel || center - w / 2 > panel.x + panel.w + 14)
      let x = beside ? center : lane.x + lane.w / 2
      const y = this.portraitPager(task) ? this.missionBottom + bannerGap + h / 2 :
        beside ? 77 : promptTop - h / 2 - (task.prompt ? 9 * unit : 0)
      const { stick } = this.controls
      const reach = (stickTravel + thumbRadius + 3) / this.scale
      if (stick && task.cue.footer === undefined && Math.abs(stick.y / this.scale - y) < reach + h / 2 &&
        Math.abs(stick.x / this.scale - x) < reach + w / 2) {
        const before = stick.x / this.scale - reach, after = stick.x / this.scale + reach
        const end = lane.x + lane.w
        const [left, right] = end - after >= Math.min(natural, before - lane.x) ? [after, end] : [lane.x, before]
        w = Math.min(natural, right - left)
        x = clamp(x, left + w / 2, right - w / 2)
      }
      this.cueBounds = { x: x - w / 2, y: y - h / 2, w, h }
      this.box(x - w / 2, y - h / 2, w, h, task.cue.warning ? coral : mint, 5)
      this.text(task.cue.text, x, y, font, ink, 'center', w - 20)
    }
  }

  // Keep the phones in left-to-right order, even when the camera leaves one off screen.
  private phoneTags(tags: NonNullable<Objective['phones']>, camera: T.PerspectiveCamera) {
    const { compact, unit, edge } = this.layout
    const gap = 5 * unit
    const w = Math.min(158 * unit, (this.width - 2 * edge - (tags.length - 1) * gap) / tags.length)
    const h = (compact ? 47 : 58) * unit
    const spots = tags.map(({ point }) => {
      const p = new T.Vector3(point.x, this.city.ground(point) + 2.85, point.z).project(camera)
      return { x: (.5 + p.x / 2) * this.width, y: (.5 - p.y / 2) * this.height }
    })
    const lefts = spots.map(({ x }) => clamp(x - w / 2, edge, this.width - edge - w))
    for (let i = 1; i < lefts.length; i++) lefts[i] = Math.max(lefts[i], lefts[i - 1] + w + gap)
    lefts[lefts.length - 1] = Math.min(lefts[lefts.length - 1], this.width - edge - w)
    for (let i = lefts.length - 2; i >= 0; i--) lefts[i] = Math.min(lefts[i], lefts[i + 1] - w - gap)
    const y = Math.max(this.missionBottom + 6 * unit, Math.min(...spots.map(spot => spot.y)) - h - 9 * unit)
    const c = this.c
    tags.forEach(({ label, status, progress, active, tone }, i) => {
      const x = lefts[i]
      const color = active || tone === 'good' ? mint : tone === 'bad' ? coral : tone === 'off' ? muted : yellow
      const tip = clamp(spots[i].x, x + 9 * unit, x + w - 9 * unit)
      this.box(x, y, w, h, active ? '#173f36f2' : black, 6)
      c.beginPath()
      c.moveTo(tip - 7 * unit, y + h)
      c.lineTo(tip + 7 * unit, y + h)
      c.lineTo(tip, y + h + 7 * unit)
      c.fillStyle = color
      c.fill()
      const size = Math.min((compact ? 18 : 21) * unit, w / 5.2)
      this.text(label, x + w / 2, y + h * .24, '700 ' + size + 'px ' + condensed, white, 'center', w - 8 * unit)
      this.text(status, x + w / 2, y + h * .58, '700 ' + size * 1.1 + 'px ' + mono, color, 'center', w - 8 * unit)
      this.box(x + 6 * unit, y + h - 9 * unit, w - 12 * unit, 5 * unit, '#34515e', 2)
      if (progress) this.box(x + 6 * unit, y + h - 9 * unit, (w - 12 * unit) * progress, 5 * unit, mint, 2)
    })
  }

  private choiceRow({ items, selected, keyboardHint }: NonNullable<Objective['choices']>, action: string, bottom: number) {
    const { scale, controls } = this
    const { edge, unit, short } = this.layout
    const { touch } = controls
    const pad = (short ? 8 : 12) * unit
    const row = (short ? 21 : 24) * unit
    const font = '700 ' + (short ? 18 : 19) * unit + 'px ' + sans
    const w = Math.min(790 * unit, this.width - 2 * edge)
    const span = w - 2 * pad
    const horizontal = this.width > this.height && items.length <= 3
    const cell = horizontal ? span / items.length : span
    const labels = items.map(item => this.lines(item, font, cell - 2 * pad - (horizontal ? 0 : 24 * unit)))
    const rows = Math.max(...labels.map(lines => lines.length))
    const minHeight = touch ? 44 / scale : 50 * unit
    const step = Math.max(minHeight + pad / 2, rows * row + 2 * pad)
    const hint = touch ? '' : keyboardHint
      ? controls.gamepad ? controls.choiceLabel + '    Switch choice' : keyboardHint
      : span > 510 * unit ? controls.choiceLabel + '   Select' : ''
    const hintFont = '500 ' + 16 * unit + 'px ' + mono
    const hints = this.lines(hint, hintFont, span * .45)
    const hintWidth = hints.length ? Math.max(...hints.map(line => this.c.measureText(line).width)) + 2 * pad : 0
    const shortcut = touch ? 0 : 45 * unit
    const caption = this.lines(action, font, span - hintWidth - shortcut - 2 * pad)
    const textWidth = Math.max(...caption.map(line => this.c.measureText(line).width))
    const confirm = Math.max(minHeight, 48 * unit, Math.max(caption.length, hints.length) * row + pad)
    const h = 2 * pad + step * (horizontal ? 1 : items.length) + confirm
    const x = (this.width - w) / 2
    const y = Math.min(this.height - edge, bottom + 27 * unit) - h
    const left = x + pad, top = y + pad
    const base = y + h - pad - confirm
    controls.panel = {
      x: left * scale, y: top * scale, width: span * scale, step: step * scale,
      count: items.length, horizontal, embeddedActions: true,
      confirm: { y: base * scale, h: confirm * scale },
    }
    this.box(x, y, w, h, black, 14)
    for (const [i, lines] of labels.entries()) {
      const active = i === selected
      const l = left + (horizontal ? i * cell : 0)
      const t = top + (horizontal ? 0 : i * step)
      const width = cell - (horizontal ? pad / 2 : 0)
      const height = step - pad / 2
      const mid = t + height / 2
      this.box(l + (horizontal ? pad / 4 : 0), t, width, height, active ? mint : '#20323e', 8)
      if (!horizontal) {
        this.box(l + pad, mid - 8 * unit, 16 * unit, 16 * unit, active ? ink : muted, 8 * unit)
        this.box(l + pad + 3 * unit, mid - 5 * unit, 10 * unit, 10 * unit, active ? mint : '#20323e', 5 * unit)
        if (active) this.box(l + pad + 5 * unit, mid - 3 * unit, 6 * unit, 6 * unit, ink, 3 * unit)
      }
      const tx = horizontal ? l + cell / 2 : l + pad + 24 * unit
      lines.forEach((line, j) => this.text(line, tx, mid + (j - (lines.length - 1) / 2) * row,
        font, active ? ink : white, horizontal ? 'center' : 'left'))
    }
    const center = base + confirm / 2
    this.box(left, base, span, confirm, yellow, 8)
    hints.forEach((line, j) => this.text(line, left + pad, center + (j - (hints.length - 1) / 2) * row, hintFont, ink))
    const start = hint ? left + span - textWidth - pad : (this.width - textWidth + shortcut) / 2
    if (!touch) {
      this.box(start - shortcut, center - 15 * unit, 34 * unit, 30 * unit, ink, 4)
      this.text(controls.actionLabel, start - 28 * unit, center, '700 ' + 17 * unit + 'px ' + sans, white, 'center')
    }
    caption.forEach((line, j) => this.text(line, start, center + (j - (caption.length - 1) / 2) * row, font, ink))
  }

  private telescope({ bearing, power, title = 'TWIN PEAKS', caption }: NonNullable<Display['telescope']>) {
    const c = this.c
    const radius = Math.min(this.width * .605, this.height * .753)
    c.save()
    c.translate(this.width / 2, this.height / 2)
    const aperture = radius * .89
    const halfSpan = Math.min(this.width * .24, aperture * .74)
    const join = Math.acos(halfSpan / aperture)
    c.save()
    c.scale(1, .78)
    c.beginPath()
    c.arc(-halfSpan, 0, aperture, join, Math.PI * 2 - join)
    c.arc(halfSpan, 0, aperture, Math.PI + join, Math.PI * 3 - join)
    c.closePath()
    c.rect(-this.width, -this.height, this.width * 2, this.height * 2)
    c.fillStyle = '#04080a'
    c.fill('evenodd')
    c.restore()
    const vignette = c.createRadialGradient(0, 0, radius * .71, 0, 0, radius)
    vignette.addColorStop(0, 'rgba(5,9,12,0)')
    vignette.addColorStop(.84, 'rgba(5,9,12,.23)')
    vignette.addColorStop(.97, 'rgba(13,24,30,.7)')
    vignette.addColorStop(1, '#04080a')
    c.fillStyle = vignette
    c.fillRect(-this.width / 2, -this.height / 2, this.width, this.height)
    const mark = 'rgba(22,29,25,.68)'
    for (let i = -8; i <= 8; i++) {
      if (Math.abs(i) < 2) continue
      const size = i % 4 === 0 ? 15 : 7
      this.box(i * 12, -size / 2, 1.4, size, mark, 0)
    }
    const base = this.height / 2 - 64
    const compass = Math.round(bearing % 360) % 360
    this.box(-142, -base - 16, 284, 32, black)
    this.text(title + '  /  ' + String(compass).padStart(3, '0') + '°  ' + power.toFixed(1) + '×',
      0, -base, '500 15px ' + mono, white, 'center')
    if (caption) {
      const width = Math.min(this.width - 32, 500)
      const y = base - (this.controls.compactTouchLayout ? 100 : 43)
      this.box(-width / 2, y - 20, width, 40, black)
      this.text(caption, 0, y, '600 18px ' + sans, white, 'center', width - 16)
    }
    c.restore()
    this.viewerGuide(this.viewerControls(caption ? undefined : 'zoom'))
  }

  private viewerControls(adjust?: string) {
    const { controls } = this
    const exit = controls.actionLabel + ' to exit'
    if (!adjust) return exit
    const pan = controls.gamepad ? 'Right stick to pan' : 'Drag to pan'
    const axis = controls.gamepad || controls.touch ? 'Left stick' : 'W / S'
    return pan + '   ·   ' + axis + ' to ' + adjust + '   ·   ' + exit
  }

  private viewerGuide(guide: string) {
    const bottom = this.height - (this.controls.touch && innerWidth < 500 ? 138 / this.scale : 64)
    const width = Math.min(this.width - 32, 420)
    this.box((this.width - width) / 2, bottom - 15, width, 30, black)
    this.text(guide, this.width / 2, bottom, '600 15px ' + sans, white, 'center', width - 16)
  }

  private viewfinder(mode: Objective['viewfinder'], broadcast = false) {
    const c = this.c
    const live = typeof mode === 'string'
    const { w, h } = viewfinderSize(this.width, this.height)
    let edge = live ? w / 2 : Math.min(this.width * 0.3, this.height * 0.35)
    const panel = live ? undefined : this.missionBounds
    let middle = this.height * (live ? .5 : .465)
    // On a short screen the objective reaches the frame, so fit the frame between it and the prompt.
    if (panel && middle - edge * .7 - 46 < panel.y + panel.h && this.width / 2 - edge - 8 < panel.x + panel.w) {
      const from = panel.y + panel.h + 46, to = this.promptY(this.height) - 36 * this.layout.unit
      edge = clamp((to - from) / 1.4, 60, edge)
      middle = from + edge * .7
    }
    const top = live ? h / 2 : edge * .7
    const color = mode === 'locked' ? mint : mode === 'aim' ? yellow : white
    c.save()
    c.translate(this.width * 0.5, middle)
    c.strokeStyle = color
    c.shadowColor = '#0009'
    c.shadowBlur = 4
    if (broadcast) {
      // Everything outside the crop is off air.
      c.fillStyle = 'rgba(4,10,20,.62)'
      c.beginPath()
      c.rect(-this.width / 2, -this.height / 2, this.width, this.height)
      c.rect(-edge, -top, edge * 2, top * 2)
      c.fill('evenodd')
      c.lineWidth = 2
      c.strokeRect(-edge, -top, edge * 2, top * 2)
    }
    c.lineWidth = broadcast ? 6 : 3
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        c.beginPath()
        c.moveTo(x * (edge - 32), y * top)
        c.lineTo(x * edge, y * top)
        c.lineTo(x * edge, y * (top - 32))
        c.stroke()
      }
    }
    const status = mode === 'locked' ? 'IN FRAME' : mode === 'aim' ? 'REFRAME' : '1/500   F4.0'
    const left = live ? edge - 176 : -edge
    this.box(left, -top - 38, live ? 176 : 190, 26, black)
    this.text('AF-C   ' + status, left + 10, -top - 25, '500 14px ' + mono, color)
    c.restore()
  }

  private bottomLane(minLeft = 0, clearAction = true) {
    const { edge, narrow, short, thumb } = this.layout
    let left = Math.max(edge, minLeft), right = this.width - edge, bottom = this.height - edge
    if (this.controls.touch) {
      for (const [code, button] of this.controls.touchLayout()) {
        if (code === 'KeyM' || code === 'KeyB') continue
        const { x, y, radius } = button
        if (narrow && (!short || thumb && !this.controls.actionOnly)) bottom = Math.min(bottom, (y - radius - 6) / this.scale)
        else right = Math.min(right, (x - radius - 10) / this.scale)
      }
    }
    const { panel } = this.controls
    if (clearAction && panel?.embeddedActions && panel.count === 0) {
      if (innerWidth < 380) bottom = Math.min(bottom, (panel.y - 6) / this.scale)
      else right = panel.x / this.scale - edge
    }
    const radar = this.radarRadius
    if (radar && !narrow && right > 520) left = Math.max(left, 2 * radar + radarLeft + 46)
    return { x: left, w: right - left, bottom }
  }

  private promptY(bannerBottom: number) {
    const { short, unit } = this.layout
    return Math.min(bannerBottom - 35 * unit, this.height - (short ? 34 : 67) * unit)
  }

  private promptLayout(message: string, y: number, left = 0) {
    const { short, unit } = this.layout
    const lane = this.bottomLane(left)
    const font = '700 ' + 18 * unit + 'px ' + sans
    const cap = (short ? 52 : 60) * unit
    const lines = this.lines(message, font, lane.w - cap - 18 * unit)
    const w = Math.min(lane.w, Math.max(...lines.map(s => this.c.measureText(s).width)) + cap + 18 * unit)
    const h = ((short ? 40 : 50) + (lines.length - 1) * 22) * unit
    const x = clamp((this.width - w) / 2, lane.x, lane.x + lane.w - w)
    const top = Math.min(y - h / 2, lane.bottom - h)
    return { font, cap, lines, x, top, w, h }
  }

  private prompt(key: string, message: string, y: number, left = 0) {
    const { unit } = this.layout
    const { font, cap, lines, x, top, w, h } = this.promptLayout(message, y, left)
    const mid = top + h / 2
    this.box(x, top, w, h, black, 8)
    this.box(x + 7 * unit, mid - 15 * unit, cap - 16 * unit, 30 * unit, yellow, 5)
    this.text(key, x + cap / 2 - unit, mid, '700 ' + Math.max(16 * unit, 10 / this.scale) + 'px ' + sans, ink, 'center')
    lines.forEach((s, i) => this.text(s, x + cap, mid + (i - (lines.length - 1) / 2) * 22 * unit, font))
    return top
  }

  private get tightTouch() {
    return this.controls.touch && this.layout.narrow && innerHeight > 320
  }

  // On small upright touch screens a passenger's caption fills the space between the card and the buttons.
  private crowdedCaption(data: Display): Bounds | undefined {
    if (!data.drive || !data.line || !this.tightTouch) return
    const { x, y, width: w, h } = this.subtitleLayout(data.line)
    return y < this.missionBottom + 104 / this.scale ? { x, y, w, h } : undefined
  }

  private get besideButtons() {
    const { edge } = this.layout
    let right = this.width - edge
    for (const [code, { x, radius }] of this.controls.touchLayout()) {
      if (code !== 'KeyM' && code !== 'KeyB') right = Math.min(right, (x - radius - 10) / this.scale)
    }
    return { x: edge, w: right - edge, bottom: this.height - edge }
  }

  private notice(message: string, prompt: string | undefined, promptY: number, bottom: number, driving: boolean) {
    const { unit } = this.layout
    const pad = 12 * unit, row = 22 * unit
    const font = '600 ' + 18 * unit + 'px ' + sans
    const place = (lane: { x: number, w: number, bottom: number }, limit: number) => {
      const lines = this.lines(message.replace(/ {2,}/g, ' '), font, lane.w - 2 * pad)
      const w = Math.max(...lines.map(s => this.c.measureText(s).width)) + 2 * pad, h = lines.length * row + pad
      const x = clamp((this.width - w) / 2, lane.x, lane.x + lane.w - w)
      let y = Math.min(limit, lane.bottom, this.height - this.layout.edge) - h
      const speed = this.speedBounds
      if (speed && x + w > speed.x && y + h > speed.y && y < speed.y + speed.h) y = speed.y - bannerGap - h
      return { x, y, w, h, lines }
    }
    let box = place(this.bottomLane(), prompt ? this.promptLayout(prompt, promptY).top - bannerGap : bottom)
    const tucked = this.speedBounds && this.speedometerBox().tucked
    const underView = box.x + box.w > this.width - 58 / this.scale && box.y < 158 / this.scale
    if (driving && this.tightTouch && (tucked || underView || box.y < this.missionBottom)) {
      const beside = place(this.besideButtons, this.height)
      if (!this.crowded || beside.y >= this.crowded.y + this.crowded.h) box = beside
    }
    const { x, y, w, h, lines } = box
    this.noticeBounds = { x, y, w, h }
    this.box(x, y, w, h, black, 8)
    lines.forEach((s, i) => this.text(s, x + w / 2, y + pad / 2 + row * (i + .5), font, white, 'center'))
    return y
  }

  private subtitleLayout(line: Subtitle) {
    const { panel } = this.controls
    const full = this.subtitleBox(line, this.bottomLane(0, false))
    // Make room for an action button only when the full-width caption would reach it.
    if (!panel || full.y * this.scale >= panel.y + panel.step + 8) return full
    return this.subtitleBox(line, this.bottomLane())
  }

  private subtitleBox(line: Subtitle, lane: { x: number, w: number, bottom: number }) {
    const { short, compact, unit, edge } = this.layout
    const font = '600 ' + (compact ? 19 : 22) * unit + 'px ' + sans
    const pad = (compact ? 12 : 20) * unit
    const max = Math.min(820, lane.w - 2 * pad)
    const lines = this.lines(line.text, font, max)
    const width = Math.min(lane.w, Math.max(130, ...lines.map(s => this.c.measureText(s).width)) + 2 * pad)
    const x = clamp((this.width - width) / 2, lane.x, lane.x + lane.w - width)
    const row = (short ? 24 : 29) * unit
    const label = (short ? 24 : 32) * unit
    const h = label + row * lines.length + pad * .7
    const y = Math.min(lane.bottom, this.height - edge) - h
    return { x, y, width, h, pad, label, row, lines, font }
  }

  private subtitle(line: Subtitle, seconds?: number) {
    const { unit } = this.layout
    const { x, y, width, h, pad, label, row, lines, font } = this.subtitleLayout(line)
    this.captionBounds = { x, y, w: width, h }
    const color = line.speaker === 'Priya' ? yellow : line.speaker === 'Miles' ? white : mint
    this.box(x, y, width, h, black, 8)
    const baseline = y + label * .6
    let span = width - 2 * pad
    if (seconds !== undefined) {
      const clock = missionClock(seconds)
      const font = '500 ' + 20 * unit + 'px ' + mono
      this.c.font = font
      this.text(clock.time, x + width - pad, baseline, font, clock.color, 'right')
      span -= this.c.measureText(clock.time).width + pad
    }
    this.text(line.speaker.toUpperCase(), x + pad, baseline, '500 ' + Math.max(15 * unit, 10 / this.scale) + 'px ' + mono,
      color, 'left', span)
    lines.forEach((s, i) => this.text(s, x + pad, y + label + row * (i + .5), font))
    return y
  }

  private streetCaption(heading: string, text: string, accent: string, anchor: number) {
    const { controls, scale, c } = this
    const { edge, thumb } = this.layout
    const gap = 4 / scale
    let top = this.missionBottom, bottom = this.height
    for (const [key, { y, radius }] of controls.touchLayout()) {
      if (key === 'KeyM' || key === 'KeyB') top = Math.max(top, (y + radius) / scale)
      else bottom = Math.min(bottom, (y - radius) / scale)
    }
    const label = '500 16px ' + mono
    const font = '700 ' + (thumb ? 18 : 20) + 'px ' + condensed
    const row = thumb ? 20 : 22
    c.font = label
    const inset = c.measureText(heading).width + 24
    const fit = (left: number, right: number, y: number, limit: number) => {
      const stick = controls.stick
      const reach = stickTravel + thumbRadius
      if (stick && (stick.y + reach) / scale > y && (stick.y - reach) / scale < limit) {
        left = Math.max(left, (stick.x + reach) / scale + gap)
      }
      const span = Math.min(450, right - left - inset - 12)
      if (span < 80) return
      const lines = this.lines(text, font, span)
      const h = (thumb ? 4 : 10) + lines.length * row
      if (y + h > limit) return
      const w = inset + Math.max(...lines.map(s => c.measureText(s).width)) + 12
      const x = clamp(anchor - w / 2, left, right - w)
      this.box(x, y, w, h, black, 7)
      this.text(heading, x + 12, y + h / 2, label, accent)
      lines.forEach((s, i) => this.text(s, x + inset, y + h / 2 + (i - (lines.length - 1) / 2) * row, font))
      return { x, y, w, h }
    }
    // Between the two control rows, leave Fast travel and the route marker uncovered.
    const left = thumb ? edge : (controls.driving ? 174 : 114) / scale
    const right = this.width - (controls.driving ? 104 / scale : thumb ? edge : 60 / scale)
    const caption = fit(left, right, top + gap, bottom - gap)
    if (caption || thumb) return caption
    const lane = this.bottomLane()
    return fit(lane.x, lane.x + lane.w, this.missionBottom + 56 / scale, lane.bottom)
  }

  private streetBubble(camera: T.PerspectiveCamera, line: StreetLine) {
    const { at, kind, reaction } = line
    const head = kind === 'driver' ? 1.62 : kind === 'cyclist' ? 1.91 : kind === 'scooter' ? 2.21 : 1.97
    const screen = this.streetAnchor.set(at.x, at.y + head, at.z).project(camera)
    const visible = Math.abs(screen.x) < 0.94 && Math.abs(screen.y) < 0.9 &&
      screen.z > (camera.reversedDepth ? 0 : -1) && screen.z < 1
    if (!visible && !reaction) return
    const heading = reaction ? { pedestrian: 'PEDESTRIAN', driver: 'DRIVER', scooter: 'SCOOTER RIDER', cyclist: 'CYCLIST', drifter: 'LOCAL' }[kind] : 'OVERHEARD'
    const accent = reaction ? yellow : mint
    const anchorX = (0.5 + screen.x * 0.5) * this.width
    if (this.controls.touch && this.controls.compactTouchLayout) {
      return this.streetCaption(heading, line.text, accent, visible ? anchorX : this.width / 2)
    }
    const { c, scale } = this
    const buttons = this.controls.touch ? this.controls.touchLayout() : undefined
    const view = buttons?.get('KeyB')
    // On portrait phones VIEW and the phone launcher share the right column.
    const edge = view && view.y + view.radius > 107 * scale ? (view.x - view.radius - 8) / scale : this.width - 12
    const max = Math.min(352, edge - 12 - 34)
    const font = '650 24px ' + sans
    const lines = this.lines(line.text, font, max)
    const width = Math.max(134, ...lines.map(s => c.measureText(s).width)) + 34
    const height = 33 + lines.length * 28
    const marker = this.markerBounds
    let start = 12, end = edge
    if (visible && marker) {
      // Give a marker approaching either edge a side lane before it docks at mid-height.
      const lane = Math.min(width / 2 + marker.w, this.width - 2 * width)
      const inset = (speaker: number, cue: number) => Math.min(speaker, lane, width - cue)
      start = Math.max(start, inset(anchorX, marker.x + marker.w))
      end = Math.min(end, this.width - inset(this.width - anchorX, this.width - marker.x))
    }
    const left = clamp((visible ? anchorX : this.width / 2) - width / 2, start, end - width)
    const x = left + width / 2
    const headY = (0.5 - screen.y * 0.5) * this.height
    const preferred = visible ? headY - height - 12 : this.height * .19
    const gap = 8 / scale
    // Relax vertical clearance gradually as the speaker passes each edge.
    const outside = (start: number, end: number) => Math.max(0, left - end - gap, start - left - width - gap)
    let top = visible ? 107 : 0, bottom = this.height
    const panel = this.missionBounds
    if (panel) top = Math.max(top, panel.y + panel.h + gap - outside(panel.x, panel.x + panel.w))
    if (this.travelButton && !this.travelButton.hidden) {
      const button = this.travelButton.getBoundingClientRect()
      top = Math.max(top, button.bottom / scale + gap - outside(button.left / scale, button.right / scale))
    }
    if (buttons) {
      for (const [key, { x, y, radius }] of buttons) {
        if (key === 'KeyM' || key === 'KeyB') continue
        bottom = Math.min(bottom, (y - radius) / scale - gap + outside((x - radius) / scale, (x + radius) / scale))
      }
    }
    const h = height + 10
    if (marker) {
      const room = outside(marker.x, marker.x + marker.w)
      const above = marker.y - gap + room, below = marker.y + marker.h + gap - room
      if (above >= top + h && (preferred + h <= marker.y + marker.h / 2 || below + h > bottom)) {
        bottom = Math.min(bottom, above)
      } else if (below + h <= bottom) top = Math.max(top, below)
    }
    const y = clamp(preferred, top, bottom - h)
    const up = visible && y > headY
    const boxY = up ? y + Math.min(10, y - headY) : y
    if (visible) {
      c.fillStyle = black
      const tail = clamp(anchorX, left + 14, left + width - 14)
      const base = up ? boxY + 1 : boxY + height - 1
      c.beginPath()
      c.moveTo(tail - 8, base)
      c.lineTo(tail + 8, base)
      c.lineTo(clamp(anchorX, left, left + width), up ? y : y + h)
      c.fill()
    }
    this.box(left, boxY, width, height, black, 7)
    this.text(heading, x, boxY + 17, '700 15px ' + mono, accent, 'center')
    lines.forEach((text, i) => this.text(text, x, boxY + 42 + i * 28, font, white, 'center'))
    return { x: left, y, w: width, h }
  }

  private star(cx: number, cy: number, outer: number, inner: number, filled: boolean, fill: string, stroke: string) {
    const c = this.c
    c.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner
      const a = -Math.PI / 2 + i * Math.PI / 5
      const px = cx + Math.cos(a) * r
      const py = cy + Math.sin(a) * r
      if (i === 0) c.moveTo(px, py)
      else c.lineTo(px, py)
    }
    c.closePath()
    if (filled) {
      c.fillStyle = fill
      c.fill()
    } else {
      c.fillStyle = 'rgba(255,253,243,0.08)'
      c.fill()
      c.strokeStyle = stroke
      c.lineWidth = 1.4
      c.stroke()
    }
  }

  private viralityPlace(driving: boolean) {
    const { edge } = this.layout
    if (!this.controls.touch) return { right: this.width - 38, top: Math.max(94, 62 / this.scale) }
    // Portrait phones stack buttons down the right side and travel and radio under the card.
    if (innerWidth <= 492) return {
      right: this.width - edge, top: Math.max(214 / this.scale, this.missionBottom + 112 / this.scale),
    }
    return { right: driving && this.speedBounds ? this.speedBounds.x - 10 : this.width - edge, top: 62 / this.scale }
  }

  private virality(heat: HeatDisplay, time: number, driving: boolean) {
    const c = this.c
    const { unit } = this.layout
    const place = this.viralityPlace(driving)
    c.save()
    c.translate(place.right, place.top)
    c.scale(unit, unit)
    const card = this.viralityCard(heat, time, (this.width - 2 * this.layout.edge) / unit)
    c.restore()
    const w = card.w * unit, h = card.h * unit
    this.heatBounds = { x: place.right - w, y: place.top, w, h }
    return place.top + h
  }

  // Draws leftward from the origin and returns the size used.
  private viralityCard(heat: HeatDisplay, time: number, available: number) {
    const c = this.c
    const right = 0, top = 0
    const w = 236
    const h = 56
    const x = right - w
    const hot = heat.stars >= 4
    const accent = hot ? '#ff6951' : yellow
    const throb = heat.stars === 5 ? 0.5 + 0.5 * Math.sin(time * 7.5) : 0
    this.box(x, top, w, h, 'rgba(13,17,18,0.88)', 4)
    this.box(x + w - 3, top, 3, h, accent, 1.5)
    const spacing = 32
    const startX = x + (w - (heat.maxStars - 1) * spacing) / 2
    const starY = top + 20
    for (let i = 0; i < heat.maxStars; i++) {
      const filled = i < heat.stars
      const newest = i === heat.stars - 1
      const scale = filled ? 1 + (newest ? heat.pulse * 0.24 : 0) + throb * 0.08 : 1
      const fill = heat.stars === 5 && throb > 0.55 ? '#ff8b73' : accent
      this.star(startX + i * spacing, starY, 10.5 * scale, 4.7 * scale, filled, fill, 'rgba(255,253,243,0.28)')
    }
    this.text(heat.label.toUpperCase(), x + w / 2, top + 41, '700 12px ' + mono, hot ? '#ff9d8a' : yellow, 'center', w - 18)
    const fillW = Math.max(0, (w - 3) * clamp(heat.heat / 100, 0, 1))
    this.box(x, top + h - 3, fillW, 3, heat.cooling ? 'rgba(255,195,79,0.52)' : accent, 1)

    const { toast } = heat
    const { compact } = this.layout
    const rail = compact && innerWidth > 492
    const guide = heat.guide && (rail ? heatGuideShort : heat.guide)
    const headline = guide && (compact || this.controls.touch) ? undefined : toast?.headline
    if (!guide && !headline) return { w, h }
    const alpha = guide ? 1 : toast?.alpha ?? 0
    if (alpha <= 0.01) return { w, h }
    const toastW = rail ? 290 : Math.min(368, available)
    const toastX = right - toastW
    const toastY = top + h + 10
    const bodyFont = '600 15px ' + sans
    const maxLineW = toastW - 28
    const news = headline ? this.lines(headline, bodyFont, maxLineW) : []
    const tips = guide ? this.lines(guide, bodyFont, maxLineW) : []
    const kickerH = rail ? 8 : 27
    const newsH = news.length && kickerH + 7 + news.length * 21
    const toastH = newsH + tips.length * 21 + (tips.length && !newsH ? 16 : 8)
    c.save()
    c.globalAlpha = alpha
    this.box(toastX, toastY, toastW, toastH, 'rgba(13,17,18,0.92)', 4)
    this.box(toastX, toastY, 3, toastH, accent, 1.5)
    if (toast && headline && !rail) {
      this.box(toastX + 14, toastY + 12, 7, 7, '#ff6951', 4)
      const kicker = 'BREAKING  ·  ' + '★'.repeat(toast.stars) + '  ' + toast.label.toUpperCase()
      this.text(kicker, toastX + 27, toastY + 16, '700 11px ' + mono, hot ? '#ff9d8a' : yellow, 'left', toastW - 38)
    }
    news.forEach((line, i) => this.text(line, toastX + 14, toastY + kickerH + 11 + i * 21, bodyFont, white, 'left', maxLineW))
    tips.forEach((line, i) => {
      this.text(line, toastX + 14, toastY + (newsH || 8) + 11 + i * 21, bodyFont, yellow, 'left', maxLineW)
    })
    c.restore()
    return { w: Math.max(w, toastW), h: toastY + toastH }
  }

  get showsText() { return !!(this.captionBounds || this.noticeBounds || this.bannerBounds || this.resultBounds) }

  coversText({ left, right, top, bottom }: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>) {
    const k = this.scale
    return [this.captionBounds, this.noticeBounds, this.bannerBounds, this.resultBounds].some(b =>
      !!b && left < (b.x + b.w) * k && right > b.x * k && top < (b.y + b.h) * k && bottom > b.y * k)
  }

  clearNeighborhoodBanner() {
    const bounds = this.bannerBounds
    if (!bounds) return
    this.c.clearRect(bounds.x, bounds.y, bounds.w, bounds.h)
    this.bannerBounds = undefined
  }

  clearStunt() {
    const bounds = this.stuntBounds
    if (!bounds) return
    this.c.clearRect(bounds.x, bounds.y, bounds.w, bounds.h)
    this.stuntBounds = undefined
  }

  private stunt(jump: JumpTelemetry, completed: boolean) {
    const w = Math.min(this.width - 32, completed ? 610 : 284)
    const h = completed ? 78 : 44
    const x = (this.width - w) / 2
    const y = Math.max(84, Math.min(136, this.height * .2))
    this.stuntBounds = { x: x - 1, y: y - 1, w: w + 2, h: h + 2 }
    this.box(x, y, w, h, black, 3)
    this.box(x, y, w, 3, yellow, 1)
    if (completed) {
      this.text('STUNT JUMP COMPLETED · ' + Math.round(jump.meters) + 'm', this.width / 2, y + 30,
        'italic 800 36px ' + condensed, yellow, 'center', w - 20)
      this.text(jump.crest.subtitle, this.width / 2, y + 58, '700 14px ' + mono, white, 'center', w - 24)
    } else {
      this.text('AIRBORNE · ' + jump.seconds.toFixed(2) + 's · ' + Math.round(jump.meters) + 'm',
        this.width / 2, y + 24, '700 14px ' + mono, yellow, 'center', w - 20)
    }
  }

  private neighborhood(data: Display, upper: number, lower: number, promptY: number,
    bubble?: Bounds, buttons?: ReturnType<Controls['touchLayout']>) {
    const banner = data.neighborhoodBanner
    if (!banner?.alpha || data.completion || data.failure || data.objective?.choices || data.objective?.viewfinder) return
    const touch = this.controls.touch
    const right = this.width - (touch ? 22 : 38)
    const radar = this.radarRadius
    const maxWidth = touch ? 316 : 355
    const h = touch ? 66 : 80
    const maxSlide = 16
    const slide = maxSlide * (1 - banner.alpha)
    const tucked = this.speedBounds && this.speedometerBox().tucked
    // On upright phones the name goes above the speedometer, so the car's name stays readable.
    const gauge = this.layout.narrow && !tucked ? this.speedBounds : undefined
    const place = (edge: number): Bounds | undefined => {
      const w = Math.min(maxWidth, edge - (radar ? 258 : 18))
      if (w < 180) return
      const x = edge - w + slide
      let top = upper
      let bottom = Math.min(lower, this.height - (data.drive && !data.drive.cockpit && !touch ? 135 : 54))
      if (data.objective?.prompt) bottom = Math.min(bottom, promptY - 34)
      if (data.objective?.timing) bottom = Math.min(bottom, promptY - 86)
      if (buttons) {
        for (const [code, button] of buttons) {
          if ((button.x + button.radius) / this.scale + 10 <= x ||
            (button.x - button.radius) / this.scale - 10 >= x + w) continue
          if (code === 'KeyB' || code === 'KeyM') top = Math.max(top, (button.y + button.radius) / this.scale + 10)
          else bottom = Math.min(bottom, (button.y - button.radius) / this.scale - 10)
        }
        const stick = this.controls.stick
        if (stick && (stick.x + 60) / this.scale > x && (stick.x - 60) / this.scale < x + w) {
          bottom = Math.min(bottom, (stick.y - 60) / this.scale - 10)
        }
      }
      for (const b of [bubble, this.cueBounds, gauge]) {
        if (b && x + w > b.x - 10 && x < b.x + b.w + 10 &&
          bottom > b.y - 10 && bottom - h < b.y + b.h + 10) bottom = b.y - 10
      }
      if (data.objective && x < 458) top = Math.max(top, 205)
      if (data.objective?.cue && x < this.width / 2 + 203) top = Math.max(top, this.width < 1200 ? 214 : 107)
      if (bottom - h >= top) return { x, y: bottom - h, w, h }
    }
    const exit = buttons?.get('KeyF')
    const beside = exit && tucked
      ? (exit.x - exit.radius) / this.scale - 10 - maxSlide : right
    let bounds = buttons && this.layout.compact && this.width > this.height ? undefined : place(beside)
    if (!bounds && buttons && this.width > this.height) {
      let edge = right
      for (const { x, radius } of buttons.values()) {
        if ((x + radius) / this.scale + 10 > right - maxWidth) {
          edge = Math.min(edge, (x - radius) / this.scale - 10 - maxSlide)
        }
      }
      if (edge < right) bounds = place(edge)
    }
    if (!bounds) return
    const { x, y, w } = bounds
    const c = this.c
    this.bannerBounds = { x: x - 1, y: y - 1, w: w + 2, h: h + 2 }
    c.save()
    c.globalAlpha = banner.alpha
    this.box(x, y, w, h, 'rgba(13,17,18,0.86)', 4)
    this.box(x + w - 4, y, 4, h, yellow, 2)
    c.shadowColor = '#050510'
    c.shadowBlur = 7
    c.shadowOffsetY = 2
    this.text(banner.name, x + w - 18, y + (touch ? 22 : 27), `italic 800 ${touch ? 31 : 39}px ` + condensed,
      white, 'right', w - 34)
    c.shadowBlur = 0
    c.shadowOffsetY = 0
    this.text(banner.tagline, x + w - 18, y + h - 19, (touch ? '600 15px ' : '600 16px ') + sans,
      yellow, 'right', w - 34)
    c.restore()
  }

  private speedometerBox() {
    const { compact, narrow, edge, unit } = this.layout
    const { touch } = this.controls
    const u = compact ? Math.max(unit * .85, .59 / this.scale) : unit
    // On short upright phones the small gauge fits between the phone button and EXIT.
    const phoneBottom = 206 / this.scale
    const tucked = touch && narrow && !this.layout.short && innerWidth <= 492 && innerHeight >= 430
      && this.height - 100 * u - 210 / this.scale < phoneBottom
    const short = this.layout.short || tucked
    const w = (short ? 154 : 182) * u
    const h = (short ? 49 : 100) * u
    const x = this.width - edge - w - (narrow && !short && innerHeight < 430 ? 62 / this.scale : 0)
    const y = !touch ? this.height - h - edge : tucked ? phoneBottom :
      narrow && !short ? this.height - h - (innerHeight < 430 ? 114 : 210) / this.scale :
        (this.layout.thumb ? this.layout.thumb + 12 : 60) / this.scale
    return { x, y, w, h, u, short, tucked }
  }

  private speedometer(drive: NonNullable<Display['drive']>, line?: Subtitle) {
    const speed = Math.round(Math.abs(drive.speed) * 2.23694)
    const gear = drive.speed < -0.24 ? 'R' : speed === 0 ? 'N' : 'D' + drive.gear
    const { x, y, w, h, u, short } = this.speedometerBox()
    if (line) {
      // Phones have no room for both, so the gauge gives way until the caption ends.
      const caption = this.subtitleLayout(line)
      if (caption.x + caption.width > x && caption.y + caption.h > y && caption.y < y + h) return
    }
    const card = this.resultBounds
    if (card && card.x + card.w > x && card.y + card.h > y && card.y < y + h) return
    const mid = y + (short ? 25 : 37) * u
    this.speedBounds = { x, y, w, h }
    this.box(x, y, w, h, black, 10)
    this.box(x + 10 * u, mid - 14 * u, 30 * u, 28 * u, yellow, 5)
    this.text(gear, x + 25 * u, mid, '700 ' + 17 * u + 'px ' + sans, ink, 'center')
    this.text(String(speed), x + w - 52 * u, mid, 'italic 800 ' + (short ? 41 : 65) * u + 'px ' + condensed,
      white, 'right', w - 97 * u)
    this.text('MPH', x + w - 11 * u, mid + 6 * u, '500 ' + 17 * u + 'px ' + mono, muted, 'right')
    if (!short) {
      this.box(x + 10 * u, y + 70 * u, w - 20 * u, 2 * u, '#425462')
      this.box(x + 10 * u, y + 70 * u, (w - 20 * u) * Math.min(1, speed / 100), 2 * u, yellow)
      this.text(drive.name.toUpperCase(), x + w / 2, y + 85 * u, '500 ' + 15 * u + 'px ' + mono, muted, 'center', w - 18)
    }
  }

  private actionButton(message: string, x: number, y: number, w: number, h: number, hold = false) {
    const { controls, scale } = this
    controls.panel = { x: x * scale, y: y * scale, width: w * scale, step: h * scale, count: 0, embeddedActions: true, hold }
    this.box(x, y, w, h, yellow, 8)
    if (controls.touch) {
      this.text(message, x + w / 2, y + h / 2, '700 ' + 19 * this.layout.unit + 'px ' + sans, ink, 'center', w - 18)
    } else {
      this.box(x + 9, y + h / 2 - 15, 34, 30, ink, 4)
      this.text(controls.actionLabel, x + 26, y + h / 2, '700 17px ' + sans, white, 'center')
      this.text(message, x + 53, y + h / 2, '700 18px ' + sans, ink, 'left', w - 63)
    }
  }

  // Keep a number with its unit, and drop a separator left at either end of a row.
  private resultLines(value: string, font: string, width: number) {
    const text = value.replace(/\bBest (?=\d)|(?<=\d) (?=s\b|side jobs\b)|\bside (?=jobs\b)/g, part => part.trim() + '\u00a0')
    return this.lines(text, font, width).map(line => line.replace(/^[·/]\s+|\s+[·/]$/g, '')).filter(line => !/^[·/]$/.test(line))
  }

  private result(data: Display, retryWithAct: boolean, reserve = 0): void {
    const { edge, unit, compact, short } = this.layout
    const fail = !!data.failure
    const accent = fail ? coral : yellow
    const retry = fail && data.objective?.prompt
    const act = !fail && data.actComplete
    const card = !fail && data.scorecard
    const dense = card && short
    const font = '600 ' + (compact ? 19 : 22) * unit + 'px ' + sans
    // In a car, dock where the mission card sits, clear of the speedometer and the driving buttons.
    const { touch, compactTouchLayout, lowScreen } = this.controls
    const docked = !!data.drive && !card && touch && (innerWidth <= 492 || lowScreen)
    // Wide phones line up four buttons along the top right.
    const topRow = docked && (innerWidth > 492 || compactTouchLayout)
    const { thumb } = this.layout
    const margin = topRow ? (thumb ? 4 * thumb + 43 : 212) / this.scale : dense ? ((thumb || 54) + 12) / this.scale :
      touch && short ? (thumb ? 2 * (thumb + 10) : 112) / this.scale : edge
    const column = this.controls.touch && this.layout.narrow && !short ? 66 / this.scale : 0
    const space = Math.max(margin, reserve)
    let w = Math.min(610 * unit, this.width - edge - space)
    let left = clamp((this.width - w) / 2, edge, this.width - space - w)
    const message = retryWithAct && data.objective?.cue?.footer ? data.objective.goal : data.failure || data.completion!
    const meta = '500 ' + Math.max(17 * unit, 10 / this.scale) + 'px ' + mono
    const rows = [{ text: message, font, color: white }]
    if (card) {
      rows.push({ text: card.heading.toUpperCase(), font: 'italic 800 ' + (short ? 21 : 27) * unit + 'px ' + condensed, color: mint },
        { text: card.detail, font: meta, color: white })
    }
    if (act) rows.push({ text: act.toUpperCase(), font: meta, color: mint })
    let lines = rows.flatMap(({ text, font, color }) =>
      this.resultLines(dense ? text.replace(/ +/g, ' ') : text, font, w - (dense ? 20 : 36) * unit)
        .map(text => ({ text, font, color })))
    let header = (dense ? 36 : this.layout.thumb ? 42 : short ? 56 : 90) * unit
    let pad = (dense ? 7 : 14) * unit
    // The lower half of the screen holds the driving buttons.
    const floor = Math.min(...[...this.controls.touchLayout().values()].filter(({ y }) => y > innerHeight / 2)
      .map(({ y, radius }) => y - radius - 4)) / this.scale
    const tight = 21 * unit
    let tucked: number | undefined
    if (topRow && edge + header + lines.length * tight + pad > floor) {
      // Too many rows for the space beside the top buttons, so drop the heading and use the space below them on the smallest phones.
      header = 10 * unit
      pad = 4 * unit
      tucked = thumb ? (thumb + 9) / this.scale : edge
      const large = (compact ? 19 : 22) * unit, small = 9.5 / this.scale
      // A ride's heading holds its pay, so keep it in the rows.
      const whole = data.headline ? data.headline + '  ·  ' + message : message
      const shorter = whole.replace('Course result ', '')
      const texts = [whole, shorter, shorter.replace(/ \([^)]*\)/, '')]
      const fits = (w: number, size: number, step: number) => texts
        .map(text => ({ w, step, lines: this.resultLines(text, '600 ' + size + 'px ' + sans, w - 16 * unit) }))
      const options = fits(thumb ? this.width - 2 * edge : w, large, tight)
      // The car can still be driven, so use shorter or smaller text before covering the speedometer.
      if (thumb && !data.drive!.cockpit) {
        const beside = this.speedometerBox().x - 4 / this.scale - edge
        options.unshift(...fits(beside, large, tight), ...fits(beside, small, small))
      }
      const fit = options.find(({ lines, step }) => tucked! + header + lines.length * step + pad <= floor) ?? options.at(-1)!
      w = fit.w
      left = edge
      const size = clamp((floor - tucked - header - pad) / fit.lines.length, small, fit.step === small ? small : large)
      lines = fit.lines.map(text => ({ text, font: '600 ' + size + 'px ' + sans, color: fail ? coral : white }))
    }
    const x = left + w / 2
    const gap = (dense ? 6 : 10) * unit
    const actions = (this.layout.thumb || 44) / this.scale + gap
    const available = this.height - 2 * edge - header - pad - actions
    const better = card ? card.better : []
    const best = better.at(-1)
    const inner = w - 48 * unit
    this.c.font = meta
    const split = better.some(({ label, gain }) => this.c.measureText(label + '    ' + gain).width > inner)
    const extra = best ? better.length * (split ? 2 : 1) + 1 + Number(!!card && !!card.outlook) : 0
    const divider = 12 * unit
    // Without room for the whole comparison, keep only its best row.
    const full = !dense && !!best && (available - divider) / (lines.length + extra) >= 25 * unit
    if (best && !full) {
      lines.push(...this.resultLines(best.label + ': ' + best.gain.replace(/ +/g, ' '), meta, w - (dense ? 20 : 36) * unit)
        .map(text => ({ text, font: meta, color: yellow })))
    }
    if (!best && card && card.outlook) {
      lines.push(...this.resultLines(card.outlook.replace(/ +/g, ' '), meta, w - (dense ? 20 : 36) * unit)
        .map(text => ({ text, font: meta, color: mint })))
    }
    const roomy = (dense ? 24 : this.layout.thumb ? 21 : short ? 24 : 31) * unit
    const row = card ? Math.min(roomy, full ? (available - divider) / (lines.length + extra) : available / lines.length) :
      topRow ? Math.min(roomy, (floor - (tucked ?? edge) - header - pad) / lines.length) : roomy
    const height = header + lines.length * row + (full ? extra * row + divider : 0) + pad
    const centered = Math.max(edge + (compact ? 66 / this.scale : 0), (this.height - height) * .36)
    const top = tucked ?? (short || docked ? edge : card ? Math.max(edge, Math.min(centered, this.height - edge - actions - height)) : centered)
    // Move the card left only if it would run under the sound or touch buttons.
    const sound = this.soundButton.getBoundingClientRect()
    const clear = 8 / this.scale
    const high = short || docked || Math.min(centered, this.height - edge - actions - height) < sound.bottom / this.scale + clear
    const covered = high && left + w > sound.left / this.scale - clear
    // The retry button replaces every touch button except MAP.
    const beside = !!column && [...this.controls.touchLayout()].some(([key, { y, radius }]) =>
      (key === 'KeyM' || !retry || retryWithAct) &&
      (y + radius) / this.scale + clear > top && (y - radius) / this.scale - clear < top + height)
    if (!reserve && tucked === undefined && (covered || beside)) {
      return this.result(data, retryWithAct, Math.max(column, covered ? this.width - sound.left / this.scale + clear : 0))
    }
    this.resultBounds = { x: left, y: top, w, h: height }
    if (docked) this.missionBounds = this.resultBounds
    this.box(left, top, w, height, ink, 12)
    this.box(left + 15, top, w - 30, 4, accent, 2)
    if (tucked === undefined) this.text(data.headline ?? (fail ? 'MISSION FAILED' : 'MISSION COMPLETE'), x, top + header * .56,
      'italic 800 ' + (dense ? 28 : short ? 39 : 58) * unit + 'px ' + condensed, accent, 'center', w - 26 * unit)
    let y = top + header + row / 2
    for (const line of lines) {
      this.text(line.text, x, y, line.font, line.color, 'center')
      y += row
    }
    if (full && card) {
      this.box(x - inner / 2, y - row / 2 + 4 * unit, inner, 1, '#425462')
      y += divider
      this.text('A BETTER RUN WOULD HAVE PAID', x, y, meta, muted, 'center', inner)
      y += row
      for (const { label, gain } of better) {
        this.text(label, split ? x : x - inner / 2, y, meta, white, split ? 'center' : 'left')
        if (split) y += row
        this.text(gain, split ? x : x + inner / 2, y, meta, yellow, split ? 'center' : 'right')
        y += row
      }
      if (card.outlook) this.text(card.outlook, x, y, meta, mint, 'center', inner)
    }
    const next = top + height + gap
    if (retry && !retryWithAct) {
      const w = 205 * unit
      this.actionButton(retry, x - w / 2, next, w, Math.max((this.layout.thumb || 44) / this.scale, 50 * unit))
    }
    this.canvas.parentElement!.style.setProperty('--mission-actions-top', next * this.scale + 'px')
    this.canvas.parentElement!.style.setProperty('--mission-actions-x', x * this.scale + 'px')
  }

  private touchButton({ x, y, radius, text }: { x: number, y: number, radius: number, text: string }, pressed = false) {
    const primary = text === 'ACT' || text === 'HORN'
    const utility = text === 'MENU' || text === 'VIEW'
    const r = utility ? 11 : radius
    this.box(x - radius, y - radius, radius * 2, radius * 2, pressed ? mint : primary ? yellow : '#e6f3ff70', r)
    if (!pressed) this.box(x - radius + 1.5, y - radius + 1.5, radius * 2 - 3, radius * 2 - 3, primary ? '#142127ea' : '#0a151dc9', r - 1.5)
    const tape = text === 'TAPE'
    this.text(text, x, tape ? y - 6 : y, '700 ' + (utility ? 11 : primary ? 14 : 12) + 'px ' + sans,
      pressed ? black : primary ? yellow : white, 'center', radius * 2 - 8)
    if (tape) this.text('SKIP ×1', x, y + 8, '700 10px ' + sans, yellow, 'center')
  }

  private tipLayout(message: string) {
    const size = Math.max(16, 11 / this.scale)
    const font = '600 ' + size + 'px ' + sans
    const right = (this.soundButton.offsetLeft - 10) / this.scale
    const left = this.missionBounds ? this.missionBounds.x + this.missionBounds.w + 14 : 260
    const lines = this.lines(message, font, right - left - 36)
    const w = Math.max(...lines.map(line => this.c.measureText(line).width)) + 36
    const step = size * 1.25
    return { x: right - w, y: tipTop, w, h: tipHeight + (lines.length - 1) * step, lane: right - left, lines, font, step }
  }

  private tip({ x, y, w, h, lines, font, step }: ReturnType<Hud['tipLayout']>) {
    this.box(x, y, w, h, black, 6)
    lines.forEach((text, i) => this.text(text, x + w / 2, y + tipHeight / 2 + i * step, font, white, 'center'))
  }

  // The reconnect message matters more than other tips, so it can't share its spot.
  private tipFits({ x, y, w, h, lane }: ReturnType<Hud['tipLayout']>) {
    const { scale } = this
    return lane >= 330 && this.reconnectNotice.clears({ x: x * scale, y: y * scale, w: w * scale, h: h * scale })
  }

  draw(data: Display) {
    const c = this.c
    const button = this.soundButton
    if (button.hidden) button.hidden = false
    const layout = this.controls.touch ? 'touch' : 'desktop'
    if (button.dataset.layout !== layout) button.dataset.layout = layout
    if (data.objective?.meeting) {
      if (!button.dataset.meeting) button.dataset.meeting = 'true'
    } else if (button.dataset.meeting) delete button.dataset.meeting
    if (button.dataset.state !== data.sound) {
      const labels = { ready: 'Enable sound', on: 'Mute', muted: 'Unmute', unavailable: 'Audio unavailable' }
      const label = labels[data.sound]
      button.dataset.state = data.sound
      button.disabled = data.sound === 'unavailable'
      button.setAttribute('aria-label', label)
      button.title = label + ' (U)'
    }
    c.clearRect(0, 0, this.width, this.height)
    const showNotice = data.reconnecting || data.tip === unsavedFinish
    if (showNotice) this.reconnectNotice.watch(c, Math.min(devicePixelRatio, 2))
    this.bannerTop = this.bannerBounds?.y
    this.bannerBounds = undefined
    this.stuntBounds = undefined
    this.missionBounds = this.markerBounds = this.cueBounds = undefined
    this.speedBounds = this.resultBounds = this.captionBounds = this.noticeBounds = undefined
    this.crowded = undefined
    this.controls.panel = undefined
    const result = !!(data.failure || data.completion)
    const { edge, short, unit } = this.layout
    const touch = this.controls.touch
    // Keep the opening flyover clear of everything but the skip hint.
    if (data.flyover) {
      // An invisible texel keeps the radar map decoded and uploaded, so the radar's first frame doesn't stall.
      if (this.map.naturalWidth) {
        c.globalAlpha = 1 / 255
        c.drawImage(this.map, 0, 0, 1, 1, 0, 0, 1, 1)
        c.globalAlpha = 1
      }
      if (data.tip) this.tip(this.tipLayout(data.tip))
      return
    }
    const task = data.objective
    this.controls.compactFlight = !!task?.flight && this.controls.compactTouchLayout
    if (this.controls.compactFlight !== (button.dataset.flight === 'true')) button.dataset.flight = String(this.controls.compactFlight)
    this.controls.dragArea = undefined
    // The cart checkpoint tells players to tap ACT. Keep the launch button in place.
    const retryWithAct = !!(touch && data.failure && task?.monitor && task.actionOnly)
    this.controls.result = result && (this.controls.onFootMission || !!data.scorecard) && !retryWithAct
    this.controls.footerCue = task?.cue?.footer || retryWithAct ? (task?.monitor || task?.fixedView ? 'standard' : 'pager') : undefined
    const compactPanel = (innerHeight < 480 || innerWidth < 375 || innerWidth < 780 && innerHeight < 630) &&
      !!task?.choices
    const sheet = compactPanel && task ? decisionSheet(task) : undefined
    const stacked = !!(result && data.scorecard && short) || touch && (compactPanel && innerHeight < 480 && !!sheet)
    if (stacked !== (button.dataset.stacked === 'true')) button.dataset.stacked = String(stacked)
    const inline = !result && (short || innerHeight < 400 && this.layout.narrow) &&
      data.line && !task?.cue?.caption && !task?.choices && task?.prompt
    if (inline) {
      const width = 112 / this.scale, h = (this.layout.thumb || 44) / this.scale
      this.actionButton(inline, this.width - width - edge, this.height - h - edge, width, h, true)
    }
    let captioned = false
    if (result) this.result(data, retryWithAct)
    else if (data.telescope) this.telescope(data.telescope)
    else if (data.obscura) {
      this.viewerGuide(this.viewerControls('lean'))
    } else if (data.objective?.meeting) {
      captioned = drawMeeting(c, this.controls, this.scale, data.objective.meeting, data.objective.goal,
        data.objective.seconds, data.line)
    } else if (data.objective?.receipt) {
      if (receiptLayout(innerWidth, innerHeight, this.controls.touch).showMission) {
        this.mission(data, { ...data.objective, feedback: undefined })
      }
    } else if (!data.objective?.dialogue && !data.objective?.flight && !sheet) {
      const lens = data.objective?.viewfinder
      if (typeof lens === 'string') this.viewfinder(lens, data.objective?.monitor)
      if (data.objective) this.mission(data, data.objective)
      if (lens === true) this.viewfinder(lens, data.objective?.monitor)
      if (data.objective?.phones) this.phoneTags(data.objective.phones, data.camera)
      if (!task?.viewfinder && !task?.monitor && !task?.fixedView && !task?.timing &&
        this.controls.footerCue !== 'pager' && !this.portraitPager(task)) this.radar(data)
    }
    this.canvas.parentElement!.style.setProperty('--mission-bottom', this.missionBottom * this.scale + 'px')
    if (!result && data.missionLabel && !data.transit && !data.telescope && !data.obscura &&
        !sheet && !(this.layout.compact && data.objective?.choices) &&
        (!data.objective || data.objective.dialogue)) {
      this.box(edge, edge, 182 * unit, 40 * unit, black, 7)
      this.routeLabel(data.missionLabel.toUpperCase(), edge + 15 * unit, edge + 20 * unit, unit)
    }
    let line = !captioned && !task?.cue?.caption && !task?.boom && !(result && short) ? data.line : undefined
    const card = data.drive && this.resultBounds as Bounds | undefined
    if (line && card) {
      const { x, y, width, h } = this.subtitleLayout(line)
      if (x < card.x + card.w && x + width > card.x && y < card.y + card.h && y + h > card.y) line = undefined
    }
    if (data.drive && !data.drive.cockpit) this.speedometer(data.drive, line)
    this.heatBounds = undefined
    let bannerTop = 0
    // On touch screens the stars wait for the result to close.
    if (!(result && touch) && data.heat && !data.telescope && !data.obscura && !data.objective?.dialogue) {
      bannerTop = this.virality(data.heat, data.time, !!data.drive) + 10
    }
    this.canvas.parentElement!.style.setProperty('--stars-bottom', data.drive ? bannerTop * this.scale + 'px' : '0px')
    if (data.founderMode) {
      const right = this.width - (this.controls.touch ? 22 : 38)
      const top = Math.max(this.controls.touch ? 108 : 94, bannerTop)
      const gold = '#dfdf9a'
      this.box(right - 188, top, 188, 30, 'rgba(24,41,30,0.88)', 15)
      this.box(right - 174, top + 12, 6, 6, '#b6df87', 3)
      this.text('FOUNDER MODE · ' + Math.ceil(data.founderMode.seconds) + 's',
        right - 158, top + 15, '700 12px ' + mono, gold)
      bannerTop = top + 40
      if (data.founderMode.toast) {
        const w = Math.min(415, right - 20)
        this.box(right - w, bannerTop, w, 34, black, 6)
        this.text(founderModeToast, right - w / 2, bannerTop + 17, '600 14px ' + sans, gold, 'center', w - 20)
        bannerTop += 44
      }
    }
    let bannerBottom = this.height
    const bubble = !data.line && data.streetLine ? this.streetBubble(data.camera, data.streetLine) : undefined
    if (line) {
      // When a route cue and dialogue displace the card, the deadline is already running.
      const deadline = !this.missionBounds && task?.cue && !result ? task.seconds : undefined
      bannerBottom = this.subtitle(line, deadline) - bannerGap
    }
    const promptY = this.promptY(bannerBottom)
    if (result || inline) {
      if (inline && task?.cue && !task.timing) this.challenge({ ...task, prompt: undefined }, promptY, bannerBottom)
    } else if (data.objective?.receipt) {
      drawReceipt(c, this.controls, data.camera, this.scale, data.objective)
      if (showNotice) this.reconnectNotice.avoid(receiptBounds(innerWidth, innerHeight, touch))
    } else if (sheet) {
      this.decision(sheet, data.objective!.choices!.selected)
    } else if (data.objective?.flight) {
      this.sprintFlight(data.objective.flight, data.camera, data.missionLabel ?? data.objective.title)
    } else if (data.objective?.choices?.devin) {
      this.devin(data.objective.choices, data.objective.prompt!)
    } else if (data.objective?.boom) {
      this.podcast(data.objective.boom)
    } else if (data.objective?.choices?.sheet) {
      this.sheet(data.objective.choices, data.objective.prompt!)
    } else if (data.objective?.choices?.meetup) {
      this.meetup(data.objective.choices, data.objective.prompt!)
    } else if (data.objective && !data.objective.meeting) {
      this.challenge(data.objective, promptY, bannerBottom)
    }
    if (data.ready && !data.objective?.prompt) this.prompt(touch ? 'GO' : this.controls.gamepad ? 'LS' : 'W',
      touch ? 'Drag left to run and right to look'
        : 'Run after the car. ' + (this.controls.gamepad ? 'Use right stick to turn' : 'Hold I / O or drag mouse to turn'), promptY)
    const wide = !touch && this.width > 900
    let tip = data.tip && !result && wide ? this.tipLayout(data.tip) : undefined
    if (tip && showNotice && !this.tipFits(tip)) tip = undefined
    if (tip) this.tip(tip)
    const notice = !result && data.alert && !data.reconnecting && !wide ? data.tip : undefined
    const bannersTop = notice ? this.notice(notice, data.objective?.prompt, promptY, bannerBottom, !!data.drive) : bannerBottom + bannerGap
    this.canvas.parentElement!.style.setProperty('--crowded-controls', this.crowded ? 'hidden' : '')
    this.canvas.parentElement!.style.setProperty('--hud-tip-bottom', (tipTop + (tip?.h ?? tipHeight)) * this.scale + 'px')
    const touchButtons = touch ? this.controls.touchLayout() : undefined
    if (touchButtons) {
      c.save()
      c.scale(1 / this.scale, 1 / this.scale)
      const flightAct = this.controls.compactFlight ? touchButtons.get('KeyE') : undefined
      for (const button of touchButtons.values()) this.touchButton(button, button === flightAct && this.controls.down('KeyE'))
      const stick = !this.controls.result && this.controls.stick
      if (stick) {
        // Dock the flight indicator opposite ACT without moving the drag origin.
        const dock = flightAct ?? this.controls.pagerDock
        const zoom = dock ? dock.radius / (stickTravel + thumbRadius) : 1
        const x = flightAct ? flightAct.radius + 4 : stick.x, y = dock?.y ?? stick.y
        const ring = 48 * zoom, travel = stickTravel * zoom, thumb = thumbRadius * zoom
        this.box(x - ring, y - ring, 2 * ring, 2 * ring, '#0005', ring)
        this.box(x + travel * stick.dx - thumb, y + travel * stick.dy - thumb, 2 * thumb, 2 * thumb, '#fffc', thumb)
      }
      if (!stick && !result && data.objective?.cue?.stickHint) {
        const x = 60, y = innerHeight - 70
        this.box(x - 46, y - 46, 92, 92, '#0007', 46)
        this.box(x - thumbRadius, y - thumbRadius, 2 * thumbRadius, 2 * thumbRadius, mint, thumbRadius)
        this.arrow(x, y - 32, 0, 9, mint)
        this.text('MOVE', x, y + 31, '700 12px ' + sans, white, 'center')
      }
      c.restore()
    }
    if (!result && !notice && data.neighborhoodBanner) this.neighborhood(data, bannerTop, bannerBottom, promptY, bubble, touchButtons)
    // Raise the phone button above whatever is at the bottom of a narrow screen.
    let lift = 0
    if (this.layout.narrow && (data.drive || !touch)) {
      const name = touch ? undefined : this.bannerBounds as Bounds | undefined
      const top = Math.min(line || notice ? bannersTop : this.height, name?.y ?? this.height)
      if (top < this.height) lift = this.height - top + bannerGap
    }
    this.canvas.parentElement!.style.setProperty('--banner-lift', lift * this.scale + 'px')
    if (data.stunt) this.stunt(data.stunt, !!data.stuntCompleted)
    if (showNotice) {
      this.reconnectNotice.stop(c)
      if (!tip) this.reconnectNotice.draw(c, this.scale, data.tip)
    }
  }
}
