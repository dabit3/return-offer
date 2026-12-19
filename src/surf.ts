import * as T from 'three'
import { wavelets, wavePhase } from './splash'
import { HALF, STRIDE, type City } from './city'
import { clamp, mix, smoothstep, type Point } from './math'

const baySamples = 256
const bayStep = 2
const baySpan = baySamples * bayStep
const baySnap = 128

export function bayShore(city: Pick<City, 'terrainHeight'>) {
  const bounds = new T.Vector4(0, 0, 1 / baySpan, 0)
  let texture: T.DataTexture | null = null
  function update({ x, z }: Point) {
    bounds.w = 0
    if (x < -4450 || (z > -2400 && x < 4650) || city.terrainHeight(x, z) > 48) return texture
    bounds.w = 1
    const left = Math.round(x / baySnap) * baySnap - baySpan / 2
    const top = Math.round(z / baySnap) * baySnap - baySpan / 2
    if (texture && bounds.x === left && bounds.y === top) return texture
    if (!texture) {
      texture = new T.DataTexture(new Uint8Array(baySamples ** 2), baySamples, baySamples, T.RedFormat)
      texture.minFilter = texture.magFilter = T.LinearFilter
    }
    const heights = texture.image.data as Uint8Array
    bounds.x = left
    bounds.y = top
    for (let row = 0; row < baySamples; row++) {
      const z = top + (row + .5) * bayStep
      for (let col = 0; col < baySamples; col++) {
        const h = city.terrainHeight(left + (col + .5) * bayStep, z)
        heights[row * baySamples + col] = Math.round(clamp(.5 + h / 8, 0, 1) * 255)
      }
    }
    texture.needsUpdate = true
    return texture
  }
  return { bounds, update }
}

// Interpolate the first dry survey sample along each east-west transect.
// Use the same elevations as the beach mesh, including the inlet at Sutro.
function waterline(city: City) {
  const shore = new Float32Array(STRIDE)
  for (let row = 0; row < STRIDE; row++) {
    const start = row * STRIDE
    let i = (HALF - 6144) / 4
    while (i < (HALF - 4352) / 4 && city.heights[start + i] <= 0) i++
    const lo = city.heights[start + i - 1]
    const hi = city.heights[start + i]
    shore[row] = (i - (hi > lo ? clamp(hi / (hi - lo), 0, 1) : 0)) * 4 - HALF
  }
  // Take the stair steps out of the wave fronts over the 4 m height grid.
  const mean = shore.slice()
  for (let i = 2; i < shore.length - 2; i++) {
    mean[i] = (shore[i - 2] + 4 * shore[i - 1] + 6 * shore[i] + 4 * shore[i + 1] + shore[i + 2]) / 16
  }
  return mean
}

// The first six indices cover the entire ocean on inland views. By the
// Pacific, replace just that quad with a strip following the waterline.
// The outer cells extend to the horizon so there are no coplanar sheets.
export function waterSurface(city: City) {
  const coast = waterline(city)
  const span = 32000
  const vertices: number[] = []
  const indices: number[] = []
  const depths: number[] = []
  const lakeBed: number[] = []
  function sheet(left: number, top: number, right: number, bottom: number, level: number) {
    // The brackish pool at Sutro has a broad, shallow marsh on one side.
    // Match the bank's grid and diagonals so reeds sit in clear shallows.
    const tidalPool = right < -5500
    const columns = tidalPool ? Math.ceil((right - left) / 2) : 1
    const rows = tidalPool ? Math.ceil((bottom - top) / 2) : 1
    for (let row = 0; row <= rows; row++) {
      const z = top + row * (bottom - top) / rows
      for (let col = 0; col <= columns; col++) {
        const x = left + col * (right - left) / columns
        const i = depths.length
        vertices.push(x, level, z)
        depths.push(span)
        lakeBed.push(tidalPool ? city.terrainHeight(x, z) : -6)
        if (col && row) {
          const a = i - columns - 1
          indices.push(a - 1, i - 1, a, a, i - 1, i)
        }
      }
    }
  }
  sheet(-span, -span, span, span, 0)
  for (const patch of city.lakes) sheet(...patch)
  const flat = indices.length
  const first = depths.length
  const offsets = [span]
  for (let d = 304; d > 172; d -= 6) offsets.push(d)
  for (let d = 172; d > 76; d -= 4) offsets.push(d)
  for (let d = 76; d > 32; d -= 2) offsets.push(d)
  for (let d = 32; d >= -12; d--) offsets.push(d)
  offsets.push(-span)
  const stride = offsets.length
  const extent = 768
  for (let row = 0; row <= extent + 2; row++) {
    depths.push(...offsets)
    for (let col = 0; col < stride - 1 && row > 0; col++) {
      const a = first + (row - 1) * stride + col
      indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1)
    }
  }
  const geometry = new T.BufferGeometry()
  const bed = new T.BufferAttribute(new Float32Array(depths.length).fill(-6), 1)
  bed.array.set(lakeBed)
  bed.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('bed', bed)
  const positions = new T.BufferAttribute(new Float32Array(depths.length * 3), 3)
  positions.array.set(vertices)
  positions.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('offshore', new T.Float32BufferAttribute(depths, 1))
  geometry.setIndex(indices)
  geometry.setDrawRange(0, flat)
  function offshore({ x, z }: Point) {
    const row = clamp((z + HALF) / 4, 0, STRIDE - 1)
    return mix(coast[Math.floor(row)], coast[Math.ceil(row)], row % 1) - x
  }
  // Landward of the break, use the shallow end of the same wave train as
  // the vertex shader. Erase impressions only where the wash actually runs up.
  function swash(p: Point, time: number) {
    const { z } = p
    const d = offshore(p)
    if (d < -12) return 0
    const phase = d * .29 + time * .887 + z * .032
      + .57 * Math.sin(z * .094 + time * .21) + .44 * Math.sin(z * .044 - time * .235)
    const chop = d * .349 - z * .138 + time * 1.32 + Math.sin(z * .082)
    const set = .81 + .2 * Math.sin(time * .176 - z * .039) + .13 * Math.sin(chop * .69)
    const crest = Math.cos(phase)
    const curl = .48 * crest + .63 * Math.max(0, crest) ** 3 - .17 * Math.sin(2 * phase)
    const wash = .155 + .162 * Math.cos(phase + .76) + .051 * Math.cos(chop)
    const deep = smoothstep(-1, 19, d)
    const height = set * (.22 + .74 * deep)
    return smoothstep(-12, -8, d) * (wash * (1 - deep) + height * (curl + .205 * Math.cos(chop)))
  }
  let center = Infinity
  function update(p: Point) {
    if (p.x > -4510 || p.z < -3480 || p.z > 6360) {
      geometry.setDrawRange(0, flat)
      return
    }
    geometry.setDrawRange(6, indices.length - 6)
    const next = Math.round(p.z / 128) * 128
    if (center === next) return
    center = next
    let i = first
    for (let row = -1; row <= extent + 1; row++) {
      const z = center - extent + row * 2
      const u = (z + HALF) / 4
      const x = (coast[Math.floor(u)] + coast[Math.ceil(u)]) / 2
      const northing = row < 0 ? -span : row > extent ? span : z
      for (const d of offsets) {
        positions.setXYZ(i, Math.abs(d) === span ? -d : x - d, 0, northing)
        if (d <= 12 && d >= -12) bed.setX(i, city.terrainHeight(x - d, z))
        i++
      }
    }
    positions.needsUpdate = true
    bed.needsUpdate = true
  }
  return { geometry, update, swash, offshore }
}

export const swell = `
  ${wavePhase}
  attribute float offshore;
  attribute float bed;
  uniform float time;
  varying vec4 breaker;
  varying vec2 gradient;
  varying float level;
  varying float immersion;
  varying vec3 world;
  void main() {
    world = position;
    level = position.y;
    float d = offshore;
    float z = position.z;
    // Carry the outer swell beyond Seal Rocks. Waves break on each
    // shoal independently of the beach break along the Great Highway.
    float outer = 132.*(1.-smoothstep(131.,194.,abs(z+2088.)));
    float weight = (1.-smoothstep(430.,690.,length(position.xz-cameraPosition.xz)))
      * smoothstep(-2870.,-2510.,z) * (1.-smoothstep(5730.,6060.,z))
      * (1.-smoothstep(122.+outer,172.+outer,d)) * smoothstep(-12.,-8.,d);
    breaker = vec4(d,0.,0.,weight);
    gradient = vec2(0.);
    if (weight > 0.) {
      // The wave train refracts and steepens in shallow water. A second
      // oblique swell makes adjoining crests break at different times.
      float phase = wavePhase(d,z,time);
      float chop = d*.349 - z*.138 + time*1.32 + sin(z*.082);
      float set = .81 + .2*sin(time*.176-z*.039) + .13*sin(chop*.69);
      float crest = cos(phase);
      float pitch = sin(phase);
      float tight = max(0.,crest);
      float curl = .48*crest + .63*tight*tight*tight - .17*sin(2.*phase);
      float deep = smoothstep(-1.,19.,d);
      float height = set*(.22 + .74*deep)*(1.-.38*smoothstep(64.,209.,d));
      float wash = .155 + .162*cos(phase+.76) + .051*cos(chop);
      world.y += weight * (mix(wash,0.,deep) + height*(curl + .205*cos(chop)));
      gradient = weight*height*vec2((.29-.116*step(54.,d)) *
        (-pitch*(.48 + 1.89*tight*tight) - .34*cos(2.*phase)) - .071*sin(chop),
        .042*pitch - .022*sin(chop));
      breaker.yz = vec2(cos(phase-.46),set);
    }
    immersion = world.y - bed;
    gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
  }
`

export const spindrift = `
  ${wavelets}
  varying vec4 breaker;
  varying vec2 gradient;
  varying float level;
  varying float immersion;
  uniform sampler2D foam;
  uniform sampler2D reef;
  uniform sampler2D bayBed;
  uniform vec4 bayBounds;

  vec3 bayWash(vec3 water, vec3 waves, vec3 p, float time, float fresnel, float distance) {
    vec2 uv = (p.xz - bayBounds.xy) * bayBounds.z;
    vec2 edge = min(uv,1.-uv);
    float range = min(edge.x,edge.y);
    if (range <= .004 || distance >= 190.) return water;
    float bed = texture2D(bayBed,uv).r*8.-4.;
    if (bed <= -2.4) return water;
    float fade = smoothstep(.004,.12,range)*(1.-smoothstep(112.,190.,distance));
    vec2 drift = vec2(.36,-.21)*time;
    vec2 q = p.xz + waves.xy*.65;
    float lace = texture2D(foam,(q+drift)/vec2(3.8,1.9)).r;
    float pockets = texture2D(foam,(q.yx-drift.yx*.52)/8.4).r;
    float run = bed + .34*waves.b + .25*sin(time*1.51 + p.x*.17 - p.z*.23);
    float rim = 1.-smoothstep(.19,.79,abs(run+.23+(pockets-.5)*.63));
    float cells = smoothstep(.38,.72,lace*.72+pockets*.28);
    float white = rim * cells * (.43+.37*pockets);
    float sand = (1.-smoothstep(.22,2.4,-bed))*(1.-fresnel)*.38;
    return mix(mix(water,vec3(.16,.24,.17),sand*fade),
      vec3(.72,.81,.79)*(.81+.23*lace),white*fade);
  }

  vec4 shallows(vec3 water, vec3 waves, vec3 p, float fresnel) {
    vec2 q = p.xz + waves.xy * .69;
    float silt = texture2D(foam,q / 5.23).r;
    float mat = texture2D(foam,q.yx / 1.21).r;
    float depth = immersion + (silt - .5) * .18 + waves.b * .14;
    float shoal = 1. - smoothstep(.08,.81,depth);
    float algae = shoal * smoothstep(.42,.76,mat*.6 + silt*.4);
    vec3 kelp = vec3(.084,.099,.033) * (.67 + .8*mat);
    vec3 surface = mix(water,kelp,(.22*shoal+.62*algae)*(1.-fresnel));
    return vec4(surface, smoothstep(.0,.48,depth) + (1.-smoothstep(.0,.48,depth))*max(fresnel,algae));
  }

  vec4 surf(vec3 water, vec3 waves, vec3 p, float t) {
    float depth = breaker.x;
    vec2 ripple = p.xz + waves.xy*.36;
    vec2 drift = vec2(-t,.17*t);
    float froth = texture2D(foam,(ripple+drift*.86)/vec2(5.1,7.8)).r;
    float veil = texture2D(foam,(ripple.yx+drift.yx*.31)/vec2(18.1,9.3)).r;
    float cells = texture2D(foam,(ripple+drift*.42)/1.42).r;
    float bubbles = .44*froth + .32*veil + .24*cells;
    float breaking = 1.-smoothstep(22.,87.,depth-57.*(breaker.z-.87));
    float crest = smoothstep(.46,1.01,breaker.y + waves.y*.42 + veil*.28-.1);
    float tide = 1.-smoothstep(1.,10.,depth + 4.1*(veil-.5));
    float film = immersion - .055 + (bubbles-.5)*.15 + .021*waves.b;
    float frothLine = 1.-smoothstep(.0,.057,abs(film-.043));
    float churn = breaking*(.81*crest + .5*bubbles + .22*veil);
    churn += tide*(.24 + .31*frothLine + .22*cells);
    if (p.x < -5584. && abs(p.z+2096.) < 160.) {
      // R stores proximity to the stacks over the last forty metres.
      // Distort the edge with the undertow as the crest recedes.
      vec2 uv = (ripple + vec2(5968.,2256.)) / vec2(384.,320.);
      float edge = 40.*(1.-texture2D(reef,vec2(uv.x,1.-uv.y)).r);
      float run = edge + 7.*(.5-veil) + 2.*(.5-cells);
      float shoal = 1.-smoothstep(1.,23.,run);
      float surge = smoothstep(-.35,.86,breaker.y-.38*sin(edge*.43-t*.72));
      float collar = 1.-smoothstep(.4,3.4+surge*3.6,run);
      churn += shoal*(.32+.68*bubbles+.46*surge+.4*crest) + collar*.48;
      breaking = max(breaking,shoal);
    }
    if (depth < 3. && distance(p.xz,cameraPosition.xz) < 16.) {
      float impact = footWash(p.xz,t,cells);
      churn += impact;
      film += impact * .105;
    }
    float alpha = smoothstep(.52,1.09,churn + .35*(froth-.5));
    vec3 white = vec3(.85,.915,.94) * (.73 + .62*bubbles + .32*crest);
    vec3 spray = mix(water,vec3(.08,.28,.25),breaking*(.32+.36*crest));
    float wash = smoothstep(0.,.19,film) + frothLine*max(.0,1.14-1.45*cells);
    return vec4(mix(water,mix(spray,white,alpha),breaker.w),mix(1.,min(1.,wash),breaker.w));
  }
`
