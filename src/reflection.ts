import * as T from 'three'
import type { City } from './city'
import { nearFade } from './near-fade'
import { clamp, type Point } from './math'

const up = new T.Vector3(0, 1, 0)

// Short screen-space reflections on the wet parts of the pavement and
// foreshore. Keep the material's own specular lobe for misses and edges.
export const surfaceFilm = `
  uniform sampler2D weather;
  vec3 reflectedFilm(vec3 color, vec3 p, vec3 n, float coat) {
    vec2 world = eye.xz + (viewToWorld * p).xz;
    vec2 grit = textureLod(weather,world*.28,log2(max(1.,-p.z*.3))).rg-.5;
    n = normalize(n + vec3(grit.x,0.,grit.y) * viewToWorld * (.066-.058*coat));
    vec3 v = normalize(-p);
    vec3 ray = reflect(-v,n);
    float fresnel = .021 + .979*pow(1.-clamp(dot(v,n),0.,1.),5.);
    float weight = coat * fresnel * (1.-smoothstep(18.,38.,-p.z));
    if (weight < .008) return color;
    float stepSize = .16;
    float t = .22;
    for (int i=0; i<20; i++) {
      vec3 q = p + ray*t;
      if (q.z > -.12) break;
      vec2 uv = .5 - .5*q.xy/(projectionScale*q.z);
      vec2 edge = min(uv,1.-uv);
      if (min(edge.x,edge.y) < 0.) break;
      float gap = -q.z - viewDepth(uv);
      if (gap > 0.) {
        if (gap > stepSize+.24) break;
        // Refine the first crossing rather than dragging the colour
        // of a foreground silhouette across the ground behind it.
        q -= ray * (stepSize*.5);
        vec2 mid = .5 - .5*q.xy/(projectionScale*q.z);
        if (-q.z > viewDepth(mid)) uv = mid;
        vec2 blur = vec2(pixel.x,2.*pixel.y)*(2.4-1.9*coat);
        vec3 hit = texture2D(frame,uv).rgb * 2.
          + texture2D(frame,uv+blur).rgb + texture2D(frame,uv-blur).rgb;
        weight *= smoothstep(0.,.06,min(edge.x,edge.y)) * (1.-smoothstep(12.,26.,t));
        return mix(color,min(hit*.25,vec3(1.8)),weight);
      }
      stepSize *= 1.23;
      t += stepSize;
    }
    return color;
  }
`

// The projection already includes the eye's depth convention and the
// oblique clip plane. Don't let the renderer rebuild it on first use.
class MirrorCamera extends T.PerspectiveCamera {
  reverse = false
  override get reversedDepth() { return this.reverse }
}

class PlanarMirror {
  readonly target: T.WebGLRenderTarget
  readonly matrix = new T.Matrix4()
  protected camera = new MirrorCamera()
  private clipPlane = new T.Plane()
  private clip = new T.Vector4()
  private corner = new T.Vector4()
  private focus = new T.Vector3()

  constructor(width = 768, height = 432) {
    this.target = new T.WebGLRenderTarget(width, height)
  }

  protected project(eye: T.Camera, normal: T.Vector3, level: number) {
    const mirror = this.camera
    eye.getWorldDirection(this.focus).reflect(normal)
    mirror.position.copy(eye.position).reflect(normal).addScaledVector(normal, 2 * level)
    mirror.up.set(0, 1, 0).applyQuaternion(eye.quaternion).reflect(normal)
    mirror.lookAt(this.focus.add(mirror.position))
    mirror.updateMatrixWorld()

    mirror.reverse = eye.reversedDepth
    mirror.projectionMatrix.copy(eye.projectionMatrix)
    this.matrix.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
    this.clipPlane.set(normal, -level - 0.015).applyMatrix4(mirror.matrixWorldInverse)
    const { x, y, z } = this.clipPlane.normal
    this.clip.set(x, y, z, this.clipPlane.constant)
    const reverse = eye.reversedDepth
    this.corner.set(Math.sign(x), Math.sign(y), reverse ? 0 : 1, 1).applyMatrix4(eye.projectionMatrixInverse)
    const far = this.clip.dot(this.corner)
    if (far <= 0.001) return false
    this.clip.multiplyScalar((reverse ? -1 : 2) / far)
    const m = mirror.projectionMatrix.elements
    // The two device depth ranges are [1,0] for reversed Z and [-1,1] for WebGL.
    for (let i = 0; i < 4; i++) {
      m[i * 4 + 2] = this.clip.getComponent(i) + (reverse ? 1 : -1) * m[i * 4 + 3]
    }
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
    return true
  }

  protected capture(gl: T.WebGLRenderer, scene: T.Object3D, eye: T.Camera, normal: T.Vector3, level: number) {
    if (!this.project(eye, normal, level)) return false
    const frame = gl.getRenderTarget()
    const shadows = gl.shadowMap.autoUpdate
    gl.shadowMap.autoUpdate = false
    const fade = nearFade.value
    // Nothing stands between a mirror and Miles, so it shows every tree whole.
    nearFade.value = 0
    gl.setRenderTarget(this.target)
    try {
      gl.render(scene, this.camera)
    } finally {
      gl.setRenderTarget(frame)
      gl.shadowMap.autoUpdate = shadows
      nearFade.value = fade
    }
    return true
  }
}

// The nearest lake takes precedence over the bay. Clip the terrain below
// the reflected waterline and skip secondary views (mirrors and windows).
export class BayReflection extends PlanarMirror {
  readonly unproject = new T.Matrix4()
  private last = new T.Vector3(Infinity, Infinity, Infinity)
  private level = -1
  private lastEye = new T.Vector3(Infinity, Infinity, Infinity)
  private lastLook = new T.Vector3()
  private look = new T.Vector3()
  private lastLevel = -1
  private age = 0

  constructor() {
    super()
    this.target.depthTexture = new T.DepthTexture(this.target.width, this.target.height)
  }

  private shoreline(city: City, eye: T.Vector3) {
    if (eye.distanceToSquared(this.last) < 100) return this.level
    this.last.copy(eye)
    this.level = -1
    let best = 145 ** 2
    for (const block of city.nearby(eye, 145)) {
      for (const [left, top, right, bottom, level] of block.lakes) {
        const dx = Math.max(0, eye.x - right, left - eye.x)
        const dz = Math.max(0, eye.z - bottom, top - eye.z)
        const d = dx * dx + dz * dz
        if (d >= best || eye.y < level || eye.y > level + 52) continue
        best = d
        this.level = level
      }
    }
    if (this.level >= 0 || eye.y > 52) return this.level
    for (let x = -144; x <= 144; x += 32) {
      for (let z = -144; z <= 144; z += 32) {
        if (city.height(eye.x + x, eye.z + z) < 0) {
          this.level = 0
          return this.level
        }
      }
    }
    return this.level
  }

  draw(gl: T.WebGLRenderer, scene: T.Scene, eye: T.Camera, water: T.Mesh, city: City) {
    const frame = gl.getRenderTarget()
    if (!frame || frame.width < 940) return -1
    const level = this.shoreline(city, eye.position)
    if (level < 0 || eye.position.y < level) {
      this.lastLevel = -1
      return -1
    }
    const dir = eye.getWorldDirection(this.look)
    const moved = this.lastEye.distanceToSquared(eye.position)
    const turned = this.lastLook.dot(dir)
    const limit = moved < 0.004 && turned > 0.9999 ? 6 : 3
    if (this.lastLevel === level && this.age < limit && moved < 0.12 && turned > 0.999 &&
        gl.properties.has(this.target)) {
      this.age++
      return level
    }
    water.visible = false
    try {
      const ok = this.capture(gl, scene, eye, up, level)
      if (ok) {
        this.unproject.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse)
        this.lastLevel = level
        this.lastEye.copy(eye.position)
        this.lastLook.copy(dir)
        this.age = 1
        return level
      }
      this.lastLevel = -1
      return -1
    } finally {
      water.visible = true
    }
  }
}

// Trace from the pane to a wall, floor or ceiling, then reproject onto
// the original central perspective of the room.
export const roomProjection = `
  vec2 roomUV(vec2 p, vec2 span, vec3 ray, vec2 normal, float recess) {
    vec2 dir = vec2(dot(ray.xz, vec2(normal.y, -normal.x)), ray.y);
    float inward = max(0.001, -dot(ray.xz, normal));
    vec2 bounds = (0.5 * span - sign(dir) * p) / max(abs(dir), vec2(0.0001));
    float depth = min(span.x * 0.72, span.y * 1.46);
    float t = max(0., min(min(bounds.x, bounds.y), (depth - recess) / inward));
    return (p + t * dir) / span / (1. + (recess + t * inward) / depth) + 0.5;
  }
`

export const paneReflection = `
  uniform sampler2D storeGlass;
  uniform vec4 storePlane;
  uniform mat4 storeMirror;
  vec3 streetView(vec3 world, vec3 outward, vec3 environment, float range, float fresnel, float glass) {
    float gap = abs(dot(world,storePlane.xyz) - storePlane.w);
    float facing = dot(outward,storePlane.xyz);
    float reflectivity = smoothstep(0.945,0.999,facing)*(1.-smoothstep(0.25,0.95,gap))
                       * (1.-smoothstep(10.,19.,range));
    if (glass*reflectivity > 0.001) {
      vec4 projected = storeMirror * vec4(world,1.);
      vec2 uv = projected.xy / projected.w * 0.5 + 0.5;
      vec2 edge = smoothstep(vec2(0.),vec2(0.052),min(uv,1.-uv));
      vec3 street = texture2D(storeGlass,uv).rgb;
      environment = mix(environment, street * (0.15 + 0.51*fresnel), edge.x*edge.y*reflectivity);
    }
    return environment;
  }
`

// Each quadrant of the room atlas is a single perspective shared across
// neighboring sashes, behind the modeled blinds, tables and steel braces.
function projectedRoom(material: T.MeshStandardMaterial, size: T.Vector2) {
  material.onBeforeCompile = shader => {
    shader.uniforms.roomSize = { value: size }
    shader.fragmentShader = 'uniform vec2 roomSize;\n' + roomProjection + shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        vec3 outward = transformDirectionByInverseViewMatrix(normal,viewMatrix);
        vec3 ray = transformDirectionByInverseViewMatrix(-vViewPosition,viewMatrix);
        vec2 tile = floor(vMapUv * 2.);
        vec2 span = roomSize;
        vec2 p = (fract(vMapUv * 2.) - .5) * span * vec2(1.,-1.);
        vec2 st = roomUV(p,span,ray,outward.xz,0.);
        vec2 uv = (tile + vec2(st.x,1.-st.y)) * .5;
        outgoingLight = texture2D(map,uv).rgb * .52;
        #include <opaque_fragment>
      `)
  }
}

function reflectivePanes(material: T.MeshStandardMaterial, windows: WindowReflection) {
  material.depthWrite = false
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, windows.uniforms)
    shader.fragmentShader = paneReflection + shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        vec3 outward = transformDirectionByInverseViewMatrix(normal,viewMatrix);
        float range = length(vViewPosition);
        vec3 world = cameraPosition + transformDirectionByInverseViewMatrix(-vViewPosition,viewMatrix) * range;
        float fresnel = pow(1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        vec3 reflection = streetView(world,outward,vec3(.013,.021,.032),range,fresnel,1.);
        outgoingLight += reflection / diffuseColor.a;
        diffuseColor.a = mix(diffuseColor.a,.92,fresnel);
        #include <opaque_fragment>
      `)
  }
}

export function glazeLandmark(house: T.Group, windows: WindowReflection, size: T.Vector2) {
  house.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    if (node.material.name === 'rooms') projectedRoom(node.material, size)
    if (node.material.name === 'glass') {
      node.castShadow = false
      reflectivePanes(node.material, windows)
    }
  })
  const detail = house.getObjectByName('detail')!
  const lod = new T.LOD()
  lod.addLevel(detail, 0)
  lod.addLevel(new T.Group(), 157, .12)
  house.add(lod)
  return house
}

// Adjacent panes on the same street wall share one reflection. Favor the
// current plane at a corner so the mirror doesn't alternate with every step.
export class WindowReflection extends PlanarMirror {
  private image = { value: null as T.Texture | null }
  private plane = new T.Vector4(0, 0, 0, 0)
  readonly uniforms = {
    storeGlass: this.image,
    storePlane: { value: this.plane },
    storeMirror: { value: this.matrix },
  }
  private landmarks: number[][] = []
  private direction = new T.Vector3()
  private normal = new T.Vector3()
  private city: City
  private distant: T.Group
  private lastEye = new T.Vector3()
  private lastLook = new T.Vector3()
  private age = 0

  constructor(city: City, distant: T.Group) {
    super(640, 360)
    this.city = city
    this.distant = distant
  }

  // Custom landmarks supply their glass perimeter in metres. Store it in
  // the same quarter-metre units and winding as the building footprints.
  addLandmark(corners: Point[]) {
    this.landmarks.push(corners.flatMap(p => [p.x * 4, p.z * 4]))
  }

  private select(eye: T.PerspectiveCamera) {
    const p = eye.position
    const look = eye.getWorldDirection(this.direction)
    const halfAngle = Math.atan(eye.aspect * Math.tan(eye.fov * Math.PI / 360))
    const edge = Math.cos(halfAngle * 0.92)
    let best = 0
    let level = 0
    const consider = (points: Int16Array | number[], minWidth: number) => {
      for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
        const ax = points[j] / 4, az = points[j + 1] / 4
        const dx = points[i] / 4 - ax, dz = points[i + 1] / 4 - az
        const len = Math.hypot(dx, dz)
        if (len < minWidth) continue
        const nx = -dz / len, nz = dx / len
        const gap = nx * (p.x - ax) + nz * (p.z - az)
        if (gap < 0.26 || gap > 14) continue
        const toward = -look.x * nx - look.z * nz
        if (toward < -0.16) continue
        const reach = Math.min(10, gap / Math.max(0.22, toward))
        const t = clamp(((p.x + look.x * reach - ax) * dx + (p.z + look.z * reach - az) * dz) / (len * len), 0, 1)
        const x = ax + t * dx - p.x, z = az + t * dz - p.z
        const range = Math.hypot(x, z)
        const alignment = (x * look.x + z * look.z) / range
        if (range > 16 || alignment < edge) continue
        const previous = this.plane
        const same = previous.x * nx + previous.z * nz > 0.997 &&
          Math.abs(previous.x * ax + previous.z * az - previous.w) < 0.45
        const score = (alignment - edge) * (same ? 1.4 : 1) / (1 + range * 0.22)
        if (score <= best) continue
        best = score
        this.normal.set(nx, 0, nz)
        level = nx * ax + nz * az
      }
    }
    for (const points of this.landmarks) consider(points, 3.5)
    for (const block of this.city.nearby(p, 72)) {
      for (const b of block.buildings) {
        if (b.code >= 4 || b.height < 4 || (b.x - p.x) ** 2 + (b.z - p.z) ** 2 > (b.radius + 15) ** 2) continue
        consider(b.lobby ?? b.polygon, b.lobby ? 2.3 : 3.5)
      }
    }
    if (!best) return false
    if (this.plane.x !== this.normal.x || this.plane.z !== this.normal.z || this.plane.w !== level) {
      this.age = 0
      this.plane.set(this.normal.x, 0, this.normal.z, level)
    }
    return true
  }

  // Aim at a window one metre away, straight ahead or turned to one side.
  private face(eye: T.PerspectiveCamera, turn: number) {
    eye.getWorldDirection(this.normal).setY(0).normalize().negate().applyAxisAngle(up, turn)
    return this.normal.dot(eye.position) - 1
  }

  view(eye: T.PerspectiveCamera, turn: number) {
    this.project(eye, this.normal, this.face(eye, turn))
    const { projectionMatrix, matrixWorldInverse, coordinateSystem, reversedDepth } = this.camera
    return new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(projectionMatrix, matrixWorldInverse), coordinateSystem, reversedDepth)
  }

  // Draw one part of the scene the way that window would reflect it.
  prepare(gl: T.WebGLRenderer, scene: T.Object3D, eye: T.PerspectiveCamera, part: T.Object3D, turn: number) {
    const others = scene.children.filter(node => node.visible && node !== part && !(node instanceof T.Light))
    for (const node of others) node.visible = false
    this.image.value = null
    try {
      this.capture(gl, scene, eye, this.normal, this.face(eye, turn))
    } finally {
      for (const node of others) node.visible = true
      this.plane.set(0, 0, 0, 0)
      this.age = 0
    }
  }

  draw(gl: T.WebGLRenderer, scene: T.Scene, eye: T.PerspectiveCamera, scale: number) {
    if (scale < 1 || !this.select(eye)) {
      this.plane.set(0, 0, 0, 0)
      this.image.value = null
      this.age = 0
      return
    }
    // On High, reuse the planar reflection briefly during slow movement.
    // A cut, rapid turn or a change of street wall always takes a fresh sample.
    const moved = this.lastEye.distanceToSquared(eye.position)
    const turned = this.lastLook.dot(this.direction)
    const limit = moved < 0.004 && turned > 0.9999 ? 4 : 2
    if (scale === 1 && this.age > 0 && this.age < limit && moved < 0.04 && turned > 0.9995 &&
        gl.properties.has(this.target)) {
      this.age++
      return
    }
    // Detach the sampler while rendering into that same texture.
    this.image.value = null
    this.distant.visible = false
    try {
      if (this.capture(gl, scene, eye, this.normal, this.plane.w)) {
        this.image.value = this.target.texture
        this.lastEye.copy(eye.position)
        this.lastLook.copy(this.direction)
        this.age = 1
      } else {
        this.age = 0
        this.plane.set(0, 0, 0, 0)
      }
    } finally {
      this.distant.visible = true
    }
  }
}
