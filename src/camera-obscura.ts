import * as T from 'three'
import type { Assets } from './assets'
import { giantCamera } from './cliff-house'
import type { Controls } from './controls'
import { clamp, damp, distance, offset, smoothstep } from './math'
import type { View } from './render'
import { Scenery, contactTexture } from './scenery'

// The rotating mirror projects through a 150-inch lens onto a six-foot
// white enamel dish. Its motor makes one clockwise turn in six minutes.
const radius = .9144
const focalLength = 3.81
const motorSpeed = Math.PI / 180
const sealRocks = -1.535

function projectionTable(image: T.Texture) {
  const dish = new T.RingGeometry(0, radius, 160, 30)
  const position = dish.attributes.position
  for (let i = 0; i < position.count; i++) {
    const r2 = position.getX(i) ** 2 + position.getY(i) ** 2
    position.setZ(i, r2 * .086)
  }
  const material = new T.ShaderMaterial({
    uniforms: {
      film: { value: image }, crop: { value: new T.Vector2(1, 1) }, light: { value: 0 },
    },
    vertexShader: `
      varying vec2 surface;
      void main() {
        surface = uv - .5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D film;
      uniform vec2 crop;
      uniform float light;
      varying vec2 surface;
      void main() {
        float r2 = dot(surface,surface) * 4.;
        vec2 p = surface * crop * (.965 + .026*r2);
        vec2 fringe = p * r2 * .0031;
        vec3 image = vec3(texture2D(film, .5+p-fringe).r,
                          texture2D(film, .5+p).g,
                          texture2D(film, .5+p+fringe).b);
        float grain = fract(sin(dot(floor(surface*1536.),vec2(2.3917,91.8471))) * 32615.);
        vec3 enamel = vec3(1.04,1.,.905) * (.989 + .022*grain);
        vec3 color = (image * 1.24 + .014) * (1. - .39*r2*r2);
        gl_FragColor = vec4((color * light + .006) * enamel,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const table = new T.Mesh(dish, material)
  table.rotation.x = -Math.PI / 2
  table.position.y = .863
  return table
}

function gallery(art: Assets['textures']) {
  const scene = new T.Scene()
  scene.background = new T.Color(0x07090a)
  const spill = new T.PointLight(0xc9e6ff, 2.21)
  spill.position.set(.09, 1.42, -.21)
  const door = new T.PointLight(0xffc78a, 1.53, 4)
  door.position.set(-1.6, 1.15, 1.71)
  scene.add(spill, door, new T.AmbientLight(0xa9bddc, .23))

  const boards = new Scenery()
  for (let i = -19; i <= 19; i++) {
    boards.box([i * .187, 1.49, -2.33], [.185, 3, .075], 0x60646b)
    boards.box([i * .187, -.036, 0], [.185, .07, 5], 0x8a7465)
  }
  boards.box([0, .078, -2.26], [7, .15, .07], 0x323339)
  boards.box([0, .921, -2.25], [7, .047, .102], 0x434441)
  for (const x of [-3.48, 3.48]) boards.box([x, 1.5, 0], [.1, 3, 4.7], 0x3e3d3c)
  scene.add(boards.build(new T.MeshStandardMaterial({ map: art.wallply, roughness: .86 }), false))
  const frame = new Scenery()
  for (let sign = -1; sign <= 1; sign += 2) {
    const x = sign * 1.47
    frame.box([x, 1.46, -2.26], [.592, .785, .072], 0x171617)
    frame.box([x, 1.46, -2.218], [.561, .757, .014], 0xb5aa8b)
    const print = new T.Mesh(new T.PlaneGeometry(.463, .64), new T.MeshStandardMaterial({
      map: sign < 0 ? art.missionprint : art.gymprint,
    }))
    print.position.set(x, 1.46, -2.208)
    scene.add(print)
  }

  // Rolled rim, steel skirt, stabilizer and the padded rail around the table.
  const steel = new T.MeshStandardMaterial({ color: 0x9c9b95, metalness: .38, roughness: .39 })
  const skirt = new T.Mesh(new T.CylinderGeometry(radius, radius, .218, 160, 1, true), steel)
  skirt.position.y = .823
  scene.add(skirt)
  const rim = new T.Mesh(new T.TorusGeometry(radius, .006, 10, 160), steel)
  rim.position.y = .933
  rim.rotation.x = Math.PI / 2
  scene.add(rim)
  const guard = new T.TorusGeometry(1.168, .029, 14, 224)
  const uv = guard.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 38)
  const rail = new T.Mesh(guard, new T.MeshStandardMaterial({
    map: art.vinyl, bumpMap: art.vinyl, bumpScale: .002, color: 0x383335, roughness: .51,
  }))
  rail.rotation.x = Math.PI / 2
  rail.position.y = .847
  scene.add(rail)
  frame.cylinder([0, .4, 0], .041, .8, 0x6e6e6a)
  for (let i = 0; i < 10; i++) {
    const angle = (i + .5) * Math.PI / 5
    const x = Math.cos(angle), z = Math.sin(angle)
    frame.cylinder([x * 1.168, .412, z * 1.168], .013, .824, 0x9d8969)
    frame.cylinder([x * 1.168, .797, z * 1.168], .021, .05, 0x524434)
    frame.tube([x * .44, 0, z * .44], [x * .785, .738, z * .785], .013, 0x727372)
    frame.sphere([x * radius, .754, z * radius], [.008, .008, .008], 0x535650)
  }
  scene.add(frame.build(new T.MeshStandardMaterial({ roughness: .49, metalness: .33 }), false))
  const shade = new T.Mesh(new T.PlaneGeometry(3.67, 3.67), new T.MeshBasicMaterial({
    map: contactTexture(), depthWrite: false, transparent: true, color: 0x000000,
  }))
  shade.rotation.x = -Math.PI / 2
  scene.add(shade)
  return scene
}

export class CameraObscura {
  private art: Assets['textures']
  private room?: T.Scene
  private eye = new T.PerspectiveCamera(50, 1, .03, 12)
  private screen = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  private table = projectionTable(this.screen.texture)
  private yaw = sealRocks
  private pitch = -.088
  private elapsed = 0
  private lean = 0
  private target = 0

  constructor(assets: Assets) {
    this.art = assets.textures
  }

  near(p: T.Vector3) {
    return Math.abs(p.y - giantCamera.base) < .26 && distance(p, giantCamera.door) < 2.26
  }

  reset() {
    this.yaw = sealRocks
    this.pitch = -.088
    this.elapsed = this.lean = this.target = 0
    if (!this.room) {
      this.room = gallery(this.art)
      this.room.add(this.table)
    }
  }

  aim(camera: T.PerspectiveCamera, controls: Controls, dt: number) {
    this.elapsed += dt
    this.yaw += controls.lookX * .49 + dt * (motorSpeed + (controls.side + controls.turn) * .81)
    this.pitch = clamp(this.pitch - controls.lookY * .39, -.34, .08)
    this.target = clamp(this.target + dt * controls.forward - .14 * controls.zoom, 0, 1)
    this.lean = damp(this.lean, this.target, 5.6, dt)
    const lens = offset(giantCamera, this.yaw, 1.01)
    camera.position.set(lens.x, giantCamera.base + 4.04, lens.z)
    camera.rotation.set(this.pitch, -this.yaw, 0, 'YXZ')
    const aspect = camera.aspect
    camera.fov = 2 * Math.atan(radius / (focalLength * Math.min(1, aspect))) * 180 / Math.PI
    camera.updateProjectionMatrix()
    const { crop, light } = this.table.material.uniforms
    crop.value.set(Math.min(1, 1 / aspect), Math.min(1, aspect))
    light.value = smoothstep(0, .84, this.elapsed)
    const eye = this.eye
    const approach = 1 - smoothstep(0, 1.28, this.elapsed)
    eye.position.set(.124 * Math.sin(this.yaw - sealRocks) - .48 * approach,
      1.947 - .244 * approach, 1.566 - this.lean * .55 + .64 * approach)
    eye.lookAt(0, .881 + .1 * approach, .285 - this.lean * .19)
    eye.aspect = aspect
    eye.fov = 52 + 35 * clamp(1.45 - aspect, 0, 1) - this.lean * 9
    eye.updateProjectionMatrix()
  }

  render(view: View) {
    this.screen.setSize(view.target.width, view.target.height)
    view.render(undefined, this.screen)
    view.gl.setRenderTarget(null)
    view.gl.render(this.room!, this.eye)
  }
}
