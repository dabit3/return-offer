import * as T from 'three'
import { Actor } from './actors'
import type { Assets, Character, Prop } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { label, ModelBatch, Scenery } from './scenery'
import type { XYZ } from './scenery'

const visitors: [Character, number, number, number, string][] = [
  ['nik', 3407.2, -5426.1, -1.37, 'talk'],
  ['joy', 3405.9, -5426.2, 1.32, 'text'],
  ['toni', 3409.6, -5429.5, -0.14, 'text'],
  ['lou', 3434.2, -5426.4, -0.39, 'idle'],
  ['max', 3437.7, -5423.8, -0.32, 'idle'],
  ['kyle', 3438.6, -5423.6, -0.51, 'talk'],
  ['kim', 3466, -5423.7, 1.69, 'talk'],
  ['otto', 3467.3, -5423.5, -1.42, 'idle'],
  ['carmen', 3479.8, -5414.4, 0.4, 'idle'],
  ['isaac', 3432, -5412, 1.38, 'talk'],
  ['asha', 3433.5, -5411.8, -1.46, 'idle'],
]

function festoon(x: number, z: number, span: number, poles: Scenery, bulbs: Scenery, colors: number[], flags: number[]) {
  const y = 8.3
  const dark = 0x363732
  const steps = Math.round(span / 0.64)
  const height = (t: number) => y - 5.8 * t * (1 - t)
  poles.cylinder([x, (2.4 + y) / 2, z], 0.092, y - 2.15, dark)
  poles.cylinder([x, 2.98, z], 0.15, 1.26, dark)
  for (let i = 0; i < steps; i++) {
    const a: XYZ = [x + i * span / steps, height(i / steps), z]
    const b: XYZ = [x + (i + 1) * span / steps, height((i + 1) / steps), z]
    poles.tube(a, b, 0.016, dark)
    if (i % 2 === 0) {
      poles.cylinder([a[0], a[1] - 0.092, z], 0.021, 0.18, dark)
      bulbs.sphere([a[0], a[1] - 0.2, z], [0.067, 0.094, 0.067], 0xffcc7b)
    } else {
      flags.push(...a, ...b, a[0] + 0.43, a[1] - 0.84, z + 0.25)
      const color = new T.Color([0xb72f2a, 0xf3dcad, 0x185885, 0xe5a137][(i >> 1) % 4])
      for (let j = 0; j < 3; j++) colors.push(color.r, color.g, color.b)
    }
  }
}

export function wharf(assets: Assets, city: City, collision: Collision) {
  const root = new T.Group()
  const poles = new Scenery()
  const bulbs = new Scenery()
  const flags: number[] = []
  const colors: number[] = []
  const time = { value: 0 }
  const furniture = new ModelBatch()
  const put = (name: Prop, height: number, x: number, z: number, yaw: number, radius: number, length = radius) => {
    const y = city.height(x, z) - 0.018
    if (name === 'lamp' || name === 'bike' || name === 'chalk') {
      const prop = assets.object(name, height, true)
      prop.position.set(x, y, z)
      prop.rotation.y = yaw
      root.add(prop)
    } else furniture.add(name, [x, y, z], height, yaw)
    if (radius) collision.objects.add({ x, z, radius, halfLength: length, yaw: -yaw })
  }
  for (const z of [-5418.9, -5405.5]) {
    for (let x = 3404; x <= 3484; x += 16) {
      if (x < 3484) festoon(x, z, 16, poles, bulbs, colors, flags)
      else poles.cylinder([x, 5.33, z], 0.09, 6.1, 0x363732)
      collision.objects.add({ x, z, yaw: 0, radius: 0.16, halfLength: 0.16 })
    }
  }
  const cloth = new T.BufferGeometry()
  cloth.setAttribute('position', new T.Float32BufferAttribute(flags, 3))
  cloth.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  cloth.computeVertexNormals()
  const cotton = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  cotton.onBeforeCompile = shader => {
    shader.uniforms.elapsed = time
    shader.vertexShader = 'uniform float elapsed;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      if (gl_VertexID % 3 == 2) {
        transformed.z += sin(position.x * 1.2 + elapsed * 4.3)*0.23;
        transformed.x += cos(position.x * 0.6 + elapsed * 2.3)*0.12;
      }
    `)
  }
  const streamers = new T.Mesh(cloth, cotton)
  streamers.castShadow = true
  root.add(streamers, bulbs.build(new T.MeshBasicMaterial({ color: new T.Color(3, 2.75, 2.2) }), false))

  for (const [x, z] of [[3411, -5410], [3427, -5414], [3455, -5409], [3476, -5416], [3481, -5430]]) {
    put('canopy', 2.81, x, z, 0, 0.21)
    for (const side of [-1, 1]) put('cafe', 0.92, x + side * 1.16, z, 0.15 * side, 0.45, 0.8)
    put('bin', 1.12, x + 2.77, z + 1.25, 2.7, 0.31)
  }
  for (const [x, z] of [[3411, -5424], [3426, -5419], [3431, -5419], [3440, -5419], [3471, -5419], [3476, -5419]]) {
    put('parkbench', 0.97, x, z, -Math.PI / 2, 0.44, 0.92)
  }
  for (const x of [3416, 3447, 3471]) {
    put('kiosk', 3.44, x, -5404.7, -Math.PI / 2, 0.77)
    put('paper', 1.05, x + 1.64, -5404.5, -1.18, 0.28)
  }
  put('foodtruck', 3.03, 3398.9, -5424.9, Math.PI / 2, 1.12, 3.17)
  put('chalk', 1.19, 3401.5, -5427.4, 1.48, 0.39)
  put('kiosk', 3.49, 3404, -5433.7, 1.4, 0.77)
  put('lamp', 4.58, 3408, -5419.2, 0, 0.18)
  put('bin', 1.1, 3407.4, -5419.5, 0, 0.35)
  put('bike', 1.08, 3408.25, -5419.27, 1.69, 0.26, 0.88)
  for (const [x, z] of [[3403.8, -5422.5], [3405.3, -5429.2]]) {
    put('canopy', 2.79, x, z, 0, 0.19)
    for (const side of [-1, 1]) put('cafe', 0.96, x + side * 1.16, z, 0.38 * side, 0.46, 0.76)
  }
  put('foodtruck', 3.25, 3433, -5406.5, -Math.PI / 2, 1.12, 3.21)
  put('foodtruck', 3.25, 3469, -5411.35, Math.PI, 1.25, 3.32)
  for (let i = 0; i < 7; i++) {
    const x = 3482.1 - i * 0.73
    const z = -5467.4 + i * 8.6
    put('lamp', 4.45, x, z, Math.PI, 0.16)
    put('bin', 1.05, x + 1.09, z - 0.3, 0.55, 0.33)
  }
  const sign = label(3.95, 0.87, 768, (ctx, w, h) => {
    ctx.fillStyle = '#122c39'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffe8bd'
    ctx.font = '700 71px "Barlow Condensed"'
    ctx.fillText('PIER 39    /    WEST MARINA', 44, 111, w - 88)
  })
  sign.position.set(3478, 6.45, -5418.9)
  sign.rotation.y = -Math.PI / 2
  root.add(sign)
  for (const z of [-5420.76, -5417.04]) poles.cylinder([3478, 4.7, z], 0.086, 4.53, 0x342d25)
  root.add(poles.build(), furniture.build(assets))

  const crowd = visitors.map(([who, x, z, yaw, pose], i) => {
    const actor = new Actor(assets, who)
    actor.place(city, { x, z }, yaw)
    actor.pose(pose, 0)
    actor.animate(i * 0.37)
    collision.objects.add({ x, z, yaw, radius: 0.26, halfLength: 0.26 })
    root.add(actor.root)
    return actor
  })
  function update(t: number) {
    const dt = Math.min(0.08, t - time.value)
    time.value = t
    for (const actor of crowd) actor.animate(dt)
  }
  return { root, update }
}
