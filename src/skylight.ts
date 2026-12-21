import * as T from 'three'

// Only solid, stationary architecture participates. The regular camera
// still sees the same meshes on layer zero.
export const roofLayer = 1
const span = 128
const step = 8

// Each channel stores how much of the sky above a different storey is
// covered. MAX blending keeps the highest roof; the mip chain integrates
// coverage over progressively wider cones, even behind the camera.
export class Skylight {
  private readonly target = new T.WebGLRenderTarget(512, 512, {
    depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter,
  })
  private readonly camera = new T.OrthographicCamera(-span/2, span/2, span/2, -span/2, 0, 640)
  private readonly center = new T.Vector3(Infinity, Infinity, Infinity)
  private readonly clear = new T.Color()
  readonly uniforms = {
    roofs: { value: this.target.texture },
    roofCenter: { value: this.center },
  }
  private readonly material = new T.ShaderMaterial({
    uniforms: this.uniforms, side: T.DoubleSide, depthTest: false, depthWrite: false,
    blending: T.CustomBlending, blendEquation: T.MaxEquation,
    vertexShader: `
      uniform vec3 roofCenter;
      varying float height;
      void main() {
        vec4 p = vec4(position, 1.);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        vec4 world = modelMatrix * p;
        height = world.y - roofCenter.y;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying float height;
      void main() {
        vec4 rise = vec4(height) - vec4(-1.,0.,1.,2.) * ${step}.;
        gl_FragColor = smoothstep(vec4(0.),vec4(3.),rise);
      }`,
  })

  constructor() {
    this.camera.layers.set(roofLayer)
    this.camera.rotation.x = -Math.PI / 2
  }

  update(gl: T.WebGLRenderer, scene: T.Scene, eye: T.Vector3) {
    const { center, camera } = this
    if (Math.abs(eye.x - center.x) < 12 && Math.abs(eye.z - center.z) < 12 &&
        Math.abs(eye.y - center.y) < 5 && gl.properties.has(this.target)) return
    // Snap to the coarsest filter footprint so a recenter never slides
    // the same shadow across a stationary street.
    center.set(Math.round(eye.x / 16) * 16, Math.round(eye.y / step) * step, Math.round(eye.z / 16) * 16)
    camera.position.copy(center).y += 512
    const previous = scene.overrideMaterial
    const output = gl.getRenderTarget()
    const alpha = gl.getClearAlpha()
    gl.getClearColor(this.clear)
    try {
      gl.setClearColor(0, 0)
      gl.setRenderTarget(this.target)
      scene.overrideMaterial = this.material
      gl.render(scene, camera)
    } finally {
      scene.overrideMaterial = previous
      gl.setRenderTarget(output)
      gl.setClearColor(this.clear, alpha)
    }
  }
}

export const skyVisibility = `
  uniform sampler2D roofs;
  uniform vec3 roofCenter;

  float coverage(vec2 uv, float height, float lod) {
    vec4 layers = textureLod(roofs,uv,lod);
    float level = clamp(height / ${step}.,-1.,2.);
    return dot(layers,max(vec4(0.),1.-abs(vec4(-1.,0.,1.,2.)-level)));
  }

  float shelter(vec3 pos, vec3 normal) {
    vec3 p = eye - roofCenter + viewToWorld * pos;
    float range = length(pos);
    if (range > 44.) return 0.;
    vec2 uv = .5 + p.xz * vec2(1.,-1.) / ${span}.;
    // Open the cones toward the surface normal. A vertical facade
    // shouldn't darken itself as much as the pavement at its feet.
    vec2 outward = (viewToWorld * normal).xz * vec2(1.,-1.) / ${span}.;
    float near = coverage(uv + outward, p.y + .6, 4.);
    float mid = coverage(uv + outward*2., p.y + 2., 5.);
    float far = coverage(uv + outward*4., p.y + 5., 6.);
    return (.42*near + .35*mid + .23*far) * (1.-smoothstep(28.,44.,range))
      * (1.-smoothstep(9.,16.,abs(p.y)));
  }
`
