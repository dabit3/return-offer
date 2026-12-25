import * as T from 'three'
import { clamp, mix, smoothstep } from './math'
import { brakeX, burst, gap, lastGoodX, rollbackX, type Rollback } from './rollback'
import { label, paintedSurface, Scenery } from './scenery'

const steel = '#adb7bb'
const rubber = '#18212a'
const yellow = '#ffc231'
const mint = '#79f5bf'
const red = '#ff755a'

interface Meter { label: string, value: string, fill: number, mark?: number }

export function incidentSign(r: Rollback, briefing = false): { message: string, detail: string, color: string, meter?: Meter } {
  if (r.recovered) return { message: 'RECOVERED', detail: 'SITE’S BACK   /   50 APOLOGIES TO SEND', color: mint }
  if (briefing) return { message: 'OUTAGE', detail: '50 TICKETS   /   1 BUG', color: red }
  if (r.stopped) return r.gripping ? { message: 'MOVE LEFT', detail: 'KEEP HOLDING', color: mint }
    : r.atSwitch ? { message: 'HOLD + MOVE LEFT', detail: 'NO MORE BURSTS', color: mint }
    : { message: 'FEED OFF', detail: 'SAFE TO ROLL BACK   →', color: mint }
  if (r.brake) return {
    message: 'BRAKING', detail: 'KEEP HOLDING', color: yellow,
    meter: { label: 'STOPPED', value: Math.floor(r.brake * 100) + '%', fill: r.brake },
  }
  const left = r.printing ? burst + r.untilBurst : r.untilBurst
  const meter = {
    label: r.printing ? 'ENDS IN' : 'BURST IN', value: (Math.ceil(left * 10 - 1e-6) / 10).toFixed(1),
    fill: left / (r.printing ? burst : gap), mark: r.printing ? undefined : r.timeNeeded / gap,
  }
  if (r.jammed) return { message: 'JAMMED', detail: 'LET GO', color: red, meter }
  if (r.printing) return { message: 'PRINTING', detail: 'HANDS OFF', color: red, meter }
  if (r.gripping) return r.clearRun
    ? { message: 'MOVE LEFT', detail: 'KEEP HOLDING', color: mint, meter }
    : { message: 'LET GO', detail: 'TOO LATE TO FINISH', color: red, meter }
  if (r.atSwitch) return r.clearRun
    ? { message: 'GRAB NOW', detail: 'HOLD + MOVE LEFT', color: mint, meter }
    : { message: 'WAIT', detail: 'TOO LATE TO FINISH', color: yellow, meter }
  return { message: 'OUTAGE', detail: '← SAFER    FASTER →', color: red, meter }
}

function placard(text: string, width: number, height: number, color: string) {
  return label(width, height, 512, (c, w, h) => {
    c.fillStyle = color
    c.fillRect(0, 0, w, h)
    c.textAlign = 'center'
    c.fillStyle = '#0c151b'
    c.font = '800 ' + h * 0.84 + 'px "Barlow Condensed"'
    c.fillText(text, w / 2, h * 0.79, w - 36)
  })
}

function cabinet(root: T.Group) {
  const casework = new Scenery()
  for (const x of [-2.62, -1.18, 1.18, 2.62]) {
    casework.box([x, 0.27, 0], [0.13, 0.26, 0.54], steel)
    for (const z of [-0.24, 0.24]) {
      casework.tube([x - 0.05, 0.124, z], [x + 0.05, 0.124, z], 0.124, rubber)
    }
  }
  casework.box([0, 0.93, 0], [5.82, 1.24, 0.62], '#263748')
  for (const y of [0.34, 1.54]) casework.box([0, y, 0], [5.9, 0.07, 0.7], steel)
  for (const x of [-2.87, -1.47, 1.47, 2.87]) {
    casework.box([x, 0.94, 0.31], [0.075, 1.16, 0.054], steel)
    for (const y of [0.44, 1.43]) casework.box([x, y, 0.35], [0.13, 0.095, 0.03], rubber)
  }
  for (let i = 0; i < 33; i++) casework.box([-1.28 + i * 0.08, 0.56, 0.32], [0.043, 0.16, 0.03], rubber)
  casework.box([0, 2.1, 0], [2.96, 1.16, 0.35], rubber)
  casework.box([brakeX, 1.71, 0.04], [1.45, 0.39, 0.56], rubber)
  casework.box([brakeX, 0.95, 0.32], [1.24, 1.02, 0.06], '#b4451d')
  casework.box([brakeX, 1.09, 0.36], [0.15, 0.72, 0.03], rubber)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      casework.box([brakeX + side * 0.5, 0.58 + 0.149 * i, 0.36], [0.17, 0.076, 0.012], yellow, 0, 0, 0.52)
    }
    casework.box([brakeX + side * 0.105, 1.09, 0.36], [0.03, 0.72, 0.03], steel)
  }
  casework.box([rollbackX, 1.89, 0.05], [1.46, 0.68, 0.84], '#e3e0d2')
  casework.box([rollbackX, 1.72, 0.48], [1.22, 0.14, 0.06], rubber)
  casework.tube([rollbackX - 0.56, 1.7, 0.51], [rollbackX + 0.56, 1.7, 0.51], 0.039, '#64737c')
  casework.box([rollbackX, 0.49, 0.5], [1.3, 0.06, 0.42], steel)
  for (const y of [1.06, 1.24]) casework.beam([lastGoodX, y, 0.39], [rollbackX, y, 0.39], 0.052, steel)
  casework.box([lastGoodX, 1.15, 0.38], [0.15, 0.41, 0.09], mint)
  for (let x = lastGoodX; x < 1.37; x += 0.31) {
    for (const side of [-1, 1]) casework.box([x, 0.85 + side * 0.048, 0.33], [0.15, 0.05, 0.025], mint, 0, 0, side * 0.72)
  }
  const stop = placard('STOP FEED', 1.36, 0.32, yellow)
  stop.position.set(brakeX, 1.71, 0.33)
  const rollback = placard('ROLLBACK', 1.34, 0.315, '#ff7351')
  rollback.position.set(rollbackX, 2, 0.48)
  const build = placard('LAST GOOD', 1.03, 0.2, mint)
  build.position.set(lastGoodX, 1.41, 0.365)
  root.add(casework.build(), stop, rollback, build)
}

function handle() {
  const grip = new Scenery()
  grip.box([0, 0, -0.15], [0.31, 0.28, 0.072], rubber)
  grip.box([0, 0, -0.116], [0.24, 0.2, 0.045], yellow)
  grip.tube([0, 0, -0.12], [0, 0, 0], 0.045, steel)
  grip.tube([-0.32, 0, 0], [0.32, 0, 0], 0.063, yellow)
  for (const x of [-0.31, 0.31]) grip.tube([x - 0.018, 0, 0], [x + 0.018, 0, 0], 0.078, rubber)
  return grip.build()
}

function tickets() {
  const stock = paintedSurface(192, 256, (c, w, h) => {
    c.fillStyle = '#fff7de'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#cf3529'
    c.fillRect(0, 0, w, 60)
    c.font = 'bold 46px monospace'
    c.fillStyle = '#ffffff'
    c.fillText('SEV 1', 24, 46)
    c.fillStyle = '#333239'
    c.font = 'bold 29px monospace'
    c.fillText('DUPLICATE', 15, 102)
    for (let i = 0; i < 5; i++) c.fillRect(16, 123 + 13 * i, 160 - i % 3 * 29, 6)
    for (let i = 0; i < 27; i++) c.fillRect(16 + i * 6, 201, 1 + i % 5, 37)
  })
  stock.side = T.DoubleSide
  const sheets = new T.InstancedMesh(new T.PlaneGeometry(0.4, 0.53), stock, 20)
  sheets.frustumCulled = false
  return sheets
}

export class IncidentDesk {
  readonly brake = handle()
  readonly handle = handle()
  private sheets = tickets()
  private sheet = new T.Object3D()
  private display = document.createElement('canvas')
  private screen = new T.CanvasTexture(this.display)
  private company = ''
  private shown = ''

  constructor(root: T.Group) {
    cabinet(root)
    this.display.width = 840
    this.display.height = 312
    this.screen.colorSpace = T.SRGBColorSpace
    const sign = new T.Mesh(new T.PlaneGeometry(2.8, 1.04), new T.MeshBasicMaterial({ map: this.screen, toneMapped: false }))
    sign.position.set(0, 2.1, 0.18)
    root.add(this.brake, this.handle, this.sheets, sign)
  }

  reset(company: string) {
    this.company = company
    this.shown = ''
  }

  private status({ message, detail, color, meter }: ReturnType<typeof incidentSign>) {
    const key = [message, detail, meter?.label, meter?.value].join()
    if (this.shown === key) return
    this.shown = key
    const c = this.display.getContext('2d')!
    c.fillStyle = '#0d1822'
    c.fillRect(0, 0, 840, 312)
    c.fillStyle = color
    c.fillRect(0, 0, 840, 11)
    c.textAlign = 'center'
    if (meter) {
      c.font = '800 142px "Barlow Condensed"'
      c.fillText(message, 325, 150, 450)
      c.fillText(meter.value, 695, 180, 240)
      c.fillStyle = '#f7f7ea'
      c.font = '600 39px "IBM Plex Mono"'
      c.fillText(detail, 325, 218, 450)
      c.fillText(meter.label, 695, 58, 240)
      c.fillStyle = '#34515e'
      c.fillRect(30, 246, 780, 40)
      c.fillStyle = color
      c.fillRect(30, 246, 780 * clamp(meter.fill, 0, 1), 40)
      if (meter.mark !== undefined) {
        c.fillStyle = '#f7f7ea'
        c.fillRect(26 + 780 * meter.mark, 236, 8, 60)
      }
    } else {
      c.font = '600 34px "IBM Plex Mono"'
      c.fillText(this.company.toUpperCase() + '   /   BETA', 420, 63, 770)
      c.font = '800 158px "Barlow Condensed"'
      c.fillText(message, 420, 207, 780)
      c.fillStyle = '#f7f7ea'
      c.font = '600 39px "IBM Plex Mono"'
      c.fillText(detail, 420, 280, 780)
    }
    this.screen.needsUpdate = true
  }

  update(r: Rollback, time: number, briefing: boolean) {
    this.brake.position.set(brakeX, mix(1.36, 0.82, r.brake), 0.56)
    this.handle.position.set(r.handleX, 1.15, 0.56)
    this.status(incidentSign(r, briefing))

    // Layer tickets from the tray up. Sweeping fans them off the right edge.
    const pile = briefing ? smoothstep(0.1, 1.8, time) : r.pile
    const sheet = this.sheet
    let count = 0
    for (let i = 0; i < 12; i++) {
      const spread = clamp((1 - pile) * 2 - (11 - i) / 12, 0, 1)
      if ((briefing || r.printing) && i >= pile * 12) continue
      const t = briefing || r.printing ? 0 : spread
      const x = rollbackX + (i % 3 - 1) * 0.35 + 0.055 * Math.sin(i * 8)
      const y = 0.72 + Math.floor(i / 3) * 0.215
      sheet.position.set(x + t * (0.8 + 0.35 * Math.sin(i)), mix(y, 0.045, t * t) + 0.32 * Math.sin(t * Math.PI),
        0.66 + i * 0.008 + t * (0.7 + 0.56 * Math.cos(i)))
      sheet.rotation.set(-Math.PI / 2 * t, 0.06 * Math.sin(i) * (1 - t), 0.31 * Math.sin(i * 3.8) - t * i)
      sheet.updateMatrix()
      this.sheets.setMatrixAt(count++, sheet.matrix)
    }
    if (briefing || r.printing) {
      for (let i = 0; i < 8; i++) {
        const t = (time * 1.45 + i / 8) % 1
        sheet.position.set(rollbackX + Math.sin(i * 7) * (0.3 + t * 0.54), 1.73 - t * t * 1.48, 0.58 + 0.7 * t)
        sheet.rotation.set(-1.24 + t * 2, Math.sin(9 * t + i), t * Math.cos(i) * 3)
        sheet.updateMatrix()
        this.sheets.setMatrixAt(count++, sheet.matrix)
      }
    }
    this.sheets.count = count
    this.sheets.instanceMatrix.needsUpdate = true
  }
}
