import * as T from 'three'
import { clamp, damp } from './math'

// The bend vector picks an elbow or knee on the circle of solutions for a
// given world-space target. Keep the original bone lengths, even at full reach.
export function twoBone(upperBone: T.Object3D, lowerBone: T.Object3D, tip: T.Object3D) {
  const origin = new T.Vector3()
  const joint = new T.Vector3()
  const end = new T.Vector3()
  const bend = new T.Vector3()
  const rotation = new T.Quaternion()
  const parent = new T.Quaternion()
  const from = new T.Vector3(), to = new T.Vector3()
  function aim(bone: T.Object3D, start: T.Vector3, end: T.Vector3, target: T.Vector3) {
    bone.parent!.getWorldQuaternion(parent)
    rotation.setFromUnitVectors(from.subVectors(end, start).normalize(), to.subVectors(target, start).normalize())
    rotation.multiply(parent).premultiply(parent.invert())
    bone.quaternion.premultiply(rotation)
  }
  return (reach: T.Vector3, preferredBend: T.Vector3) => {
    upperBone.getWorldPosition(origin)
    lowerBone.getWorldPosition(joint)
    tip.getWorldPosition(end)
    const upper = origin.distanceTo(joint)
    const lower = joint.distanceTo(end)
    const direction = to.subVectors(reach, origin)
    const length = clamp(direction.length(), 0.06, upper + lower - 0.001)
    direction.normalize()
    const along = (upper ** 2 - lower ** 2 + length ** 2) / (2 * length)
    bend.copy(preferredBend)
    bend.addScaledVector(direction, -direction.dot(bend)).setLength(Math.sqrt(Math.max(0, upper ** 2 - along ** 2)))
    bend.add(origin).addScaledVector(direction, along)
    aim(upperBone, origin, joint, bend)
    aim(lowerBone, lowerBone.getWorldPosition(joint), tip.getWorldPosition(end), reach)
  }
}

export function reachArm(model: T.Object3D, side: 'Left' | 'Right') {
  const shoulder = model.getObjectByName(side + 'Arm')!
  const elbow = model.getObjectByName(side + 'ForeArm')!
  const hand = model.getObjectByName(side + 'Hand')!
  const solve = twoBone(shoulder, elbow, hand)
  const axis = hand.position.clone().normalize()
  const rotation = new T.Quaternion()
  const parent = new T.Quaternion()
  return (reach: T.Vector3, preferredBend: T.Vector3, orientation?: T.Quaternion) => {
    solve(reach, preferredBend)
    if (orientation) {
      // Roll the forearm with the hand. Twisting at the wrist alone collapses
      // the skinned sleeve, especially when gripping a bar palm down.
      hand.quaternion.copy(elbow.getWorldQuaternion(parent)).invert().multiply(orientation)
      const { x, y, z, w } = hand.quaternion
      const twist = x * axis.x + y * axis.y + z * axis.z
      const angle = 2 * Math.atan2(w < 0 ? -twist : twist, Math.abs(w))
      rotation.setFromAxisAngle(axis, clamp(angle * 0.78, -1.69, 1.69))
      elbow.quaternion.multiply(rotation)
      hand.quaternion.premultiply(rotation.invert())
    }
  }
}

// Centre the cylinder in the curled fingers. The palm mesh is mirrored about X
// for right hands, so the same grip fits both rails and horizontal handles.
export function gripBar(model: T.Object3D, side: 'Left' | 'Right', center: T.Vector3, vertical = false) {
  const sign = side === 'Left' ? -1 : 1
  const fingers = vertical ? new T.Vector3(-0.94, 0, -0.34 * sign).normalize() : new T.Vector3(0, 0, -1)
  const thumb = vertical ? new T.Vector3(0, 1, 0) : new T.Vector3(-sign, 0, 0)
  const palm = new T.Vector3(-sign * 3.1, 8.37, 0)
  const elbow = vertical ? new T.Vector3(1, -0.67, -sign * 0.23) : new T.Vector3(sign * 0.56, -1, 0)
  return gripObject(model, side, center, palm, fingers, thumb, elbow)
}

export function gripWheel(model: T.Object3D, side: 'Left' | 'Right') {
  const sign = side === 'Left' ? -1 : 1
  return gripObject(model, side, new T.Vector3(sign * .164, 0, 0),
    new T.Vector3(-sign * 3.1, 8.37, 0), new T.Vector3(0, 0, -1),
    new T.Vector3(0, 1, 0), new T.Vector3(sign * .63, -1, .13), model.parent!)
}

// Oppose the right thumb across the lid, with the four fingers flat under
// the base. The pinch point is measured in the support morph's centimetres.
export function supportLaptop(model: T.Object3D) {
  const edge = new T.Vector3(0.056, 0, 0.127)
  const palm = new T.Vector3(-2.56, 7.91, 0)
  // Keep the elbow beside the ribs when turning the laptop on its side.
  const hold = gripObject(model, 'Right', edge, palm, new T.Vector3(0, 0, -1),
    new T.Vector3(1, 0, 0), new T.Vector3(-0.23, -1, -0.56), model)
  const approach = new T.Vector3()
  return (device: T.Object3D, weight = 1) => {
    // Raise the palm before sliding the fingertips under the trailing edge.
    const reach = 1 - weight
    hold(device, weight, approach.set(0, reach * .32, reach * .49))
    return 'support' as const
  }
}

function gripObject(model: T.Object3D, side: 'Left' | 'Right', center: T.Vector3,
  palm: T.Vector3, fingers: T.Vector3, thumb: T.Vector3, elbow: T.Vector3, elbowSpace?: T.Object3D) {
  const move = reachArm(model, side)
  const { size, origin } = model.getObjectByName(side + 'Hand')!.userData.palm
  const axis = new T.Vector3().crossVectors(fingers, thumb)
  const grip = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(axis, fingers, thumb))
  const local = palm.multiplyScalar(size)
    .add(new T.Vector3().fromArray(origin)).multiplyScalar(-0.01).applyQuaternion(grip).add(center)
  const wrist = new T.Vector3(), bend = new T.Vector3(), orientation = new T.Quaternion()
  const joints = ['Arm', 'ForeArm', 'Hand'].map(name => ({
    bone: model.getObjectByName(side + name)!, pose: new T.Quaternion(),
  }))
  return (object: T.Object3D, weight = 1, approach?: T.Vector3) => {
    if (weight < 1) for (const { pose, bone } of joints) pose.copy(bone.quaternion)
    object.getWorldQuaternion(orientation).multiply(grip)
    wrist.copy(local)
    if (approach) wrist.add(approach)
    wrist.applyMatrix4(object.matrixWorld)
    bend.copy(elbow).transformDirection((elbowSpace ?? object).matrixWorld)
    move(wrist, bend, orientation)
    if (weight < 1) for (const { pose, bone } of joints) bone.quaternion.slerp(pose, 1 - weight)
  }
}

// Rest the wrists above the knees. Allow small, open-palmed beats when speaking,
// keeping the hands short of the desk and clear of the microphone.
export function seatedHands(model: T.Object3D) {
  const position = new T.Vector3(), bend = new T.Vector3()
  const turn = new T.Quaternion(), palm = new T.Quaternion(), roll = new T.Quaternion()
  const alongFingers = new T.Vector3(0, 1, 0)
  const rotation = new T.Euler(0, 0, 0, 'YXZ')
  const hands = (['Left', 'Right'] as const).map((side, i) => {
    const reach = reachArm(model, side)
    const sign = i ? 1 : -1
    let raised = 0
    return (dt: number, time: number, speaking: boolean) => {
      const beat = Math.sin(time * 2.9 + i * 2.6) + 0.44 * Math.sin(time * 5.3)
      raised = damp(raised, speaking ? clamp(beat, 0, 1) : 0, 7, dt)
      position.set(sign * (0.168 + raised * 0.057), 0.661 + raised * 0.237, -0.274 - raised * 0.062)
      position.applyMatrix4(model.parent!.matrixWorld)
      bend.set(sign * 0.46, -1, 0.12).applyQuaternion(turn)
      palm.setFromEuler(rotation.set(-1.86 + raised * 0.81, sign * (0.138 + raised * 0.26), 0))
      palm.multiply(roll.setFromAxisAngle(alongFingers, -sign * (1.36 - 1.91 * raised)))
      reach(position, bend, palm.premultiply(turn))
    }
  })
  return (dt: number, time: number, speaking: boolean) => {
    model.parent!.getWorldQuaternion(turn)
    for (const pose of hands) pose(dt, time, speaking)
  }
}

export function liftPhone(model: T.Object3D, left: boolean) {
  const head = model.getObjectByName('Head')!
  const move = reachArm(model, left ? 'Left' : 'Right')
  const wrist = new T.Vector3()
  const outward = new T.Vector3()
  const orientation = new T.Quaternion()
  const palm = new T.Quaternion().setFromEuler(new T.Euler(0.755, Math.PI, 0, 'YXZ'))
  const sign = left ? 1 : -1
  const tilt = new T.Quaternion().setFromEuler(new T.Euler(0.33, -0.14 * sign, -0.13 * sign, 'YXZ'))
  const parent = new T.Quaternion()
  return () => {
    // Lean toward the receiver. The imported calls include large head turns
    // which otherwise pull the wrist backwards past the shoulder.
    head.parent!.getWorldQuaternion(parent).invert()
    model.getWorldQuaternion(orientation).multiply(tilt).premultiply(parent)
    head.quaternion.slerp(orientation, 0.82)
    head.updateWorldMatrix(true, false)
    wrist.set(sign * 12.85, -2.5, 12.84).applyMatrix4(head.matrixWorld)
    outward.set(0.28 * sign, -1, 0.83).transformDirection(model.matrixWorld)
    head.getWorldQuaternion(orientation).multiply(palm)
    move(wrist, outward, orientation)
  }
}

// The clip provides shoulders and breathing. Solve both arms against the same
// handset, keeping the right index finger just above the glass between taps.
export function usePhone(model: T.Object3D, phonePosition: T.Vector3) {
  const left = reachArm(model, 'Left')
  const right = reachArm(model, 'Right')
  const shoulder = model.getObjectByName('LeftArm')!
  const other = model.getObjectByName('RightArm')!
  const pointer = model.getObjectByName('RightHand')!.userData.palm
  const normal = new T.Vector3(0, 0.48, -0.88).normalize()
  const across = new T.Vector3(-1, 0, 0)
  const up = new T.Vector3().crossVectors(normal, across)
  normal.applyAxisAngle(up, 0.41)
  across.applyAxisAngle(up, 0.41)
  const hold = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(normal, across, up))
  const index = new T.Vector3(0.77, 0.32, 0.51).normalize()
  const knuckles = new T.Vector3().crossVectors(index, up).normalize()
  const thumb = new T.Vector3().crossVectors(knuckles, index)
  const tap = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(knuckles, index, thumb))
  const gripOffset = phonePosition.clone().multiplyScalar(0.01).applyQuaternion(hold)
  const tipOffset = new T.Vector3(-0.14, 16.78, 2.53).multiplyScalar(pointer.size)
    .add(new T.Vector3().fromArray(pointer.origin)).multiplyScalar(0.01).applyQuaternion(tap)
  const center = new T.Vector3(), bend = new T.Vector3(), wrist = new T.Vector3()
  const orientation = new T.Quaternion(), facing = new T.Quaternion()
  return (time: number) => {
    model.getWorldQuaternion(facing)
    shoulder.getWorldPosition(center).lerp(other.getWorldPosition(wrist), 0.5)
    center.add(wrist.set(0.026, -0.018 + 0.006 * Math.sin(time * 2.2), 0.378).applyQuaternion(facing))
    wrist.copy(gripOffset).negate().applyQuaternion(facing).add(center)
    bend.set(0.92, -1, -0.06).applyQuaternion(facing)
    left(wrist, bend, orientation.copy(facing).multiply(hold))
    const press = 0.009 + 0.021 * (0.5 + 0.5 * Math.cos(12.7 * time))
    wrist.copy(tipOffset).negate().addScaledVector(normal, press)
      .addScaledVector(across, 0.017 + Math.cos(time * 4.7) * 0.011)
      .addScaledVector(up, -0.036 + Math.sin(time * 3.4) * 0.012)
      .applyQuaternion(facing).add(center)
    bend.set(-0.64, -1, 0).applyQuaternion(facing)
    right(wrist, bend, orientation.copy(facing).multiply(tap))
  }
}
