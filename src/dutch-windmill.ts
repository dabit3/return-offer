import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { randomSource } from './math'
import { freezeScenery, Scenery, type XYZ } from './scenery'

export const isDutchWindmill = (site: Site) => site.name === 'Dutch Windmill'

const origin = { x: -5234.625, z: -1160.125 }
const yaw = -1.07
const title = 'Wind-Tokenized DePIN Founder'

export function windTokenFounder() {
  return new LandmarkFounder({ x: -5248, z: -1156 }, { x: -5250, z: -1154.5 }, {
    id: 'ggp-dutch-windmill', name: title, area: 'Golden Gate Park',
    keywords: 'Dutch Windmill Tulip Garden Ocean Beach DePIN',
  }, title, 'Golden Gate Park · Dutch Windmill & Tulip Garden', [
    'We put a 1903 windmill on the blockchain. Every gust mints you a token. On paper it’s worth $120M. It can’t charge my phone.',
    'The windier it gets, the more your vote counts. Nobody’s told the Parks Department there’s a vote.',
    'We’re decentralizing energy production by putting one antique windmill on six different chains.',
  ])
}

function tower(dusk: { value: number }) {
  const body = new Scenery()
  const course = (bottom: number, top: number, r0: number, r1: number, color: number) =>
    body.solid(new T.CylinderGeometry(r1, r0, 1, 8), [0, (bottom + top) / 2, 0], [1, top - bottom, 1], color, -yaw)
  course(-1.1, .8, 8, 8, 0x847970)
  course(.8, 10.2, 7.84, 6.45, 0xa95e4c)
  course(10.05, 10.55, 6.72, 6.68, 0xb0a18e)
  course(10.55, 24.6, 6.5, 4.3, 0x615049)
  course(24.3, 24.9, 4.57, 4.57, 0xdfd6be)
  course(24.9, 27.4, 4.58, 4.33, 0x69534c)
  course(27.4, 30.3, 4.38, 2.86, 0x4f403b)
  course(30.3, 32.1, 2.86, .72, 0x433735)
  body.sphere([0, 32.1, 0], [.75, .32, .75], 0x403734)
  body.cylinder([0, 32.72, 0], .092, 1.34, 0x47392f)
  body.beam([-1.05, 33.25, 0], [1.08, 33.25, 0], .10, 0x47392f)
  body.box([.72, 33.48, 0], [.76, .43, .07], 0x715449)

  const trim = new Scenery()
  const ivory = 0xe0d1af
  trim.box([0, 1.9, 7.51], [2.55, 3.8, .66], ivory)
  trim.box([0, 1.71, 7.87], [1.97, 3.36, .12], 0x314b3e)
  trim.box([0, 3.87, 7.64], [2.87, .26, .89], 0xc9af86)
  for (const x of [-.52, -.18, .18, .52]) trim.box([x, 1.71, 7.95], [.035, 3.36, .07], 0x172d27)
  for (const [y, z, w, h] of [[6.9, 6.55, 1.54, 2.18], [15, 5.46, 1.35, 1.83], [21.3, 4.52, 1.19, 1.63]]) {
    trim.box([0, y, z], [w, h, .6], ivory)
    trim.box([0, y, z + .32], [w - .24, h - .24, .067], 0x291d1a)
    trim.box([0, y, z + .38], [.10, h - .2, .057], ivory)
    trim.box([0, y + .1, z + .38], [w - .2, .10, .057], ivory)
    trim.box([0, y - h / 2, z + .18], [w + .27, .18, .88], 0xc9af86)
  }
  for (const x of [-1.3, 1.3]) trim.box([x, 25.93, 4.26], [.63, .99, .33], 0xcab78d)
  trim.cylinder([0, 24.8, 4.33], .71, 1.2, 0x5b3d2b)
  const facade = new T.MeshLambertMaterial({ vertexColors: true })
  facade.onBeforeCompile = shader => {
    shader.uniforms.millDusk = dusk
    shader.vertexShader = 'varying vec3 vMill;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvMill = position;')
    shader.fragmentShader = 'varying vec3 vMill; uniform float millDusk;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float angle = atan(vMill.x, vMill.z + .0001);
      vec2 tile = vec2(angle * (vMill.y < 10.05 ? 37. : 46.), vMill.y / (vMill.y < 10.05 ? .34 : .40));
      tile.x += mod(floor(tile.y), 2.) * .5;
      vec2 edge = abs(fract(tile) - .5);
      vec2 aa = max(fwidth(tile), vec2(.001));
      vec2 joint = smoothstep(vec2(.44) - aa * .5, vec2(.48) + aa * .5, edge);
      float grain = fract(sin(dot(floor(tile), vec2(19.2, 71.7))) * 43758.54);
      float laid = mix(.86 + .23 * grain - max(joint.x,joint.y) * .32, 1., clamp(max(aa.x,aa.y), 0., 1.));
      if ((vMill.y > .8 && vMill.y < 10.05) || (vMill.y > 10.55 && vMill.y < 24.3) || vMill.y > 27.4) {
        diffuseColor.rgb *= laid;
      }
      float wash = exp(-abs(vMill.x * .27)) * exp(-abs(vMill.y - 4.) * .13) * smoothstep(2., 7., vMill.z);
      totalEmissiveRadiance += diffuseColor.rgb * wash * vec3(1.8, .76, .23) * (.1 + millDusk);
    `)
  }
  const shell = body.buildMerged([], facade)
  shell.castShadow = shell.receiveShadow = true
  const frames = trim.buildMerged()
  frames.castShadow = frames.receiveShadow = true
  return new T.Group().add(shell, frames)
}

function sails() {
  const wood = new Scenery()
  const iron = 0x40372e, oak = 0xb58b5d, silvered = 0xdbc295
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 2 * i, c = Math.cos(a), s = Math.sin(a)
    const at = (x: number, y: number, z = 0): XYZ => [c * x - s * y, s * x + c * y, z]
    wood.beam(at(0, .35), at(0, 16.15), .47, oak, .40)
    const left = (y: number) => -.52 - y * .014
    const right = (y: number) => 2.1 + y * .105
    wood.beam(at(left(4.6), 4.6, .2), at(left(15.9), 15.9, .2), .17, silvered)
    wood.beam(at(right(4.6), 4.6, .2), at(right(15.9), 15.9, .2), .17, silvered)
    for (const f of [.26, .54, .78]) {
      const x = (y: number) => left(y) + (right(y) - left(y)) * f
      wood.beam(at(x(4.6), 4.6, .22), at(x(15.9), 15.9, .22), .105, silvered)
    }
    for (let j = 0; j <= 19; j++) {
      const y = 4.6 + j / 19 * 11.3
      wood.beam(at(left(y), y, .19), at(right(y), y, .19), j % 5 === 0 ? .17 : .10, j % 3 ? oak : silvered)
    }
    wood.beam(at(0, 1.8, -.46), at(0, 6.6, -.46), .25, iron)
  }
  wood.solid(new T.CylinderGeometry(.78, .85, 1, 12), [0, 0, .05], [1, 1.35, 1], iron, 0, Math.PI / 2)
  wood.sphere([0, 0, .72], [.48, .48, .22], oak)
  const mesh = wood.buildMerged()
  mesh.name = 'Wooden lattice sails'
  return mesh
}

function tulipGarden(city: City) {
  const earth = new Scenery(), flowers = new Scenery()
  const sprout = new T.OctahedronGeometry(1)
  const random = randomSource(1903)
  const colors = [0xff325e, 0xffd22f, 0xfb843b, 0xbc53cf, 0xff7398, 0xffebbf]
  for (const [cx, cz, rx, rz] of [[-5252, -1163, 4.2, 2.8], [-5245, -1169, 3.7, 2.4], [-5238, -1173, 3.6, 2.6],
    [-5224, -1169, 3.2, 2.5], [-5224, -1150, 3.3, 2.4], [-5227, -1143, 3.5, 2.5], [-5251, -1147, 3.8, 2.2]]) {
    const height = (x: number, z: number) => city.height(cx + x, cz + z)
    const step = Math.PI * 2 / 28
    for (let i = 0; i < 28; i++) {
      const x = rx * Math.cos(i * step), z = rz * Math.sin(i * step)
      const nx = rx * Math.cos((i + 1) * step), nz = rz * Math.sin((i + 1) * step)
      earth.beam([cx + x, height(x, z) + .11, cz + z], [cx + nx, height(nx, nz) + .11, cz + nz], .21, 0x756652, .24)
    }
    for (let i = 0; i < 155; i++) {
      const a = random() * Math.PI * 2, r = Math.sqrt(random()) * .95
      const x = rx * r * Math.cos(a), z = rz * r * Math.sin(a)
      const y = height(x, z), h = .27 + random() * .34
      const px = cx + x, pz = cz + z
      const color = colors[(Math.floor((x / rx + 1) * 2.4) + Math.round(-cz)) % colors.length]
      flowers.solid(sprout, [px, y + h * .5, pz], [.03, h * .53, .03], 0x47682f)
      flowers.solid(sprout, [px + .065, y + h * .39, pz], [.073, h * .45, .039], 0x507237, a, 0, -.56)
      flowers.solid(sprout, [px - .056, y + h * .48, pz], [.065, h * .41, .04], 0x698746, a, 0, .56)
      flowers.solid(sprout, [px, y + h, pz], [.115, .136, .106], color, a)
    }
  }
  const plants = flowers.build(new T.MeshLambertMaterial(), false)
  for (const mesh of plants.children) mesh.receiveShadow = false
  return new T.Group().add(earth.buildMerged(), plants)
}

export function buildDutchWindmill(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder, dusk: { value: number }) {
  const stage = new T.Group()
  stage.position.set(origin.x, city.ground(origin), origin.z)
  stage.rotation.y = yaw
  root.add(stage)
  const staticTower = tower(dusk), garden = tulipGarden(city)
  stage.add(staticTower)
  root.add(garden)
  freezeScenery(staticTower)
  freezeScenery(garden)
  const rotor = sails()
  rotor.position.set(0, 24.8, 6.13)
  stage.add(rotor)
  const animateFounder = founder.build(root, assets, city, 'gabe', 0x697b49, { lightweight: true })
  return (time: number, point: { x: number, z: number }) => {
    rotor.rotation.z = .29 - time * .55
    garden.visible = Math.hypot(point.x - origin.x, point.z - origin.z) < 145
    animateFounder(time, point)
  }
}
