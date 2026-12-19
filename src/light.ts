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
`

// Estimate a diffuse bounce from the radiance of nearby visible surfaces.
// Keep visibility in alpha so a dark surface can occlude without spilling light.
export const indirect = screenSpace + `
  vec3 tangentAt(vec2 uv, vec3 pos, vec2 stepUV) {
    vec3 a = pos-positionAt(uv-stepUV);
    vec3 b = positionAt(uv+stepUV)-pos;
    return abs(a.z)<abs(b.z) ? a : b;
  }

  void main() {
    vec2 uv = (floor(uvScreen/pixel)+0.5)*pixel;
    vec3 pos = positionAt(uv);
    if (pos.z < -100.) {
      gl_FragColor = vec4(0.,0.,0.,1.);
      return;
    }
    vec3 normal = normalize(cross(tangentAt(uv,pos,vec2(pixel.x,0.)), tangentAt(uv,pos,vec2(0.,pixel.y))));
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
      light += weight * t * radiance;
      dir = mat2(-0.73737,0.67549,-0.67549,-0.73737)*dir;
    }
    gl_FragColor = vec4(light*0.29, max(0.32,1.-occlusion*0.138));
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
  uniform float time;
  uniform mat3 viewToWorld;
  uniform vec3 eye;
  uniform vec3 sun;
  uniform vec3 fogMin;
  uniform vec3 fogMax;

  float density(vec3 p) {
    vec2 wind = vec2(7.1,0.94) * time;
    vec2 q = p.xz - wind;
    vec3 broad = textureLod(weather,q/2300.,1.).rgb - 0.5;
    vec3 curl = textureLod(weather,(q + broad.rg*110. + vec2(p.y,-p.y)*0.62)/612.,1.).rgb - 0.5;
    float crest = 87. + broad.r*154. + curl.g*82.;
    float base = 54. + broad.g*108. + curl.r*48.;
    float shore = abs(p.z + 6650. - 150.*sin(p.x*0.0032) + broad.b*800.);
    float channel = 1.-smoothstep(225.,1040.,shore);
    float tongue = 1.-smoothstep(-2840.,-1680.,p.x + broad.g*1140. + curl.r*320.);
    float sheet = channel * tongue * smoothstep(-5730.,-4350.,p.x);
    float edge = min(crest-p.y, p.y-base) - (1.-sheet)*57.;
    if (edge < -28. || sheet <= 0.) return 0.;
    vec2 wisp = textureLod(weather,(q + wind*0.085 + curl.gb*37. + p.y*vec2(1.,-1.5))/145.,0.).rg;
    return sheet * smoothstep(-27.,21.,edge + (wisp.r-.5)*41.) * (0.62 + 0.7*wisp.g);
  }

  void main() {
    vec3 ray = normalize(viewToWorld * viewRay(uvScreen));
    vec3 a = (fogMin-eye)/ray;
    vec3 b = (fogMax-eye)/ray;
    vec3 lo = min(a,b), hi = max(a,b);
    float start = max(0.,max(max(lo.x,lo.y),lo.z));
    float end = min(min(hi.x,hi.y),hi.z);
    gl_FragColor = vec4(0.);
    if (start >= end) return;
    float stepSize = (end-start)/48.;
    float t = start + stepSize*jitter();
    vec4 sum = vec4(0.);
    for (int i=0; i<48; i++, t+=stepSize) {
      vec3 p = eye + ray*t;
      float rho = density(p);
      if (rho <= 0.) continue;
      float weight = (1.-sum.a) * (1.-exp(-0.0049*stepSize*rho));
      float shade = density(p + sun*77.);
      float light = clamp(0.45 + 0.005*p.y - 0.28*shade,0.28,1.);
      // Accumulate distance moments in kilometres relative to the entry
      // plane. Thin suspension cables need full-resolution depth testing.
      float d = (t-start)*0.001;
      sum += weight*vec4(light,d,d*d,1.);
      if (sum.a > 0.995) break;
    }
    if (sum.a <= 0.) return;
    vec3 mean = sum.rgb / sum.a;
    float spread = sqrt(max(mean.b-mean.g*mean.g,0.));
    gl_FragColor = vec4(mean.r,(start*0.001+mean.g)/16.,spread/4.,sum.a);
  }
`
