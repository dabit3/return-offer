import * as T from 'three'
import { backup, copies, dayWidth, deadline, halfDepth, gates, laneWidth, lead, type Copy, type CopyCourse } from './copy-course'
import { clamp } from './math'
import { Scenery } from './scenery'

const ink = '#0f222d', paper = '#fff6dc', red = '#ff5a3d', mint = '#5ff0b8', gold = '#ffc83f'
const length = deadline * dayWidth
const margin = 1.6, apron = 1.15, scale = 72
const width = length + 2 * margin, depth = 2 * halfDepth + apron
const headline = '"Barlow Condensed", sans-serif'

const glow = (color: string, opacity: number) =>
  new T.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false, depthWrite: false })

function flat(w: number, d: number, material: T.Material, y: number) {
  const mesh = new T.Mesh(new T.PlaneGeometry(w, d), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = y
  return mesh
}

// Two closed lanes and a green one. A passed gate drops into the floor.
class GateModel {
  readonly root = new T.Group()
  private light = glow(red, 0.8)
  private open = new T.Group()
  private panels = [-1, 0, 1].map(lane => {
    const panel = new T.Group()
    const frame = new Scenery()
    for (const side of [-1, 1]) frame.box([0, 0.65, side * (laneWidth / 2 - 0.07)], [0.2, 1.3, 0.14], ink)
    frame.box([0, 1.27, 0], [0.2, 0.13, laneWidth], ink)
    const light = new T.Mesh(new T.BoxGeometry(0.1, 1.16, laneWidth - 0.28), this.light)
    light.position.y = 0.63
    panel.add(frame.buildMerged(), light)
    panel.position.z = lane * laneWidth
    this.root.add(panel)
    return panel
  })

  constructor() {
    this.open.add(flat(2, laneWidth - 0.2, glow(mint, 0.95), 0.035))
    for (const x of [-0.45, 0.35]) {
      const arrow = new T.Mesh(new T.CircleGeometry(0.42, 3), glow(ink, 1))
      arrow.rotation.x = -Math.PI / 2
      arrow.position.set(x, 0.045, 0)
      this.open.add(arrow)
    }
    this.root.add(this.open)
  }

  update(lane: number, passed: boolean, hit: boolean) {
    for (const panel of this.panels) panel.visible = !passed && Math.abs(panel.position.z - lane) > 0.1
    this.open.visible = !passed
    this.open.position.z = lane
    this.light.color.set(hit ? '#ffffff' : red)
  }
}

function ring() {
  const mesh = new T.Mesh(new T.RingGeometry(0.66, 0.85, 40), new T.MeshBasicMaterial({
    color: gold, transparent: true, toneMapped: false, depthWrite: false,
  }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.05
  return mesh
}

const labelWidth = 2.6
const corner = new T.Vector3()

function dayLabel(day: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(labelWidth * scale)
  canvas.height = Math.round(apron * scale)
  const c = canvas.getContext('2d')!
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = day === deadline ? gold : paper
  c.font = 'italic 800 ' + 0.86 * scale + 'px ' + headline
  c.fillText('DAY ' + day, canvas.width / 2, canvas.height * 0.48)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const mesh = new T.Mesh(new T.PlaneGeometry(labelWidth, apron), new T.MeshBasicMaterial({
    map, transparent: true, toneMapped: false, depthWrite: false,
  }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(day * dayWidth - length / 2, 0.03, halfDepth + apron / 2)
  return mesh
}

// Local axes: x is right along the days, z is down the lanes, toward the camera.
export class CopyFloor {
  readonly root = new T.Group()
  private canvas = document.createElement('canvas')
  private map = new T.CanvasTexture(this.canvas)
  private gates = gates.trace.map(() => new GateModel())
  private purge = new T.Group()
  private rings = copies.map(ring)
  private labels = Array.from({ length: deadline / 6 + 1 }, (_, i) => dayLabel(i * 6))
  private front: T.Mesh
  private painted = ''

  constructor() {
    this.canvas.width = Math.round(width * scale)
    this.canvas.height = Math.round(depth * scale)
    this.map.colorSpace = T.SRGBColorSpace
    this.map.anisotropy = 8
    const floor = new T.Mesh(new T.PlaneGeometry(width, depth), new T.MeshBasicMaterial({ map: this.map, toneMapped: false }))
    floor.rotation.x = -Math.PI / 2
    floor.position.set(0, 0.02, apron / 2)
    this.front = new T.Mesh(new T.BoxGeometry(0.12, 1.3, 2 * halfDepth), new T.MeshBasicMaterial({
      color: mint, transparent: true, opacity: 0.65, toneMapped: false, depthWrite: false,
    }))
    this.front.position.y = 0.65
    const wall = new T.Mesh(new T.BoxGeometry(0.3, 2.1, 2 * halfDepth), glow(red, 0.75))
    wall.position.y = 1.05
    const wake = flat(lead, 2 * halfDepth, glow(red, 0.55), 0.04)
    wake.position.x = -lead / 2
    this.purge.add(wall, wake)
    this.root.add(floor, ...this.labels, this.front, this.purge, ...this.gates.map(gate => gate.root), ...this.rings)
  }

  private x(day: number) { return day * dayWidth - length / 2 }

  private paint(course: CopyCourse, day: number) {
    const c = this.canvas.getContext('2d')!
    const px = (d: number) => (margin + d * dayWidth) * scale
    const py = (y: number) => (halfDepth + y) * scale
    c.fillStyle = ink
    c.fillRect(0, 0, this.canvas.width, this.canvas.height)
    c.textBaseline = 'middle'
    for (const copy of copies) {
      const known = course.stage !== 'trace' || course.checked.has(copy)
      const expiry = course.expiry(copy)
      const end = Math.min(deadline, expiry)
      const gone = known && expiry <= deadline && day >= expiry
      const leak = known && copy === backup && course.stage !== 'verify'
      const top = py(copy.lane - 0.83), h = 1.66 * scale
      c.fillStyle = '#1d3643'
      c.fillRect(px(0), top, length * scale, h)
      c.fillStyle = leak ? red : gone ? '#1f8a68' : course.stage === 'verify' && copy === backup ? mint : '#d9cfae'
      c.fillRect(px(copy.start), top, (end - copy.start) * dayWidth * scale, h)
      c.fillStyle = leak || !gone ? ink : paper
      c.textAlign = 'left'
      c.font = 'italic 800 ' + 0.82 * scale + 'px ' + headline
      const label = copy.name.toUpperCase() + (leak ? ' · KEPT FOREVER' : gone ? ' · PURGED' : '')
      for (const at of copy === backup ? [copy.start + 1.5] : copy.start ? [copy.start + 2.2] : [1.5, 15.5]) {
        c.fillText(label, px(at), py(copy.lane + 0.04), (end - at - 1.4) * dayWidth * scale)
      }
    }
    for (let d = 0; d <= deadline; d++) {
      const major = d % 6 === 0
      c.fillStyle = major ? '#ffffff66' : '#ffffff1c'
      c.fillRect(px(d) - (major ? 3 : 1), 0, major ? 6 : 2, 2 * halfDepth * scale)
    }
    this.map.needsUpdate = true
  }

  // A day label fades out before the screen edge can cut it.
  frameLabels(cam: T.PerspectiveCamera) {
    cam.updateMatrixWorld()
    this.root.updateMatrixWorld(true)
    for (const mesh of this.labels) {
      let reach = 0
      for (const side of [-1, 1]) for (const near of [-1, 1]) {
        corner.set(side * labelWidth / 2, near * apron / 2, 0).applyMatrix4(mesh.matrixWorld).project(cam)
        reach = Math.max(reach, Math.abs(corner.x))
      }
      mesh.material.opacity = clamp((1 - reach) / 0.02, 0, 1)
      mesh.visible = mesh.material.opacity > 0
    }
  }

  update(course: CopyCourse, time: number) {
    const day = Math.floor(course.day)
    const replaying = course.stage === 'verify'
    const state = [course.stage, course.checked.size, replaying ? day : ''].join()
    if (state !== this.painted) {
      this.painted = state
      this.paint(course, replaying ? day : deadline)
    }
    const next = course.gate ? course.gates.indexOf(course.gate) : course.gates.length
    this.gates.forEach((model, i) => {
      const gate = course.gates[i]
      model.root.visible = !!gate
      if (!gate) return
      model.root.position.x = this.x(gate.day)
      model.root.scale.x = course.heading
      const passed = (course.position.x - gate.day * dayWidth) * course.heading > 0.35
      model.update(gate.lane, passed, i === next && course.stunned === 'gate')
    })
    this.purge.visible = !replaying
    this.purge.position.x = course.front - length / 2
    this.purge.scale.x = course.heading
    this.front.visible = replaying
    this.front.position.x = this.x(course.day)
    this.rings.forEach((mesh, i) => {
      const copy: Copy = copies[i]
      const at = course.stage === 'trace' ? Math.min(deadline, copy.expires) : copy.start
      mesh.visible = course.stage === 'trace' ? !course.checked.has(copy) : !replaying
      mesh.position.set(this.x(at), 0.05, copy.lane)
      const target = copy === course.target.copy && course.stage === 'trace'
      mesh.scale.setScalar(target ? 1 + 0.1 * Math.sin(time * 6) : 1)
      mesh.material.opacity = target || course.stage === 'rewind' ? 1 : 0.5
    })
  }
}
