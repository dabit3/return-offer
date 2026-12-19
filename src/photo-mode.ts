import './photo-mode.css'
import { Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { clamp } from './math'
import { gradePhotoPixels } from './photo-grade'
import type { Obstacle } from './collision'
import type { Controls } from './controls'
import type { View } from './render'

export const photoPresets = [
  ['Golden Hour', 'sepia(.23) saturate(1.3) contrast(1.05) brightness(1.04)'],
  ['Karl Fog', 'grayscale(.64) sepia(.16) hue-rotate(145deg) contrast(.74) brightness(1.18)'],
  ['Dusk Neon', 'sepia(.43) hue-rotate(195deg) saturate(1.85) contrast(1.24) brightness(.81)'],
  ['35mm Film', 'grayscale(.86) sepia(.28) contrast(1.27)'],
] as const

const captions = [
  ['', '', ''],
  ['SF Postcard', 'GREETINGS FROM', 'San Francisco'],
  ['LinkedIn Banner', 'BUILDING IN STEALTH  /  SF, CA', 'Open to funding.'],
] as const

export function cyclePhotoOption(index: number, delta: number, count: number) {
  return ((index + delta) % count + count) % count
}

export class PhotoCamera {
  readonly target = new Vector3()
  private origin = new Vector3()
  private eye = new Vector3()
  private yaw = 0
  private pitch = .24
  private distance = 6
  private fov = 51.5

  reset(subject: Vector3, heading: number, vehicle: boolean, distance = vehicle ? 8 : 5) {
    this.origin.copy(subject)
    this.origin.y += vehicle ? 1.05 : 1.3
    this.target.copy(this.origin)
    this.yaw = heading + Math.PI
    this.pitch = .24
    this.distance = distance
    this.fov = 51.5
  }

  useFrame(camera: PerspectiveCamera) {
    camera.getWorldDirection(this.target).multiplyScalar(camera.focus).add(camera.position)
    this.origin.copy(this.target)
    const offset = this.eye.copy(camera.position).sub(this.target)
    this.distance = offset.length()
    this.yaw = Math.atan2(offset.x, -offset.z)
    this.pitch = Math.asin(offset.y / this.distance)
    this.fov = camera.fov
  }

  frameSubject(blocked: (p: Vector3) => boolean) {
    const heading = this.yaw
    const best = this.distance
    for (const turn of [0, .25, -.25, .5, -.5, .75, -.75, 1]) {
      const yaw = heading + turn * Math.PI
      const steps = Math.ceil(best / .24)
      const dx = Math.sin(yaw) * Math.cos(this.pitch)
      const dz = -Math.cos(yaw) * Math.cos(this.pitch)
      let clear = 0
      for (let i = 1; i <= steps; i++) {
        const d = best * i / steps
        this.eye.set(this.target.x + dx * d, this.target.y + Math.sin(this.pitch) * d, this.target.z + dz * d)
        if (blocked(this.eye)) break
        clear = d
      }
      if (!turn || clear > this.distance) {
        this.yaw = yaw
        this.distance = clear
        if (clear === best) break
      }
    }
    this.distance = this.distance >= .8 ? this.distance : best
  }

  orbit(dx: number, dy: number) {
    this.yaw -= dx * .006
    this.pitch = clamp(this.pitch + dy * .006, -.15, 1.43)
  }

  pan(dx: number, dy: number) {
    const scale = this.distance * .0017
    this.target.x -= dx * Math.cos(this.yaw) * scale
    this.target.z -= dx * Math.sin(this.yaw) * scale
    this.target.y += dy * scale
    if (this.target.distanceToSquared(this.origin) > 18 ** 2) {
      this.target.sub(this.origin).setLength(18).add(this.origin)
    }
  }

  zoom(delta: number) {
    this.distance = clamp(this.distance * Math.exp(delta * .12), .8, 28)
  }

  aim(camera: PerspectiveCamera, ground: (p: Vector3) => number) {
    const radial = this.distance * Math.cos(this.pitch)
    const eye = this.eye.set(
      this.target.x + Math.sin(this.yaw) * radial,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z - Math.cos(this.yaw) * radial,
    )
    eye.y = Math.max(eye.y, ground(eye) + .27)
    camera.position.copy(eye)
    camera.lookAt(this.target)
    camera.fov = this.fov
    camera.updateProjectionMatrix()
  }
}

export class PhotoMode {
  private readonly panel = document.querySelector<HTMLElement>('#photo-mode')!
  private readonly lens = this.panel.querySelector<HTMLElement>('.photo-lens')!
  private readonly label = this.panel.querySelector<HTMLOutputElement>('.photo-preset')!
  private readonly captionButton = this.panel.querySelector<HTMLButtonElement>('[data-photo="caption"]')!
  private readonly captionCanvas = this.panel.querySelector('canvas')!
  private readonly captionContext = this.captionCanvas.getContext('2d')!
  private readonly status = this.panel.querySelector<HTMLElement>('.photo-status')!
  private readonly camera = new PhotoCamera()
  private preset = 0
  private caption = 0
  private restoreCamera?: PerspectiveCamera
  private drag?: { id: number, x: number, y: number }
  private pendingSave = false

  constructor(
    private view: View, private ground: (p: Vector3) => number,
    private blocked: (p: Vector3, height: number, subject?: Obstacle) => boolean, exit: () => void,
  ) {
    this.lens.addEventListener('pointerdown', e => {
      if (this.drag) return
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
      this.lens.setPointerCapture(e.pointerId)
    })
    this.lens.addEventListener('pointermove', e => {
      const drag = this.drag
      if (drag?.id !== e.pointerId) return
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y
      drag.x = e.clientX
      drag.y = e.clientY
      if (e.shiftKey || e.buttons & 2) this.camera.pan(dx, dy)
      else this.camera.orbit(dx, dy)
    })
    this.lens.addEventListener('lostpointercapture', e => {
      if (this.drag?.id === e.pointerId) this.drag = undefined
    })
    this.lens.addEventListener('contextmenu', e => e.preventDefault())
    this.lens.addEventListener('wheel', e => {
      e.preventDefault()
      this.camera.zoom(Math.sign(e.deltaY))
    }, { passive: false })
    this.panel.addEventListener('click', e => {
      const button = (e.target as HTMLElement).closest('button')
      switch (button?.dataset.photo) {
        case 'previous': this.changePreset(-1); break
        case 'next': this.changePreset(1); break
        case 'caption': this.changeCaption(); break
        case 'near': this.camera.zoom(-1); break
        case 'far': this.camera.zoom(1); break
        case 'save': this.pendingSave = true; break
        case 'exit': exit(); break
      }
    })
  }

  get active() { return !this.panel.hidden }

  open(subject: Vector3, heading: number, vehicle?: Obstacle, frame?: (camera: PerspectiveCamera) => boolean) {
    this.restoreCamera = this.view.camera.clone()
    if (frame?.(this.view.camera)) this.camera.useFrame(this.view.camera)
    else {
      this.camera.reset(subject, heading, !!vehicle, vehicle && Math.max(8, vehicle.halfLength + 5))
      this.camera.frameSubject(p => this.blocked(p, p.y - this.ground(p), vehicle))
    }
    this.panel.hidden = false
    document.querySelector('main')!.classList.add('photographing')
    this.status.textContent = ''
    this.applyPreset()
    this.paintCaption()
    this.lens.focus({ preventScroll: true })
  }

  close() {
    const resizedAspect = this.view.camera.aspect
    this.view.camera.copy(this.restoreCamera!)
    this.view.camera.aspect = resizedAspect
    this.view.camera.updateProjectionMatrix()
    this.restoreCamera = undefined
    this.drag = undefined
    this.pendingSave = false
    this.panel.hidden = true
    document.querySelector('main')!.classList.remove('photographing')
    this.view.gl.domElement.style.removeProperty('filter')
    document.querySelector<HTMLElement>('#hud')!.focus({ preventScroll: true })
  }

  private applyPreset() {
    const [name, filter] = photoPresets[this.preset]
    this.label.value = name
    this.view.gl.domElement.style.filter = filter
  }

  private changePreset(delta: number) {
    this.preset = cyclePhotoOption(this.preset, delta, photoPresets.length)
    this.applyPreset()
  }

  private changeCaption() {
    this.caption = cyclePhotoOption(this.caption, 1, captions.length)
    this.paintCaption()
  }

  private paintCaption() {
    const [name, kicker, title] = captions[this.caption]
    this.captionButton.textContent = name || 'Caption off'
    this.captionButton.setAttribute('aria-pressed', String(!!this.caption))
    const { width, height } = this.view.gl.domElement
    this.captionCanvas.width = width
    this.captionCanvas.height = height
    if (!name) return
    const c = this.captionContext
    const scale = Math.min(width / 1000, height / 540)
    const edge = 32 * scale
    const base = height * .86
    c.lineWidth = 2 * scale
    c.strokeStyle = '#fff3cd'
    c.strokeRect(edge, edge, width - 2 * edge, height - 2 * edge)
    const fade = c.createLinearGradient(0, base - 154 * scale, 0, base)
    fade.addColorStop(0, '#161c2200')
    fade.addColorStop(1, '#161c22e8')
    c.fillStyle = fade
    c.fillRect(edge, base - 154 * scale, width - 2 * edge, 154 * scale)
    c.fillStyle = '#ffd473'
    c.font = `500 ${16 * scale}px "IBM Plex Mono", monospace`
    c.fillText(kicker, 2 * edge, base - 82 * scale)
    c.fillStyle = '#fff3cd'
    c.font = `italic 800 ${73 * scale}px "Barlow Condensed", sans-serif`
    c.fillText(title, 2 * edge, base - 21 * scale, width - 4 * edge)
  }

  frame(controls: Controls, dt: number) {
    if (controls.pressed('BracketLeft')) this.changePreset(-1)
    if (controls.pressed('BracketRight')) this.changePreset(1)
    if (controls.pressed('KeyC')) this.changeCaption()
    if (controls.pressed('Enter')) this.pendingSave = true
    const x = Number(controls.down('ArrowRight')) - Number(controls.down('ArrowLeft'))
    const y = Number(controls.down('ArrowDown')) - Number(controls.down('ArrowUp'))
    if (x || y) this.camera.orbit(x * dt * 240, y * dt * 240)
    const dx = Number(controls.down('KeyD')) - Number(controls.down('KeyA'))
    const dy = Number(controls.down('KeyS')) - Number(controls.down('KeyW'))
    if (dx || dy) this.camera.pan(dx * dt * 330, dy * dt * -330)
    if (controls.pressed('Equal')) this.camera.zoom(-1)
    if (controls.pressed('Minus')) this.camera.zoom(1)
    const world = this.view.gl.domElement
    if (world.width !== this.captionCanvas.width || world.height !== this.captionCanvas.height) this.paintCaption()
    this.camera.aim(this.view.camera, this.ground)
    const { speed, focus, flash } = this.view.uniforms
    const saved = [speed.value, focus.value, flash.value]
    speed.value = focus.value = flash.value = 0
    this.view.render()
    speed.value = saved[0]
    focus.value = saved[1]
    flash.value = saved[2]
    if (this.pendingSave) {
      this.pendingSave = false
      this.save()
    }
  }

  private save() {
    const frame = document.createElement('canvas')
    const world = this.view.gl.domElement
    frame.width = world.width
    frame.height = world.height
    const context = frame.getContext('2d')!
    const filter = photoPresets[this.preset][1]
    const nativeFilter = typeof context.filter === 'string'
    if (nativeFilter) context.filter = filter
    context.drawImage(world, 0, 0)
    if (nativeFilter) context.filter = 'none'
    else {
      const pixels = context.getImageData(0, 0, frame.width, frame.height)
      gradePhotoPixels(pixels.data, filter)
      context.putImageData(pixels, 0, 0)
    }
    context.drawImage(this.captionCanvas, 0, 0)
    const filename = `return-offer-${photoPresets[this.preset][0].toLowerCase().replaceAll(' ', '-')}-${Date.now()}.png`
    frame.toBlob(blob => {
      if (!blob) {
        this.status.textContent = 'PNG could not be saved.'
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      this.status.textContent = 'PNG saved'
    }, 'image/png')
  }
}
