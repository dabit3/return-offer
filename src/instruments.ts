import * as T from 'three'
import { clamp } from './math'
import { label, paintedSurface } from './scenery'

const sweep = 2.28
const chrome = new T.MeshStandardMaterial({ color: 0x9f9690, roughness: 0.29, metalness: 0.84 })
const black = new T.MeshStandardMaterial({ color: 0x171719, roughness: 0.66 })
const vermilion = new T.MeshBasicMaterial({ color: new T.Color(2.7, 0.095, 0.016) })

// The artwork only uploads once. Each needle rotates around its spindle.
function dial(radius: number, unit: string, max: number, step: number) {
  const group = new T.Group()
  const face = paintedSurface(512, 512, c => {
    c.translate(256, 256)
    const glass = c.createLinearGradient(0, -256, 50, 226)
    glass.addColorStop(0, '#030509')
    glass.addColorStop(0.35, '#1e2327')
    glass.addColorStop(0.54, '#0f1215')
    glass.addColorStop(1, '#050506')
    c.fillStyle = glass
    c.fillRect(-256, -256, 512, 512)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const count = max / step * 5
    for (let i = 0; i <= count; i++) {
      const angle = sweep * (2 * i / count - 1)
      const redline = unit === 'RPM × 1000' && i >= 35
      const major = i % 5 === 0
      c.save()
      c.rotate(angle)
      c.fillStyle = redline ? '#ff4823' : '#ffdda4'
      c.fillRect(major ? -4 : -2, -235, major ? 8 : 4, major ? 36 : 16)
      if (major) {
        c.translate(0, -169)
        c.rotate(-angle)
        c.font = '700 46px "Barlow Condensed"'
        c.fillText(String(i / 5 * step), 0, 0)
      }
      c.restore()
    }
    c.fillStyle = '#ffb667'
    c.font = '600 24px Inter'
    c.fillText(unit, 0, 96)
  })
  face.emissiveMap = face.map
  face.emissive.setScalar(0.67)
  face.color.setScalar(0.22)
  const disk = new T.Mesh(new T.CircleGeometry(radius, 72), face)
  const bezel = new T.Mesh(new T.TorusGeometry(radius, 0.0034, 10, 72), chrome)
  const rim = new T.Mesh(new T.TorusGeometry(radius + 0.0034, 0.005, 10, 72), black)
  const spindle = new T.Mesh(new T.CylinderGeometry(0.009, 0.011, 0.007, 32), black)
  spindle.rotation.x = Math.PI / 2
  spindle.position.z = 0.008
  const hand = new T.Mesh(new T.BoxGeometry(0.0028, radius * 1.065, 0.0025), vermilion)
  hand.geometry.translate(0, radius * 0.363, 0.005)
  group.add(rim, bezel, disk, hand, spindle)
  return {
    group,
    set(value: number) { hand.rotation.z = sweep * (1 - 2 * clamp(value / max, 0, 1)) },
  }
}

export class Instruments {
  readonly root = new T.Group()
  private tach = dial(0.068, 'RPM × 1000', 8, 1)
  private speed = dial(0.068, 'MPH', 120, 20)
  private readout = label(0.225, 0.05625, 512, () => {})
  private previous = ''
  private alert = 0

  constructor() {
    const pod = new T.Mesh(new T.BoxGeometry(0.35, 0.166, 0.038), black)
    pod.position.z = -0.022
    this.tach.group.position.x = -0.079
    this.speed.group.position.x = 0.079
    this.root.add(pod, this.tach.group, this.speed.group, this.readout)
    this.readout.position.set(0.389, -0.023, 0.025)
    this.readout.rotation.y = -0.17
    const material = this.readout.material
    material.emissiveMap = material.map
    material.emissive.setScalar(0.87)
    material.color.setScalar(0.1)
  }

  update(dt: number, speed: number, gear: number, revs: number, jolt: number) {
    const mph = Math.abs(speed) * 2.23694
    const shift = speed < -0.24 ? 'R' : mph < 0.5 ? 'N' : 'D' + gear
    this.speed.set(mph)
    this.tach.set(Math.max(0.8, (revs - 0.45) * 4.55))
    this.alert = jolt > 0.16 ? 2.5 : Math.max(0, this.alert - dt)
    const message = this.alert ? 'CHECK ENGINE' : shift + '    ' + Math.round(mph) + ' MPH'
    if (message === this.previous) return
    this.previous = message
    const map = this.readout.material.map!
    const c = (map.image as HTMLCanvasElement).getContext('2d')!
    c.fillStyle = '#090f13'
    c.fillRect(0, 0, 512, 128)
    c.textAlign = 'center'
    c.font = '500 67px "IBM Plex Mono"'
    c.fillStyle = this.alert ? '#ff713b' : '#ffc068'
    c.shadowColor = c.fillStyle
    c.shadowBlur = 8
    c.fillText(message, 256, 88, 472)
    c.shadowBlur = 0
    map.needsUpdate = true
  }
}
