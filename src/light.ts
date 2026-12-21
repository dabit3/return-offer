import { skyVisibility } from './skylight'
import { poolLighting } from './lamps'
import { vaultLighting } from './vault-light'

// All samples use the same perspective projection, in metres, in view space.
// The scene and the lighting buffers stay linear until the final display pass.
export const screenSpace = `
  varying vec2 uvScreen;
  uniform sampler2D frame;
  uniform sampler2D depth;
  uniform vec2 pixel;
  uniform vec2 projectionScale;
  uniform vec2 depthRange;
  uniform bool reversed;

  float viewDepth(vec2 uv) {
    float z = texture2D(depth, uv).r;
    return 1.0 / mix(depthRange.y, depthRange.x, reversed ? z : 1.0-z);
  }

  vec3 viewRay(vec2 uv) { return vec3((uv*2.-1.)*projectionScale, -1.); }
  vec3 positionAt(vec2 uv) { return viewRay(uv) * viewDepth(uv); }
  float luma(vec3 c) { return dot(c, vec3(0.299,0.587,0.114)); }
  float jitter() { return fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))); }
  vec3 reflectance(vec3 color, float dusk) { return min(vec3(.82),color*(3.5+3.1*dusk)); }
`

const surface = screenSpace + vaultLighting + `
  const float lightRange = 100.;
  uniform mat3 viewToWorld;
  uniform vec3 eye;
  uniform bool detailed;
  uniform float bounceGain;

  vec3 tangentAt(vec2 uv, vec3 pos, vec2 stepUV) {
    vec3 a = pos-positionAt(uv-stepUV);
    vec3 b = positionAt(uv+stepUV)-pos;
    return abs(a.z)<abs(b.z) ? a : b;
  }

  vec3 surfaceNormal(vec2 uv, vec3 pos) {
    return normalize(cross(tangentAt(uv,pos,vec2(pixel.x,0.)), tangentAt(uv,pos,vec2(0.,pixel.y))));
  }
`

// The visible patches struck by the moving lights become secondary
// emitters. Keep their depth in alpha to reject light across silhouettes.
export const direct = surface + poolLighting + `
  void main() {
    vec2 uv = (floor(uvScreen/pixel)+.5)*pixel;
    vec3 pos = positionAt(uv);
    if (pos.z < -lightRange) {
      gl_FragColor = vec4(0.,0.,0.,1.);
      return;
    }
    vec3 normal = surfaceNormal(uv,pos);
    vec3 light = lampCount > 0 ? fixtures(pos,normal) : vec3(0.);
    if (beamSpan > 0.) light += headlights(pos,normal,max(dusk,fog));
    if (detailed) {
      gl_FragColor = vec4(light,-pos.z/lightRange);
    } else {
      // Compact graphics bypass the gather, but can still use the bake.
      float cover = 0.;
      light += vaultFill(eye + viewToWorld * pos,cover).rgb * bounceGain;
      gl_FragColor = vec4(light,1.-.82*cover);
    }
  }
`

// Estimate a diffuse bounce from the radiance of nearby visible surfaces.
// Keep visibility in alpha so a dark surface can occlude without spilling light.
export const indirect = (hdr: boolean) => surface + skyVisibility + `
  uniform bool localLights;
  uniform sampler2D incident;
  // RGBA8 rounds depth in alpha by up to half a step (~20 cm).
  const float depthError = ${hdr ? '0.' : '.5 * lightRange / 255.'};

  vec4 screenBounce(vec2 uv, vec3 pos, vec3 normal) {
    float radius = clamp(-pos.z*0.42,1.05,4.8);
    float reach = min(0.265, radius/(-pos.z*projectionScale.y*2.));
    float angle = jitter()*6.283185;
    vec2 dir = vec2(cos(angle),sin(angle));
    vec2 stretch = vec2(pixel.x/pixel.y,1.);
    float occlusion = 0.;
    vec3 light = vec3(0.);
    for (int i=0; i<24; i++) {
      float t = (float(i)+0.62)/24.;
      vec2 offset = dir * stretch * (reach*t*t+1.4*pixel.y);
      vec2 tap = (floor((uv+offset)/pixel)+0.5)*pixel;
      // A clamped depth sample outside the image would extend the silhouette
      // of a foreground object into a spurious wall along the screen edge.
      vec2 edge = min(tap, 1.-tap);
      float border = smoothstep(0.,0.016,min(edge.x,edge.y));
      vec3 delta = positionAt(tap)-pos;
      float d2 = max(dot(delta,delta),0.00001);
      float facing = max(0., (dot(normal,delta)-0.003)*inversesqrt(d2)-0.06);
      float weight = border * facing * max(0., 1.-d2/(radius*radius));
      occlusion += weight * (1.13-0.65*t);
      vec3 radiance = min(texture2D(frame,tap).rgb,vec3(2.));
      if (localLights && weight > .001) {
        vec4 patchLight = texture2D(incident,tap);
        float gap = abs(patchLight.a * lightRange + pos.z + delta.z) - depthError;
        // Check the midpoint of the path for a nearer blocker.
        vec3 mid = pos + .5*delta;
        vec2 check = .5 - .5*mid.xy/(projectionScale*mid.z);
        float open = 1.-smoothstep(.08,.36,max(gap,-mid.z-viewDepth(check)));
        radiance += patchLight.rgb * reflectance(radiance,dusk) * open;
      }
      light += weight * t * radiance;
      dir = mat2(-0.73737,0.67549,-0.67549,-0.73737)*dir;
    }
    return vec4(light,max(.23,1.-occlusion*.172));
  }

  void main() {
    vec2 uv = (floor(uvScreen/pixel)+0.5)*pixel;
    vec3 pos = positionAt(uv);
    if (pos.z < -lightRange) {
      gl_FragColor = vec4(0.,0.,0.,1.);
      return;
    }
    vec3 normal = surfaceNormal(uv,pos);
    vec4 local = screenBounce(uv,pos,normal);
    float cover = shelter(pos,normal);
    vec4 fill = vaultFill(eye + viewToWorld * pos,cover);
    // Cross-fade into the bake rather than counting the pendants twice.
    vec3 bounce = (local.rgb * mix(.24,.085,cover) * (1.-fill.a) + local.a * fill.rgb) * bounceGain;
    if (localLights) bounce += local.a * texture2D(incident,uvScreen).rgb;
    gl_FragColor = vec4(bounce,local.a * (1.-.82*cover));
  }
`

// Integrate light through the city air along each eye ray. The two
// matrices project directly into adjacent tiles of the sun's shadow atlas.
export const atmosphere = screenSpace + `
  uniform highp sampler2DShadow shadowAtlas;
  uniform mat4 nearShadow;
  uniform mat4 farShadow;
  uniform float splitDepth;

  void main() {
    vec2 uv = uvScreen;
    vec3 ray = viewRay(uv);
    float distanceZ = min(108.,viewDepth(uv));
    vec3 start = nearShadow[3].xyz;
    vec3 stride = mat3(nearShadow)*ray;
    vec3 farStart = farShadow[3].xyz;
    vec3 farStride = mat3(farShadow)*ray;
    float noise = jitter();
    float lit = 0.;
    for (int i=0; i<28; i++) {
      float z = distanceZ * (float(i)+noise)/28.;
      vec3 p = z < splitDepth ? start+z*stride : farStart+z*farStride;
      lit += texture(shadowAtlas,p);
    }
    vec3 bloom = vec3(0.);
    for (int i=-1; i<=1; i++) {
      for (int j=-1; j<=1; j++) {
        vec3 c = texture2D(frame,uv+pixel*vec2(float(i),float(j))*1.38).rgb;
        bloom += min(c,vec3(6.)) * smoothstep(0.64,1.95,luma(c));
      }
    }
    gl_FragColor = vec4(bloom/9.,lit/28.);
  }
`

// Low stratus spills across the Golden Gate from the Pacific. A shallow
// temperature inversion keeps the tower tops clear of the moving bank.
export const marineLayer = screenSpace + `
  uniform sampler2D weather;
  uniform float fog;
  uniform float time;
  uniform mat3 viewToWorld;
  uniform vec3 eye;
  uniform vec3 fogMin;
  uniform vec3 fogMax;

  float density(vec3 p) {
    vec2 wind = vec2(6.2,1.24) * time;
    vec2 q = p.xz - wind;
    vec3 broad = textureLod(weather,q/vec2(2700.,1630.),1.).rgb - 0.5;
    float headlands = 1.-smoothstep(270.,810.,abs(p.z + 7350. + broad.b*520.));
    float inlet = 1.-smoothstep(110.,520.,abs(p.z + 6320. - (p.x+2600.)*.105 + broad.r*345.));
    float bank = headlands * (1.-smoothstep(-3030.,-1860.,p.x + broad.g*850.));
    float stream = inlet * (1.-smoothstep(-2300.,-1050.,p.x + broad.r*1120. - fog*485.));
    float sheet = max(bank, stream*.69) * smoothstep(-5740.,-4780.,p.x);
    if (sheet <= .001) return 0.;
    vec3 curl = textureLod(weather,(q + broad.rg*130. + vec2(p.y,-p.y)*0.72)/612.,1.).rgb - 0.5;
    float ridge = smoothstep(.02,.7,bank);
    float crest = mix(54.,139.,ridge) + broad.r*83. + curl.g*65. + fog*36.;
    float base = mix(17.,48.,ridge) + broad.g*29. + curl.r*34. - fog*29.;
    float edge = min(crest-p.y, p.y-base) - (1.-sheet)*36.;
    if (edge < -44.) return 0.;
    vec2 wisp = textureLod(weather,(q + wind*0.16 + curl.gb*48. + p.y*vec2(1.,-1.5))/vec2(193.,109.),0.).rg;
    return sheet * smoothstep(-25.,17.,edge + (wisp.r-.5)*35.) * (0.51 + 0.83*wisp.g);
  }

  void main() {
    vec3 direction = viewRay(uvScreen);
    float rayLength = length(direction);
    vec3 ray = viewToWorld * (direction / rayLength);
    vec3 a = (fogMin-eye)/ray;
    vec3 b = (fogMax-eye)/ray;
    vec3 lo = min(a,b), hi = max(a,b);
    float start = max(0.,max(max(lo.x,lo.y),lo.z));
    float end = min(min(hi.x,hi.y),hi.z);
    gl_FragColor = vec4(0.);
    if (start >= end) return;
    int steps = int(clamp(ceil((end-start)/65.), 8., 16.+10.*fog));
    float stepSize = (end-start)/float(steps);
    float t = start + stepSize*mix(jitter(),.5,.38*fog);
    vec4 sum = vec4(0.);
    for (int i=0; i<steps; i++, t+=stepSize) {
      vec3 p = eye + ray*t;
      float rho = density(p);
      if (rho <= 0.) continue;
      float weight = (1.-sum.a) * (1.-exp(-(.0049+.006*fog)*stepSize*rho));
      float light = clamp(0.47 + 0.0038*p.y - 0.25*rho,0.26,1.);
      // Accumulate distance moments in kilometres relative to the entry
      // plane. Thin suspension cables need full-resolution depth testing.
      float d = (t-start)*0.001;
      sum += weight*vec4(light,d,d*d,1.);
      if (sum.a > 0.995) break;
    }
    if (sum.a <= 0.) return;
    vec3 mean = sum.rgb / sum.a;
    float spread = sqrt(max(mean.b-mean.g*mean.g,0.));
    gl_FragColor = vec4(vec3(mean.r,(start*0.001+mean.g)/16.,spread/4.)*sum.a,sum.a);
  }
`
