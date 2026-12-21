import { Matrix4, Quaternion, SRGBColorSpace, Vector3, WebGLRenderTarget,
  type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three'
import type { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { screenSpace } from './light'
import { clamp, smoothstep } from './math'

// All history is tied to game time. Pausing to compose a photo must not
// smear the next frame, nor should a teleport inherit the previous room.
export class LensHistory {
  private readonly eye = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly projection = new Matrix4()
  private time = -Infinity
  private fov = 0
  readonly previousClip = { value: new Matrix4() }
  readonly shutter = { value: 0 }
  readonly elapsed = { value: -1 }

  invalidate() { this.time = -Infinity }

  update(camera: PerspectiveCamera, time: number, speed: number) {
    const dt = time - this.time
    const cut = dt < 0 || dt > .25 || this.eye.distanceToSquared(camera.position) > 9 ** 2 ||
      Math.abs(this.rotation.dot(camera.quaternion)) < .9 || Math.abs(camera.fov - this.fov) > 12
    this.elapsed.value = cut ? -1 : dt
    this.shutter.value = cut || dt <= 0 ? 0 : clamp(speed * 2, 0, 1) * Math.min(1, 1 / (96 * dt))
    this.previousClip.value.multiplyMatrices(this.projection, camera.matrixWorld)
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.eye.copy(camera.position)
    this.rotation.copy(camera.quaternion)
    this.fov = camera.fov
    this.time = time
  }
}

// The chase and cockpit cameras use different car meshes. Dissolve from
// the finished view instead of flying through the roof or drawing two cities.
export class CameraBlend {
  private frame?: WebGLRenderTarget
  private last = 0
  private age = 0
  readonly uniforms = {
    outgoing: { value: null as Texture | null },
    outgoingWeight: { value: 0 },
  }

  capture(gl: WebGLRenderer, source: WebGLRenderTarget, post: FullScreenQuad, time: number) {
    if (!gl.properties.has(source)) return
    const scale = Math.min(1, 1280 / Math.max(source.width, source.height))
    const frame = new WebGLRenderTarget(Math.ceil(source.width * scale), Math.ceil(source.height * scale), {
      colorSpace: SRGBColorSpace, depthBuffer: false,
    })
    const output = gl.getRenderTarget()
    try {
      gl.setRenderTarget(frame)
      post.render(gl)
    } catch (error) {
      frame.dispose()
      throw error
    } finally {
      gl.setRenderTarget(output)
    }
    this.frame?.dispose()
    this.frame = frame
    this.uniforms.outgoing.value = frame.texture
    this.uniforms.outgoingWeight.value = 1
    this.last = time
    this.age = 0
  }

  update(time: number) {
    if (!this.frame) return
    // Photo mode and loading screens can render with simulation time stopped.
    if (time <= this.last) return this.clear()
    this.age += time - this.last
    this.last = time
    this.uniforms.outgoingWeight.value = 1 - smoothstep(0, .22, this.age)
    if (!this.uniforms.outgoingWeight.value) this.clear()
  }

  clear() {
    this.frame?.dispose()
    this.frame = undefined
    this.uniforms.outgoing.value = null
    this.uniforms.outgoingWeight.value = 0
  }
}

// One fragment, alternating between two 1x1 targets. Meter in stops and
// clip the tails so a headlamp or a black coat can't drive the iris.
export const metering = screenSpace + `
  uniform sampler2D meter;
  uniform float elapsed;
  uniform float dusk;
  uniform float fog;

  void main() {
    float sum = 0., weight = 0.;
    for (int i=0; i<96; i++) {
      vec2 uv = (vec2(i%12,i/12)+.5) / vec2(12.,8.);
      vec2 delta = uv - vec2(.5,.46);
      float w = 1. / (1.+12.*dot(delta,delta));
      float value = luma(texture2D(frame,uv).rgb);
      sum += w * log2(clamp(value,.012,1.75));
      weight += w;
    }
    float key = mix(.135,.045,dusk) + .095*fog;
    float target = clamp(.35 * (log2(key) - sum / weight),-.58,.68);
    float last = texture2D(meter,vec2(.5)).r;
    float rate = target < last ? 4.8 : 1.55;
    float ev = elapsed < 0. ? target : mix(last,target,1.-exp(-elapsed*rate));
    gl_FragColor = vec4(ev,0.,0.,1.);
  }
`

export const lens = `
  uniform sampler2D outgoing;
  uniform float outgoingWeight;
  uniform sampler2D meter;
  uniform bool adapt;
  uniform mat4 previousClip;
  uniform float shutter;

  // Approximate a short shutter using the actual camera displacement.
  // Keep the dash and the car in focus. Don't sample across silhouettes.
  vec3 movingView(vec3 sharp, vec2 uv, vec3 pos) {
    vec4 old = previousClip * vec4(pos,1.);
    if (old.w < .01) return sharp;
    vec2 motion = (.5+.5*old.xy/old.w-uv) * shutter;
    float radius = length(motion/pixel);
    float k = smoothstep(.5,2.,radius) * smoothstep(.075,.34,length(uv-vec2(.5,.37)));
    if (k < .01) return sharp;
    motion *= min(1.,.009/(pixel.y*radius));
    float total = 1.;
    vec3 sum = sharp;
    for (int i=-2; i<=2; i++) {
      if (i == 0) continue;
      vec2 tap = uv + float(i)*.25*motion;
      float w = 1.-smoothstep(.035,.2,abs(viewDepth(tap)/pos.z+1.));
      sum += texture2D(frame,tap).rgb * w;
      total += w;
    }
    return mix(sharp,sum/total,.81*k);
  }

  vec3 expose(vec3 x) {
    float gain = adapt ? exp2(texture2D(meter,vec2(.5)).r) : 1.;
    vec3 linear = max(vec3(0.),x) * (gain * 1.12);
    vec3 color = AgXToneMapping(linear);
    // Increase separation in the midtones without clipping speculars.
    float y = luma(color);
    return max(vec3(0.),mix(vec3(y),color,1.08)) * (1.+.21*(y-.36)*(1.-y));
  }
`
