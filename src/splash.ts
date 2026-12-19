import * as T from 'three'
import { clamp, randomSource, smoothstep, type Point } from './math'

// Three overlapping strikes cover the fastest stride. The same impact positions
// drive the small bow waves in the surf shader and the spray above them.
const strikes = 3
const droplets = 144

function sprayGeometry(count: number) {
  const random = randomSource(9126)
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    -1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0,
  ], 3))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  geometry.instanceCount = count
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = random()
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4))
  return geometry
}

export class Splashes {
  readonly rings = Array.from({ length: strikes }, () => new T.Vector4(0, 0, -2, 0))
  private drift = this.rings.map(() => new T.Vector3())
  private next = 0
  private mesh: T.Mesh
  private until = 0

  constructor(scene: T.Scene, time: { value: number }) {
    const geometry = sprayGeometry(strikes * droplets)
    const material = new T.ShaderMaterial({
      uniforms: { time, rings: { value: this.rings }, drift: { value: this.drift } },
      transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
      vertexShader: `
        attribute vec4 seed;
        uniform float time;
        uniform vec4 rings[${strikes}];
        uniform vec3 drift[${strikes}];
        varying vec2 corner;
        varying float alpha;
        void main() {
          int i = gl_InstanceID / ${droplets};
          vec4 ring = rings[i];
          float t = time - ring.z - .067 * seed.w;
          float speed = (.73 + 2.04 * seed.x) * ring.w;
          float y = t * (speed - 4.905 * t);
          if (t < 0. || y <= 0.) {
            gl_Position = vec4(2.,2.,2.,1.);
            return;
          }
          float a = seed.y * 6.283185;
          vec2 dir = vec2(cos(a),sin(a));
          vec2 velocity = drift[i].xz + dir * (.31 + 1.52 * seed.z) * ring.w;
          vec2 xz = ring.xy + dir * .053 + velocity * t;
          vec4 point = viewMatrix * vec4(xz.x, drift[i].y + y, xz.y, 1.);
          vec3 motion = vec3(velocity.x,speed - 9.81*t,velocity.y);
          vec2 along = (mat3(viewMatrix) * motion).xy;
          vec2 across = normalize(vec2(-along.y,along.x) + vec2(.0001));
          float radius = ring.w * (.0028 + .008 * seed.w * seed.w);
          corner = position.xy;
          vec2 axis = vec2(across.y,-across.x);
          point.xy += across * radius * corner.x + (along * .006 + axis * radius) * corner.y;
          alpha = smoothstep(0.,.031,y) * (.38 + .55*seed.y);
          gl_Position = projectionMatrix * point;
        }
      `,
      fragmentShader: `
        varying vec2 corner;
        varying float alpha;
        void main() {
          vec2 drop = corner * vec2(1. + .36*corner.y,1.);
          float rim = dot(drop,drop);
          float glint = smoothstep(.18,.61,corner.y + .5*corner.x);
          gl_FragColor = vec4(vec3(.62,.81,.89) * (.16 + rim + glint*3.7),
            alpha * (1. - smoothstep(.33,1.,rim)));
        }
      `,
    })
    this.mesh = new T.Mesh(geometry, material)
    this.mesh.frustumCulled = this.mesh.visible = false
    scene.add(this.mesh)
  }

  kick(p: Point, yaw: number, speed: number, level: number, depth: number, time: number) {
    const run = clamp(speed / 7.92, 0, 1)
    const force = (.53 + run * .47) * (.62 + .48 * smoothstep(.025, .19, depth))
    this.rings[this.next].set(p.x, p.z, time, force)
    this.drift[this.next].set(Math.sin(yaw) * run, level, -Math.cos(yaw) * run)
    this.next = (this.next + 1) % strikes
    this.until = time + .72
  }

  update(time: number) {
    this.mesh.visible = time < this.until
  }
}

// Time the spray at the rocks to the same crest that displaces the water.
// Offshore, cross swells break up the long parallel lines of the surf.
export const wavePhase = `
  float wavePhase(float d, float z, float t) {
    float wind = smoothstep(36.,149.,d);
    float crossing = sin(.09*z - .046*d + t*.32) + .64*sin(.083*d+.059*z-t*.24);
    return d*.174 + min(d,54.)*.116 + t*.887 + z*.032
      + .57*sin(z*.094 + t*.21) + .44*sin(z*.044 - t*.235) + wind*crossing;
  }
`

export function reefSpray(offshore: (p: Point) => number, time: { value: number }, foam: T.Texture) {
  // Waterline contacts on the western, near and northern stacks, then
  // the long rock in front of the Sutro seawall.
  const ledges = [
    [-5861, -2068, 1.1], [-5822, -2042, .68], [-5828, -2026, .61],
    [-5802, -2020, 1.03], [-5791, -2004, .91], [-5775, -2032, .74],
    [-5827, -2078, 1.11], [-5798, -2069, .62], [-5811, -2055, .82],
    [-5736, -2187, .93], [-5719, -2198, .78], [-5707, -2166, .58],
  ]
  const count = 180
  const geometry = sprayGeometry(ledges.length * count)
  const contacts = ledges.flatMap(([x, z, strength]) => [x, z, offshore({ x, z }), strength])
  geometry.setAttribute('ledge', new T.InstancedBufferAttribute(new Float32Array(contacts), 4, false, count))
  geometry.boundingSphere = new T.Sphere(new T.Vector3(-5770, 3, -2100), 161)
  const material = new T.ShaderMaterial({
    uniforms: { time, foam: { value: foam } },
    transparent: true, depthWrite: false,
    vertexShader: `
      ${wavePhase}
      attribute vec4 seed;
      attribute vec4 ledge;
      uniform float time;
      varying vec2 corner;
      varying vec2 drift;
      varying float opacity;
      void main() {
        float phase = wavePhase(ledge.z,ledge.y,time);
        float age = mod(phase+.18,6.283185)/.887 - .43*seed.w;
        float power = ledge.w * (.92+.23*sin(time*.176-ledge.y*.039));
        float rise = power * (3.2 + 6.4*seed.x);
        float height = age*(rise-4.905*age);
        if (age < 0. || height < 0.) {
          gl_Position = vec4(2.,2.,2.,1.);
          return;
        }
        float a = seed.y*6.283185;
        vec2 offset = vec2(cos(a),sin(a)) * (seed.z*(1.84+age*3.25));
        vec2 p = ledge.xy + offset + vec2(1.51,.28)*age;
        vec4 point = viewMatrix * vec4(p.x,.28+height,p.y,1.);
        float size = (.069+.86*seed.w*seed.w) * power * (1.+.42*age);
        point.xy += position.xy*vec2(.94,1.32)*size;
        gl_Position = projectionMatrix*point;
        corner = position.xy;
        drift = seed.yx + vec2(.15,-.47)*age;
        opacity = (.93-.79*seed.w)*smoothstep(.0,.25,height)*(1.-smoothstep(430.,650.,-point.z));
      }
    `,
    fragmentShader: `
      uniform sampler2D foam;
      varying vec2 corner;
      varying vec2 drift;
      varying float opacity;
      void main() {
        float vapor = texture2D(foam,drift+corner*.24).r;
        float veil = 1.-smoothstep(.02,1.,dot(corner,corner)+.75*(vapor-.5));
        gl_FragColor = vec4(vec3(.94,1.04,1.1)*(.68+.94*vapor),veil*opacity);
      }
    `,
  })
  return new T.Mesh(geometry, material)
}

export const wavelets = `
  uniform vec4 rings[${strikes}];
  float footWash(vec2 p, float time, float noise) {
    float froth = 0.;
    for (int i=0; i<${strikes}; i++) {
      vec4 ring = rings[i];
      float age = time - ring.z;
      float radius = length(p - ring.xy) + (noise-.5)*.086;
      float front = radius - age * (.46 + .31*ring.w);
      float peak = 1. - smoothstep(.01, .095, abs(front));
      float foam = 1. - smoothstep(.0,.13,front);
      froth += (.55 * peak + foam * noise) * ring.w * (1. - smoothstep(.08, .73, age));
    }
    return froth;
  }
`
