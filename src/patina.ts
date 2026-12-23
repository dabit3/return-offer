import * as T from 'three'

// Micro-height, mineral/paint variation and wear. The eight scans are
// padded with their opposite borders so mortar and grain wrap cleanly.
export const relief = `
  vec3 grainNormal(vec3 position, vec3 n, float height) {
    vec3 dx = dFdx(position);
    vec3 dy = dFdy(position);
    vec3 slope = cross(dy,n)*dFdx(height) + cross(n,dx)*dFdy(height);
    float area = dot(dx,cross(dy,n));
    return normalize(n - slope / max(area,.0000005));
  }
`

// Both 3 × 2 material sheets have an eight-texel gutter around each cell.
export const materialScan = `
  vec3 scan(sampler2D sheet, vec2 cell, vec2 st) {
    vec2 dims = vec2(3.,2.);
    vec2 uv = (cell + (8. + fract(st) * 752.) / 768.) / dims;
    return textureGrad(sheet,uv,dFdx(st) / dims,dFdy(st) / dims).rgb;
  }
`

export const patina = `
  ${relief}
  uniform sampler2D patina;
  vec3 detailScan(float tile, vec2 st) {
    vec2 dims = vec2(4., 2.);
    vec2 origin = vec2(mod(tile,4.), 1.-floor(tile/4.));
    vec2 uv = (origin + .0078125 + fract(st)*.984375)/dims;
    return textureGrad(patina,uv,dFdx(st)/dims,dFdy(st)/dims).rgb - .5;
  }
`

// Keep slab joints and the exposed aggregate continuous across the raised
// curb apron and the terrain. Both are in surveyed city coordinates.
export const pavement = `
  ${relief}
  uniform sampler2D groundGrain;
  vec3 groundSample(vec2 origin, vec2 p) {
    vec2 uv = (origin + .0078125 + fract(p) * .984375) * .5;
    return textureGrad(groundGrain,uv,dFdx(p)*.5,dFdy(p)*.5).rgb - .5;
  }
  vec3 roadGrain(vec2 p) {
    return groundSample(vec2(0.,1.),mat2(.74,.673,-.673,.74)*p/3.3);
  }
  vec4 concrete(sampler2D slabs, vec2 p, float light) {
    vec3 slab = texture2D(slabs,p / 7.32).rgb;
    vec3 grain = groundSample(vec2(1.,1.),mat2(.92,-.392,.392,.92)*p / 1.72);
    vec3 tile = slab * (1. + grain * 1.31) * vec3(1.89,1.87,1.77) * (.83+light*.46);
    return vec4(tile, (.19 - clamp(slab.g,.04,.19)) * -.026 + grain.g * .0032);
  }
`

// Boxes use local metres along each face. Rotation and non-uniform scaling
// of long cornices and narrow posts should never stretch the grain.
export function architecturalPaint(map: T.Texture) {
  const material = new T.MeshStandardMaterial({ roughness: .74 })
  material.onBeforeCompile = shader => {
    shader.uniforms.patina = { value: map }
    shader.vertexShader = 'varying vec2 timber;\nvarying float broad;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        mat4 m = instanceMatrix;
        vec3 p = position * vec3(length(m[0].xyz),length(m[1].xyz),length(m[2].xyz));
        timber = abs(normal.y) > .5 ? p.xz : vec2(abs(normal.x) > .5 ? p.z : p.x,p.y);
        if (length(m[0].xyz) > length(m[1].xyz)) timber = timber.yx;
        timber += fract(m[3].xy);
        broad = step(8., min(min(length(m[0].xyz),length(m[1].xyz)),length(m[2].xyz)));
      `)
    shader.fragmentShader = patina + '\nvarying vec2 timber;\nvarying float broad;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        float coated = step(.19, dot(diffuseColor.rgb, vec3(.25,.54,.21)));
        vec3 chip = detailScan(mix(4.,2.,coated),timber*vec2(2.8,1.6));
        vec3 dust = detailScan(1.,timber*.54);
        // The scans repeat every couple of metres, which reads as tiling on
        // surfaces many metres across once a pixel covers a few centimetres.
        float near = 1. - broad * smoothstep(.02,.08,max(length(dFdx(timber)),length(dFdy(timber))));
        chip *= near;
        dust *= near;
        diffuseColor.rgb *= 1. + chip.g*.87 + dust.b*.71;
      `)
      .replace('#include <normal_fragment_maps>', `
        normal = grainNormal(-vViewPosition, normal, chip.r*.0016 + dust.r*.0012);
        roughnessFactor = clamp(.56 + .22*coated + chip.b*.34, .3, .96);
      `)
  }
  return material
}
