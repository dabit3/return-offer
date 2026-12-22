import * as T from 'three'
import { randomSource } from './math'

let cloud: T.Texture | undefined

// A soft, irregular sprite shared across steam jets, smoke and road dust.
export function plumeTexture() {
  if (cloud) return cloud
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')!
  const rng = randomSource(472)
  for (let i = 0; i < 186; i++) {
    const theta = rng() * Math.PI * 2
    const size = rng() * 45 + 9
    const reach = (128 - size) * rng() ** 0.76
    const x = 128 + Math.cos(theta) * reach
    const y = 128 + Math.sin(theta) * reach
    const puff = c.createRadialGradient(x, y, 0, x, y, size)
    puff.addColorStop(0, 'rgba(255,255,255,0.27)')
    puff.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = puff
    c.fillRect(x - size, y - size, size * 2, size * 2)
  }
  cloud = new T.CanvasTexture(canvas)
  cloud.colorSpace = T.SRGBColorSpace
  return cloud
}

export class Vent {
  root = new T.Group()
  private clouds: T.Sprite[] = []
  private embers: T.LineSegments
  private sparks: Float32Array
  private venting = 0

  constructor() {
    for (let i = 0; i < 14; i++) {
      const sprite = new T.Sprite(new T.SpriteMaterial({
        map: plumeTexture(), transparent: true, depthWrite: false,
      }))
      this.root.add(sprite)
      this.clouds.push(sprite)
    }
    const geo = new T.BufferGeometry()
    this.sparks = new Float32Array(6 * 55)
    geo.setAttribute('position', new T.BufferAttribute(this.sparks, 3))
    this.embers = new T.LineSegments(geo, new T.LineBasicMaterial({
      color: 0xffb43a, blending: T.AdditiveBlending, transparent: true, depthWrite: false,
    }))
    this.embers.frustumCulled = false
    this.root.add(this.embers)
  }

  reset() { this.venting = 0 }

  update(t: number, dt: number, cooling: boolean) {
    if (cooling) this.venting += dt
    const cold = this.venting > 0
    const wind = cold ? 1.8 : 0.88
    this.root.visible = this.venting < 2.28
    if (!this.root.visible) return
    for (const [i, sprite] of this.clouds.entries()) {
      const phase = (t * (cold ? 0.77 : 0.39) + i * 0.0715) % 1
      const wave = Math.sin(i * 21.44 + t * 1.5) * 0.35
      sprite.position.set(
        wave * (phase + 0.26) + wind * phase ** 2,
        1.66 + phase * (cold ? 3.2 : 5.7),
        0.37 * Math.sin(i * 0.8) * (phase + 1),
      )
      sprite.scale.setScalar(0.44 + (4.1 + wave) * phase)
      const m = sprite.material
      m.color.set(cold ? '#cbebff' : phase < 0.19 ? '#e56222' : '#332f30')
      m.rotation = i + t * (0.25 + 0.5 * Math.sin(i * 3.21))
      m.opacity = Math.sin(phase * Math.PI) * Math.max(0, 1 - this.venting / 2.28) * (cold ? 0.62 : 0.55)
    }
    this.embers.visible = !cold && Math.sin(t * 7.8) > 0.06
    if (!this.embers.visible) return
    // Draw the short trail traversed during the exposure. Start at the vent
    // beside the disconnect, so sparks clear the housing before falling.
    for (let j = 0; j < this.sparks.length; j += 6) {
      const phase = (t * 2 + j * 0.227) % 1
      const dx = Math.sin(j * 0.84) * 0.66
      const dy = Math.cos(j * 7.71) * 0.71 + 0.86
      const dz = 0.51 + 0.37 * Math.sin(j)
      for (let k = 0; k < 6; k += 3) {
        const q = k ? phase : Math.max(0, phase - 0.023)
        this.sparks[j + k] = 0.382 + dx * q
        this.sparks[j + k + 1] = 1.14 + q * dy - 1.8 * q * q
        this.sparks[j + k + 2] = 0.63 + q * dz
      }
    }
    this.embers.geometry.attributes.position.needsUpdate = true
  }
}
