import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { BayReflection } from './reflection'
import { bayShore, spindrift, swell, waterSurface } from './surf'
import { reefSpray, Splashes } from './splash'
import type { Point } from './math'
import { coastalAir, panoramaHeading, SUN } from './coastal-air'

export { SUN }
const skyHeading = panoramaHeading(Math.atan2(SUN.z, SUN.x), 0.594)

export const atmosphericSky = coastalAir + `
uniform sampler2D skyMap;
uniform vec3 sun;
uniform float dusk;
uniform float fog;
uniform float skyTime;
const float PI2 = 6.283185307;

float skyHash(vec2 p) {
  vec3 q = fract(p.xyx * .1031);
  q += dot(q,q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float skyNoise(vec2 p) {
  vec2 cell = floor(p), f = p - cell;
  f *= f * (3.-2.*f);
  return mix(mix(skyHash(cell),skyHash(cell+vec2(1.,0.)),f.x),
             mix(skyHash(cell+vec2(0.,1.)),skyHash(cell+1.),f.x),f.y);
}

// A flat stratus deck seen from below. Its texture stretches towards the
// horizon and is lost there before it can alias.
float stratusDeck(vec3 ray) {
  float up = max(ray.y,0.) + .07;
  vec2 p = ray.xz / up * 1.15 + vec2(.021,.013) * skyTime;
  p += .7 * skyNoise(p*.6 - .008*skyTime);
  float deck = .56*skyNoise(p) + .29*skyNoise(p*2.3+7.) + .15*skyNoise(p*5.1+19.);
  return mix(.5,deck,smoothstep(.02,.3,ray.y));
}

// One star at most in each cell of a cube face, so none stretch at the zenith.
vec3 stars(vec3 ray) {
  vec3 a = abs(ray);
  vec2 face = a.y > max(a.x,a.z) ? ray.xz/a.y : a.x > a.z ? ray.zy/a.x : ray.xy/a.z;
  float side = a.y > max(a.x,a.z) ? 0. : a.x > a.z ? 1.+step(0.,ray.x) : 3.+step(0.,ray.z);
  vec2 grid = face * 74.;
  vec2 cell = floor(grid);
  float seed = skyHash(cell + side*173.);
  vec2 at = .25 + .5*vec2(skyHash(cell+side*31.+5.),skyHash(cell+side*47.+11.));
  float pixel = max(length(fwidth(ray)) * 74.,.001);
  float radius = max(.05,pixel*.75);
  float light = 1. - smoothstep(radius*.25,radius,length(grid-cell-at));
  float magnitude = smoothstep(.93,1.,seed);
  float twinkle = .82 + .18*sin(skyTime*(1.3+2.*fract(seed*91.)) + seed*400.);
  return mix(vec3(1.,.83,.67),vec3(.72,.85,1.),fract(seed*57.))
    * 6. * light * (.1+magnitude*magnitude) * step(.93,seed) * twinkle * min(1.,.0025/(radius*radius));
}
vec3 sky(vec3 ray) {
  float azimuth = atan(ray.z, ray.x) + ${skyHeading};
  vec2 uv = vec2(0.5 + azimuth / PI2, 0.5 + asin(clamp(ray.y, -0.99, 0.99)) / 3.14159);
  // Keep the mip footprint continuous where atan wraps at the western horizon.
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  dx.x -= round(dx.x);
  dy.x -= round(dy.x);
  // Two copies of the clouds slide with the wind and take turns fading out
  // as each one resets, so the photograph drifts without ever running away.
  vec2 wind = vec2(.011,.0016) * smoothstep(.03,.3,ray.y);
  vec2 phase = fract(skyTime/170. + vec2(0.,.5));
  vec3 src = mix(textureGrad(skyMap,uv+wind*(phase.x-.5),dx,dy).rgb,
                 textureGrad(skyMap,uv+wind*(phase.y-.5),dx,dy).rgb,abs(2.*phase.x-1.));
  vec3 cloud = 1.19 * src * src / max(1.0 - src * src, vec3(0.035));
  float height = smoothstep(-0.04, 0.42, ray.y);
  float sunDot = max(dot(ray, sun), 0.0);
  float forward = aerosolPhase(sunDot);
  vec3 gradient = mix(horizonLight(forward), vec3(0.055, 0.194, 0.46), height);
  float amber = (1.0-height) * pow(sunDot, 3.5);
  gradient = mix(gradient, vec3(0.68, 0.38, 0.24), amber * 0.31);
  vec3 tint = mix(vec3(0.61, 0.78, 0.91), vec3(1.23, 0.77, 0.45), pow(sunDot, 4.0));
  vec3 clouds = mix(gradient, cloud * tint, 0.62);
  clouds *= mix(vec3(1.2,.94,.7),vec3(.8,.96,1.13),smoothstep(.02,.42,ray.y));
  vec3 rays = vec3(1., .65, .32) * (.58*forward + 2.6*pow(sunDot,230.)
             + 8.*pow(sunDot,2800.) + 37.*smoothstep(.999976,.999994,sunDot));
  vec3 afterglow = mix(vec3(.022,.032,.105),vec3(.37,.082,.065), amber)
    * mix(1.36,.36,height);
  vec3 night = clouds * vec3(.083,.087,.18) + afterglow;
  if (dusk > .01) {
    float clear = 1.-smoothstep(.3,1.,dot(cloud,vec3(.3,.4,.3)));
    night += stars(ray) * clear * smoothstep(.06,.4,ray.y) * (1.-.8*amber);
  }
  vec3 color = mix(clouds + rays, night, dusk);
  if (fog < .001) return color;
  // Light from the disk is spread through the stratus rather than
  // shining at full intensity behind a grey overlay.
  vec3 overcast = mix(vec3(.32,.45,.59),vec3(.14,.24,.37),height);
  float deck = stratusDeck(ray);
  overcast += vec3(.39,.26,.14)*forward + mix(.4,.12,height)*min(clouds,vec3(1.6)) + .048*rays;
  overcast = mix(overcast,vec3(dot(overcast,vec3(.3,.5,.2)))*vec3(.94,1.,1.07),.6);
  overcast *= mix(1.,.62+.95*smoothstep(.22,.78,deck),.9*smoothstep(.02,.3,ray.y));
  // Meet the mist over the water, so distant hills dissolve into the bank.
  overcast = mix(vec3(.33,.43,.545) + vec3(.24,.17,.09)*forward,overcast,smoothstep(.015,.16,ray.y));
  return mix(color,overcast,fog);
}
`

export function addSky(scene: T.Scene, assets: Assets, city: City, dusk: { value: number }, fog: { value: number }) {
  const reflection = new BayReflection()
  const clock = { value: 0 }
  const spray = new Splashes(scene, clock)
  const shore = bayShore(city)
  const uniforms = {
    skyMap: { value: assets.textures.pacific },
    sun: { value: SUN },
    time: clock,
    skyTime: clock,
    dusk,
    fog,
    rings: { value: spray.rings },
    wave: { value: assets.textures.swell },
    foam: { value: assets.textures.foam },
    reef: { value: assets.textures.reef },
    bayBed: { value: null as T.DataTexture | null },
    bayBounds: { value: shore.bounds },
    bay: { value: reflection.target.texture },
    bayDepth: { value: reflection.target.depthTexture },
    bayInverse: { value: reflection.unproject },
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
      uniform sampler2D bayDepth;
      uniform mat4 bayInverse;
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
          // Recover the hit point with the oblique clip plane still in
          // the inverse. The depth clear value is sky, already lit above.
          float z = texture2D(bayDepth,coord).r;
          #ifdef USE_REVERSED_DEPTH_BUFFER
            bool hit = z > 0.;
          #else
            bool hit = z < 1.;
            z = z * 2. - 1.;
          #endif
          if (hit) {
            vec4 q = bayInverse * vec4(coord*2.-1.,z,1.);
            vec3 path = q.xyz / q.w - world;
            float range = max(length(path),.001);
            vec3 dir = path / range;
            float forward = aerosolPhase(max(0.,dot(dir,sun)));
            bounce = throughAir(bounce,dir,range,world.y,forward,dusk,fog);
          }
          reflected = mix(reflected, bounce, edge.x*edge.y*(1.-smoothstep(58.,mix(254.,304.,inlet),d)));
        }
        // Broaden the two glint lobes by the footprint of a pixel.
        // Conserve energy instead of blinking the glints on and off.
        vec3 dx = dFdx(r), dy = dFdy(r);
        float spread = min(.018,(dot(dx,dx)+dot(dy,dy))/12.);
        vec2 width = vec2(1./280.,1./1480.);
        vec2 blur = width + spread;
        vec2 lobes = exp((min(1.,dot(r,sun))-1.)/blur)*width/blur;
        float glare = lobes.x + 4.2*lobes.y;
        vec3 ocean = mix(vec3(0.021,0.147,0.135),vec3(0.014,0.076,0.092), smoothstep(20.,320.,d));
        ocean = mix(ocean,mix(vec3(.025,.12,.12),vec3(.014,.071,.085),smoothstep(18.,280.,d)),inlet);
        ocean = mix(ocean,vec3(0.054,0.101,0.068),pond);
        ocean *= (0.88 + 0.86 * waves.b) * mix(vec3(1.),vec3(.83,.72,.81),fog);
        vec3 col = mix(ocean * (1.-.78*dusk), reflected * vec3(0.76,0.84,0.9), f);
        col += mix(vec3(1.,.87,.68),vec3(1.,.72,.42),inlet) * glare * (5.4-1.8*inlet) * (1.-dusk) * (1.-.94*fog);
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
  ctx.drawImage(assets.textures.pacific.image, 0, 0, canvas.width, canvas.height)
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
