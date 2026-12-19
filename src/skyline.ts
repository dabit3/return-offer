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

function panels(glass: boolean, dusk: { value: number }) {
  const random = randomSource(445)
  const material = paintedSurface(512, 512, ctx => {
    ctx.scale(.5, .5)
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
  material.onBeforeCompile = shader => {
    shader.uniforms.dusk = dusk
    shader.fragmentShader = 'uniform float dusk;\n' + shader.fragmentShader
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        if (dusk > .001) {
          vec2 panel = vMapUv * vec2(16.,8.);
          vec2 id = floor(panel);
          vec2 cell = fract(panel);
          float circuit = fract(52.9829189 * fract(dot(id,vec2(.06711,.00584))));
          float occupied = smoothstep(.34,.8,circuit + .19*dusk);
          vec2 footprint = fwidth(panel);
          vec2 edge = min(cell-vec2(.092,.16),vec2(${glass ? '.954,.938' : '.716,.727'})-cell);
          vec2 rim = smoothstep(-footprint,footprint,edge);
          float mask = mix(occupied * rim.x * rim.y,.23,smoothstep(.16,1.1,max(footprint.x,footprint.y)));
          totalEmissiveRadiance += vec3(1.,.63,.29) * (2.15 * dusk * mask);
        }
      `)
  }
  material.customProgramCacheKey = () => glass ? 'twilight-glass' : 'twilight-quartz'
  return material
}

function salesforce(dusk: { value: number }) {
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
  // The silver screen rounds inward at the roof instead of ending in a flat cut.
  const crown = (y: number, offset = 0) => ring(y, offset - 3.9 * T.MathUtils.smoothstep(y, 308, 326))
  for (let i = 0; i < 22; i++) {
    const y = 293 + i * 1.5
    bands.band(crown(y, .34), crown(y + .68, .34), 80, 0, 1)
    wall.band(crown(y, -.29), crown(y + 1.5, -.29), 80, i, .32)
  }
  bands.band(crown(325.75, .34), crown(326, -1.6), 80, 0, 1)
  for (const [x, , z] of columns) {
    frame.tube([x, -2, z], [x, 10, z], podium.post, edge)
    frame.cylinder([x, 9.49, z], .45, .3, 0x858f92)
  }
  frame.cylinder([0, 325.2, 0], 13.6, 1.4, 0x899aa4)
  const tower = frame.build()
  tower.add(wall.build(panels(true, dusk)), bands.build(new T.MeshStandardMaterial({ color: edge, metalness: .27 })))
  return tower
}

function transamerica(dusk: { value: number }) {
  const wall = new CurtainWall()
  const crown = new CurtainWall()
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
    crown.band(row(194.78, 5.46), row(259, .27), 1, 0, 1)
    for (let i = -4; i <= 4; i++) {
      edge.beam(point(side, i * 1.23, 194.8, 5.51), point(side, i * .059, 259, .29), .21, quartz)
    }
  }
  for (const sign of [-1, 1]) {
    edge.box([13.52 * sign, 137, 0], [6.5, 108, 7.9], quartz)
    edge.box([16.78 * sign, 137, 0], [1.03, 101, 3.65], 0xbcb8af)
    edge.box([13.52 * sign, 191.3, 0], [6.75, .6, 8.15], quartz)
  }
  edge.box([0, pyramid.soffit + .725, 0], [49.5, 1.45, 49.5], quartz)
  edge.cylinder([0, 259.5, 0], .5, 1.8, 0xb7bac0)
  const tower = edge.build()
  tower.add(wall.build(panels(false, dusk)), crown.build(new T.MeshStandardMaterial({ color: 0xcfc7b8, roughness: .67 })))
  return tower
}

export function downtown(city: City, dusk: { value: number }) {
  const group = new T.Group()
  for (const block of city.towers.values()) {
    for (const b of block) {
      if (b.code !== 2 && b.code !== 3) continue
      const tower = b.code === 2 ? salesforce(dusk) : transamerica(dusk)
      const { x, z, yaw } = towerPose(b)
      tower.position.set(x, city.ground(b), z)
      tower.rotation.y = yaw
      group.add(tower)
    }
  }
  return group
}
