import * as T from 'three'
import { SunLight } from 'three/addons/lights/SunLight.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { SUN } from './sky'
import type { WindowReflection } from './reflection'
import { clamp } from './math'
import { screenSpace, indirect, atmosphere, marineLayer } from './light'
import { CoastalFogHistory, coastalAir } from './coastal-air'
import { Weather } from './weather'
import { releaseHiddenImageTextures } from './texture-residency'

function updateDynamicMatrices(scene: T.Scene) {
  for (const child of scene.children) {
    if (child.visible && child.matrixWorldAutoUpdate) child.updateMatrixWorld()
  }
}

  // The scene is lit in linear space. Apply contact shading and distance haze before
// compressing the highlights, so the skyline fades into the same sky as the bay.
const finish = screenSpace + coastalAir + T.ShaderChunk.tonemapping_pars_fragment + `
  uniform sampler2D bounce;
  uniform sampler2D scatter;
  uniform sampler2D stratus;
  uniform bool coastal;
  uniform bool detailed;
  uniform mat3 viewToWorld;
  uniform vec3 sun;
  uniform vec3 eye;
  uniform float speed;
  uniform float fade;
  uniform float flash;
  uniform float focus;
  uniform float dusk;
  uniform float fog;

  vec3 antialias(vec2 uv) {
    vec3 center = texture2D(frame,uv).rgb;
    vec3 a = texture2D(frame,uv + pixel*vec2(-0.6,-0.6)).rgb;
    vec3 b = texture2D(frame,uv + pixel*vec2( 0.6,-0.6)).rgb;
    vec3 c = texture2D(frame,uv + pixel*vec2(-0.6, 0.6)).rgb;
    vec3 d = texture2D(frame,uv + pixel*vec2( 0.6, 0.6)).rgb;
    float al = luma(a), bl = luma(b), cl = luma(c), dl = luma(d);
    float cmax = max(max(al,bl),max(cl,dl));
    float cmin = min(min(al,bl),min(cl,dl));
    if (cmax-cmin < max(0.016, 0.15*cmax)) return max(vec3(0.), center*1.21 - (a+b+c+d)*0.0525);
    vec2 edge = vec2(cl+dl-al-bl, al+cl-bl-dl);
    float reduce = max((al+bl+cl+dl)*0.042, 0.005);
    edge = clamp(edge/(min(abs(edge.x),abs(edge.y))+reduce),vec2(-6.),vec2(6.))*pixel;
    vec3 near = 0.5*(texture2D(frame,uv-edge/6.).rgb+texture2D(frame,uv+edge/6.).rgb);
    vec3 far = near*0.5 + 0.25*(texture2D(frame,uv-edge/2.).rgb+texture2D(frame,uv+edge/2.).rgb);
    float v = luma(far);
    return mix(center, (v<cmin || v>cmax) ? near : far, 0.88);
  }

  // Sample the background through a circular aperture. Reject closer taps
  // so that a face or a strand of hair stays sharp against the skyline.
  vec3 defocus(vec2 uv, float z, vec3 sharp) {
    float blur = max(0.,1. - (focus+0.16)/z);
    float radius = min(0.013,0.0029/(projectionScale.y*focus))*blur;
    if (radius < pixel.y*0.65) return sharp;
    vec2 disc = radius*vec2(pixel.x/pixel.y,1.);
    vec3 sum = sharp;
    float weight = 1.;
    vec2 axis = vec2(1.,0.);
    for (int i=0; i<28; i++) {
      vec2 tap = uv+axis*disc*sqrt((float(i)+0.5)/28.);
      axis = mat2(-0.73737,0.67549,-0.67549,-0.73737)*axis;
      float k = smoothstep(0.,0.7, (1.-(focus+0.16)/viewDepth(tap))/blur);
      sum += texture2D(frame,tap).rgb*k;
      weight += k;
    }
    return mix(sharp,sum/weight,smoothstep(0.65,1.8,radius/pixel.y));
  }

  // Reject samples across silhouettes when upsampling the diffuse light.
  vec3 shade(vec2 uv, float z, vec3 color) {
    vec2 size = vec2(textureSize(bounce,0));
    vec2 center = floor(uv*size)+0.5;
    vec4 sum = vec4(0.);
    float weights = 0.;
    for (int i=-1; i<=1; i++) {
      for (int j=-1; j<=1; j++) {
        vec2 tap = (center+vec2(float(i),float(j))) / size;
        float dz = viewDepth((floor(tap/pixel)+0.5)*pixel) / z - 1.;
        vec2 delta = (tap-uv)*size;
        float w = 1. / (1.+dot(delta,delta)+12800.*dz*dz);
        sum += texture2D(bounce,tap) * w;
        weights += w;
      }
    }
    vec4 incoming = sum / max(weights,0.001);
    vec3 reflectance = min(vec3(0.82),color*3.5);
    vec3 shaded = color * incoming.a + incoming.rgb * reflectance;
    return mix(color,shaded,smoothstep(0.,0.35,weights)*(1.-smoothstep(65.,100.,z)));
  }

  vec4 haze(vec2 uv) {
    vec4 sum = texture2D(scatter,uv) * 4.;
    for (int i=0; i<8; i++) {
      float angle = float(i)*0.785398;
      vec2 offset = vec2(cos(angle),sin(angle))*pixel;
      sum += 2.*texture2D(scatter,uv+offset*4.6);
      sum += texture2D(scatter,uv+offset*12.8);
    }
    return sum/28.;
  }

  vec3 expose(vec3 x) {
    return AgXToneMapping(max(vec3(0.),x)*1.12);
  }

  void main() {
    vec2 uv = uvScreen;
    vec2 center = uv-0.5;
    float noise = jitter();
    float depthZ = viewDepth(uv);
    vec3 pos = viewRay(uv) * depthZ;
    vec3 ray = normalize(viewToWorld * pos);
    vec3 col = antialias(uv);
    if (detailed && focus > 0.0 && focus < 4.0) col = defocus(uv, depthZ, col);
    if (detailed && depthZ < 100.) col = shade(uv,depthZ,col);
    if (speed > 0.01) {
      vec2 drift = center * dot(center,center) * 0.035 * speed;
      vec3 smear = texture2D(frame, uv+drift).rgb + texture2D(frame,uv+drift*0.55).rgb;
      col = mix(col, smear*0.5, 0.37);
    }
    float dist = length(pos);
    float toward = max(dot(ray,sun),0.0);
    float forward = aerosolPhase(toward);
    vec3 gauze = horizonLight(forward);
    gauze = mix(gauze, gauze * vec3(.25,.28,.43) + vec3(.016,.02,.042), dusk);
    vec4 air = detailed ? haze(uv) : vec4(0.,0.,0.,0.68);
    if (depthZ < .999 / depthRange.y) {
      col = mix(gauze,col,airTransmission(ray,dist,eye.y));
    }
    float sunPath = air.a * min(dist,108.);
    col += (1.-.91*dusk) * vec3(1.,0.65,0.34) * (sunPath * (0.00010+0.00178*forward) + pow(toward,28.) * 0.022);
    col += air.rgb*0.072;
    if (coastal && dist > 5.) {
      vec4 cloud = texture2D(stratus,uv);
      float reach = cloud.g * 16000.;
      float width = max(42.,cloud.b * 8000.);
      float veil = cloud.a * smoothstep(reach-width,reach+width,dist);
      vec3 shadow = vec3(0.25,0.33,0.43) + vec3(0.23,0.135,0.09)*forward;
      vec3 lit = vec3(0.85,0.9,0.98) + vec3(1.58,0.92,0.46)*forward;
      vec3 mist = mix(shadow,lit,smoothstep(0.31,1.,cloud.r));
      col = mix(col,mix(mist * (1.-.8*dusk),gauze,0.4*smoothstep(300.,3400.,reach)),veil);
    }
    if (fog > .001) {
      float bank = smoothstep(18., 270., dist - 26. * ray.x);
      float low = 1. - smoothstep(.02, .43, ray.y);
      float veil = fog * bank * (.46 + .51 * low);
      vec3 marine = mix(vec3(.47,.58,.64), vec3(.81,.87,.90), low);
      col = mix(col, vec3(luma(col)), fog * .43);
      col = mix(col, marine, veil);
    }
    col = expose(col) * (1.-0.27*dot(center,center));
    col = mix(col, vec3(1.0,0.92,0.79), flash);
    col = max(vec3(0.),col) * fade;
    gl_FragColor = vec4(col,1.);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (noise-0.5)*0.011;
  }
`

export class View {
  private shadowOnly = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  private bodyMaterials = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
  private hidden = new Map<T.Mesh, T.Material | T.Material[]>()
  private contextRestored = false
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(55, 1, 0.12, 36000)
  readonly gl: T.WebGLRenderer
  windows?: WindowReflection
  readonly sun = new SunLight(0xffc886, 6.55)
  readonly ambient = new T.HemisphereLight(0xc7deff, 0xc3a47b, 0.93)
  readonly weather = new Weather()
  private litDusk = 0
  readonly target: T.WebGLRenderTarget
  private readonly diffuse: T.WebGLRenderTarget
  private readonly air: T.WebGLRenderTarget
  private readonly clouds: T.WebGLRenderTarget
  private readonly marine: FullScreenQuad
  private readonly fogHistory = new CoastalFogHistory()
  private readonly channel = new T.Box3(new T.Vector3(-5740, 0, -8500), new T.Vector3(-490, 217, -5450))
  private readonly frustum = new T.Frustum()
  private readonly projection = new T.Matrix4()
  private readonly lighting: FullScreenQuad
  private readonly mist: FullScreenQuad
  private readonly post: FullScreenQuad
  readonly uniforms = {
    frame: { value: null as T.Texture | null },
    depth: { value: null as T.DepthTexture | null },
    reversed: { value: false },
    detailed: { value: true },
    bounce: { value: null as T.Texture | null },
    scatter: { value: null as T.Texture | null },
    stratus: { value: null as T.Texture | null },
    coastal: { value: false },
    fogMin: { value: this.channel.min },
    fogMax: { value: this.channel.max },
    time: { value: 0 },
    weather: { value: null as T.Texture | null },
    eye: { value: this.camera.position },
    shadowAtlas: { value: null as T.DepthTexture | null },
    nearShadow: { value: new T.Matrix4() },
    farShadow: { value: new T.Matrix4() },
    splitDepth: { value: 0 },
    pixel: { value: new T.Vector2() },
    projectionScale: { value: new T.Vector2() },
    depthRange: { value: new T.Vector2(1 / this.camera.near, 1 / this.camera.far) },
    viewToWorld: { value: new T.Matrix3() },
    sun: { value: SUN },
    speed: { value: 0 },
    fade: { value: 1 },
    flash: { value: 0 },
    focus: { value: 0 },
    dusk: this.weather.dusk,
    fog: this.weather.fog,
  }

  private scale = 1

  get contextLost() { return this.gl.getContext().isContextLost() }

  releaseHiddenTextures() {
    // Re-uploaded textures can still have Three.js dispose listeners from the lost context.
    if (this.contextLost || this.contextRestored) return
    releaseHiddenImageTextures(this.scene, texture => this.gl.properties.has(texture))
  }

  get duskEnabled() { return this.weather.mood === 'neon-dusk' }

  setDusk(enabled: boolean) { this.weather.set(enabled ? 'neon-dusk' : 'golden-hour') }

  updateDusk(dt: number) {
    this.weather.update(dt)
    const amount = this.uniforms.dusk.value
    if (amount === this.litDusk) return
    this.litDusk = amount
    this.sun.intensity = 6.55 * (1 - .968 * amount)
    this.ambient.intensity = .93 * (1 - .69 * amount)
    this.scene.environmentIntensity = .27 * (1 - .75 * amount)
  }

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance', reversedDepthBuffer: true })
    this.scene.matrixWorldAutoUpdate = false
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = T.PCFShadowMap
    this.gl.info.autoReset = false
    this.sun.position.copy(SUN)
    this.sun.castShadow = true
    // Two texel-snapped cascades, packed side by side in one depth atlas.
    const resolution = Math.min(2048, this.gl.capabilities.maxTextureSize / 2)
    this.sun.shadow.mapSize.set(resolution, resolution)
    this.sun.shadow.camera.far = 148
    this.sun.shadow.normalBias = 0.027
    this.sun.shadow.bias = this.gl.capabilities.reversedDepthBuffer ? 0.000068 : -0.000068
    this.sun.shadow.radius = 1.86
    this.scene.add(this.sun, this.ambient)

    const gl = this.gl.getContext()
    const hdr = !!gl.getExtension('EXT_color_buffer_float')
    const reversed = this.gl.capabilities.reversedDepthBuffer
    this.target = new T.WebGLRenderTarget(4, 4, {
      type: hdr ? T.HalfFloatType : T.UnsignedByteType,
      depthTexture: new T.DepthTexture(4, 4, reversed ? T.FloatType : T.UnsignedIntType),
    })
    this.uniforms.frame.value = this.target.texture
    this.uniforms.depth.value = this.target.depthTexture
    this.uniforms.reversed.value = reversed
    const options = { type: this.target.texture.type, depthBuffer: false }
    this.diffuse = new T.WebGLRenderTarget(1, 1, options)
    this.air = new T.WebGLRenderTarget(1, 1, options)
    this.clouds = new T.WebGLRenderTarget(1, 1, options)
    this.uniforms.stratus.value = this.clouds.texture
    this.uniforms.bounce.value = this.diffuse.texture
    this.uniforms.scatter.value = this.air.texture
    const pass = (fragmentShader: string) => new FullScreenQuad(new T.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 uvScreen;
        void main(){ uvScreen=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
      fragmentShader,
    }))
    this.lighting = pass(indirect)
    this.mist = pass(atmosphere)
    this.marine = pass(marineLayer)
    this.post = pass(finish)
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextRestored = true
      this.fogHistory.invalidate()
    })
    window.addEventListener('resize', () => this.resize())
    this.resize()
  }

  resize(scale = this.scale) {
    this.scale = clamp(scale, 0.5, 1.5)
    const ratio = Math.min(devicePixelRatio, 1.5, 2160 / innerHeight) * this.scale
    const w = Math.max(1, Math.round(innerWidth * ratio))
    const h = Math.max(1, Math.round(innerHeight * ratio))
    this.gl.setSize(w, h, false)
    this.target.setSize(w, h)
    this.uniforms.detailed.value = scale >= 1
    this.diffuse.setSize(Math.ceil(w / 2), Math.ceil(h / 2))
    this.air.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
    this.clouds.setSize(Math.ceil(w / 5), Math.ceil(h / 5))
    this.fogHistory.invalidate()
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.uniforms.pixel.value.set(1 / w, 1 / h)
  }

  async warmup() {
    if (this.contextLost) return
    updateDynamicMatrices(this.scene)
    this.gl.setRenderTarget(this.target)
    try {
      await this.gl.compileAsync(this.scene, this.camera)
      if (!this.contextLost) {
        this.gl.setRenderTarget(this.clouds)
        this.marine.render(this.gl)
      }
    } finally {
      this.gl.setRenderTarget(null)
    }
  }

  // The sprinter leans well past the camera, so use the rig's weights to
  // mask the head and hood even at the extremes of the run and jump cycles.
  // The depth material still casts the entire body's shadow.
  private maskHood(mesh: T.SkinnedMesh) {
    if (mesh.geometry.hasAttribute('hood')) return
    const hidden = mesh.skeleton.bones.map(bone => /^(Head|neck|head_end|headfront|Spine|Spine01|Spine02)$/.test(bone.name))
    const indices = mesh.geometry.getAttribute('skinIndex')
    const weights = mesh.geometry.getAttribute('skinWeight')
    const mask = new Float32Array(indices.count)
    for (let i = 0; i < mask.length; i++) {
      for (let k = 0; k < 4; k++) {
        if (hidden[indices.getComponent(i, k)]) mask[i] += weights.getComponent(i, k)
      }
    }
    mesh.geometry.setAttribute('hood', new T.BufferAttribute(mask, 1))
  }

  private firstPerson(mesh: T.SkinnedMesh, source: T.MeshStandardMaterial) {
    this.maskHood(mesh)
    const previous = this.bodyMaterials.get(source)
    if (previous) {
      previous.map = source.map
      return previous
    }
    const material = source.clone()
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer)
      shader.vertexShader = 'attribute float hood; varying float hidden;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n hidden = hood;',
      )
      shader.fragmentShader = 'varying float hidden;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        if (hidden > 0.24 || dot(vViewPosition, vViewPosition) < 0.063) discard;
      `)
    }
    this.bodyMaterials.set(source, material)
    return material
  }

  updateMatrices() {
    updateDynamicMatrices(this.scene)
  }

  render(body?: T.Object3D, output: T.WebGLRenderTarget | null = null) {
    if (this.contextLost) return
    const cam = this.camera
    cam.updateMatrixWorld()
    this.updateMatrices()
    this.uniforms.viewToWorld.value.setFromMatrix4(cam.matrixWorld)
    const sy = Math.tan(cam.fov * Math.PI / 360)
    this.uniforms.projectionScale.value.set(sy * cam.aspect, sy)
    this.gl.info.reset()
    this.gl.setRenderTarget(this.target)
    // The main view allocates the sun's comparison sampler on its first
    // render. Secondary views reuse that atlas with shadow updates disabled.
    if (this.sun.shadow.map) this.windows?.draw(this.gl, this.scene, cam, this.scale)
    // Swap only the local actor's materials. Accessories on his back would
    // block the view when he turns to look over his shoulder.
    body?.traverseVisible(node => {
      if (!(node instanceof T.Mesh)) return
      if (!node.castShadow || node.name === 'Palm') return
      this.hidden.set(node, node.material)
      node.material = node instanceof T.SkinnedMesh && node.material instanceof T.MeshStandardMaterial
        ? this.firstPerson(node, node.material) : this.shadowOnly
    })
    try {
      this.gl.render(this.scene, cam)
    } finally {
      for (const [mesh, material] of this.hidden) mesh.material = material
      this.hidden.clear()
    }
    if (this.uniforms.detailed.value) {
      const shadow = this.sun.shadow
      this.uniforms.shadowAtlas.value = shadow.map!.depthTexture
      this.uniforms.nearShadow.value.multiplyMatrices(shadow.getMatrix(0), cam.matrixWorld)
      this.uniforms.farShadow.value.multiplyMatrices(shadow.getMatrix(1), cam.matrixWorld)
      // Match SunLightShadow's equal blend of logarithmic and uniform splits.
      const far = Math.min(cam.far, shadow.camera.far)
      this.uniforms.splitDepth.value = (cam.near + far) / 4 + Math.sqrt(cam.near * far) / 2
      this.gl.setRenderTarget(this.diffuse)
      this.lighting.render(this.gl)
      this.gl.setRenderTarget(this.air)
      this.mist.render(this.gl)
    }
    this.projection.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.projection, cam.coordinateSystem, cam.reversedDepth)
    this.uniforms.coastal.value = this.frustum.intersectsBox(this.channel)
    if (!this.uniforms.coastal.value) this.fogHistory.invalidate()
    else if (this.fogHistory.refresh(cam, this.uniforms.time.value)) {
      this.gl.setRenderTarget(this.clouds)
      this.marine.render(this.gl)
    }
    this.gl.setRenderTarget(output)
    this.post.render(this.gl)
  }
}
