import * as T from 'three'
import { Actor, Vehicle } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, randomSource, type Point } from './math'
import { fadeNear } from './near-fade'
import { reachArm } from './reach'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'

const title = 'Dawn Patrol Surf Founder'
const center = { x: -5520, z: -1113 }
const at = (x: number, z: number) => ({ x: center.x + x, z: center.z + z })
const audience = at(2.7, 1.7)
const approach = { title, goal: 'Ocean Beach · Cold-Water Clarity', prompt: 'Hear the pitch' }

export const surfFounder: Site = { name: title, ...center, range: 100, models: [] }
export const surfFounderStop: Place = {
  id: 'surf-founder', name: title, type: 'place', area: 'Ocean Beach',
  keywords: 'Outer Sunset west coast surf wetsuit van AI-shaped Cold-Water Clarity',
  ...audience, yaw: bearing(audience, at(-.9, -.65)), pitch: -.09,
}

export const surfFounderLines: readonly Line[] = [
  'Cold-Water Clarity. It’s like a founder retreat, but the ocean is your board and it can fire you.',
  'The surfboard is AI-shaped. I told it to optimize for retention. It gave me a leash.',
  'We were going to raise a seed round, but Karl rolled in and nobody could see the deck.',
].map(text => spoken('Surf Founder', text))

export function surfFounderEncounter(player: Point & { y: number }, city: Pick<City, 'ground'>) {
  if (distance(player, center) < 4.3 && Math.abs(player.y - city.ground(center)) < 1.2) return approach
}

function wetsuit(actor: Actor) {
  const materials = new Map<T.Material, T.Material>()
  actor.model.traverse(node => {
    if (!(node instanceof T.SkinnedMesh) || !(node.material instanceof T.MeshStandardMaterial) ||
      node.material.name !== 'Material_0') return
    const original = node.material
    let neoprene = materials.get(original)
    if (!neoprene) {
      neoprene = original.clone()
      neoprene.customProgramCacheKey = () => 'surf-neoprene'
      neoprene.onBeforeCompile = shader => {
        fadeNear(shader)
        shader.vertexShader = 'varying vec3 suit;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          suit = position;
        `)
        shader.fragmentShader = 'varying vec3 suit;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          float covered = (1.-smoothstep(.58,.66,suit.y)) * (1.-smoothstep(.83,.93,abs(suit.x)));
          float seam = 1.-smoothstep(.008,.016,abs(abs(suit.x)-.16-.035*sin(suit.y*7.)));
          float panels = smoothstep(.08,.28,abs(suit.x)) * smoothstep(.02,.42,suit.y);
          vec3 rubber = mix(vec3(.014,.020,.025), vec3(.026,.071,.079), panels);
          diffuseColor.rgb = mix(diffuseColor.rgb, rubber * (.55 + .6 * length(diffuseColor.rgb)) +
            seam * vec3(.014,.025,.029), covered);
        `)
      }
      materials.set(original, neoprene)
    }
    node.material = neoprene
  })
}

function shapingStand(stage: T.Group) {
  const stand = new Scenery()
  for (const x of [-.67, .67]) {
    for (const z of [-1, 1]) stand.beam([x, .04, -.54 + .26 * z], [x, .92, -.54 + .14 * z], .045, 0x333839)
    stand.box([x, .945, -.54], [.11, .065, .47], 0x536766)
  }
  stand.beam([-.67, .58, -.54], [.67, .58, -.54], .04, 0x414742)
  const shape = new T.Shape()
  shape.moveTo(-1.06, -.135)
  shape.bezierCurveTo(-.45, -.33, .78, -.36, 1.15, 0)
  shape.bezierCurveTo(.86, .30, -.45, .33, -1.06, .135)
  shape.quadraticCurveTo(-1.13, 0, -1.06, -.135)
  const board = new T.Mesh(new T.ExtrudeGeometry(shape, {
    depth: .04, bevelSize: .018, bevelThickness: .019, bevelSegments: 2, curveSegments: 22,
  }), new T.MeshStandardMaterial({ color: 0x172729, roughness: .33, metalness: .28 }))
  board.rotation.x = -Math.PI / 2
  board.position.set(0, .99, -.54)
  board.castShadow = board.receiveShadow = true
  const sweep = new T.Shape()
  sweep.moveTo(-.14, 0)
  sweep.quadraticCurveTo(-.11, -.16, -.03, -.19)
  sweep.quadraticCurveTo(-.02, -.08, .16, 0)
  const fin = new T.Mesh(new T.ShapeGeometry(sweep), new T.MeshStandardMaterial({
    color: 0x29403e, side: T.DoubleSide, roughness: .53,
  }))
  fin.position.set(-.83, .978, -.54)
  const deck = label(1.86, .30, 512, (ctx, w, h) => {
    ctx.fillStyle = '#243133'
    ctx.beginPath()
    ctx.roundRect(0, 0, w, h, h * .48)
    ctx.fill()
    ctx.save()
    ctx.clip()
    for (let x = 0; x < w; x += 6) {
      for (let y = 0; y < h; y += 4) {
        ctx.fillStyle = (x / 6 + y / 4) % 2 ? '#303e40' : '#192426'
        ctx.fillRect(x, y, 5, 3)
      }
    }
    ctx.restore()
    ctx.fillStyle = '#aad1bf'
    ctx.font = 'bold 24px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('AI-SHAPED', .75 * w, .62 * h)
  })
  deck.rotation.x = -Math.PI / 2
  deck.position.set(0, 1.051, -.54)
  stage.add(stand.build(), board, fin, deck)
}

function parkedVan(root: T.Group, assets: Assets, city: City) {
  const van = new Vehicle(assets, 'van', false, 0x8fa7a0)
  van.place(city, at(-3.9, -2.35), -.14)
  const rack = new Scenery()
  for (const z of [-.95, .67]) {
    rack.box([0, 2.46, z], [1.63, .07, .085], 0x343a3a)
    for (const x of [-.63, .63]) rack.box([x, 2.39, z], [.12, .14, .14], 0x343a3a)
  }
  for (const x of [-.7, .7]) rack.box([x, 2.53, -.14], [.047, .065, 2.05], 0x303536)
  const graphic = label(1.32, .31, 512, (ctx, w, h) => {
    ctx.fillStyle = '#294541'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#deede0'
    ctx.textAlign = 'center'
    ctx.font = 'bold 31px monospace'
    ctx.fillText('COLD-WATER CLARITY', w / 2, 49)
    ctx.font = '18px monospace'
    ctx.fillText('OCEAN BEACH / DAWN PATROL', w / 2, 86)
  })
  graphic.rotation.y = Math.PI / 2
  graphic.position.set(1.123, 1.48, .57)
  van.body.add(rack.build(), graphic)
  root.add(van.root)
  return van
}

function surfMist(stage: T.Group) {
  const random = randomSource(781)
  const seeds = Array.from({ length: 20 }, () => [random(), random(), random()])
  const geometry = new T.BufferGeometry()
  const positions = new Float32Array(seeds.length * 3)
  const fades = new Float32Array(seeds.length)
  const points = new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage)
  const opacity = new T.BufferAttribute(fades, 1).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', points)
  geometry.setAttribute('fade', opacity)
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute float fade;
      varying float opacity;
      void main() {
        vec4 view = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(670. / -view.z, 2., 110.);
        opacity = fade;
      }`,
    fragmentShader: `
      varying float opacity;
      void main() {
        vec2 uv = (gl_PointCoord - .5) * vec2(2.,5.);
        float edge = max(0.,1.-dot(uv,uv));
        gl_FragColor = vec4(.72,.81,.84,edge*edge*opacity);
      }`,
  })
  const mist = new T.Points(geometry, material)
  mist.frustumCulled = false
  stage.add(mist)
  return (time: number) => {
    for (const [i, [phase, z, y]] of seeds.entries()) {
      const drift = (time * .043 + phase) % 1
      points.setXYZ(i, -28 + drift * 32, -.2 + y * 1.35, -10 + z * 20 + 3 * drift)
      fades[i] = .19 * Math.sin(Math.PI * drift)
    }
    points.needsUpdate = opacity.needsUpdate = true
  }
}

export function buildSurfFounder(root: T.Group, assets: Assets, city: City, collision: Collision) {
  const stage = new T.Group()
  const ground = city.ground(center)
  stage.position.set(center.x, ground, center.z)
  root.add(stage)
  shapingStand(stage)
  collision.objects.add(parkedVan(root, assets, city))
  collision.objects.add({ ...at(0, -.54), yaw: Math.PI / 2, radius: .28, halfLength: 1.14, height: 1.05 })
  for (const [x, z, height, yaw] of [[-9.6, -7.8, 5.7, .8], [-9.3, 4.65, 4.35, .34]]) {
    const tree = assets.object('cypress', height, true)
    const p = at(x, z)
    tree.position.set(p.x, city.ground(p), p.z)
    tree.rotation.y = yaw
    root.add(tree)
    collision.objects.add({ ...p, yaw, radius: .27, halfLength: .27, height: 2.2 })
  }
  const actor = new Actor(assets, 'gabe', undefined, 'Surf Founder')
  actor.place(city, center, 0)
  wetsuit(actor)
  root.add(actor.root)
  const mist = surfMist(stage)
  const right = reachArm(actor.model, 'Right')
  const left = reachArm(actor.model, 'Left')
  const hand = new T.Vector3(), bend = new T.Vector3()
  const wax = new T.Mesh(new T.BoxGeometry(.085, .042, .071), new T.MeshStandardMaterial({ color: 0xd3c495 }))
  root.add(wax)
  let last = 0
  let stroke = 0
  actor.rightGrip = () => right(hand.set(center.x + stroke, ground + 1.123, center.z - .46), bend.set(.42, -1, .36))
  actor.leftGrip = () => left(hand.set(center.x - .34, ground + 1.105, center.z - .37), bend.set(-.39, -1, .31))
  const boardFocus = new T.Vector3(center.x, ground + 1.05, center.z - .54)
  return (time: number, player: Point) => {
    mist(time)
    stroke = .19 + .18 * Math.sin(time * 4)
    wax.position.set(center.x + stroke, ground + 1.074, center.z - .51)
    actor.animate(Math.min(.08, time - last), undefined, distance(player, center) < 2 ? player : boardFocus)
    last = time
  }
}
