import * as T from 'three'
import type { Vehicle } from './actors'
import { frontLens } from './bodywork'
import { clamp } from './math'

type PlayerCar = Pick<Vehicle, 'root' | 'model' | 'body' | 'kind' | 'yaw'>

export function driftIntensity(speed: number, slip: number, yawRate: number, handbrake: boolean, airborne: boolean) {
  if (airborne || speed <= 6) return 0
  const slide = Math.max((slip - .09) / .18, (Math.abs(yawRate) * speed - 7.5) / 8, handbrake ? .8 : 0)
  return clamp(slide, 0, 1) * clamp((speed - 6) / 12, 0, 1)
}

export function brakeLightsOn(handbrake: boolean, input: number, speed: number, nextSpeed: number, dt: number) {
  return handbrake || input < -.04 || input * speed < -.25 ||
    (dt > 0 && Math.abs(speed) > 1 && Math.abs(speed) - Math.abs(nextSpeed) > 1.25 * dt)
}

export function headlightIntensity(dusk: number, fog: number) {
  return Math.max(.25 * dusk, .43 * fog)
}

export class TireSmoke {
  static readonly capacity = 64
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  readonly dusk = { value: 0 }
  private readonly slots = new Float32Array(TireSmoke.capacity * 4)
  private readonly fades = new Float32Array(TireSmoke.capacity)
  private readonly floors = new Float32Array(TireSmoke.capacity)
  private readonly ages = new Float32Array(TireSmoke.capacity).fill(1)
  private readonly speeds = new Float32Array(TireSmoke.capacity * 2)
  private readonly positions = new T.InstancedBufferAttribute(this.slots, 4).setUsage(T.DynamicDrawUsage)
  private readonly opacity = new T.InstancedBufferAttribute(this.fades, 1).setUsage(T.DynamicDrawUsage)
  private readonly ground = new T.InstancedBufferAttribute(this.floors, 1).setUsage(T.DynamicDrawUsage)
  private cursor = 0
  private cooldown = 0

  constructor() {
    const geometry = new T.InstancedBufferGeometry()
    const quad = new T.PlaneGeometry()
    geometry.setIndex(quad.index)
    geometry.setAttribute('position', quad.attributes.position)
    geometry.setAttribute('uv', quad.attributes.uv)
    geometry.setAttribute('puff', this.positions)
    geometry.setAttribute('fade', this.opacity)
    geometry.setAttribute('ground', this.ground)
    geometry.instanceCount = TireSmoke.capacity
    this.mesh = new T.Mesh(geometry, new T.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { dusk: this.dusk },
      vertexShader: `
        attribute vec4 puff;
        attribute float fade, ground;
        varying vec2 vUv;
        flat varying vec2 swirl;
        varying float vFade, vHeight;
        void main() {
          vUv = uv * 2. - 1.;
          swirl = vec2(float(gl_InstanceID)*2.4,puff.w);
          vFade = fade;
          vec4 center = modelViewMatrix * vec4(puff.xyz, 1.);
          vec2 spread = position.xy * puff.w * vec2(1., .72);
          center.xy += spread;
          vHeight = puff.y - ground + dot(spread, vec2(viewMatrix[1][0],viewMatrix[1][1]));
          gl_Position = fade > .001 ? projectionMatrix * center : vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: `
        uniform float dusk;
        varying vec2 vUv;
        flat varying vec2 swirl;
        varying float vFade, vHeight;
        float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f *= f * (3. - 2.*f);
          return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
            mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
        }
        void main() {
          vec2 p = vUv * 1.7 + swirl.x * vec2(3.1,1.7);
          p += .6 * noise(p + swirl.y * .35);
          float cloud = .55*noise(p*1.3) + .3*noise(p*2.9 - swirl.y*.3) + .15*noise(p*6.1);
          float r = length(vUv);
          float density = (1.-smoothstep(.1,1.,r + .75*(.5-cloud))) * (1.-smoothstep(.7,1.,r));
          // Thin the puff before its quad reaches the road.
          density *= smoothstep(0.,.38,vHeight) * (.7 + .5*cloud);
          vec3 haze = mix(vec3(.63,.58,.51),vec3(.118,.128,.16),dusk);
          gl_FragColor = vec4(haze * (.86 + .28*cloud), .5*density*vFade);
          #include <colorspace_fragment>
        }`,
    }))
    this.mesh.name = 'Drift tire smoke'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  get activeCount() {
    let total = 0
    for (let i = 0; i < this.ages.length; i++) if (this.ages[i] < 1) total++
    return total
  }

  clear() {
    this.ages.fill(1)
    this.fades.fill(0)
    this.cooldown = 0
    this.mesh.visible = false
  }

  update(dt: number) {
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (!this.mesh.visible) return
    let visible = false
    for (let i = 0; i < this.ages.length; i++) {
      const age = this.ages[i]
      if (age >= 1) continue
      const next = this.ages[i] = Math.min(1, age + dt / 1.3)
      const p = i * 4
      this.slots[p] += this.speeds[i * 2] * dt
      this.slots[p + 1] += (.11 + next * .6) * dt
      this.slots[p + 2] += this.speeds[i * 2 + 1] * dt
      this.slots[p + 3] += 1.85 * dt
      this.fades[i] *= ((1 - next) / (1 - age)) ** 1.25
      visible ||= next < 1
    }
    this.mesh.visible = visible
    this.positions.needsUpdate = this.opacity.needsUpdate = true
  }

  emit(left: T.Vector3, right: T.Vector3, yaw: number, strength: number, landed: boolean) {
    if (!landed && (strength < .12 || this.cooldown > 0)) return
    this.cooldown = .1 - .057 * strength
    const sideX = Math.cos(yaw), sideZ = Math.sin(yaw)
    const backX = -sideZ, backZ = sideX
    const pairs = landed ? 4 : 1
    for (let i = 0; i < pairs; i++) {
      const spread = .38 + .38 * i
      this.puff(left, backX * .9 - sideX * spread, backZ * .9 - sideZ * spread, strength, i)
      this.puff(right, backX * .9 + sideX * spread, backZ * .9 + sideZ * spread, strength, i)
    }
    this.mesh.visible = true
    this.positions.needsUpdate = this.opacity.needsUpdate = this.ground.needsUpdate = true
  }

  private puff(point: T.Vector3, vx: number, vz: number, strength: number, spread: number) {
    const i = this.cursor
    this.cursor = (i + 1) % this.ages.length
    const p = i * 4
    this.ages[i] = 0
    this.slots[p] = point.x + vx * spread * .11
    this.slots[p + 1] = point.y + .12 + spread * .06
    this.floors[i] = point.y - .1
    this.slots[p + 2] = point.z + vz * spread * .11
    this.slots[p + 3] = 1.05 + .61 * strength + spread * .13
    this.speeds[i * 2] = vx
    this.speeds[i * 2 + 1] = vz
    this.fades[i] = .42 + .44 * strength
  }
}

interface Hit { x: number, y: number, z: number, strength: number, scrape: boolean }

export class Sparks {
  static readonly capacity = 96
  readonly mesh: T.LineSegments<T.BufferGeometry, T.LineBasicMaterial>
  private readonly points = new Float32Array(Sparks.capacity * 6)
  private readonly colors = new Float32Array(Sparks.capacity * 6)
  private readonly motion = new Float32Array(Sparks.capacity * 3)
  private readonly life = new Float32Array(Sparks.capacity)
  private readonly floor = new Float32Array(Sparks.capacity)
  private cursor = 0

  constructor() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.BufferAttribute(this.points, 3).setUsage(T.DynamicDrawUsage))
    geometry.setAttribute('color', new T.BufferAttribute(this.colors, 3).setUsage(T.DynamicDrawUsage))
    this.mesh = new T.LineSegments(geometry, new T.LineBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    }))
    this.mesh.name = 'Impact sparks'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  get activeCount() { return this.life.filter(life => life > 0).length }

  emit(hit: Hit, vx: number, vz: number) {
    const count = hit.scrape ? 3 : Math.round(8 + 32 * hit.strength)
    for (let n = 0; n < count; n++) {
      const i = this.cursor
      this.cursor = (i + 1) % Sparks.capacity
      const angle = Math.random() * 2 * Math.PI
      const spray = (hit.scrape ? 1.5 : 2 + 5 * hit.strength) * (.35 + Math.random())
      this.motion[i * 3] = vx * .45 + Math.cos(angle) * spray
      this.motion[i * 3 + 1] = 1 + Math.random() * (hit.scrape ? 1.8 : 4)
      this.motion[i * 3 + 2] = vz * .45 + Math.sin(angle) * spray
      this.points.set([hit.x, hit.y, hit.z, hit.x, hit.y, hit.z], i * 6)
      this.floor[i] = hit.y - .5
      this.life[i] = .25 + .4 * Math.random()
    }
    this.mesh.visible = true
  }

  update(dt: number) {
    if (!this.mesh.visible) return
    let visible = false
    for (let i = 0; i < Sparks.capacity; i++) {
      if (this.life[i] <= 0) continue
      const life = this.life[i] = Math.max(0, this.life[i] - dt)
      visible ||= life > 0
      const p = i * 6, m = i * 3
      this.motion[m + 1] -= 9.8 * dt
      for (let axis = 0; axis < 3; axis++) this.points[p + axis] += this.motion[m + axis] * dt
      if (this.points[p + 1] < this.floor[i]) {
        this.points[p + 1] = this.floor[i]
        this.motion[m + 1] *= -.35
      }
      const heat = Math.min(1, life * 4)
      for (let axis = 0; axis < 3; axis++) {
        this.points[p + 3 + axis] = this.points[p + axis] - this.motion[m + axis] * .028
        this.colors[p + axis] = heat * [3, 1.7, .55][axis]
        this.colors[p + 3 + axis] = 0
      }
    }
    this.mesh.visible = visible
    this.mesh.geometry.attributes.position.needsUpdate = true
    this.mesh.geometry.attributes.color.needsUpdate = true
  }

  clear() {
    this.life.fill(0)
    this.points.fill(0)
    this.mesh.visible = false
  }
}

export class DrivingEffects {
  readonly sparks = new Sparks()
  readonly smoke = new TireSmoke()
  readonly beams = new T.Group()
  private readonly intensity = { value: 0 }
  private readonly mist = { value: 0 }
  private readonly left = new T.Vector3()
  private readonly right = new T.Vector3()
  private rearLeft?: T.Object3D
  private rearRight?: T.Object3D
  private car?: PlayerCar
  private landingScreech = 0

  constructor(scene: T.Scene) {
    scene.add(this.smoke.mesh, this.sparks.mesh)
    this.beams.name = 'Player headlight beams'
    const cone = new T.CylinderGeometry(.075, 1.57, 13, 18, 1, true)
      .translate(0, -6.5, 0).rotateX(Math.PI / 2).scale(1, .62, 1)
    const material = new T.ShaderMaterial({
      transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
      uniforms: { intensity: this.intensity, mist: this.mist },
      vertexShader: `
        varying vec3 vPoint, vNormal, vEye;
        void main() {
          vPoint = position;
          vec4 view = modelViewMatrix * vec4(position, 1.);
          vNormal = normalize(normalMatrix * normal);
          vEye = -view.xyz;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform float intensity, mist;
        varying vec3 vPoint, vNormal, vEye;
        void main() {
          float reach = clamp(-vPoint.z / 13., 0., 1.);
          float edge = pow(abs(dot(normalize(vNormal), normalize(vEye))), 1.6);
          float fade = smoothstep(0., .055, reach) * pow(1. - reach, 2.);
          float scatter = mix(.032,.8,mist);
          gl_FragColor = vec4(1., .89, .65, intensity * scatter * fade * edge);
          #include <colorspace_fragment>
        }`,
    })
    this.beams.add(new T.Mesh(cone, material), new T.Mesh(cone, material))
  }

  lights(car: PlayerCar | undefined, dusk: number, fog: number) {
    if (car !== this.car) {
      this.beams.removeFromParent()
      this.car = car
      if (car) {
        const [x, y, z] = frontLens(car.kind)
        this.beams.children[0].position.set(-x, y, z)
        this.beams.children[1].position.set(x, y, z)
        this.beams.children[0].rotation.y = .065
        this.beams.children[1].rotation.y = -.065
        car.root.add(this.beams)
        this.rearLeft = car.model.getObjectByName('axleRL')
        this.rearRight = car.model.getObjectByName('axleRR')
      }
    }
    this.intensity.value = headlightIntensity(dusk, fog)
    this.mist.value = fog
    this.smoke.dusk.value = dusk
    this.beams.visible = this.intensity.value > .002
    if (car && this.beams.visible) {
      this.beams.position.copy(car.body.position)
      this.beams.quaternion.copy(car.body.quaternion)
      this.beams.scale.copy(car.body.scale)
    }
  }

  update(dt: number, car: PlayerCar | undefined, strength: number, landed: boolean, hit?: Hit, speed = 0) {
    this.smoke.update(dt)
    if (hit && car) this.sparks.emit(hit, Math.sin(car.yaw) * speed, -Math.cos(car.yaw) * speed)
    this.sparks.update(dt)
    this.landingScreech = landed ? 1 : Math.max(0, this.landingScreech - dt * 4.8)
    if (car && (landed || strength >= .12) && this.rearLeft && this.rearRight) {
      this.rearLeft.getWorldPosition(this.left).y -= .25
      this.rearRight.getWorldPosition(this.right).y -= .25
      this.smoke.emit(this.left, this.right, car.yaw, landed ? 1 : strength, landed)
    }
    return car ? Math.max(strength, .76 * this.landingScreech) : 0
  }

  clear() {
    this.smoke.clear()
    this.sparks.clear()
    this.lights(undefined, 0, 0)
    this.landingScreech = 0
  }
}
