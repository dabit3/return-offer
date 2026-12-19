import * as T from 'three'
import type { City } from './city'
import type { Lawn } from './lawn'
import type { addSky } from './sky'
import { distance, offset, smoothstep, type Point } from './math'

// Each cell stores the last two soles to touch it. A shared cell should
// not slice the heel off the previous footprint when the player turns.
const size = 64
const cellsPerMeter = 2.5
const radius = .19

interface Impression extends Point {
  ground: number
  yaw: number
  side: number
  made: number
  pressure: number
}

export class Footprints {
  private prints: Impression[] = []
  private toe = new T.Vector3()
  private data = new Float32Array(size * size * 8)
  readonly map = new T.DataTexture(this.data, size * 2, size, T.RGBAFormat, T.FloatType)

  constructor(
    private city: City, private time: { value: number },
    private shore: Pick<ReturnType<typeof addSky>, 'swash' | 'spray'>,
    private lawn: Lawn,
  ) {
    this.map.needsUpdate = true
  }

  imprint(bone: T.Object3D, heading: number, right: boolean, speed: number) {
    const toe = bone.getWorldPosition(this.toe)
    if (toe.x > -4500 || toe.z < -1920 || toe.z > 5700) return 'gravel'
    const side = right ? 1 : -1
    const yaw = heading + side * .135
    const center = offset(toe, yaw, -.048)
    if (!this.lawn.sandAt(center)) return 'gravel'
    const ground = this.city.terrainHeight(center.x, center.z)
    if (Math.abs(ground - toe.y) > .16) return 'gravel'
    const dx = this.city.terrainHeight(center.x + .25, center.z) - this.city.terrainHeight(center.x - .25, center.z)
    const dz = this.city.terrainHeight(center.x, center.z + .25) - this.city.terrainHeight(center.x, center.z - .25)
    if (Math.hypot(dx, dz) > .23) return 'gravel'
    const level = this.shore.swash(center, this.time.value)
    if (level - ground > .048) {
      this.shore.spray.kick(center, yaw, speed, level, level - ground, this.time.value)
      return 'splash'
    }
    this.prints.push({ ...center, ground, side, yaw, made: this.time.value, pressure: 1 })
    return 'sand'
  }

  update(p: Point, time: number) {
    if (!this.prints.length) return
    this.data.fill(0)
    let count = 0
    for (const mark of this.prints) {
      const range = distance(mark, p)
      if (mark.ground < .75) {
        const depth = this.shore.swash(mark, time) - mark.ground
        mark.pressure = Math.min(mark.pressure, 1 - smoothstep(.005, .094, depth))
      }
      const fade = (1 - smoothstep(9, 12, range)) * (1 - smoothstep(18, 27, time - mark.made))
      if (mark.pressure * fade < .001) continue
      this.prints[count++] = mark
      // Write adjacent cells when a heel or toe crosses the cell boundary.
      for (let z = Math.floor((mark.z - radius) * cellsPerMeter); z <= (mark.z + radius) * cellsPerMeter; z++) {
        for (let x = Math.floor((mark.x - radius) * cellsPerMeter); x <= (mark.x + radius) * cellsPerMeter; x++) {
          const i = ((z & (size - 1)) * size + (x & (size - 1))) * 8
          if (this.data[i + 3]) this.data.copyWithin(i + 4, i, i + 4)
          this.data[i] = mark.x
          this.data[i + 1] = mark.z
          this.data[i + 2] = mark.yaw
          this.data[i + 3] = mark.side * mark.pressure * fade
        }
      }
    }
    this.prints.length = count
    this.map.needsUpdate = true
  }
}

export const impressions = `
  uniform highp sampler2D tracks;
  uniform sampler2D tread;
  vec3 sole(vec4 mark, vec2 p, vec2 dx, vec2 dy) {
    vec2 delta = p - mark.xy;
    if (dot(delta,delta) > .038) return vec3(0.);
    float c = cos(mark.z), s = sin(mark.z);
    mat2 shoe = mat2(c,s,s,-c);
    vec2 scale = vec2(5. * sign(mark.w), 2.5);
    vec2 uv = .5 + (shoe * delta) * scale;
    vec3 relief = textureGrad(tread, uv, shoe * dx * scale, shoe * dy * scale).rgb;
    relief.r -= 171./255.;
    return relief * abs(mark.w);
  }
  vec3 shoePrint(vec2 p, float sandAmount) {
    vec2 dx = dFdx(p), dy = dFdy(p);
    if (sandAmount < .01 || p.x > -4500.) return vec3(0.);
    ivec2 cell = ivec2(mod(floor(p * ${cellsPerMeter}), ${size}.));
    cell.x *= 2;
    vec4 mark = texelFetch(tracks, cell, 0);
    if (mark.w == 0.) return vec3(0.);
    vec3 relief = sole(mark, p, dx, dy);
    vec4 older = texelFetch(tracks, cell + ivec2(1,0), 0);
    if (older.w != 0.) {
      vec3 previous = sole(older, p, dx, dy);
      if (previous.g > relief.g) relief = previous;
    }
    return relief * sandAmount;
  }
`
