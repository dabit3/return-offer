import * as T from 'three'
import type { Assets } from './assets'
import { crossingLanes, crossingSeconds, roadPose, sharedLanes, signalColor } from './city'
import type { City, Corner } from './city'
import type { Collision } from './collision'
import { clockCorner } from './haight-ashbury'
import type { Point } from './math'
import { angleDelta, bearing, clamp, offset } from './math'
import { ModelBatch, paintedSurface, Scenery } from './scenery'

const lens = new T.CircleGeometry(0.127, 16)
const light = new T.MeshBasicMaterial()
const aspects = {
  green: { color: new T.Color(0.12, 4.6, 1.23), y: 0.21 },
  amber: { color: new T.Color(5.5, 2.1, 0.03), y: 0.50 },
  red: { color: new T.Color(5.8, 0.04, 0.02), y: 0.78 },
}

interface Head extends Point {
  base: number
  yaw: number
  phase: number
}

// Share one backlit panel atlas across all intersections. Cell zero is
// the steady hand, cells 1–9 count down and cell 10 is the white walker.
function pedestrianLights() {
  const canvas = document.createElement('canvas')
  canvas.width = 11 * 192
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#181912'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.lineCap = 'round'
  for (let i = 0; i < 10; i++) {
    ctx.save()
    ctx.translate(192 * i + (i ? 53 : 96), 64)
    ctx.fillStyle = ctx.strokeStyle = '#ff4513'
    ctx.lineWidth = 11
    ctx.beginPath()
    ctx.roundRect(-27, -6, 54, 46, 14)
    ctx.fill()
    ctx.beginPath()
    for (let j = 0; j < 4; j++) {
      ctx.moveTo(j * 14 - 21, 6)
      ctx.lineTo(j * 14 - 21, [-32, -44, -40, -33][j])
    }
    ctx.moveTo(-17, 26)
    ctx.lineTo(-39, -4)
    ctx.stroke()
    if (i) {
      ctx.font = 'bold 100px monospace'
      ctx.fillText(String(i), 56, 35)
    }
    ctx.restore()
  }
  ctx.translate(10 * 192 + 96, 64)
  ctx.strokeStyle = ctx.fillStyle = '#f5ffff'
  ctx.beginPath()
  ctx.arc(7, -41, 10, 0, 2 * Math.PI)
  ctx.fill()
  ctx.lineWidth = 13
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(-34, 1)
  ctx.lineTo(3, -22)
  ctx.lineTo(32, -1)
  ctx.moveTo(3, -22)
  ctx.lineTo(-2, 6)
  ctx.lineTo(26, 44)
  ctx.moveTo(-2, 6)
  ctx.lineTo(-28, 44)
  ctx.stroke()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map, color: new T.Color(3.6, 3.6, 3.6) })
}

const walkLight = pedestrianLights()

function walkMount(p: Corner, city: City, collision: Collision) {
  if (p.farSideReach === undefined) return p
  const inward = -Math.sign(p.farSideReach)
  const anchor = offset(p, p.yaw, 0, .82 * inward)
  const yaw = bearing(p.center, anchor) - Math.PI / 2
  const road = city.closestStreet(p.center, r => r.controls.some((c, i) =>
    c === p.control && i !== r.mergedEnd))?.street
  if (road) {
    const at = road.crosswalk(road.controls.indexOf(p.control))
    const lanes = p.control.sharedStripe ? sharedLanes : crossingLanes
    const starts = [-1, 1].flatMap(sign => lanes.map(d =>
      roadPose(road, at + sign * d, sign * road.landing)))
    const face = offset(anchor, yaw, 0, -.335)
    // On a bend the nearest lane can be behind a panel aimed at the
    // stripe midpoint. Pivot the face between the outermost sightlines.
    if (starts.some(a => Math.cos(bearing(a, face) - yaw - Math.PI / 2) < .4)) {
      const angles = starts.map(a => angleDelta(yaw, bearing(a, anchor) - Math.PI / 2))
      const left = Math.min(...angles), right = Math.max(...angles)
      const aim = yaw + (left + right) / 2
      // Where the views diverge by over 110 degrees, set the face back
      // one panel width and run the bracket above the sightline.
      const wide = right - left > 110 * Math.PI / 180
      return { ...offset(anchor, aim, 0, .335 + (wide ? .67 : 0)), yaw: aim, wide }
    }
    // A facade can hide the digits even when the stripe midpoint sees
    // the pole. Extend only the bracket by one panel width.
    if (starts.some(a => !city.clearSight(a, face, collision))) {
      const extended = offset(anchor, p.yaw, 0, .67 * inward)
      const target = offset(extended, yaw, 0, -.335)
      if (starts.every(a => Math.cos(bearing(a, target) - yaw - Math.PI / 2) >= .4 &&
        city.clearSight(a, target, collision))) return { ...extended, yaw }
    }
  }
  return { ...anchor, yaw }
}

function walkPanels(corners: Corner[], city: City, hardware: Scenery, collision: Collision) {
  const positions: number[] = []
  const indices: number[] = []
  for (const p of corners) {
    const y = city.ground(p) + 2.27
    const mount = walkMount(p, city, collision)
    const yaw = mount.yaw
    const box = offset(mount, yaw, 0, -0.22)
    if (mount !== p) {
      const arm = 'wide' in mount && mount.wide ? y + .24 : y
      hardware.tube([p.x, arm, p.z], [box.x, arm, box.z], .045, 0x59625c)
    }
    hardware.box([box.x, y, box.z], [0.22, 0.48, 0.67], 0x2a312e, -yaw)
    const lip = offset(mount, yaw, 0, -0.32)
    hardware.box([lip.x, y + 0.24, lip.z], [0.47, 0.032, 0.69], 0x2a312e, -yaw)
    const i = positions.length / 3
    for (const side of [-0.312, 0.312]) {
      const q = offset(mount, yaw, -side, -0.335)
      positions.push(q.x, y - 0.205, q.z, q.x, y + 0.205, q.z)
    }
    indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
  }
  const geometry = new T.BufferGeometry()
  const uv = new T.BufferAttribute(new Float32Array(corners.length * 8), 2)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', uv)
  geometry.setIndex(indices)
  const mesh = new T.Mesh(geometry, walkLight)
  function update(clock: number) {
    for (const [i, p] of corners.entries()) {
      const cell = Math.min(10, Math.ceil(crossingSeconds(p.control.phase, clock)))
      const u = cell / 11
      uv.setXY(i * 4, u, 0)
      uv.setXY(i * 4 + 1, u, 1)
      uv.setXY(i * 4 + 2, u + 1 / 11, 0)
      uv.setXY(i * 4 + 3, u + 1 / 11, 1)
    }
    uv.needsUpdate = true
  }
  return { mesh, update }
}

// One texture per neighborhood for the street blades and stop signs.
function signs(city: City, corners: Corner[]) {
  const names = [...new Set(corners.map(p => p.control.cross))]
  if (corners.some(clockCorner) && !names.includes('Ashbury St')) names.push('Ashbury St')
  const rows = Math.ceil((names.length + 1) / 4)
  const material = paintedSurface(1024, 64 * rows, ctx => {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.translate(128, 32)
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const angle = Math.PI * (2 * i + 1) / 8
      ctx.lineTo(33 * Math.sin(angle), 33 * Math.cos(angle))
    }
    ctx.closePath()
    ctx.fillStyle = '#ba2019'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = ctx.fillStyle = '#fffcf1'
    ctx.stroke()
    ctx.font = 'bold 22px "Barlow Condensed", sans-serif'
    ctx.fillText('STOP', 0, 1, 50)
    for (const [i, name] of names.entries()) {
      const x = ((i + 1) % 4) * 256
      const y = Math.floor((i + 1) / 4) * 64
      ctx.fillStyle = '#f4f1e5'
      ctx.fillRect(x - 126, y - 29, 252, 58)
      ctx.strokeStyle = ctx.fillStyle = '#181c19'
      ctx.strokeRect(x - 122, y - 25, 244, 50)
      ctx.font = 'bold 42px "Barlow Condensed", sans-serif'
      ctx.fillText(name.toUpperCase(), x, y + 2, 226)
    }
  })
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  function face(p: Point & { yaw: number }, y: number, tile: number, inset = .132) {
    const i = positions.length / 3
    const w = tile ? 0.93 : 0.4
    const h = tile ? 0.205 : 0.4
    const du = tile ? 0.125 : 0.03125
    const u = (tile % 4 + 0.5) / 4
    const v = 1 - (Math.floor(tile / 4) + 0.5) / rows
    for (const side of [-1, 1]) {
      const a = offset(p, p.yaw, -inset, side * w)
      positions.push(a.x, y - h, a.z, a.x, y + h, a.z)
      uvs.push(u + side * du, v - 0.5 / rows, u + side * du, v + 0.5 / rows)
    }
    indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
  }
  for (const p of corners) {
    const y = city.ground(p)
    const stop = p.control.phase < 0
    if (stop) face(p, y + 2.47, 0)
    if (clockCorner(p)) {
      for (const [i, name] of ['Haight St', 'Ashbury St'].entries()) {
        const yaw = p.yaw - i * Math.PI / 2
        const center = offset(p, yaw, 0, 1.02)
        for (const turn of [0, Math.PI]) {
          face({ ...center, yaw: yaw + turn }, y + 4.4, names.indexOf(name) + 1, .012)
        }
      }
      continue
    }
    face(p, y + (stop ? 3.13 : 3.82), names.indexOf(p.control.cross) + 1)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  material.side = T.DoubleSide
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.26, 0.28, 0.27);
    `)
  }
  geometry.addEventListener('dispose', () => {
    material.map!.dispose()
    material.dispose()
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

export class Crossings extends T.Group {
  private heads: Head[] = []
  private panels?: ReturnType<typeof walkPanels>
  private bulbs: T.InstancedMesh
  private transform = new T.Matrix4()
  private lastTick = -1

  constructor(city: City, corners: Corner[], assets: Assets, collision: Collision) {
    super()
    const hardware = new Scenery()
    const signals = new ModelBatch()
    if (corners.length) this.add(signs(city, corners))
    const steel = 0x59625c
    for (const p of corners) {
      const { x, z, yaw, control } = p
      const y = city.ground(p)
      const stop = control.phase < 0
      const height = stop ? 3.26 : 6.26
      hardware.cylinder([x, y + height / 2, z], stop ? 0.049 : 0.106, height, steel)
      if (stop) continue
      hardware.cylinder([x, y + 0.44, z], 0.166, 0.93, 0x424b49)
      const reach = p.farSideReach ?? clamp(p.width - 0.95, 2.8, 7.6)
      const end = offset(p, yaw, 0, -reach)
      hardware.tube([x, y + 5.9, z], [end.x, y + 5.9, end.z], 0.088, steel)
      const brace = offset(p, yaw, 0, -1.56 * Math.sign(reach))
      hardware.tube([x, y + 5.26, z], [brace.x, y + 5.9, brace.z], 0.068, steel)
      for (const [mount, base] of [[p, y + 2.27], [end, y + 5.21]] as const) {
        const housing = offset(mount, yaw, -0.264)
        signals.add('signal', [housing.x, base, housing.z], 1.22, -yaw - Math.PI / 2)
        this.heads.push({ ...offset(housing, yaw, -0.023), yaw, base, phase: control.phase })
      }
    }
    const controlled = corners.filter(p => p.control.phase >= 0)
    if (controlled.length) {
      this.panels = walkPanels(controlled, city, hardware, collision)
      this.add(this.panels.mesh)
    }
    this.bulbs = new T.InstancedMesh(lens, light, this.heads.length)
    this.add(hardware.build(), signals.build(assets), this.bulbs)
  }

  update(clock: number) {
    const tick = Math.floor(clock * 2)
    if (tick === this.lastTick) return
    this.lastTick = tick
    this.panels?.update(clock)
    for (const [i, head] of this.heads.entries()) {
      const aspect = aspects[signalColor(head.phase, clock)]
      this.transform.makeRotationY(-head.yaw).setPosition(head.x, head.base + aspect.y * 1.22, head.z)
      this.bulbs.setMatrixAt(i, this.transform)
      this.bulbs.setColorAt(i, aspect.color)
    }
    this.bulbs.instanceMatrix.needsUpdate = true
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true
  }
}
