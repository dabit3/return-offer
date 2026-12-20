import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { distance, randomSource, type Point } from './math'
import { freezeScenery, Scenery, type XYZ } from './scenery'

export const oceanBonfire: Site = { name: 'Ocean Beach Sunset Bonfire Pit', x: -5550, z: -1192, range: 105, models: [] }
const title = 'Longevity Cold-Plunge Biohacker Founder'
const ringRadius = 1.18
const rim = .23
const segments = 16
const step = Math.PI * 2 / segments
const ringWidth = 2 * (ringRadius + rim * .5) * Math.tan(step / 2)
const at = (x: number, z: number) => ({ x: oceanBonfire.x + x, z: oceanBonfire.z + z })

export function coldPlungeFounder() {
  return new LandmarkFounder(at(.35, 3.25), at(2.45, 3.75), {
    id: 'ocean-beach-cold-plunge', name: title, area: 'Outer Sunset',
    keywords: 'Ocean Beach Sunset Bonfire Pit Great Highway Pacific cold-water swim longevity',
  }, title, 'Ocean Beach · Cold-Plunge Protocol', [
    'I reduced my biological age by 4.2 years using 52-degree Pacific swells, 110 supplements, and an LLM-optimized sleep mask.',
    'Strava gave me a trophy for hypothermia. We’re calling it proof of chill.',
    'The bonfire is our control group. It’s warm, free, and somehow still outperforming my app.',
  ])
}

export function bonfireObstacle(collision: Collision) {
  for (let i = 0; i < segments; i++) {
    const yaw = i * step
    const edge = at(ringRadius * Math.sin(yaw), ringRadius * Math.cos(yaw))
    collision.objects.add({ ...edge, yaw: -yaw, radius: ringWidth / 2, halfLength: (rim + .075) / 2, height: .56 })
  }
}

function hearth(flicker: { value: number }) {
  const stone = new Scenery()
  const coals = new Scenery()
  const random = randomSource(991)
  const concrete = [0xa19e92, 0xaaa495, 0x9b968a, 0xb4ad9a, 0x989587]
  for (let i = 0; i < segments; i++) {
    const angle = i * step
    const x = Math.sin(angle), z = Math.cos(angle)
    stone.box([x * ringRadius, .15, z * ringRadius], [ringWidth - .012, .61, rim], concrete[i % concrete.length], angle)
    stone.box([x * ringRadius, .49, z * ringRadius], [ringWidth, .14, rim + .075], 0xc4bbab, angle)
    stone.box([x * (ringRadius - .122), .23, z * (ringRadius - .122)], [ringWidth * .83, .38, .025], 0x4a413a, angle)
    for (let j = 0; j < 7; j++) {
      const u = (random() - .5) * ringWidth * .91
      stone.box([x * (ringRadius + .116) + z * u, .12 + random() * .30, z * (ringRadius + .116) - x * u],
        [.02 + random() * .065, .017 + random() * .028, .008], concrete[(i + j + 1) % concrete.length], angle)
    }
  }
  stone.cylinder([0, -.02, 0], 1.14, .14, 0x372c25)
  for (let i = 0; i < 5; i++) {
    const angle = i * 2.28
    const x = Math.cos(angle), z = Math.sin(angle)
    const a: XYZ = [x * .42 - z * .24, .16 + i * .08, z * .42 + x * .24]
    const b: XYZ = [-x * .48 - z * .24, .4 + i * .06, -z * .48 + x * .24]
    stone.tube(a, b, .11, i < 2 ? 0x3c2921 : 0x65412a)
    const end: XYZ = [a[0] + x * .012, a[1] - .003, a[2] + z * .012]
    stone.tube(a, end, .095, 0xb08156)
    stone.tube(a, end, .052, 0x7d5239)
    for (let j = 0; j < 3; j++) {
      const u = (j - 1) * .049
      stone.tube([a[0] - z * u, a[1] + .087, a[2] + x * u],
        [b[0] - z * u, b[1] + .087, b[2] + x * u], .019, j === 1 ? 0x34211b : 0x875738)
    }
  }
  for (const [a, b] of [
    [[-.77, .40, .42], [.24, .48, .53]],
    [[-.26, .52, -.71], [.31, .37, .24]],
  ] as [XYZ, XYZ][]) {
    stone.tube(a, b, .102, 0x684a36)
    stone.sphere(a, [.115, .098, .093], 0xab7c53)
    stone.tube([a[0], a[1] + .074, a[2] + .055], [b[0], b[1] + .067, b[2] + .055], .026, 0x38271f)
  }
  for (let i = 0; i < 66; i++) {
    const a = random() * Math.PI * 2, r = Math.sqrt(random()) * .98
    const color = [0x7a2413, 0xfa4721, 0xff7823, 0xffb94d][i % 4]
    const size = .024 + random() * .075
    coals.sphere([Math.sin(a) * r, .062 + size * random(), Math.cos(a) * r], [size, .45 * size, .76 * size], color)
  }
  const concreteMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .91 })
  concreteMat.onBeforeCompile = shader => {
    shader.uniforms.fireFlicker = flicker
    shader.vertexShader = 'varying vec3 vHearth;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vHearth = position;')
    shader.fragmentShader = 'varying vec3 vHearth; uniform float fireFlicker;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      vec3 fire = vec3(0., .62, 0.) - vHearth;
      float scatter = .20 + .8 * max(0., dot(normalize(fire), inverseTransformDirection(normal, viewMatrix)));
      totalEmissiveRadiance += diffuseColor.rgb * vec3(2.9, .86, .21) * fireFlicker * scatter / (1.2 + 1.9 * dot(fire, fire));
    `)
  }
  const ring = stone.buildMerged([], concreteMat)
  ring.receiveShadow = true
  const embers = coals.buildMerged([], new T.MeshBasicMaterial({ vertexColors: true }))
  return [ring, embers]
}

function sandGlow(city: City, ground: number, flicker: { value: number }, dusk: { value: number }) {
  const plane = new T.PlaneGeometry(8, 8, 8, 8)
  plane.rotateX(-Math.PI / 2)
  const vertices = plane.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, city.ground(at(vertices.getX(i), vertices.getZ(i))) - ground + .047)
  }
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    uniforms: { flicker, dusk },
    vertexShader: `
      varying vec2 vSand;
      void main() {
        vSand = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 vSand;
      uniform float flicker, dusk;
      void main() {
        float r = length(vSand);
        float warm = smoothstep(1.05, 1.6, r) * exp(-.7 * (r - 1.45)) * (1. - smoothstep(2.1, 3.95, r));
        gl_FragColor = vec4(1., .34, .08, warm * flicker * mix(.13, .36, dusk));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  return new T.Mesh(plane, material)
}

function flames(clock: { value: number }) {
  const count = 17
  const sides = 7, rows = 9
  const positions: number[] = [], indices: number[] = []
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j < sides; j++) {
      const angle = j * 2 * Math.PI / sides
      positions.push(Math.cos(angle), i / rows, Math.sin(angle))
      if (i < rows) {
        const a = i * sides + j, b = i * sides + (j + 1) % sides
        indices.push(a, a + sides, b, b, a + sides, b + sides)
      }
    }
  }
  const geometry = new T.InstancedBufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const random = randomSource(2477)
  const seeds = Array.from({ length: count }, (_, i) => {
    const a = 2.4 * i, r = .161 * Math.sqrt(i)
    return [r * Math.cos(a), r * Math.sin(a), random(), random()]
  }).flat()
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seeds), 4))
  geometry.instanceCount = count
  const material = new T.ShaderMaterial({
    side: T.DoubleSide, uniforms: { clock },
    vertexShader: `
      uniform float clock;
      attribute vec4 seed;
      varying float h, heat;
      void main() {
        h = position.y;
        float t = clock * (1.2 + seed.z) + 6.283 * seed.w;
        float pulse = .5 + .33 * sin(t * 7.) + .17 * sin(t * 13. + h * 6.);
        heat = .5 + .5 * sin(t * 9. - 6. * h);
        float len = (.79 + seed.z * .63) * (.64 + .47 * pulse) * (1.28 - length(seed.xy));
        float width = (.18 + .09 * seed.w) * (.95 + .25 * sin(t * 8. - 6. * h));
        width *= (.73 + .45 * sin(h * 3.)) * pow(max(.003, 1. - h), .62);
        vec2 lean = vec2(.22 + .13 * sin(t * 5. - 8. * h), .10 * cos(t * 6. + h * 7.));
        vec2 xz = seed.xy + position.xz * width + lean * h * h;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(xz.x, .29 + len * h, xz.y, 1.);
      }
    `,
    fragmentShader: `
      varying float h, heat;
      void main() {
        vec3 gold = vec3(1.75, .99, .30);
        vec3 amber = vec3(1.4, .29, .025);
        vec3 red = vec3(.91, .065, .01);
        vec3 color = mix(gold, amber, smoothstep(.15, .69, h + .13 * heat));
        color = mix(color, red, smoothstep(.65, 1.02, h - .07 * heat));
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new T.Mesh(geometry, material)
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 1.9)
  return mesh
}

function sparks(clock: { value: number }) {
  const random = randomSource(4707)
  const geometry = new T.BufferGeometry()
  const seeds = Array.from({ length: 44 }, () => [random(), random(), random()]).flat()
  geometry.setAttribute('position', new T.Float32BufferAttribute(seeds, 3))
  geometry.boundingSphere = new T.Sphere(new T.Vector3(.8, 1.8, 0), 3.4)
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { clock },
    vertexShader: `
      uniform float clock;
      varying float opacity;
      void main() {
        float life = fract(clock * (.38 + .29 * position.y) + position.z);
        float theta = position.x * 6.283;
        float spread = (.17 + .57 * life) * position.y;
        vec3 p = vec3(cos(theta) * spread + life * life * 1.6, .43 + life * (2.48 + position.y), sin(theta) * spread);
        vec4 eye = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp(28. * (.62 + position.x) / -eye.z, 1., 5.);
        opacity = smoothstep(0., .11, life) * (1. - smoothstep(.34, .93, life));
        opacity *= .66 + .34 * sin(clock * 71. + position.z * 700.);
      }
    `,
    fragmentShader: `
      varying float opacity;
      void main() {
        float shape = 1. - smoothstep(.07, .49, length(gl_PointCoord - .5));
        gl_FragColor = vec4(1., .44, .075, opacity * shape);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  return new T.Points(geometry, material)
}

export function buildOceanBonfire(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder, dusk: { value: number }) {
  const clock = { value: 0 }, flicker = { value: 1 }
  const site = new T.Group()
  const ground = city.ground(oceanBonfire)
  site.position.set(oceanBonfire.x, ground, oceanBonfire.z)
  root.add(site)
  const fire = flames(clock), rising = sparks(clock)
  site.add(...hearth(flicker), sandGlow(city, ground, flicker, dusk), fire, rising)
  freezeScenery(site)
  const animate = founder.build(root, assets, city, 'gabe', 0x24516b, { lightweight: true })
  return (time: number, point: Point) => {
    fire.visible = rising.visible = distance(point, oceanBonfire) < 73
    if (fire.visible) {
      clock.value = time
      flicker.value = .83 + .102 * Math.sin(time * 12.7) + .067 * Math.sin(time * 23.1)
    }
    animate(time, point)
  }
}
