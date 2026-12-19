import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Controls } from './controls'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, clamp, distance, randomSource, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'

const title = 'Silent Digital Detox Retreat'
const speaker = 'Digital Detox Founder'
const founder = { x: -5651.5, z: -2327 }
const audience = { x: -5654, z: -2327.4 }
const lookout = { x: -5652, z: -2323.5 }
const rail = { x: lookout.x, z: -2322 }
const ruins = { x: -5647, z: -2227 }
const yaw = bearing(lookout, ruins)
const pitch = -.22
const dialogue = [
  'Welcome to the Silent Digital Detox Retreat. Four thousand a day. Starlink Wi-Fi password on request.',
  'I sold my app to spend more time offline. Now I sell offline as a subscription.',
  'Take a deep breath. That one was complimentary. Unlimited breathing is on the annual plan.',
] as const

export const sutroDetox: Site = { name: title, ...lookout, range: 150, models: [] }
export const sutroOverlook: Place = {
  id: 'lands-end-overlook', name: 'Lands End Overlook', area: 'Sutro Baths', type: 'place',
  keywords: 'Pacific cliffs tidal pools Sutro Baths Golden Gate', ...lookout, yaw, pitch,
}

export class SutroOverlook {
  private yaw = yaw
  private pitch = pitch
  private elevation = 0

  near(point: Point & { y: number }, city: Pick<City, 'ground'>) {
    if (distance(point, lookout) < 1.85 && Math.abs(point.y - city.ground(lookout)) < 1.4) {
      this.elevation = city.ground(lookout)
      return true
    }
    return false
  }

  reset() {
    this.yaw = yaw
    this.pitch = pitch
  }

  aim(camera: T.PerspectiveCamera, controls: Controls, dt: number) {
    this.yaw += controls.lookX + dt * 1.5 * (controls.turn + controls.side)
    this.pitch = clamp(this.pitch - controls.lookY, -.75, .35)
    camera.position.set(lookout.x, this.elevation + 1.79, lookout.z)
    camera.rotation.set(this.pitch, -this.yaw, 0, 'YXZ')
    camera.fov = 63
    camera.updateProjectionMatrix()
  }
}

export class SutroDetox {
  readonly place: Place = {
    id: 'sutro-detox', name: title, type: 'place', area: 'Lands End',
    keywords: 'Sutro Baths barefoot ex-founder Starlink digital detox', ...audience,
    yaw: bearing(audience, founder), pitch: -.12,
  }
  readonly overlook = new SutroOverlook()
  private next = 0
  speaking = false

  near(point: Point & { y: number }, city: Pick<City, 'ground'>) {
    if (distance(point, founder) < 3.35 && Math.abs(point.y - city.ground(audience)) < 1.45) {
      return { title, goal: 'Sutro Baths · Lands End', prompt: 'Talk to the Digital Detox Founder' }
    }
  }

  interact(point: Point & { y: number }, city: Pick<City, 'ground'>): Line[] {
    if (!this.near(point, city)) return []
    const text = dialogue[this.next]
    this.next = (this.next + 1) % dialogue.length
    return [{ speaker, text, duration: 4.2, audio: '' }]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === speaker
  }
}

export function sutroRail(collision: Collision) {
  collision.objects.add({ ...rail, radius: 2.9, halfLength: .08, height: 1.02, yaw: 0 })
}

function bareFeet(actor: Actor) {
  const replacements = new Map<T.Material, T.Material>()
  actor.model.traverse(node => {
    if (!(node instanceof T.SkinnedMesh) || !(node.material instanceof T.MeshStandardMaterial) ||
      node.material.name !== 'Material_0') return
    const source = node.material
    let material = replacements.get(source)
    if (!material) {
      const variant = source.clone()
      variant.customProgramCacheKey = () => 'sutro-bare-feet'
      variant.onBeforeCompile = (shader, renderer) => {
        source.onBeforeCompile.call(variant, shader, renderer)
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          float foot = 1.-smoothstep(-.98,-.83,position.y);
          float toe = foot * smoothstep(.02,.15,position.z);
          transformed.x -= (position.x-sign(position.x)*.173)*foot*.37;
          transformed.z -= (position.z+.08)*foot*.12;
          transformed.y += foot*.021 + toe*.018;
        `)
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          float bare = 1.-smoothstep(-.73,-.64,cloth.y);
          float sole = 1.-smoothstep(-.986,-.95,cloth.y);
          vec3 skin = mix(vec3(.19,.105,.061), vec3(.29,.17,.107), sole);
          diffuseColor.rgb = mix(diffuseColor.rgb, skin, bare);
        `).replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          normal = normalize(mix(normal, normalize(vNormal) * faceDirection, bare*.9));
          roughnessFactor = mix(roughnessFactor, .64, bare);
        `)
      }
      material = variant
      replacements.set(source, material)
    }
    node.material = material
  })
}

function driftMist(root: T.Group) {
  const random = randomSource(1896)
  const count = 32
  const seeds = new Float32Array(count * 3).map(() => random())
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const uniforms = { elapsed: { value: 0 } }
  const mist = new T.Points(geometry, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float elapsed;
      varying float fade;
      void main() {
        float drift = fract(position.x + elapsed * .034);
        vec3 spray = vec3(-79. + 83. * drift, -18. + 4. * position.y, 18. + 119. * position.z + 9. * drift);
        vec4 eye = modelViewMatrix * vec4(spray, 1.);
        fade = .16 * sin(3.14159 * drift);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp(5000. / -eye.z, 2., 160.);
      }`,
    fragmentShader: `
      varying float fade;
      void main() {
        vec2 uv = (gl_PointCoord - .5) * vec2(2.,5.);
        float edge = max(0.,1.-dot(uv,uv));
        gl_FragColor = vec4(.77,.84,.88,edge*edge*fade);
      }`,
  }))
  mist.frustumCulled = false
  root.add(mist)
  return (time: number) => { uniforms.elapsed.value = time }
}

export function buildSutroDetox(root: T.Group, assets: Assets, city: City, encounter: SutroDetox) {
  const details = new Scenery()
  const timber = 0x735b43, iron = 0x4b5450
  const ground = city.ground(rail)
  const stage = new T.Group()
  stage.position.set(rail.x, ground, rail.z)
  root.add(stage)
  const posts = [-2.8, -1.4, 0, 1.4, 2.8].map(x => {
    const y = city.ground({ x: rail.x + x, z: rail.z }) - ground
    details.box([x, y + .43, 0], [.14, 1.12, .14], timber)
    details.box([x, y + .99, 0], [.17, .045, .17], iron)
    return { x, y }
  })
  for (const [i, p] of posts.slice(1).entries()) {
    const q = posts[i]
    for (const y of [.44, .9]) details.beam([q.x, q.y + y, 0], [p.x, p.y + y, 0], .064, timber)
  }
  stage.add(details.build())
  const sign = label(1.51, 1.18, 640, (ctx, w, h) => {
    ctx.fillStyle = '#183d3c'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#c4ac7e'
    ctx.lineWidth = 5
    ctx.strokeRect(18, 18, w - 36, h - 36)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#c4ac7e'
    ctx.font = 'bold 27px monospace'
    ctx.fillText('LANDS END   /   SF', w / 2, 72)
    ctx.fillStyle = '#fff0cd'
    ctx.font = 'bold 67px serif'
    ctx.fillText('Silent Digital', w / 2, 155)
    ctx.fillText('Detox Retreat', w / 2, 225)
    ctx.font = 'bold 50px monospace'
    ctx.fillText('$4,000/day', w / 2, 331)
    ctx.font = '28px monospace'
    ctx.fillText('Starlink Wi-Fi password', w / 2, 403)
    ctx.fillText('on request', w / 2, 442)
  })
  const signPoint = { x: founder.x + .35, z: founder.z - 1.27 }
  const signY = city.ground(signPoint)
  sign.position.set(signPoint.x, signY + .91, signPoint.z)
  sign.rotation.y = Math.PI / -2
  const stand = new Scenery()
  for (const z of [-.58, .58]) {
    stand.beam([0, -.12, z], [0, 1.55, z], .06, timber)
    stand.beam([.38, 0, z], [0, 1.22, z], .05, timber)
  }
  const frame = stand.build()
  frame.position.set(signPoint.x + .035, signY, signPoint.z)
  const actor = new Actor(assets, 'kyle', 0x906141)
  actor.place(city, founder, bearing(founder, audience))
  bareFeet(actor)
  root.add(actor.root, sign, frame)
  const mist = driftMist(stage)
  let previous = 0
  return (time: number, player: Point) => {
    mist(time)
    actor.pose(encounter.speaking ? 'explain' : 'idle')
    actor.animate(clamp(time - previous, 0, .08), undefined, distance(player, founder) < 9 ? player : undefined)
    previous = time
  }
}
