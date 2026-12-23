import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { clamp, type Point } from './math'
import { Scenery } from './scenery'

const hall = { x: 2712, y: 17.46, z: -2140.5, yaw: .161 }
const c = Math.cos(hall.yaw), s = Math.sin(hall.yaw)
const steps = [
  { inner: 47.6, outer: 54.2, halfWidth: 8.2, top: 19.31, color: 0x948d85 },
  { inner: 47.6, outer: 52.4, halfWidth: 7.9, top: 19.49, color: 0xaaa198 },
  { inner: 47.6, outer: 49.8, halfWidth: 7.6, top: 19.67, color: 0xbab1a7 },
] as const
const local = (x: number, z: number): Point => ({ x: hall.x + c * x + s * z, z: hall.z - s * x + c * z })

export const isCityHall = (site: Site) => site.models.some(([model]) => model === 'cityhall')

export function govTechFounder() {
  return new LandmarkFounder(local(50.7, 4.8), local(53.1, 4.8), {
    id: 'city-hall-govtech', name: 'GovTech Permit-Wrapper AI Founder', area: 'City Hall · Civic Center',
    keywords: 'SF City Hall Civic Center golden dome plaza granite GovTech founder permits RFP',
    pitch: .15,
  }, 'GovTech Permit-Wrapper AI Founder', 'City Hall · Permit-Wrapper AI', [
    'Getting a permit in SF used to take 14 months. With our AI agents, it takes 13.8. We raised $40M on that.',
    'Our permit bot files Form 8 digitally. City Hall prints it for review, then we charge to scan it back in.',
    'We made public comment asynchronous. Your three minutes are now a six-month enterprise onboarding.',
  ])
}

export function cityHallSteps(city: City) {
  const { inner, outer, halfWidth } = steps[0]
  const corners = [local(inner, -halfWidth), local(inner, halfWidth), local(outer, -halfWidth), local(outer, halfWidth)]
  const xs = corners.map(p => p.x), zs = corners.map(p => p.z)
  city.addSurface(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), {
    height(x, z, ground) {
      const dx = x - hall.x, dz = z - hall.z
      const across = c * dx - s * dz
      const along = Math.abs(s * dx + c * dz)
      let top = ground
      for (const step of steps) {
        const edge = Math.min(step.outer - across, step.halfWidth - along, across - step.inner)
        top += Math.max(0, step.top - top) * clamp(edge / .38, 0, 1)
      }
      return top - ground
    },
  })
}

function gild(material: T.MeshStandardMaterial, dusk: { value: number }) {
  material.onBeforeCompile = shader => {
    shader.uniforms.hallDusk = dusk
    shader.uniforms.hallOrigin = { value: new T.Vector3(hall.x, hall.y, hall.z) }
    shader.uniforms.hallAxes = { value: new T.Vector2(c, s) }
    shader.vertexShader = 'varying vec3 hallWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 hallPoint = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        hallPoint = instanceMatrix * hallPoint;
      #endif
      hallWorld = (modelMatrix * hallPoint).xyz;
      #include <project_vertex>
    `)
    shader.fragmentShader = `
      varying vec3 hallWorld;
      uniform vec3 hallOrigin;
      uniform vec2 hallAxes;
      uniform float hallDusk;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 p = hallWorld - hallOrigin;
      vec2 local = vec2(dot(p.xz, vec2(hallAxes.x, -hallAxes.y)), dot(p.xz, hallAxes.yx));
      float y = p.y;
      float angle = atan(local.y * 1.27, local.x + 2.55 + .25 * smoothstep(58., 77., y));
      float rib = 1. - smoothstep(.13, .27, abs(sin(6. * angle)));
      float dome = smoothstep(53., 55., y) * (1. - smoothstep(75.8, 77.8, y));
      float lantern = smoothstep(76., 77.6, y);
      float trim = max(1. - smoothstep(.38, .7, abs(y - 53.4)), 1. - smoothstep(.36, .7, abs(y - 50.8)));
      float leaf = max(max(.52 * trim, lantern), dome * (.26 + .74 * rib));
      float stone = smoothstep(29., 36., local.x) * (1. - smoothstep(13., 20., abs(local.y)))
        * smoothstep(3., 5., y) * (1. - smoothstep(17., 21., y));
      float grain = dot(diffuseColor.rgb, vec3(.299, .587, .114));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.91, .88, .84) * grain, .62 * stone);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.77, .39, .071) * (.29 + .89 * sqrt(grain)), leaf * .91);
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float wash = smoothstep(48., 54., y) * (1. - .52 * smoothstep(58., 92., y));
      float pools = .62 + .38 * pow(abs(cos(2. * angle + .25)), 4.);
      totalEmissiveRadiance += vec3(1., .48, .12) * (.19 + .82 * hallDusk) *
        (wash * pools * (.12 * dome + .68 * leaf) + .18 * trim);
    `)
  }
}

export function buildCityHall(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder,
  dusk: { value: number }) {
  const materials = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
  root.traverse(node => {
    if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial)) return
    let material = materials.get(node.material)
    if (!material) {
      material = node.material.clone()
      gild(material, dusk)
      materials.set(node.material, material)
    }
    node.material = material
  })
  const stone = new Scenery()
  for (const { inner, outer, halfWidth, top, color } of steps) {
    const { x, z } = local((inner + outer) / 2, 0)
    stone.box([x, (18.8 + top) / 2, z], [outer - inner, top - 18.8, halfWidth * 2], color, hall.yaw)
  }
  root.add(stone.build(undefined, false))
  root.updateMatrixWorld(true)
  root.traverse(node => {
    node.matrixAutoUpdate = false
    node.matrixWorldAutoUpdate = false
  })
  return founder.build(root, assets, city, 'gabe', 0x4d535e)
}
