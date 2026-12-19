import * as T from 'three'
import type { Assets } from './assets'
import { randomSource } from './math'
import { surface } from './residence'
import { label, Scenery } from './scenery'

// Recessed pads, flush with the aisle to within a centimetre.
export const mat = 0.015
export const faceZ = -11.738

// A traverse on the vertical face. (x, y) are measured from the centre
// of the wall and the top of the crash pad, in metres.
export const traverse = [
  [-0.43, 0.21], [0.23, 0.38], [-0.34, 1.36], [0.27, 1.69],
  [0.54, 2.12], [-0.01, 0.95], [0.1, 2.32], [0.54, 1.32],
  [-0.46, 2.58], [0.24, 2.88], [-0.25, 2.01], [0.49, 3.33],
  [-0.19, 2.36], [-0.16, 3.67], [0.29, 3.98],
]

function resin(shape: number) {
  const geometry = new T.IcosahedronGeometry(1, 2)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const radius = 0.89 + Math.sin(x * 4 + shape + y * 2) * 0.087 + Math.cos(y * 5 - z * 2) * 0.033
    const lip = y > 0 ? Math.pow(y, 3) * (shape === 1 ? 0.57 : 0.22) : 0
    p.setXYZ(i, x * radius, y * radius + x * x * 0.093, Math.max(-0.47, z) * radius - lip)
  }
  geometry.computeVertexNormals()
  return geometry
}

function grade(name: string, color: string) {
  return label(0.22, 0.128, 168, (c, w, h) => {
    c.fillStyle = '#161f25'
    c.fillRect(0, 0, w, h)
    c.fillStyle = color
    c.fillRect(0, 0, 28, h)
    c.fillStyle = '#faf4dc'
    c.font = 'bold 56px Inter'
    c.fillText(name, 55, 69)
  })
}

export function boulders(assets: Assets) {
  const wall = new T.Group()
  const wood = new Scenery(), steel = new Scenery()
  const seed = randomSource(2746)
  const routes = ['#df4634', '#21252a', '#f4a827', '#087d8c', '#7b427d']
  const molds = [resin(0), resin(1), resin(2)]
  const pieces: { matrix: T.Matrix4, color: string }[][] = molds.map(() => [])
  const node = new T.Object3D()
  const width = 2.62
  for (let n = 0; n < routes.length; n++) {
    const pitch = [0.24, 0.105, 0, 0.18, 0.055][n]
    const cx = (n - 2) * width
    const base = faceZ - 0.1 * pitch
    const color = routes[n]
    const panel = new T.Group()
    panel.position.set(cx, mat, base)
    panel.rotation.x = pitch
    wall.add(panel)
    for (let x = 0; x < 2; x++) {
      for (let y = 0; y < 2; y++) {
        const print = surface(assets.textures.wallply, width / 2 - 0.007, 2.421,
          [(x - 0.5) * width / 2, y * 2.428 + 1.214, 0], 0, 1.72)
        print.material.color.set(['#97bfc3', '#d8bb99', '#eee7de', '#91afa7', '#f9e3bf'][n])
        const uv = print.geometry.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + seed() * 0.07, uv.getY(i) * 0.5 + n * 0.17)
        panel.add(print)
      }
    }
    const depth = 0.12 + Math.sin(pitch) * 4.85
    // End caps close the exposed sides where two panels have different slopes.
    for (const side of [-1, 1]) {
      const cap = new T.BufferGeometry()
      const x = cx + side * (width / 2 - 0.012)
      const back = faceZ - 0.37
      const top = mat + Math.cos(pitch) * 4.856
      cap.setAttribute('position', new T.Float32BufferAttribute([
        x, mat, back, x, mat, base, x, top, base + Math.sin(pitch) * 4.856, x, top, back,
      ], 3))
      cap.setIndex(side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3])
      cap.computeVertexNormals()
      const edge = new T.Mesh(cap, new T.MeshStandardMaterial({ color: '#9b7756', roughness: 0.81 }))
      edge.receiveShadow = edge.castShadow = true
      wall.add(edge)
    }
    wood.box([cx, 2.584, faceZ - 0.57], [width, 5, 0.777], '#322a25')
    wood.box([cx, 2.609, base + Math.sin(pitch) * 2.428 - 0.041], [width, 4.865, 0.072], '#503521', 0, pitch)
    wood.box([cx, mat + 4.87 * Math.cos(pitch), faceZ + depth * 0.5 - 0.177], [width, 0.053, depth + 0.17], '#b78953')
    const reg = grade(['V4', 'V3', 'V1', 'V5', 'V2'][n], color)
    reg.position.set(-1.018, 1.14, 0.012)
    panel.add(reg)
    panel.updateMatrix()
    const here = (x: number, y: number, z: number) =>
      new T.Vector3(x, y, z).applyMatrix4(panel.matrix).toArray()
    for (let i = 0; i < 11; i++) {
      for (let j = 0; j < 20; j++) {
        const x = (i - 5.25) * 0.228 + 0.113 * (j % 2)
        const y = j * 0.239 + 0.132
        steel.sphere(here(x, y, 0), [0.009, 0.009, 0.009], '#302a23')
      }
    }
    const holds: number[][] = []
    const hold = (x: number, y: number, tint: string, size: number) => {
      const type = Math.floor(seed() * molds.length)
      holds.push([x, y])
      node.position.set(x, y, size * 0.37)
      node.rotation.set(seed() * 0.37, seed() * 0.22 - 0.11, (seed() - 0.5) * 1.52)
      node.scale.set((1 + seed() * 0.58) * size, size * 0.83, size * 0.831)
      node.updateMatrix()
      const matrix = new T.Matrix4().multiplyMatrices(panel.matrix, node.matrix)
      pieces[type].push({ matrix, color: tint })
      steel.sphere(here(x, y, size * 1.085), [0.009, 0.009, 0.009], '#524c47')
    }
    for (const [i, [x, y]] of traverse.entries()) {
      const shift = n === 2 ? 0 : Math.sin(y * 1.7 + n * 2) * 0.33
      hold(x + shift, y, color, n === 2 ? (i === 14 ? 0.161 : 0.103) : 0.051 + seed() * 0.113)
    }
    for (let k = 0; k < 53; k++) {
      const x = (seed() - 0.5) * 2.25, y = 0.17 + seed() * 4.43
      if (holds.some(([u, v]) => Math.hypot(x - u, y - v) < 0.362)) continue
      if (x < -0.72 && Math.abs(y - 1.14) < 0.27) continue
      hold(x, y, routes[(n + (x < 0 ? 3 : 2)) % 5], 0.043 + seed() * 0.108)
    }
  }
  const material = new T.MeshStandardMaterial({ roughness: 0.84 })
  pieces.forEach((set, i) => {
    const mesh = new T.InstancedMesh(molds[i], material, set.length)
    set.forEach(({ matrix, color }, j) => {
      mesh.setMatrixAt(j, matrix)
      mesh.setColorAt(j, new T.Color(color))
    })
    mesh.castShadow = mesh.receiveShadow = true
    wall.add(mesh)
  })
  for (let i = -2; i <= 2; i++) {
    for (let j = 0; j < 2; j++) {
      wood.box([i * width, mat - 0.11, -10.783 + j * 2.25], [width - 0.014, 0.22, 2.241], '#474c4e')
    }
  }
  wall.add(wood.build(), steel.build(undefined, false))
  return wall
}
