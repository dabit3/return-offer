import * as T from 'three'
import type { Assets } from './assets'
import type { City, Curb, StreetSection } from './city'
import { mix } from './math'
import { pavement } from './patina'
import { atEighteenth } from './castro-block'

export function curbMaterial(assets: Assets) {
  const material = new T.MeshStandardMaterial({
    map: assets.textures.curbstone, roughness: 0.9, vertexColors: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
  material.onBeforeCompile = shader => {
    // The raised apron shares the terrain's pavement grid at its inside edge.
    shader.uniforms.walk = { value: assets.textures.walk }
    shader.uniforms.noiseMap = { value: assets.textures.noise }
    shader.uniforms.groundGrain = { value: assets.textures.groundgrain }
    shader.vertexShader = 'varying vec2 pavement;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\npavement = position.xz;')
    shader.fragmentShader = pavement + 'varying vec2 pavement; uniform sampler2D walk, noiseMap;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        float bump;
        if (vMapUv.y < 0.) {
          vec4 cement = concrete(walk,pavement,texture2D(noiseMap,pavement/258.).g);
          diffuseColor.rgb *= cement.rgb;
          bump = cement.a;
        } else {
          #include <map_fragment>
          vec3 abrasion = groundSample(vec2(1.,1.),pavement/1.84);
          float chipped = smoothstep(.12,.39,abrasion.r + .29*abrasion.g);
          float paint = smoothstep(.026,.1,diffuseColor.r-diffuseColor.g);
          diffuseColor.rgb = mix(diffuseColor.rgb*(.93+.27*abrasion.g),
            mix(diffuseColor.rgb*.72,vec3(.21,.19,.16),paint),chipped*.55);
          bump = diffuseColor.g * .006 - (.0014+.0016*paint)*chipped;
        }
      `)
      .replace('#include <normal_fragment_maps>', `
        normal = grainNormal(-vViewPosition,normal,bump);
      `)
  }
  return material
}

export function curbs(city: City, sections: StreetSection[], material: T.Material) {
  const positions: number[] = []
  const colors: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  function connect(base: number, count: number, sign: number, stride = count) {
    for (let i = base; i < base + count - 1; i++) {
      const j = i + stride
      if (sign > 0) indices.push(i, i + 1, j, j, i + 1, j + 1)
      else indices.push(i, j, i + 1, j, j + 1, i + 1)
    }
  }

  function build(curb: Curb, section: StreetSection, sign: number) {
    const { road, origin, dx, dz, first, last, width } = curb
    const left = Math.max(section.start, first)
    const right = Math.min(section.end, last)
    if (left >= right) return

    function vertex(s: number, across: number, height: number, u: number, v: number, shade: number) {
      const side = sign * (road.halfWidth + across)
      const x = origin.x + s * dx - side * dz
      const z = origin.z + s * dz + side * dx
      positions.push(x, city.terrainHeight(x, z) + height, z)
      colors.push(shade, shade, shade)
      uvs.push(u, v)
    }

    // The gutter meets a vertical face, a bevel and a flat cap.
    function lip(s: number, red: boolean, u: number) {
      const h = curb.rise(s, 0)
      const v = red ? 0 : 0.5
      vertex(s, 0, 0.004, u, v + 0.026, 0.4)
      vertex(s, 0.006, h * 0.87 + 0.004, u, v + 0.174, 1.03)
      vertex(s, 0.027, h + 0.004, u, v + 0.219, 1.45)
      vertex(s, 0.205, h + 0.004, u, v + 0.45, 1.26)
      vertex(s, 0.22, h, u, v + 0.474, 0.42)
    }

    const slabs = Math.ceil((right - left) / 1.36)
    const across = Math.ceil((width - 0.22) / 0.76)
    const stride = across + 4
    for (let i = 0; i <= slabs; i++) {
      const s = mix(left, right, i / slabs)
      const base = positions.length / 3
      const u = i % 2 ? 0.986 : 0.514
      vertex(s, -0.36, 0.009, u, 0.53, 0.77)
      vertex(s, -0.015, 0.012, u, 0.95, 0.34)
      vertex(s, 0, 0.009, u, 0.97, 0.27)
      for (let j = 0; j <= across; j++) {
        const d = mix(0.22, width, j / across)
        vertex(s, d, curb.rise(s, d), 0, -1, j ? 1 : 0.84)
      }
      if (i) {
        connect(base - stride, 3, sign, stride)
        connect(base - stride + 3, across + 1, sign, stride)
      }
    }
    // Keep the atlas seam at the edge of the red no-parking zone.
    for (let i = 0; i < slabs; i++) {
      const start = mix(left, right, i / slabs)
      const end = mix(left, right, (i + 1) / slabs)
      const approach = road.oneWay || sign > 0 ? last - start : end - first
      const red = approach <= 6.1
      const u = red ? 0 : 0.5
      const base = positions.length / 3
      lip(start, red, u + 0.014)
      lip(end, red, u + 0.486)
      connect(base, 5, sign)
    }

    function insert(center: number, length: number, near: number, far: number, pad: boolean) {
      const base = positions.length / 3
      for (let j = 0; j <= 4; j++) {
        const s = center + length * (j / 4 - 0.5)
        const u = (pad ? 0.51 : 0.01) + j * 0.12
        vertex(s, near, 0.018, u, pad ? 0.015 : 0.52, 1)
        vertex(s, far, 0.018, u, pad ? 0.485 : 0.98, 1)
        if (j) connect(base + 2 * (j - 1), 2, sign)
      }
    }
    for (const [i, control] of road.controls.entries()) {
      const at = road.crosswalk(i)
      const marked = control || road.length >= 42 && (road.grade <= 4 || road.halfWidth >= 6.4)
      const aligned = i ? last >= at - 1.4 : first <= at + 1.4
      if (marked && aligned && at >= section.start && at < section.end) {
        // Continue the new sidewalk over the old asphalt to each landing.
        if (atEighteenth(road.id, i)) {
          const base = positions.length / 3
          const stride = across + 1
          for (let k = 0; k <= 5; k++) {
            const s = at + (k / 5 - .5) * 2.8
            for (let j = 0; j <= across; j++) vertex(s, j * width / across, .012, 0, -1, 1)
            if (k) connect(base + (k - 1) * stride, stride, sign)
          }
        }
        insert(at, 1.31, 0.035, 0.65, true)
      }
      const drain = i ? last - 2.4 : first + 2.4
      if (sign === (i ? 1 : -1) && drain >= section.start && drain < section.end) {
        insert(drain, 0.73, -0.365, -0.02, false)
      }
    }
  }

  for (const section of sections) {
    const curb = section.road.curb
    if (!curb) continue
    build(curb, section, -1)
    build(curb, section, 1)
  }
  if (!indices.length) return
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}
