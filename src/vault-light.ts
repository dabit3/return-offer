import { Data3DTexture, LinearFilter, Matrix4 } from 'three'
import { fortToWorld, grid } from './vault'
import transfer from './vault-irradiance.json'

// Two trilinear volumes share one texture. RGB holds diffuse transfer,
// alpha holds sky visibility (first half) and reflected sun (second).
export function vaultLight() {
  const { first, size, spacing } = grid
  const volume = new Data3DTexture(new Uint8Array(transfer.flat()), size.x, size.y, 2 * size.z)
  volume.minFilter = volume.magFilter = LinearFilter
  volume.needsUpdate = true
  const toGrid = new Matrix4().makeScale(1 / spacing.x, 1 / spacing.y, 1 / spacing.z)
    .multiply(new Matrix4().makeTranslation(-first.x, -first.y, -first.z))
    .multiply(fortToWorld.clone().invert())
  return { vault: { value: volume }, toGrid: { value: toGrid } }
}

export const vaultLighting = `
  uniform highp sampler3D vault;
  uniform mat4 toGrid;
  uniform float dusk;
  uniform float fog;

  vec4 vaultFill(vec3 point, inout float cover) {
    vec3 p = (toGrid * vec4(point,1.)).xyz;
    vec3 size = vec3(textureSize(vault,0)) * vec3(1.,1.,.5);
    vec3 cells = clamp(p,vec3(0.),size-1.);
    // Blend back to the city lighting at the mouths and outside the vault.
    vec3 gap = abs(p-cells);
    float influence = 1.-smoothstep(1.,2.,max(gap.x,max(gap.y,gap.z)));
    if (influence <= 0.) return vec4(0.);
    vec3 uv = (cells+.5) / (size*vec3(1.,1.,2.));
    vec4 sky = texture(vault,uv);
    vec4 bulbs = texture(vault,uv+vec3(0.,0.,.5));
    sky *= sky;
    bulbs *= bulbs;
    cover = mix(cover,1.-sky.a,influence);
    vec3 diffuse = sky.rgb * vec3(.5,.72,1.) * (1.+.49*fog-.63*dusk);
    diffuse += bulbs.a * vec3(1.8,.86,.32) * (1.-.966*dusk) * (1.-.87*fog);
    diffuse += bulbs.rgb * vec3(2.4,1.08,.42);
    return vec4(diffuse * influence,influence);
  }
`
