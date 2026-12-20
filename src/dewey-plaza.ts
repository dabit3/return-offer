import * as T from 'three'
import type { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { randomSource } from './math'
import { placeBatch, Scenery } from './scenery'

const palms = [[-14, -12], [14, -12], [-14, 8], [14, 8]]
const benches = [[-14, -5], [14, -5], [-14, 5], [14, 5]]
export const plazaModels = ['fanpalm', 'benchiron'] as const
export const isDeweyPlaza = (site: Site) => site.models.some(([model]) => model === 'dewey')

export function spatialFounder() {
  return new LandmarkFounder({ x: 3736, z: -3091.4 }, { x: 3734.8, z: -3089.3 }, {
    id: 'union-square-dewey-plaza', name: 'Union Square Dewey Monument', area: 'Downtown · Union Square',
    keywords: 'Dewey granite column plaza palms AR goggles spatial commerce visionary founder',
    pitch: .02,
  }, 'Spatial-Commerce Visionary Founder', 'Union Square · The passthrough flagship', [
    'Nobody needs physical storefronts when you can browse a $480 hoodie in 120Hz passthrough.',
    'Our fitting rooms use spatial anchors. The hoodie fits every body except the one you’re wearing.',
    'We replaced the checkout queue with an immersive queue. It’s the same wait, but now we can charge for depth.',
  ])
}

export function deweyObstacles(site: Site, collision: Collision) {
  const [, x, , z, width, height, depth, yaw] = site.models.find(([model]) => model === 'dewey')!
  collision.objects.add({ x, z, yaw: -yaw, radius: width / 2, halfLength: depth / 2, height })
  for (const [dx, dz] of palms) {
    collision.objects.add({ x: x + dx, z: z + dz, yaw: 0, radius: .95, halfLength: .95, height: 8 })
  }
  for (const [dx, dz] of benches) {
    collision.objects.add({ x: x + dx, z: z + dz, yaw: 0, radius: .41, halfLength: .87, height: .99 })
  }
}

function goggles(actor: Actor) {
  const head = actor.model.getObjectByName('Head')!
  const visor = new Scenery()
  visor.box([0, 0, .1], [19.5, 7.6, 5.2], '#d5d2df')
  visor.box([0, .05, 2.9], [18.5, 6.3, 1.25], '#202e40')
  visor.beam([-9.65, .8, 1.8], [-9.1, 1.1, -10.2], 1.7, '#343745', 2.3)
  visor.beam([9.65, .8, 1.8], [9.1, 1.1, -10.2], 1.7, '#343745', 2.3)
  for (const x of [-6.2, 6.2]) visor.sphere([x, -.6, 3.62], [1.05, 1.05, .5], '#76d1e5')
  const headset = visor.build(undefined, false)
  headset.position.fromArray(head.userData.eyes ?? [0, 13.37, 10.58])
  headset.position.z += 1.7
  headset.rotation.x = -.09
  head.add(headset)
}

function granite(city: City, x: number, z: number) {
  const positions: number[] = [], colors: number[] = []
  const random = randomSource(1903)
  const color = new T.Color()
  const tile = 1.6
  const bevel = .018
  for (let i = -9; i < 9; i++) for (let j = -9; j < 9; j++) {
    color.setHex(i === -9 || i === 8 || j === -9 || j === 8 ? 0x918278 : 0xa9a09a)
    color.multiplyScalar(.85 + random() * .22)
    const left = i * tile + bevel, right = (i + 1) * tile - bevel
    const north = j * tile + bevel, south = (j + 1) * tile - bevel
    for (const [dx, dz] of [[left, north], [left, south], [right, north], [right, north], [left, south], [right, south]]) {
      positions.push(x + dx, city.height(x + dx, z + dz) + .048, z + dz)
      colors.push(color.r, color.g, color.b)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function uplight(material: T.MeshStandardMaterial, center: T.Vector3, dusk: { value: number }) {
  material.onBeforeCompile = shader => {
    shader.uniforms.plazaCenter = { value: center }
    shader.uniforms.plazaDusk = dusk
    shader.vertexShader = 'varying vec3 plazaWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 plazaPoint = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        plazaPoint = instanceMatrix * plazaPoint;
      #endif
      plazaWorld = (modelMatrix * plazaPoint).xyz;
      #include <project_vertex>
    `)
    shader.fragmentShader = 'uniform vec3 plazaCenter; uniform float plazaDusk; varying vec3 plazaWorld;\n'
      + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec3 p = plazaWorld - plazaCenter;
        vec2 l = abs(p.xz);
        float floorGlow = 1. - smoothstep(.13, 2.75, distance(l, vec2(3.4)));
        float shaftGlow = smoothstep(0., 2.5, p.y) * (1. - smoothstep(6., 23., p.y))
          * (1. - smoothstep(2.6, 5.2, length(l)));
        totalEmissiveRadiance += vec3(1., .46, .14) * (.16 + plazaDusk * .72) *
          (floorGlow * .57 + shaftGlow * .65);
      `)
  }
}

export function buildDeweyPlaza(root: T.Group, site: Site, assets: Assets, city: City, encounter: LandmarkFounder,
  dusk: { value: number }) {
  const [, x, , z] = site.models.find(([model]) => model === 'dewey')!
  const center = new T.Vector3(x, city.height(x, z), z)
  const materials = new Map<T.Material, T.Material>()
  root.traverse(node => {
    if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial)) return
    let lit = materials.get(node.material)
    if (!lit) {
      const material = node.material.clone()
      uplight(material, center, dusk)
      materials.set(node.material, lit = material)
    }
    node.material = lit
  })
  const paving = new T.MeshStandardMaterial({ vertexColors: true, roughness: .96 })
  uplight(paving, center, dusk)
  const apron = new T.Mesh(granite(city, x, z), paving)
  apron.receiveShadow = true
  root.add(apron)
  const stone = new Scenery()
  const bulbs = new Scenery()
  for (const [dx, dz] of palms) {
    stone.cylinder([x + dx, city.height(x + dx, z + dz) + .13, z + dz], .95, .27, '#82746b')
  }
  for (const dx of [-3.4, 3.4]) for (const dz of [-3.4, 3.4]) {
    const y = city.height(x + dx, z + dz) + .046
    stone.cylinder([x + dx, y + .045, z + dz], .24, .09, '#423934')
    bulbs.cylinder([x + dx, y + .094, z + dz], .16, .015, '#ffbd76')
  }
  root.add(stone.build(undefined, false), bulbs.build(new T.MeshBasicMaterial({ color: new T.Color(2.25, 1.4, .75) }), false))
  const furniture = new T.Group()
  furniture.position.set(x - 14, 0, z - 12)
  root.add(furniture)
  const node = new T.Object3D()
  for (const [name, points, size] of [[plazaModels[0], palms, 8], [plazaModels[1], benches, .94]] as const) {
    const models = points.map(([dx, dz], i) => {
      const y = city.height(x + dx, z + dz)
      node.position.set(dx + 14, y + (name === 'fanpalm' ? .15 : .05), dz + 12)
      node.rotation.y = name === 'fanpalm' ? i * 1.8 : dx > 0 ? Math.PI : 0
      node.scale.setScalar(size)
      node.updateMatrix()
      return node.matrix.clone()
    })
    placeBatch(furniture, assets.object(name, 1, true), models, name === 'fanpalm')
  }
  root.updateMatrixWorld(true)
  for (const child of root.children) child.traverse(node => {
    node.matrixAutoUpdate = false
    node.matrixWorldAutoUpdate = false
  })
  return encounter.build(root, assets, city, 'juno', 0x573d81, { decorate: goggles })
}
