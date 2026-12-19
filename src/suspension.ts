import * as T from 'three'
import type { Car } from './assets'
import type { City } from './city'
import { clamp } from './math'

const patches = new Map<Car, T.MeshBasicMaterial>()

// One footprint per model. The compact contact shadows at each tire remain
// visible when the car is already in the shade of a tall building.
function contactShade(kind: Car, width: number, length: number, axles: T.Object3D[]) {
  const cached = patches.get(kind)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.translate(128, 256)
  ctx.scale(256 / width, 512 / length)
  function spot(x: number, z: number, rx: number, rz: number) {
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(rx, rz)
    const gradient = ctx.createRadialGradient(0, 0, .15, 0, 0, 1)
    gradient.addColorStop(0, 'rgba(5,5,6,.91)')
    gradient.addColorStop(.5, 'rgba(6,6,7,.68)')
    gradient.addColorStop(1, 'rgba(8,8,9,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  spot(0, 0, width * .463, length * .48)
  for (const { position: p } of axles) spot(p.x, p.z, p.y * .94, p.y * 1.48)
  const material = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false,
  })
  patches.set(kind, material)
  return material
}

export class Suspension {
  readonly shadow: T.Mesh<T.PlaneGeometry>
  private wheels: { pivot: T.Object3D, radius: number }[]
  private point = new T.Vector3()

  constructor(kind: Car, width: number, length: number, axles: T.Object3D[]) {
    this.wheels = axles.map(pivot => ({ pivot, radius: pivot.position.y }))
    const plane = new T.PlaneGeometry(width, length, 6, 10).rotateX(-Math.PI / 2)
    const position = plane.getAttribute('position') as T.BufferAttribute
    position.setUsage(T.DynamicDrawUsage)
    this.shadow = new T.Mesh(plane, contactShade(kind, width, length, axles))
  }

  roll(travel: number, steering: number) {
    for (const { pivot, radius } of this.wheels) {
      const steer = pivot.name[4] === 'F' ? -steering : 0
      pivot.rotation.set(pivot.rotation.x - travel / radius, steer, 0, 'YXZ')
    }
  }

  align(city: City, root: T.Object3D) {
    // The road and curb are triangle meshes. A single tangent plane through
    // the chassis misses the contact points when the grade changes.
    root.updateMatrix()
    const ground = (x: number, z: number) => {
      const p = this.point.set(x, 0, z).applyMatrix4(root.matrix)
      return (city.ground(p) - p.y) * root.matrix.elements[5]
    }
    for (const { pivot, radius } of this.wheels) {
      const p = pivot.position
      p.y = radius + clamp(ground(p.x, p.z), -.135, .135) - .004
    }
    const position = this.shadow.geometry.attributes.position
    for (let i = 0; i < position.count; i++) {
      position.setY(i, ground(position.getX(i), position.getZ(i)) + .024)
    }
    position.needsUpdate = true
  }
}
