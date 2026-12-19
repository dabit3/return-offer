import * as T from 'three'
import type { City } from './city'
import { paintedSurface, Scenery } from './scenery'
import type { XYZ } from './scenery'
import { randomSource } from './math'
import { columns, podium, pyramid, salesforceRing as ring, towerPose } from './tower-bases'

// A continuous skin between two perimeter rings. Texture coordinates
// count panels and floors so panes don't stretch at a taper or a setback.
class CurtainWall {
  private vertices: number[] = []
  private faces: number[] = []
  private uv: number[] = []

  band(bottom: XYZ[], top: XYZ[], panels: number, floor: number, floors: number) {
    const offset = this.vertices.length / 3
    for (let i = 0; i < bottom.length; i++) {
      this.vertices.push(...bottom[i], ...top[i])
      const u = panels * i / (bottom.length - 1)
      this.uv.push(u, floor, u, floor + floors)
      const j = offset + i * 2
      if (i) this.faces.push(j - 2, j - 1, j, j, j - 1, j + 1)
    }
  }

  build(material: T.MeshStandardMaterial) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geometry.setIndex(this.faces)
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }
}

function panels(glass: boolean) {
  const random = randomSource(445)
  const material = paintedSurface(1024, 1024, ctx => {
    ctx.fillStyle = glass ? '#91a8b2' : '#e0dace'
    ctx.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 16; i++) {
      const x = i * 64
      for (let j = 0; j < 8; j++) {
        const y = j * 128
        const reflection = ctx.createLinearGradient(0, y, 0, y + 128)
        reflection.addColorStop(0, glass ? '#98b9ca' : '#596471')
        reflection.addColorStop(.85, glass ? '#486375' : '#1d2432')
        ctx.fillStyle = reflection
        ctx.fillRect(x + 2, y + 8, glass ? 60 : 44, glass ? 110 : 77)
        ctx.fillStyle = 'rgba(20,32,45,.6)'
        ctx.fillRect(x, y + 6, 64, 5)
        ctx.fillRect(x + 2, y + 10, 4, glass ? 105 : 74)
        ctx.fillStyle = `rgba(229,225,210,${.07 + random() * .18})`
        ctx.fillRect(x + 6, y + 11, glass ? 56 : 40, 8 + 62 * random())
        if (!glass) {
          ctx.fillStyle = '#b5aea2'
          ctx.fillRect(x + 47, y, 5, 128)
          ctx.fillStyle = '#fbf8ea'
          ctx.fillRect(x + 52, y, 9, 128)
        }
      }
    }
  })
  material.map!.wrapS = material.map!.wrapT = T.RepeatWrapping
  material.map!.repeat.set(1 / 16, 1 / 8)
  material.metalness = glass ? .46 : .06
  material.roughness = glass ? .17 : .56
  return material
}

function salesforce() {
  const wall = new CurtainWall()
  const bands = new CurtainWall()
  const frame = new Scenery()
  const edge = 0xbac4c9
  bands.band(ring(podium.soffit, -2), ring(podium.soffit, .39), 84, 0, 1)
  bands.band(ring(podium.soffit, .39), ring(9.85, .39), 84, 0, 1)
  for (let i = 0; i < 61; i++) {
    const base = 10 + i * 4.64
    const panes = 112 - 4 * Math.floor(i / 8)
    wall.band(ring(base), ring(base + 4.64), panes, i, 1)
    bands.band(ring(base - .16, .39), ring(base + .23, .39), panes, i, 1)
  }
  // Perforated silver screen around the roof plant and crown.
  for (let i = 0; i < 40; i++) {
    const y = 293 + i * .825
    bands.band(ring(y, .32), ring(y + .5, .32), 80, 0, 1)
  }
  wall.band(ring(293, -.5), ring(325, -.5), 80, 0, 7)
  bands.band(ring(325, .32), ring(325, -2.5), 80, 0, 1)
  for (const [x, , z] of columns) {
    frame.tube([x, -2, z], [x, 10, z], podium.post, edge)
    frame.cylinder([x, 9.49, z], .45, .3, 0x858f92)
  }
  frame.cylinder([0, 324.5, 0], 17.3, 1.6, 0x899aa4)
  const tower = frame.build()
  tower.add(wall.build(panels(true)), bands.build(new T.MeshStandardMaterial({ color: edge, metalness: .27 })))
  return tower
}

function transamerica() {
  const wall = new CurtainWall()
  const edge = new Scenery()
  const quartz = 0xe1dacc
  const point = (side: number, x: number, y: number, z: number): XYZ => {
    const a = side * Math.PI / 2
    return [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)]
  }
  for (let side = 0; side < 4; side++) {
    const row = (y: number, half: number) => [point(side, half, y, half), point(side, -half, y, half)]
    const span = 2 * pyramid.half / pyramid.bays
    for (let i = 0; i < pyramid.bays; i++) {
      const x = -pyramid.half + i * span
      const a = point(side, x, pyramid.foot, pyramid.setback)
      const b = point(side, x + span, pyramid.foot, pyramid.setback)
      const c = point(side, x + span / 2, pyramid.apex, pyramid.setback)
      edge.beam(a, c, pyramid.brace, quartz)
      edge.beam(b, c, pyramid.brace, quartz)
    }
    const half = (h: number) => 26.1 - .106 * h
    for (let floor = 0; floor < 47; floor++) {
      const y = 14 + floor * 3.85
      wall.band(row(y, half(y)), row(y + 3.85, half(y + 3.85)), Math.round(half(y) * .96), floor, 1)
    }
    edge.beam(point(side, 24.6, 14, 24.6), point(side, 5.4, 195, 5.4), 1.15, quartz)
    for (let i = -9; i <= 9; i++) {
      edge.beam(point(side, i * .586, 194.8, 5.3), point(side, i * .029, 259, .26), .49, quartz)
    }
  }
  for (const sign of [-1, 1]) {
    edge.box([14.24 * sign, 135, 0], [5.5, 92, 7.7], quartz)
    edge.box([16.63 * sign, 137, 0], [1.2, 83, 3.6], 0xbcb8af)
  }
  edge.box([0, pyramid.soffit + .725, 0], [49.5, 1.45, 49.5], quartz)
  edge.cylinder([0, 259.5, 0], .5, 1.8, 0xb7bac0)
  const tower = edge.build()
  tower.add(wall.build(panels(false)))
  return tower
}

export function downtown(city: City) {
  const group = new T.Group()
  for (const block of city.towers.values()) {
    for (const b of block) {
      if (b.code !== 2 && b.code !== 3) continue
      const tower = b.code === 2 ? salesforce() : transamerica()
      const { x, z, yaw } = towerPose(b)
      tower.position.set(x, city.ground(b), z)
      tower.rotation.y = yaw
      group.add(tower)
    }
  }
  return group
}
