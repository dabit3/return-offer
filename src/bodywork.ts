import * as T from 'three'
import { cars, type Assets, type Car } from './assets'
import { materialScan, patina, relief } from './patina'
import type { RoadReflection } from './road-reflection'
import { label, type XYZ } from './scenery'
import { busInterior, interior } from './seats'

// Local metres measured against the individual vehicle shells. The brake
// lamps illuminate the existing lens surfaces, including curved corners.
interface Fit {
  lens: [x: number, y: number, halfWidth: number, halfHeight: number]
  glass: [sill: number, roof: number, front: number, back: number]
  plates: [rearY: number, rearZ: number, frontY: number, frontZ: number]
}

const fittings: Record<Car, Fit> = {
  car: {
    lens: [.76, 1.09, .15, .045], glass: [1.08, 1.56, -1.28, 1.71],
    plates: [.938, 2.259, .54, -2.327],
  },
  sedan: {
    lens: [.662, .849, .108, .039], glass: [.955, 1.29, -.93, 1.64],
    plates: [.786, 2.213, .52, -2.305],
  },
  van: {
    lens: [.837, 1.196, .063, .09], glass: [1.29, 1.91, -1.91, -.48],
    plates: [.92, 2.534, .49, -2.616],
  },
  coupe: {
    lens: [.524, .716, .174, .049], glass: [.94, 1.282, -.93, 1.59],
    plates: [.526, 2.268, .456, -2.241],
  },
  wagon: {
    lens: [.747, 1.115, .107, .063], glass: [1.112, 1.548, -1.19, 1.97],
    plates: [.925, 2.12, .594, -2.212],
  },
  hatch: {
    lens: [.63, .98, .157, .045], glass: [1.074, 1.475, -1.132, 1.81],
    plates: [.851, 2.025, .53, -2.111],
  },
  pickup: {
    lens: [.86, 1.166, .067, .115], glass: [1.266, 1.766, -1.31, .096],
    plates: [.753, 2.455, .531, -2.649],
  },
  bus: {
    lens: [1.047, 1.06, .053, .077], glass: [1.37, 2.48, -4.78, 4.06],
    plates: [.613, 4.65, .531, -4.809],
  },
}

export function frontLens(kind: Car) {
  const fit = fittings[kind]
  return [fit.lens[0], fit.lens[1] - .07, fit.plates[3]] as const
}

const reflection = `
  uniform vec3 streetOrigin;
  uniform samplerCube roadside;
  uniform float dusk;
  uniform float fog;
  varying vec3 onStreet;
  vec3 reflectedStreet(vec3 n, vec3 view, float blur) {
    vec3 ray = reflect(-view,n) * mat3(viewMatrix);
    vec3 offset = onStreet-streetOrigin;
    // The alpha channel stores reciprocal range. Correct the reflection
    // across the length of the hood without dragging the sky with it.
    float depth = textureLod(roadside,ray,2.).a;
    float inverse = depth / max(8.*(1.-depth),4.);
    float local = 1.-smoothstep(5.,19.,length(offset));
    vec3 direction = ray + offset*min(inverse,.65/max(1.,length(offset)))*local;
    vec4 sampleColor = textureLod(roadside,direction,blur);
    // The probe is cached by position. Change the reflected sky as the
    // weather rolls in, even while parked, without six extra renders.
    float sky = 1.-smoothstep(0.,.05,sampleColor.a);
    if (fog > 0.) {
      vec3 bank = vec3(.46,.56,.68) - .19 * max(0.,ray.y);
      sampleColor.rgb = mix(sampleColor.rgb,bank,fog*(.08+.59*sky));
    }
    if (dusk > 0.) {
      // Reciprocal range is zero for the sky. Keep a cool afterglow on
      // sky-facing paint and glass while dimming building reflections.
      vec3 night = min(sampleColor.rgb,vec3(.8)) * vec3(.13,.15,.25) + vec3(.021,.029,.067);
      sampleColor.rgb = mix(sampleColor.rgb,mix(sampleColor.rgb*.22,night,sky),dusk);
    }
    return sampleColor.rgb;
  }
`

type Panel = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
const originalPaint = new T.Vector4()

function finish(mesh: Panel, kind: Car, assets: Assets, probe: RoadReflection, dusk: { value: number }, fog: { value: number }) {
  const paint = mesh.material.clone()
  mesh.material = paint
  const fit = fittings[kind]
  paint.onBeforeCompile = function (shader) {
    Object.assign(shader.uniforms, {
      panel: { value: mesh.matrix }, patina: { value: assets.textures.patina },
      roadside: { value: probe.target.texture }, streetOrigin: { value: probe.position },
      lens: { value: new T.Vector4(...fit.lens) }, greenhouse: { value: new T.Vector4(...fit.glass) },
      tail: { value: fit.plates[1] - .43 },
      paintTone: { value: this.userData.paintTone ?? originalPaint },
      head: { value: new T.Vector4(fit.lens[0], fit.lens[1] - .07, Math.max(.09, fit.lens[2]), fit.plates[3] + .42) },
      dusk, fog,
    })
    shader.vertexShader = 'uniform mat4 panel; varying vec3 local, onStreet;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        local = (panel * vec4(position,1.)).xyz;
        onStreet = (modelMatrix * vec4(position,1.)).xyz;
      `)
    shader.fragmentShader = patina + reflection + `
      uniform vec4 lens, greenhouse, head, paintTone;
      uniform float tail;
      varying vec3 local;
    ` + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 paint = diffuseColor.rgb;
        float intensity = max(paint.r,max(paint.g,paint.b));
        vec2 here = vec2(abs(local.x),local.y);
        vec2 delta = abs(here-lens.xy) / lens.zw;
        float distanceToRim = max(delta.x,delta.y) + .19*pow(min(delta.x,delta.y),3.);
        float lamp = (1.-smoothstep(.77,1.06,distanceToRim))*step(tail,local.z);
        float red = smoothstep(.009,.095,paint.r-max(paint.g,paint.b));
        lamp *= .52+.48*red;

        vec2 glassUV = local.yz;
        vec2 pane = smoothstep(greenhouse.xz,greenhouse.xz+.055,glassUV)
          * (1.-smoothstep(greenhouse.yw-.055,greenhouse.yw,glassUV));
        vec3 worldN = transformDirectionByInverseViewMatrix(normal,viewMatrix);
        float glass = pane.x * pane.y * (1.-smoothstep(.57,.82,abs(worldN.y)))
          * (1.-smoothstep(.22,.55,intensity)) * (1.-red);
        float coat = 1.-smoothstep(.24,.58,roughnessFactor);
        vec2 uv = vec2(local.z + local.x*.79, local.y + local.x*.27);
        vec3 dust = detailScan(4.,uv*vec2(1.95,1.42));
        vec3 wash = detailScan(6.,uv*vec2(.66,.75));
        float rocker = 1.-smoothstep(.26,.84,local.y);
        float spray = clamp(.17+.54*wash.g+.38*dust.g,.0,1.) * rocker;
        float film = (.022+.054*wash.b)*glass + .24*spray;
        float panelPaint = coat * (1.-glass) * (1.-lamp) * smoothstep(.03,.16,intensity);
        paint = mix(paint,paintTone.rgb * intensity,panelPaint * paintTone.a);
        diffuseColor.rgb = mix(paint,paint * vec3(.14,.19,.21)+vec3(.003,.008,.009),glass);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.145,.12,.084),film);
        diffuseColor.rgb *= 1. + .077*dust.r + spray*(wash.b+.34*dust.b);
        roughnessFactor = mix(clamp(.105+.7*roughnessFactor,.13,.88),.095,glass) + .62*film;
        metalnessFactor *= (1.-.81*glass)*(1.-film);
        vec3 smoothN = normalize(vNormal)*faceDirection;
        normal = normalize(mix(normal,smoothN,.58*coat+.31*glass));
        normal = grainNormal(-vViewPosition,normal,dust.r*(.000068+spray*.0009));
      `)
      .replace('#include <emissivemap_fragment>', `
        float grooves = .77+.17*cos(local.y*405.)+.06*cos(local.x*206.);
        totalEmissiveRadiance *= lamp*grooves;
        float headlights = max(dusk, fog);
        if (headlights > .001 && local.z < head.w) {
          vec2 front = abs(vec2(abs(local.x),local.y)-head.xy) / vec2(head.z,.072);
          float lensMask = (1.-smoothstep(.66,1.06,length(front))) * (1.-red);
          totalEmissiveRadiance += vec3(5.,4.15,2.85) * (lensMask * grooves * headlights);
        }
      `)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        float rim = pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),4.);
        float reflectance = mix(.035+.31*rim,.19+.58*rim,glass);
        vec3 shine = reflectedStreet(normal,geometryViewDir,roughnessFactor*8.);
        reflectedLight.indirectSpecular *= 1.-.74*max(coat,glass);
        reflectedLight.indirectSpecular += shine * reflectance * max(coat,glass) * (1.-film);
      `)
  }
}

function tire(mesh: Panel, radius: number, sheet: T.Texture) {
  const material = mesh.material.clone()
  mesh.material = material
  material.onBeforeCompile = shader => {
    shader.uniforms.axle = { value: mesh.matrix }
    shader.uniforms.radius = { value: radius }
    shader.uniforms.rubber = { value: sheet }
    shader.vertexShader = 'uniform mat4 axle; varying vec3 wheel;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwheel = (axle*vec4(position,1.)).xyz;')
    shader.fragmentShader = materialScan + relief + `
      uniform float radius;
      uniform sampler2D rubber;
      varying vec3 wheel;
    ` + shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      float r = length(wheel.yz)/radius;
      float turn = atan(wheel.z,wheel.y)/6.2831853;
      vec2 uv = vec2(clamp(wheel.x/(radius*.66)+.5,.02,.98),turn*9.);
      float tread = scan(rubber,vec2(1.,0.),uv).g;
      float shoulder = smoothstep(.86,.97,r);
      float tire = smoothstep(.72,.817,r)*(1.-smoothstep(.09,.24,diffuseColor.g));
      float ring = cos(510.*r) * (1.-smoothstep(.001,.01,fwidth(r)));
      float side = .84 + .05*ring + .23*smoothstep(.84,.92,r);
      vec3 carbon = vec3(.018,.017,.016) * mix(side,.07 + 4.2*tread,shoulder);
      diffuseColor.rgb = mix(diffuseColor.rgb,carbon+.29*diffuseColor.rgb,tire);
      normal = grainNormal(-vViewPosition,normal,tire*mix(.000126*ring,tread*.014,shoulder));
      roughnessFactor = mix(roughnessFactor,.65+.22*shoulder,tire);
      metalnessFactor *= 1.-tire;
    `)
  }
}

// Fit curved glass in the openings left by the original scans.
function glazing(kind: Car, material: T.MeshStandardMaterial) {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  function pane(a: XYZ, b: XYZ, c: XYZ, d: XYZ, bow: XYZ, rear = false) {
    const first = positions.length / 3
    const bulge = new T.Vector3(...bow)
    for (let row = 0; row <= 3; row++) {
      const left = new T.Vector3(...a).lerp(new T.Vector3(...d), row / 3)
      const right = new T.Vector3(...b).lerp(new T.Vector3(...c), row / 3)
      for (let column = 0; column <= 8; column++) {
        const u = column / 8
        const p = left.clone().lerp(right, u).addScaledVector(bulge, 4*u*(1-u))
        positions.push(p.x, p.y, p.z)
        uvs.push(u, (rear ? 2 : 0) + row / 3)
        if (!column || !row) continue
        const i = first + row*9 + column
        indices.push(i-10, i-9, i, i-10, i, i-1)
      }
    }
  }
  for (const side of [-1, 1]) {
    if (kind === 'sedan') {
      pane([side*.777,.913,-.844], [side*.744,.927,1.373], [side*.59,1.31,.938],
        [side*.603,1.312,-.325], [side*.018,0,0])
    } else if (kind === 'van') {
      pane([side*.863,1.196,-1.59], [side*.856,1.293,-.477], [side*.807,1.932,-.461],
        [side*.797,1.888,-1.088], [side*.009,0,0])
    } else if (kind === 'coupe') {
      pane([side*.779,.907,-.583], [side*.763,.919,.455], [side*.586,1.299,.596],
        [side*.641,1.307,-.235], [side*.018,0,0])
    } else if (kind === 'bus') {
      pane([side*.038,1.349,-4.612], [side*1.079,1.359,-4.546], [side*1.043,2.31,-4.481],
        [side*.044,2.318,-4.539], [0,0,-.015])
      pane([side*1.081,1.392,-4.366], [side*1.086,1.391,-3.681], [side*1.061,2.265,-3.682],
        [side*1.057,2.238,-4.34], [side*.009,0,0])
    }
  }
  if (kind === 'van') {
    pane([-.784,1.244,-1.701], [.784,1.244,-1.701], [.745,1.898,-1.083], [-.745,1.898,-1.083], [0,0,-.107])
  } else if (kind === 'sedan') {
    pane([-.745,.915,-.878], [.73,.915,-.878], [.591,1.302,-.246], [-.61,1.302,-.246], [0,0,-.134])
    pane([-.644,1.001,1.736], [.617,1.001,1.736], [.531,1.307,1.008], [-.557,1.307,1.008], [0,0,.093], true)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return new T.Mesh(geometry, material)
}

function laminatedGlass(probe: RoadReflection, cut: boolean, dusk: { value: number }, fog: { value: number }) {
  const material = new T.MeshStandardMaterial({
    side: cut ? T.FrontSide : T.DoubleSide, color: 0x17282d, roughness: .12, metalness: .16,
    transparent: true, depthWrite: false, opacity: .43,
  })
  material.onBeforeCompile = shader => {
    shader.uniforms.roadside = { value: probe.target.texture }
    shader.uniforms.streetOrigin = { value: probe.position }
    shader.uniforms.dusk = dusk
    shader.uniforms.fog = fog
    const uv = 'varying vec2 paneUV;\n'
    shader.vertexShader = uv + 'varying vec3 onStreet;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        onStreet = (modelMatrix*vec4(position,1.)).xyz;
        paneUV = uv;
      `)
    shader.fragmentShader = uv + reflection + shader.fragmentShader.replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      float rim = pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),4.);
      vec2 edge = abs(fract(paneUV) - .5);
      float seal = smoothstep(.462,.495,max(edge.x,edge.y));
      diffuseColor.a += .48*max(seal,rim);
      reflectedLight.indirectSpecular += reflectedStreet(normal,geometryViewDir,1.16)*(.142+.45*rim)*(1.-seal);
      // Thin copper demister filaments on the rear windscreen.
      float heat = abs(fract(paneUV.y*11.)-.5);
      float filament = 1.-smoothstep(.004,.02+fwidth(paneUV.y)*3.,heat);
      float line = filament*step(1.5,paneUV.y)*(1.-smoothstep(.003,.022,fwidth(paneUV.y)));
      reflectedLight.indirectDiffuse += line*vec3(.037,.013,.003);
    `)
  }
  return material
}

export function prepareVehicles(assets: Assets, probe: RoadReflection, dusk: { value: number }, fog: { value: number }) {
  const open = laminatedGlass(probe, false, dusk, fog)
  const cut = laminatedGlass(probe, true, dusk, fog)
  for (const kind of cars) {
    const model = assets.models[kind].scene
    const body = model.getObjectByName('body')!
    const shell = body.children[0] as Panel
    finish(shell, kind, assets, probe, dusk, fog)
    for (const part of body.children.slice(1)) {
      if (!(part instanceof T.Mesh)) continue
      if (part.name === 'liftgate') finish(part, kind, assets, probe, dusk, fog)
      else if (part.name === 'cargoWell' || part.name === 'hatchTrim') part.visible = false
      else {
        part.material = cut
        part.castShadow = false
      }
    }
    for (const axle of model.children) {
      if (!axle.name.startsWith('axle')) continue
      tire(axle.children[0] as Panel, axle.position.y, assets.textures.textiles)
    }
    if (kind === 'van' || kind === 'sedan' || kind === 'coupe' || kind === 'bus') {
      body.add(glazing(kind, open))
      if (kind === 'bus') body.add(busInterior())
    } else body.add(interior(kind, assets.textures.textiles))
  }
}

const surround = new T.BoxGeometry(.327, .176, .052)
const graphite = new T.MeshStandardMaterial({ color: 0x27282a, roughness: .55 })
const plates = new Map<string, T.Mesh>()

function license(number: string) {
  const prior = plates.get(number)
  if (prior) return prior.clone()
  const plate = label(.305, .152, 512, (ctx, w, h) => {
    const finish = ctx.createLinearGradient(0, 0, 0, h)
    finish.addColorStop(0, '#abb0ab')
    finish.addColorStop(.21, '#fdfdf7')
    finish.addColorStop(1, '#c9c9be')
    ctx.fillStyle = finish
    ctx.fillRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#c72f27'
    ctx.font = 'italic 600 54px serif'
    ctx.fillText('California', w / 2, 57)
    ctx.fillStyle = '#194e78'
    ctx.font = '800 20px sans-serif'
    ctx.fillText('OCT', 38, 33)
    ctx.fillStyle = '#e6bc4d'
    ctx.fillRect(w-70, 11, 58, 34)
    ctx.fillStyle = '#141d23'
    ctx.fillText('2027', w-41, 35)
    ctx.fillStyle = '#162e54'
    ctx.shadowColor = '#ffffff'
    ctx.shadowOffsetX = 2
    ctx.shadowOffsetY = 3
    ctx.font = 'bold 155px monospace'
    ctx.fillText(number, w/2, 197, w-40)
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = '#545556'
    for (const x of [102, w-102]) {
      for (const y of [20, h-20]) {
        ctx.beginPath()
        ctx.arc(x, y, 8, 0, 2*Math.PI)
        ctx.fill()
      }
    }
  })
  const mount = new T.Mesh(surround, graphite)
  mount.position.z = -.028
  plate.add(mount)
  plates.set(number, plate)
  return plate
}

export function registration(kind: Car, number: string) {
  const [y, z, frontY, frontZ] = fittings[kind].plates
  const back = license(number)
  back.name = 'rearPlate'
  back.position.set(0, y, z)
  const front = license(number)
  front.position.set(0, frontY, frontZ)
  front.rotation.y = Math.PI
  return [back, front]
}
