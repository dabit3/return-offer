import * as T from 'three'
import { releaseBitmap, type Assets } from './assets'
import type { City } from './city'
import { BayReflection } from './reflection'
import { bayShore, spindrift, swell, waterSurface } from './surf'
import { reefSpray, Splashes } from './splash'
import type { Point } from './math'
import { coastalAir, panoramaHeading } from './coastal-air'

export const SUN = new T.Vector3(-0.636, 0.25, -0.717).normalize()
const skyHeading = panoramaHeading(Math.atan2(SUN.z, SUN.x), 0.594)

export const atmosphericSky = coastalAir + `
uniform sampler2D skyMap;
uniform vec3 sun;
uniform float dusk;
const float PI2 = 6.283185307;
vec3 sky(vec3 ray) {
  float azimuth = atan(ray.z, ray.x) + ${skyHeading};
  vec2 uv = vec2(0.5 + azimuth / PI2, 0.5 + asin(clamp(ray.y, -0.99, 0.99)) / 3.14159);
  // Keep the mip footprint continuous where atan wraps at the western horizon.
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  dx.x -= round(dx.x);
  dy.x -= round(dy.x);
  vec3 src = textureGrad(skyMap, uv, dx, dy).rgb;
  vec3 cloud = 1.30 * src * src / max(1.0 - src * src, vec3(0.035));
  float height = smoothstep(-0.04, 0.32, ray.y);
  float sunDot = max(dot(ray, sun), 0.0);
  float forward = aerosolPhase(sunDot);
  vec3 gradient = mix(horizonLight(forward), vec3(0.11, 0.32, 0.58), height);
  float amber = (1.0-height) * pow(sunDot, 3.5);
  gradient = mix(gradient, vec3(0.68, 0.38, 0.24), amber * 0.31);
  vec3 tint = mix(vec3(0.61, 0.78, 0.91), vec3(1.23, 0.77, 0.45), pow(sunDot, 4.0));
  vec3 clouds = mix(gradient * vec3(0.87,0.85,0.71), cloud * tint, 0.54);
  vec3 rays = vec3(1., 0.71, 0.39) * (0.38 * forward + 2.5 * pow(sunDot, 230.0)
             + 8.0 * pow(sunDot, 2800.0) + 37.0 * smoothstep(0.99995, 0.999968, sunDot));
  vec3 afterglow = mix(vec3(.028,.042,.122),vec3(.19,.064,.079), amber)
    * mix(1.2,.46,height);
  return mix(clouds + rays, clouds * vec3(.13,.15,.25) + afterglow, dusk);
}
`

export function addSky(scene: T.Scene, assets: Assets, city: City, dusk: { value: number }) {
  const reflection = new BayReflection()
  const clock = { value: 0 }
  const spray = new Splashes(scene, clock)
  const shore = bayShore(city)
  const uniforms = {
    skyMap: { value: assets.textures.pacific },
    sun: { value: SUN },
    time: clock,
    dusk,
    rings: { value: spray.rings },
    wave: { value: assets.textures.swell },
    foam: { value: assets.textures.foam },
    reef: { value: assets.textures.reef },
    bayBed: { value: null as T.DataTexture | null },
    bayBounds: { value: shore.bounds },
    bay: { value: reflection.target.texture },
    mirror: { value: reflection.matrix },
    reflectionLevel: { value: -1 },
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(31000, 40, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `
        varying vec3 direction;
        void main() {
          direction = position;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position.z = 0.5*gl_Position.w;
        }`,
      fragmentShader: atmosphericSky + `
        varying vec3 direction;
        void main() { gl_FragColor = vec4(sky(normalize(direction)), 1.0); }
      `,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = -100
  scene.add(sky)

  const surface = waterSurface(city)
  const sprayAtRocks = reefSpray(surface.offshore, clock, assets.textures.foam)
  scene.add(sprayAtRocks)
  const water = new T.Mesh(surface.geometry, new T.ShaderMaterial({
    uniforms,
    // Preserve opaque depth ordering while the thin leading edge of each
    // wave lets the previous terrain pass show through.
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    blendSrcAlpha: T.OneFactor,
    vertexShader: swell,
    fragmentShader: atmosphericSky + spindrift + `
      varying vec3 world;
      uniform sampler2D wave;
      uniform sampler2D bay;
      uniform mat4 mirror;
      uniform float reflectionLevel;
      uniform float time;

      void main() {
        vec3 toEye = cameraPosition - world;
        float d = length(toEye);
        vec3 eye = toEye / d;
        float pond = step(0.5,level);
        float inlet = smoothstep(-4750.,-4310.,world.x)
          * max(1.-smoothstep(-2670.,-2310.,world.z),smoothstep(4360.,4720.,world.x))*(1.-pond);
        vec2 uv = world.xz / mix(30.,13.,pond);
        vec2 drift = vec2(-0.032, 0.017) * time * mix(1.,0.62,pond);
        vec3 waves = texture2D(wave, uv + drift).rgb - 0.5;
        waves += (texture2D(wave, uv.yx * 0.41 - drift * 0.51).grb - 0.5) * 0.62;
        waves += (texture2D(wave, uv * 3.7 + drift * 1.8).rgb - 0.5)
          * 0.52 * (1.-inlet*.45*smoothstep(38.,290.,d));
        vec2 fetch = mix(uv * .113,vec2(dot(uv,vec2(.38,.53)),dot(uv,vec2(-.094,.068))),inlet);
        vec3 swell = texture2D(wave, fetch - drift * .19).rgb - .5;
        waves += swell * (.43 + .48*inlet);
        waves *= mix(1.,0.24,pond);
        vec3 n = normalize(vec3(waves.x * 0.38 + gradient.x, 1.0, waves.y * 0.46 + gradient.y));
        float f = 0.048 + 0.92*pow(1.0 - clamp(dot(eye,n), 0.0, 1.0), 5.0);
        vec3 r = reflect(-eye, n);
        r.y = abs(r.y);
        vec3 reflected = sky(r) * mix(vec3(.50,.61,.68),vec3(.59,.62,.65),inlet);
        if (abs(reflectionLevel-level)<0.01) {
          vec4 projected = mirror * vec4(world,1.);
          vec2 coord = projected.xy / projected.w * 0.5 + 0.5;
          vec2 distortion = mix(waves.xy,waves.xy*.56+swell.xy*.89,inlet);
          coord += (distortion + gradient) * vec2(0.042,0.14) * (0.42 + 0.58*smoothstep(0.,19.,d));
          vec2 edge = smoothstep(vec2(0.),vec2(0.08),min(coord,1.-coord));
          vec3 bounce = texture2D(bay,coord).rgb;
          reflected = mix(reflected, bounce, edge.x*edge.y*(1.-smoothstep(58.,mix(254.,304.,inlet),d)));
        }
        float alignment = max(0.0,dot(r,sun));
        float glare = pow(alignment,280.0) + 4.2*pow(alignment,1480.0);
        vec3 ocean = mix(vec3(0.021,0.147,0.135),vec3(0.014,0.076,0.092), smoothstep(20.,320.,d));
        ocean = mix(ocean,mix(vec3(.025,.12,.12),vec3(.014,.071,.085),smoothstep(18.,280.,d)),inlet);
        ocean = mix(ocean,vec3(0.054,0.101,0.068),pond);
        ocean *= 0.88 + 0.86 * waves.b;
        vec3 col = mix(ocean * (1.-.78*dusk), reflected * vec3(0.76,0.84,0.9), f);
        col += mix(vec3(1.,.87,.68),vec3(1.,.72,.42),inlet) * glare * (5.4-1.8*inlet) * (1.-dusk);
        if (bayBounds.w > .5 && inlet > .01) col = bayWash(col,waves,world,time,f,d);
        gl_FragColor = vec4(col,1.);
        if (breaker.w > .001) gl_FragColor = surf(col,waves,world,time);
        else if (pond > .5 && immersion < 1.) gl_FragColor = shallows(col,waves,world,f);
      }`,
  }))
  water.onBeforeRender = (gl, world, camera) => {
    uniforms.reflectionLevel.value = reflection.draw(gl, world, camera, water, city)
  }
  water.renderOrder = 2
  scene.add(water)

  // A low resolution linear panorama supplies reflections on paint and windows.
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  // The source bitmap is already oriented for WebGL. Restore sky-up canvas rows
  // for the hemispheric exposure adjustment below.
  ctx.setTransform(1, 0, 0, -1, 0, canvas.height)
  ctx.drawImage(assets.textures.pacific.image as ImageBitmap, 0, 0, canvas.width, canvas.height)
  releaseBitmap(assets.textures.pacific)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  const hdr = new Uint16Array(pixels.length)
  for (let i = 0; i < pixels.length; i++) {
    const value = (pixels[i] / 255) ** 2
    const intensity = i > pixels.length * 0.5 ? 0.23 : 1.2
    hdr[i] = T.DataUtils.toHalfFloat(i % 4 === 3 ? 1 : intensity * value / Math.max(0.015, 1 - value))
  }
  const panorama = new T.DataTexture(hdr, canvas.width, canvas.height, T.RGBAFormat, T.HalfFloatType)
  panorama.mapping = T.EquirectangularReflectionMapping
  panorama.flipY = true
  panorama.needsUpdate = true
  scene.environment = panorama
  scene.environmentRotation.y = skyHeading
  scene.environmentIntensity = 0.27
  function update(time: number, p: Point) {
    uniforms.time.value = time
    uniforms.bayBed.value = shore.update(p)
    sprayAtRocks.visible = Math.abs(p.x + 5770) < 830 && Math.abs(p.z + 2100) < 830
    spray.update(time)
    surface.update(p)
  }
  return { update, swash: surface.swash, spray }
}
