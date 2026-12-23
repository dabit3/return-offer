import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Assets, Car, Character } from './assets'
import { registration } from './bodywork'
import type { City } from './city'
import type { Point } from './math'
import { angleDelta, bearing, clamp, damp, distance, offset } from './math'
import type { Obstacle } from './collision'
import { Face } from './face'
import { Footing } from './footing'
import { Hand } from './hands'
import { fadeNear } from './near-fade'
import type { Sound } from './sound'
import { liftPhone, seatedHands, usePhone } from './reach'
import { contactTexture, label } from './scenery'
import { Suspension } from './suspension'

export function contact(width: number, length: number, opacity: number) {
  const material = new T.MeshBasicMaterial({
    map: contactTexture(),
    transparent: true, depthWrite: false, opacity,
  })
  const patch = new T.Mesh(new T.PlaneGeometry(width, length), material)
  patch.rotation.x = -Math.PI / 2
  patch.position.y = 0.027
  return patch
}

const footOffsets: Record<string, number> = {
  idle: 0.003, walk: -0.02, jog: -0.014, run: -0.036, jump: -0.019,
  pick: 0.029, retrieve: 0.022, dance: 0.021, talk: 0.025, wave: 0.021, phone: 0.014, text: 0.027, scratch: 0.017,
  explain: 0.025, debate: 0.031, listen: 0.022, hip: 0.026, table: 0.032,
}

// Retargeting the same pose moves the soles by a few centimetres on some rigs.
const poseCorrections: Partial<Record<Character, Record<string, number>>> = {
  miles: { idle: 0.025, phone: 0.025, nod: 0.026, talk: 0.029 },
  gabe: { idle: 0.009 },
  casey: { idle: 0.005, talk: 0.022 },
  earl: { idle: 0.011, talk: 0.032 },
  blake: { talk: 0.029 },
  carmen: { text: 0.014, talk: 0.015 },
  juno: { talk: 0.017 },
  asha: { walk: -0.026 },
  otto: { talk: 0.036 },
  isaac: { idle: 0.008, talk: 0.037 },
  joy: { text: 0.008 },
  lou: { idle: 0.011, walk: -0.008, text: 0.035, talk: 0.035 },
  dev: { phone: 0.028 },
  mei: { nod: 0.018 },
  snatcher: { idle: 0.01 },
}

// Metres per second at the reference rig's planted foot and the left-foot contact phase.
const gaits = {
  walk: { speed: 1.39, contact: 0.27, blend: 0.15 },
  jog: { speed: 4.76, contact: 0.31, blend: 0.14 },
  run: { speed: 8.75, contact: 0.18, blend: 0.12 },
}

function legLength(model: T.Object3D) {
  const joint = (name: string) => model.getObjectByName(name)!.getWorldPosition(new T.Vector3())
  const knee = joint('LeftLeg')
  return knee.distanceTo(joint('LeftUpLeg')) + knee.distanceTo(joint('LeftFoot'))
}

const axis = new T.Vector3()
const orientation = new T.Quaternion()

// Older cached rigs have no scan metadata. Their joint units are centimetres.
const defaultEyes = [0, 13.37, 10.58]
const defaultAxis = [0.072, 0.134, 0.988]

function turnJoint(bone: T.Object3D, angle: number) {
  // Yaw around world up even when the actor is leaning or tilting their head.
  axis.set(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(orientation).invert())
  bone.rotateOnAxis(axis, -angle)
}

// The race animation begins sitting at rest, then waves for a start signal.
// Use its first pose as the common base for conversations around a table.
function tablePose(assets: Assets) {
  const seated = assets.models.miles.animations.find(clip => clip.name === 'seated')!
  const tracks = seated.tracks.map(track => track.clone().trim(0, 0))
  const head = new T.Quaternion()
  const offset = new T.Quaternion()
  const times = [0, 1.1, 1.94, 2.18, 2.53, 4.23, 5.87, 7.46, 8.92]
  const motion = [
    [0, 0], [-0.022, 0.04], [0.018, 0.062], [0.082, 0.064], [-0.006, 0.056],
    [0.004, -0.019], [-0.035, -0.061], [0.036, -0.008], [0, 0],
  ]
  for (const [bone, bend, scale] of [['Spine02', 0.059, 0.26], ['Head', 0, 1]] as const) {
    const index = tracks.findIndex(track => track.name === bone + '.quaternion')
    const base = new T.Quaternion().fromArray(tracks[index].values)
    const values = motion.flatMap(([pitch, roll]) => {
      offset.setFromEuler(new T.Euler(bend + pitch * scale, 0, roll * scale))
      return head.multiplyQuaternions(base, offset).toArray()
    })
    tracks[index] = new T.QuaternionKeyframeTrack(tracks[index].name, times, values)
  }
  return new T.AnimationClip('table', -1, tracks)
}

export class Actor {
  root = new T.Group()
  model: T.Object3D
  mixer: T.AnimationMixer
  name: Character
  current?: T.AnimationAction
  private actions = new Map<string, T.AnimationAction>()
  private strideScale: number
  readonly shadow = contact(1.01, 0.89, 0.65)
  private poseHeight = 0
  private footing?: Footing
  terrain?: City
  private handset: T.Group
  private phone?: T.Group
  private phoneScreen?: T.Material
  private call?: () => void
  private type?: (time: number) => void
  private gesture?: ReturnType<typeof seatedHands>
  private left?: Hand
  private right?: Hand
  gripping = false
  leftGrip?: () => void
  rightGrip?: () => void | 'support'
  afterPose?: (dt: number) => void
  readonly expression: Face
  private dialogue?: Assets['speech']
  private skull: T.Object3D
  private neck: T.Object3D
  private chest: T.Object3D
  private neckRotation = new T.Quaternion()
  private chestRotation = new T.Quaternion()
  private baseRotation = new T.Quaternion()
  private eyes = new T.Vector3()
  private direction = new T.Vector3()
  private screen = new T.Vector3()
  private nod = 0
  private glance = 0
  attention?: Point | Actor
  action = ''
  yaw = 0
  lift = 0

  constructor(assets: Assets, name: Character, clothing?: number, role?: string) {
    this.name = name
    this.model = assets.character(name, clothing)
    this.handset = assets.models.handset.scene
    this.expression = new Face(this.model, name, assets.textures.concern, role)
    // Only the named encounter actor speaks, not every pedestrian sharing the rig.
    if (role) this.dialogue = assets.speech
    // Gloved characters have their hands skinned directly to the jacket.
    if (this.model.getObjectByName('LeftHand')!.userData.palm) {
      this.left = new Hand(assets, this.model, 'Left', this.root.matrixWorld, name === 'miles')
      this.right = new Hand(assets, this.model, 'Right', this.root.matrixWorld, name === 'miles')
    }
    this.skull = this.model.getObjectByName('Head')!
    this.neck = this.model.getObjectByName('neck')!
    this.chest = this.model.getObjectByName('Spine02')!
    this.model.rotation.y = Math.PI
    this.root.add(this.model, this.shadow)
    this.strideScale = legLength(this.model) / 0.75
    this.mixer = new T.AnimationMixer(this.model)
    for (const clip of assets.models[name].animations) this.actions.set(clip.name, this.mixer.clipAction(clip))
    this.pose('idle', 0)
    this.mixer.update(0.001)
    this.baseRotation.copy(this.skull.quaternion)
  }

  get position() { return this.root.position }

  // The head scans carry a pupil midpoint and a forward axis in bone space.
  get eyePosition() {
    this.skull.updateWorldMatrix(true, false)
    return this.eyes.fromArray(this.skull.userData.eyes ?? defaultEyes).applyMatrix4(this.skull.matrixWorld)
  }

  detail(range: number) {
    this.left?.detail(range)
    this.right?.detail(range)
  }

  place(city: City, p: Point, yaw: number) {
    this.terrain = city
    this.footing ??= new Footing(this.model)
    this.root.position.set(p.x, city.ground(p), p.z)
    this.yaw = yaw
    this.root.rotation.y = -yaw
  }

  private ownPhone() {
    const phone = this.handset.clone()
    phone.traverse(part => {
      if (!(part instanceof T.Mesh)) return
      const material = part.material = (part.material as T.Material).clone()
      material.onBeforeCompile = shader => fadeNear(shader, this.name === 'miles', this.root.matrixWorld)
      if (part.name === 'screen') this.phoneScreen = material
    })
    return phone
  }

  private holdPhone(texting: boolean) {
    this.phone ??= this.ownPhone()
    const left = texting || this.name === 'miles'
    const hand = this.model.getObjectByName(left ? 'LeftHand' : 'RightHand')!
    const { size, origin } = hand.userData.palm
    hand.add(this.phone)
    this.phone.visible = true
    this.phone.scale.setScalar(size)
    const screen = this.phone.getObjectByName('screen') as T.Mesh
    screen.visible = texting
    screen.material = this.phoneScreen!
    // Hand joints use centimetres with +Y along the fingers. The screen
    // spans the palm while typing, and lies along the fingers during calls.
    if (texting) {
      this.phone.position.set(3.63 * size + origin[0], 8.85 * size, 2.3 * size + origin[2])
      this.phone.quaternion.set(0.5, 0.5, 0.5, 0.5)
      this.type ??= usePhone(this.model, this.phone.position)
    } else {
      this.call ??= liftPhone(this.model, left)
      this.phone.position.set((left ? 2.42 : -2.42) * size + origin[0], 10.4 * size, origin[2])
      this.phone.rotation.set(0, left ? Math.PI / 2 : -Math.PI / 2, 0)
    }
  }

  showPass(material: T.Material) {
    this.pose('text')
    const screen = this.phone!.getObjectByName('screen') as T.Mesh
    screen.material = material
  }

  text(assets: Assets) {
    this.borrow(assets, 'text')
  }

  // Crowd rigs share the player's skeleton, so they can perform his clips.
  borrow(assets: Assets, name: string, fade?: number, rate?: number, start?: number) {
    if (!this.actions.has(name)) {
      const clip = assets.models.miles.animations.find(clip => clip.name === name)!
      this.actions.set(name, this.mixer.clipAction(clip))
    }
    this.pose(name, fade, rate, start)
  }

  phoneAtTable(visible: boolean) {
    if (this.action !== 'table' || !!this.phone?.visible === visible) return
    if (visible) this.holdPhone(true)
    else this.phone!.visible = false
  }

  private get texting() {
    return this.action === 'text' || (this.action === 'table' && !!this.phone?.visible)
  }

  sit(assets: Assets, offset = 0) {
    if (!this.actions.has('table')) this.actions.set('table', this.mixer.clipAction(tablePose(assets)))
    this.pose('table', 0, 1, offset)
  }

  sitAtTable(assets: Assets, offset = 0) {
    this.gesture ??= seatedHands(this.model)
    this.sit(assets, offset)
  }

  pose(name: string, fade = 0.16, rate = 1, start = 0) {
    const action = this.actions.get(name)
    if (!action) return
    if (action !== this.current) {
      const old = this.current
      if (old) {
        if (fade) old.fadeOut(fade)
        else old.stop()
      }
      action.reset()
      action.time = start
      if (old && fade) action.fadeIn(fade)
      action.play()
      this.action = name
      this.current = action
      if (name === 'text' || name === 'phone' || name === 'call') this.holdPhone(name === 'text')
      else if (this.phone) this.phone.visible = false
    }
    action.timeScale = rate
  }

  animate(dt: number, sound?: Pick<Sound, 'line' | 'mouthShape'>, target = this.attention) {
    this.root.rotation.y = -this.yaw
    if (this.glance) {
      this.chest.quaternion.copy(this.chestRotation)
      this.neck.quaternion.copy(this.neckRotation)
    }
    this.footing?.restore()
    this.skull.quaternion.copy(this.baseRotation)
    this.mixer.update(dt)
    this.baseRotation.copy(this.skull.quaternion)
    const height = poseCorrections[this.name]?.[this.action] ?? footOffsets[this.action] ?? 0
    this.poseHeight = damp(this.poseHeight, height, 24, dt)
    this.model.position.y = this.poseHeight
    this.footing?.align(dt, this.terrain, this.shadow, this.action in gaits, this.lift > 0)
    if (this.texting) this.type?.(this.mixer.time)
    this.lookAt(dt, sound, target)
    this.attention = undefined
    this.afterPose?.(dt)
    if (this.action === 'table' && !this.texting) {
      this.gesture?.(dt, this.mixer.time, sound?.line?.speaker.toLowerCase() === this.name)
    }
    if (this.action === 'phone' || this.action === 'call') this.call?.()
    this.leftGrip?.()
    const grip = this.rightGrip?.()
    const phone = this.phone?.visible === true
    const pose = this.texting ? 'text' : this.action
    const left = this.texting || this.name === 'miles'
    this.left?.animate(dt, pose, this.mixer.time, phone && left, this.gripping || !!this.leftGrip)
    this.right?.animate(dt, pose, this.mixer.time, phone && !left, grip || this.gripping || !!this.rightGrip)
    this.shadow.position.y = 0.027 - this.lift
    this.shadow.material.opacity = 0.65 / (1 + 3 * this.lift)
  }

  private lookAt(dt: number, sound?: Pick<Sound, 'line' | 'mouthShape'>, target?: Point | Actor) {
    // The full-body clips turn the head independently of the hips. Aim from
    // the animated head, allowing small gestures to come through the pose.
    let look = 0
    let down = 0
    const screen = this.texting ? this.phone?.getWorldPosition(this.screen) : undefined
    const subject = screen ?? (target instanceof Actor ? target.position : target)
    if (subject && (target === this.attention || distance(this.position, subject) < 8)) {
      const from = this.eyePosition
      const focus = screen ?? (target instanceof Actor ? target.eyePosition : target instanceof T.Vector3 ? target : undefined)
      const to = focus ?? subject
      const yaw = bearing(from, to)
      if (screen || Math.abs(angleDelta(this.yaw, yaw)) < 1.42) {
        const pitch = focus ? Math.atan2(focus.y - from.y, Math.max(0.15, distance(from, focus))) : 0
        const forward = this.direction.fromArray(this.skull.userData.axis ?? defaultAxis).transformDirection(this.skull.matrixWorld)
        look = angleDelta(Math.atan2(forward.x, -forward.z), yaw)
        down = Math.asin(clamp(forward.y, -1, 1)) - pitch
      }
    }
    this.glance = damp(this.glance, clamp(look * 0.87, -1.62, 1.62), 16, dt)
    const headPitch = screen ? down - 0.23 : down * 0.81
    this.nod = damp(this.nod, clamp(headPitch, -0.4, 0.45), 12, dt)
    if (Math.abs(this.glance) < 0.001) this.glance = 0
    if (this.glance) {
      // Keep small glances in the head. Share larger corrections with the
      // shoulders instead of twisting the entire neck at the skull joint.
      this.chestRotation.copy(this.chest.quaternion)
      this.neckRotation.copy(this.neck.quaternion)
      // The hand target is attached to the chest. Keep it still when reading.
      const shoulders = screen ? 0 : 0.46 * (this.glance - clamp(this.glance, -0.42, 0.42))
      if (shoulders) turnJoint(this.chest, shoulders)
      const rest = this.glance - shoulders
      turnJoint(this.neck, rest * 0.37)
      turnJoint(this.skull, rest * 0.63)
    }
    this.skull.rotateX(this.nod)
    this.expression.animate(dt, sound ?? this.dialogue, this.glance - look, down - this.nod)
  }

  // One stride runs from the left strike at 0 through the right at 1.
  protected get stridePhase() {
    const gait = gaits[this.action as keyof typeof gaits]
    if (!gait || !this.current) return
    return (1 + this.current.time / this.current.getClip().duration - gait.contact) * 2 % 2
  }

  locomotion(speed: number) {
    if (speed < 0.21) {
      this.pose('idle')
      return
    }
    const name = speed < 2.38 ? 'walk' : speed < 5.32 || !this.actions.has('run') ? 'jog' : 'run'
    const gait = gaits[name]
    const stride = gait.speed * this.strideScale * this.root.scale.y
    const duration = this.actions.get(name)!.getClip().duration
    const previous = gaits[this.action as keyof typeof gaits]
    let phase = 0
    if (this.current && previous && name !== this.action) {
      phase = (1 + this.current.time / this.current.getClip().duration - previous.contact + gait.contact) % 1
    }
    this.pose(name, gait.blend, speed / stride, phase * duration)
  }
}

const dimensions: Record<Car, [length: number, halfWidth: number]> = {
  car: [4.64, 1.02], sedan: [4.60, .91], van: [5.22, .98], coupe: [4.52, .99],
  wagon: [4.41, .97], hatch: [4.22, .93], pickup: [5.30, 1.02], bus: [9.60, 1.29],
}

export const modelNames: Record<Car, string> = {
  car: 'Robotaxi', sedan: 'Sedan', van: 'Cargo van', coupe: 'Sport coupe',
  wagon: 'Wagon', hatch: 'Hatchback', pickup: 'Pickup', bus: 'Crosstown',
}

const plates: Record<Car, string> = {
  car: 'NO DRVR', sedan: 'DILY SY', van: '8X H100', coupe: 'PRE REV',
  wagon: 'ON CALL', hatch: 'RC 0 1', pickup: 'RUST EV', bus: 'MTG 1 1',
}

const graphite = new T.MeshStandardMaterial({ color: 0x292b2b, roughness: 0.54 })
const lidarCap = new T.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)
lidarCap.scale(1, 0.56, 1)
const lidarLens = new T.BoxGeometry(0.115, 0.035, 0.028)
const lidarGlow = new T.MeshStandardMaterial({ color: 0x83ffe2, emissive: 0x3cd3b8, emissiveIntensity: 1.4 })
const distantFinishes = new WeakMap<T.MeshStandardMaterial, Map<number, T.MeshStandardMaterial>>()

function distantFinish(source: T.MeshStandardMaterial, color: number, tone: T.Color) {
  let palette = distantFinishes.get(source)
  if (!palette) {
    palette = new Map()
    distantFinishes.set(source, palette)
  }
  let material = palette.get(color)
  if (!material) {
    material = source.clone()
    material.color.lerp(tone, 0.22)
    palette.set(color, material)
  }
  return material
}

export class Vehicle implements Obstacle {
  root = new T.Group()
  model: T.Group
  readonly body: T.Object3D
  kind: Car
  readonly height: number
  halfLength: number
  radius: number
  yaw = 0
  speed = 0
  private lights: T.Color
  private finish: T.MeshStandardMaterial
  private suspension: Suspension
  private distant: T.Object3D
  private wheel?: T.Object3D
  private details = new T.Group()
  steering = 0
  private registered = false
  // Traffic can be shoved out of the way. Mission vehicles stay on their marks.
  loose = false
  stunned = 0
  readonly push = { x: 0, z: 0, spin: 0 }
  private rock = { x: 0, z: 0, vx: 0, vz: 0 }
  private lidar?: T.Group
  private stock?: Map<T.Mesh, T.MeshStandardMaterial>

  constructor(assets: Assets, kind: Car, hero = false, color?: number) {
    this.kind = kind
    this.height = { car: 2.2, sedan: 1.56, van: 2.6, coupe: 1.4, wagon: 1.65, hatch: 1.62, pickup: 2, bus: 3.65 }[kind]
    const [len, width] = dimensions[kind]
    this.halfLength = len * 0.5
    this.radius = width
    this.model = assets.models[kind].scene.clone()
    this.distant = this.model.getObjectByName('distant')!
    const axles = this.model.children.filter(node => node.name.startsWith('axle'))
    this.wheel = this.model.getObjectByName('steering')
    this.body = this.model.getObjectByName('body')!
    this.details.add(this.body, ...axles)
    this.suspension = new Suspension(kind, width * 3.45, len * 1.42, axles)
    this.root.add(this.model, this.suspension.shadow)
    this.model.add(this.details)
    this.distant.visible = false
    this.distant.traverse(mesh => { mesh.castShadow = false })
    // Each driver controls the emission of their own tail lamps.
    const shell = this.body.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
    const paint = shell.material
    shell.material = paint.clone()
    shell.material.onBeforeCompile = paint.onBeforeCompile
    // The shader keeps this vector, so later paint changes edit it in place.
    if (hero || color !== undefined) shell.material.userData.paintTone = new T.Vector4()
    this.finish = shell.material
    if (color !== undefined) this.paint(color)
    this.lights = shell.material.emissive
    this.brake(false)
    if (hero) this.personalize()
  }

  get x() { return this.root.position.x }
  get z() { return this.root.position.z }

  paint(color?: number, strength = 0.72) {
    const tone = new T.Color(color)
    this.finish.userData.paintTone.set(tone.r, tone.g, tone.b, color === undefined ? 0 : strength)
    if (!this.stock) {
      const stock = this.stock = new Map<T.Mesh, T.MeshStandardMaterial>()
      this.distant.traverse(node => {
        if (node instanceof T.Mesh && node.material instanceof T.MeshStandardMaterial) stock.set(node, node.material)
      })
    }
    for (const [mesh, original] of this.stock) {
      mesh.material = color === undefined ? original : distantFinish(original, color, tone)
    }
  }

  personalize() {
    if (this.registered) return
    this.registered = true
    this.body.add(...registration(this.kind, plates[this.kind]))
  }

  brake(value: boolean, player = false) {
    this.lights.setRGB(3.8, .037, .006).multiplyScalar(value ? player ? 2.1 : 1 : player ? .085 : .015)
  }

  detail(near: boolean) {
    this.distant.visible = !near
    this.details.visible = near
    this.suspension.shadow.visible = near
  }

  scan(dt: number, yielding: boolean) {
    if (!this.lidar) {
      this.lidar = new T.Group()
      this.lidar.position.set(0, 1.91, 0.175)
      const cap = new T.Mesh(lidarCap, graphite)
      const lens = new T.Mesh(lidarLens, lidarGlow)
      lens.position.set(0, 0.026, -0.15)
      this.lidar.add(cap, lens)
      this.body.add(this.lidar)
    }
    this.lidar.rotation.y += dt * (yielding ? 4 : 7)
  }

  knock(from: Point, heading: number, speed: number) {
    const angle = heading - this.yaw
    const force = Math.min(speed, 24)
    this.rock.vx += Math.cos(angle) * force * .075
    this.rock.vz += Math.sin(angle) * force * .09
    if (!this.loose) return
    this.stunned = 1.7
    this.push.x = Math.sin(heading) * force * .42
    this.push.z = -Math.cos(heading) * force * .42
    // An off-center hit turns the car around its middle.
    const offCenter = (this.x - from.x) * Math.cos(heading) + (this.z - from.z) * Math.sin(heading)
    this.push.spin = clamp(-offCenter * force * .045, -1.3, 1.3)
    this.speed = Math.max(this.speed, Math.cos(angle) * force * .42)
  }

  // Let the body rock on its springs after a hit.
  settle(dt: number) {
    this.stunned = Math.max(0, this.stunned - dt)
    const { rock } = this
    if (!rock.x && !rock.z && !rock.vx && !rock.vz) return
    for (let left = Math.min(dt, .1); left > 0; left -= 1 / 60) {
      const step = Math.min(left, 1 / 60)
      rock.vx += (-190 * rock.x - 7 * rock.vx) * step
      rock.vz += (-150 * rock.z - 6 * rock.vz) * step
      rock.x += rock.vx * step
      rock.z += rock.vz * step
    }
    if (Math.abs(rock.x) + Math.abs(rock.z) + .1 * (Math.abs(rock.vx) + Math.abs(rock.vz)) < .001) {
      rock.x = rock.z = rock.vx = rock.vz = 0
    }
    this.body.rotation.x = rock.x
    this.body.rotation.z = rock.z
  }

  still() {
    this.stunned = 0
    Object.assign(this.push, { x: 0, z: 0, spin: 0 })
    Object.assign(this.rock, { x: 0, z: 0, vx: 0, vz: 0 })
    this.body.rotation.set(0, 0, 0)
  }

  roll(travel: number, steering = 0) {
    this.steering = steering
    if (!this.details.visible) return
    if (this.wheel) this.wheel.rotation.z = -steering * 1.1
    this.suspension.roll(travel, steering)
  }

  place(city: City, p: Point, yaw: number) {
    this.yaw = yaw
    const ahead = city.ground(offset(p, yaw, 1.5))
    const back = city.ground(offset(p, yaw, -1.5))
    const left = city.ground(offset(p, yaw, 0, -0.84))
    const right = city.ground(offset(p, yaw, 0, 0.84))
    const y = Math.max((ahead + back) * 0.5, city.ground(p) - 0.05)
    this.root.position.set(p.x, y, p.z)
    this.root.rotation.set(Math.atan2(ahead - back, 3), -yaw, Math.atan2(right - left, 1.68), 'YXZ')
    if (this.details.visible) {
      this.suspension.shadow.visible = true
      this.suspension.align(city, this.root)
    }
  }

  airborne(y: number, pitch: number) {
    this.root.position.y = y
    this.root.rotation.x = pitch
    this.root.rotation.z = 0
    this.suspension.shadow.visible = false
  }
}

export function laptop(tag = 'PROD', color = '#e85625') {
  const root = new T.Group()
  const aluminum = new T.MeshStandardMaterial({ color: 0xb8bfc2, metalness: 0.68, roughness: 0.32 })
  const base = new T.Mesh(new RoundedBoxGeometry(0.365, 0.014, 0.254, 3, 0.006), aluminum)
  const lid = new T.Mesh(new RoundedBoxGeometry(0.365, 0.006, 0.254, 3, 0.003), aluminum)
  base.position.y = -0.004
  lid.position.y = 0.008
  base.castShadow = lid.receiveShadow = lid.castShadow = true
  const seam = new T.Mesh(new RoundedBoxGeometry(0.36, 0.002, 0.248, 1, 0.001), graphite)
  seam.position.y = 0.004
  const sticker = label(0.125, 0.046, 448, (ctx, w, h) => {
    ctx.fillStyle = '#f4f3ef'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = color
    ctx.fillRect(6, 6, w - 12, h - 12)
    ctx.font = '800 106px Inter'
    ctx.textAlign = 'center'
    ctx.fillStyle = 'white'
    ctx.fillText(tag, w / 2, h * 0.72, w - 30)
  })
  sticker.position.set(-0.092, 0.0113, 0.066)
  sticker.rotation.set(-Math.PI / 2, 0, 0.093)
  root.add(base, seam, lid, sticker)
  return root
}
