import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Assets, Prop } from './assets'
import { ghostOf } from './near-fade'

export type XYZ = [number, number, number]
const box = new T.BoxGeometry()
const post = new T.CylinderGeometry(1, 1, 1, 10)
const globe = new T.SphereGeometry(1, 12, 8)
const defaultSurface = new T.MeshStandardMaterial({ roughness: 0.78 })
const coloredSurface = new T.MeshLambertMaterial({ vertexColors: true })
const yAxis = new T.Vector3(0, 1, 0)
const zAxis = new T.Vector3(0, 0, 1)

let shadeTexture: T.CanvasTexture | undefined

export function contactTexture() {
  if (shadeTexture) return shadeTexture
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const shade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  shade.addColorStop(0, '#0c0c0d')
  shade.addColorStop(0.56, 'rgba(12,12,14,0.72)')
  shade.addColorStop(1, 'rgba(8,12,14,0)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 128, 128)
  shadeTexture = new T.CanvasTexture(canvas)
  return shadeTexture
}

interface Instance {
  color: T.Color
  matrix: T.Matrix4
}

// Without multisampling an alpha cutout steps along every leaf. Cover the
// last pixel outside the cutoff in a second, blended pass near the camera.
export function alphaFringe(material: T.Material, reach: number) {
  const cutoff = material.alphaTest.toFixed(3)
  const fringe = material.clone()
  fringe.alphaTest = 0
  fringe.transparent = true
  fringe.depthWrite = false
  // Split passes flip back-face normals differently from the opaque leaf.
  fringe.forceSinglePass = true
  const base = material.onBeforeCompile
  fringe.onBeforeCompile = (shader, renderer) => {
    base.call(fringe, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
      float slope = clamp(fwidth(diffuseColor.a), .02, ${cutoff} * .8);
      if (diffuseColor.a >= ${cutoff}) discard;
      diffuseColor.a = clamp(1. + (diffuseColor.a - ${cutoff}) / slope, 0., 1.)
        * (1. - smoothstep(${(reach * .7).toFixed(1)}, ${reach.toFixed(1)}, length(vViewPosition)));
      if (diffuseColor.a < .02) discard;
    `)
  }
  fringe.customProgramCacheKey = () => material.customProgramCacheKey() + ':fringe'
  material.userData.fringe = fringe
}

function instances(template: T.Object3D, matrices: T.Matrix4[], shadow: boolean, near = false) {
  const group = new T.Group()
  template.traverse(part => {
    if (!(part instanceof T.Mesh)) return
    const mesh = new T.InstancedMesh(part.geometry, part.material, matrices.length)
    const transform = new T.Matrix4()
    matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, transform.multiplyMatrices(matrix, part.matrixWorld))
    })
    mesh.castShadow = shadow
    mesh.customDepthMaterial = part.material.userData.depthMaterial
    mesh.receiveShadow = true
    group.add(mesh)
    if (part.material.userData.ghost) group.add(ghostOf(mesh, part.material.userData.ghost))
    const fringe = near && part.material.userData.fringe
    if (!fringe) return
    const edge = new T.InstancedMesh(part.geometry, fringe, matrices.length)
    edge.instanceMatrix = mesh.instanceMatrix
    edge.renderOrder = 1
    edge.receiveShadow = true
    group.add(edge)
  })
  return group
}

// Switch detail in small patches so a whole block doesn't change at once.
// Trees retain their main branches after individual twigs become subpixel.
export function placeBatch(group: T.Group, template: T.Group, matrices: T.Matrix4[], shadow: boolean) {
  template.updateMatrixWorld(true)
  const distant = template.getObjectByName('distant')
  if (!distant) {
    group.add(instances(template, matrices, shadow, true))
    return
  }
  distant.removeFromParent()
  const middle = template.getObjectByName('middle')
  middle?.removeFromParent()
  const cell = middle ? 28 : 36
  const patches = new Map<number, T.Matrix4[]>()
  for (const matrix of matrices) {
    const m = matrix.elements
    const key = Math.floor(m[12] / cell) * 1024 + Math.floor(m[14] / cell)
    const patch = patches.get(key)
    if (patch) patch.push(matrix)
    else patches.set(key, [matrix])
  }
  for (const patch of patches.values()) {
    const lod = new T.LOD()
    const point = new T.Vector3()
    let size = 0
    for (const matrix of patch) {
      lod.position.add(point.setFromMatrixPosition(matrix))
      size = Math.max(size, matrix.getMaxScaleOnAxis())
    }
    lod.position.multiplyScalar(1 / patch.length)
    const level = (source: T.Object3D, distance: number, cast: boolean) => {
      const batch = instances(source, patch, cast, distance === 0)
      batch.position.copy(lod.position).negate()
      lod.addLevel(batch, distance, 0.08)
    }
    level(template, 0, shadow)
    if (middle) level(middle, Math.min(52, 23 + size), shadow)
    const small = size < 1.35
    level(distant, small ? 31 : size < 4 ? 46 : 78, shadow && !small)
    if (small) lod.addLevel(new T.Group(), 87, 0.1)
    group.add(lod)
  }
}

// All sizes are in metres. Keep the GLB's own transforms and share its geometry across tiles.
export class ModelBatch {
  private matrices = new Map<Prop, T.Matrix4[]>()
  private node = new T.Object3D()

  add(name: Prop, position: XYZ, height: number, yaw: number, breadth = 1, pitch = 0, roll = 0) {
    let transforms = this.matrices.get(name)
    if (!transforms) {
      transforms = []
      this.matrices.set(name, transforms)
    }
    this.node.position.set(...position)
    this.node.rotation.set(pitch, yaw, roll, 'YXZ')
    this.node.scale.set(height * breadth, height, height * breadth)
    this.node.updateMatrix()
    transforms.push(this.node.matrix.clone())
  }

  build(assets: Assets) {
    const group = new T.Group()
    for (const [name, transforms] of this.matrices) {
      placeBatch(group, assets.object(name, 1, true), transforms, true)
    }
    return group
  }
}

// Batch repeated solid details by shape to keep street furniture and steelwork inexpensive.
export class Scenery {
  private shapes = new Map<T.BufferGeometry, Instance[]>()
  private node = new T.Object3D()

  private add(shape: T.BufferGeometry, color: T.ColorRepresentation) {
    let instances = this.shapes.get(shape)
    if (!instances) {
      instances = []
      this.shapes.set(shape, instances)
    }
    this.node.updateMatrix()
    instances.push({ matrix: this.node.matrix.clone(), color: new T.Color(color) })
  }

  box(position: XYZ, size: XYZ, color: T.ColorRepresentation, yaw = 0, pitch = 0, roll = 0) {
    this.solid(box, position, size, color, yaw, pitch, roll)
  }

  solid(shape: T.BufferGeometry, position: XYZ, size: XYZ, color: T.ColorRepresentation,
    yaw = 0, pitch = 0, roll = 0) {
    this.node.position.set(...position)
    this.node.scale.set(...size)
    this.node.rotation.set(pitch, yaw, roll, 'YXZ')
    this.add(shape, color)
  }

  sphere(position: XYZ, size: XYZ, color: T.ColorRepresentation) {
    this.node.position.set(...position)
    this.node.scale.set(...size)
    this.node.rotation.set(0, 0, 0)
    this.add(globe, color)
  }

  cylinder(position: XYZ, radius: number, height: number, color: T.ColorRepresentation) {
    this.node.position.set(...position)
    this.node.scale.set(radius, height, radius)
    this.node.rotation.set(0, 0, 0)
    this.add(post, color)
  }

  beam(a: XYZ, b: XYZ, width: number, color: T.ColorRepresentation, height = width) {
    const direction = new T.Vector3(...b).sub(new T.Vector3(...a))
    this.node.position.set(...a).addScaledVector(direction, 0.5)
    this.node.scale.set(width, height, direction.length())
    this.node.quaternion.setFromUnitVectors(zAxis, direction.normalize())
    this.add(box, color)
  }

  tube(a: XYZ, b: XYZ, radius: number, color: T.ColorRepresentation) {
    const direction = new T.Vector3(...b).sub(new T.Vector3(...a))
    this.node.position.set(...a).addScaledVector(direction, 0.5)
    this.node.scale.set(radius, direction.length(), radius)
    this.node.quaternion.setFromUnitVectors(yAxis, direction.normalize())
    this.add(post, color)
  }

  build(material: T.Material = defaultSurface, cast = true) {
    const group = new T.Group()
    for (const [shape, instances] of this.shapes) {
      const mesh = new T.InstancedMesh(shape, material, instances.length)
      for (const [i, instance] of instances.entries()) {
        mesh.setMatrixAt(i, instance.matrix)
        mesh.setColorAt(i, instance.color)
      }
      mesh.castShadow = cast
      mesh.receiveShadow = true
      group.add(mesh)
    }
    this.shapes.clear()
    return group
  }

  buildMerged(geometry: T.BufferGeometry[] = [], material: T.Material = coloredSurface, solidUv?: T.Vector2) {
    const parts = [...geometry]
    for (const [shape, instances] of this.shapes) {
      for (const { matrix, color } of instances) {
        const part = shape.clone().applyMatrix4(matrix)
        part.clearGroups()
        if (solidUv) {
          const uv = part.attributes.uv
          for (let i = 0; i < uv.count; i++) uv.setXY(i, solidUv.x, solidUv.y)
        } else part.deleteAttribute('uv')
        const colors = new Float32Array(part.attributes.position.count * 3)
        for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
        part.setAttribute('color', new T.BufferAttribute(colors, 3))
        parts.push(part)
      }
    }
    this.shapes.clear()
    return new T.Mesh(mergeGeometries(parts), material)
  }
}

export function freezeScenery(root: T.Object3D) {
  root.updateWorldMatrix(true, true)
  root.traverse(node => {
    node.matrixAutoUpdate = false
    node.matrixWorldAutoUpdate = false
  })
}

// Lettered faces share a texture across streamed blocks. Each block owns
// its geometry, with a small inset to avoid bleeding from adjacent cells.
export class SignBatch {
  private positions: number[] = []
  private uvs: number[] = []
  private indices: number[] = []

  constructor(private columns: number, private rows: number) {}

  face(tile: number, corner: (x: number, y: number) => XYZ) {
    const n = this.positions.length / 3
    for (const y of [0, 1]) for (const x of [0, 1]) {
      this.positions.push(...corner(x, y))
      this.uvs.push((tile % this.columns + .01 + x * .98) / this.columns,
        1 - (Math.floor(tile / this.columns) + .99 - y * .98) / this.rows)
    }
    this.indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3)
  }

  build(group: T.Group, material: () => T.Material) {
    if (!this.indices.length) return
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, material())
    mesh.receiveShadow = true
    group.add(mesh)
  }
}

export function paintedSurface(
  width: number, height: number, paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  paint(ctx, canvas.width, canvas.height)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return new T.MeshStandardMaterial({ map, alphaTest: 0.4, roughness: 0.76 })
}

export function label(
  width: number, height: number, pixels: number, paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const mat = paintedSurface(pixels, Math.round(pixels * height / width), paint)
  const mesh = new T.Mesh(new T.PlaneGeometry(width, height), mat)
  mesh.receiveShadow = true
  return mesh
}
