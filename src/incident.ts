import * as T from 'three'
import { Assignment, frameShot, stageClock } from './assignment'
import type { Crew, Objective } from './assignment'
import type { Actor } from './actors'
import type { Assets } from './assets'
import { thermal } from './dialogue'
import { FogRun, fogSeconds } from './fog-run'
import { bearing, distance, mix, offset, smoothstep, turn } from './math'
import type { Point } from './math'
import { gripBar } from './reach'
import { label, Scenery } from './scenery'
import type { XYZ } from './scenery'
import { Vent } from './vent'

const field = { x: -1336, z: -4960, yaw: -1.04 }
const name = 'Cold Start'
const deadline = 38
const rackSeconds = 6
const retrySeconds = 32
const pullTime = 1.16
const leverLength = 0.238

function coolingTent() {
  const frame = new Scenery()
  const trim = '#ced3d7'
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const corner: XYZ = [3 * side, 2.94, 2.31 * end]
      frame.cylinder([corner[0], 1.45, corner[2]], 0.041, 2.9, trim)
      frame.cylinder([corner[0], 0.11, corner[2]], 0.17, 0.22, '#484c4d')
      frame.tube(corner, [0, 3.9, 0], 0.031, trim)
      frame.tube(corner, [0, 2.75, corner[2]], 0.025, trim)
    }
  }
  frame.box([0, 2.95, 0], [6.3, 0.28, 4.9], '#17273a')
  for (const side of [-1, 1]) {
    frame.box([0, 3.42, 1.225 * side], [6.3, 0.08, 2.61], '#28518a', 0, side * 0.33)
  }
  const tent = frame.build()
  const banner = label(5.96, 0.25, 1024, (c, w, h) => {
    c.fillStyle = '#17273a'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ebf5fa'
    c.font = '700 31px "IBM Plex Mono"'
    c.textAlign = 'center'
    c.fillText('F O G   C O M P U T E     /     US–WEST–1', w / 2, 32)
  })
  banner.position.set(0, 2.96, 2.46)
  tent.add(banner)
  return tent
}

function disconnect() {
  const panel = new Scenery()
  panel.box([0, 1.4, 0.7], [0.57, 0.62, 0.157], '#514c44')
  panel.box([0, 1.4, 0.782], [0.58, 0.622, 0.019], '#191a1c')
  panel.box([0, 1.4, 0.798], [0.58, 0.622, 0.023], '#dd9423')
  panel.box([0, 1.4, 0.811], [0.245, 0.436, 0.039], '#3b3934')
  panel.box([0, 1.4, 0.832], [0.07, 0.376, 0.013], '#131417')
  for (const side of [-1, 1]) {
    const x = 0.26 * side
    for (const y of [1.12, 1.68]) {
      panel.tube([x, y, 0.803], [x, y, 0.817], 0.009, '#a49c8e')
      panel.box([x, y, 0.818], [0.012, 0.002, 0.002], '#484339', 0, 0, side * 0.74)
    }
    panel.box([0.094 * side, 1.4, 0.835], [0.012, 0.394, 0.012], '#5f5d56')
    panel.tube([side * 0.029, 1.4, 0.856], [side * 0.068, 1.4, 0.856], 0.046, '#89867d')
    panel.tube([side * 0.068, 1.4, 0.856], [side * 0.073, 1.4, 0.856], 0.022, '#25282c')
    panel.tube([-0.288, 1.4 + side * 0.154, 0.786], [-0.288, 1.4 + side * 0.23, 0.786], 0.013, '#786e5f')
  }
  const box = panel.build()
  const face = label(0.565, 0.61, 512, (c, w, h) => {
    c.textAlign = 'center'
    c.fillStyle = '#292824'
    c.font = '700 24px "IBM Plex Mono"'
    c.fillText('ON', w / 2, 42)
    c.fillText('OFF', w / 2, h - 27)
    c.fillRect(21, 157, 101, 89)
    c.fillStyle = '#f3eada'
    c.font = '700 16px "IBM Plex Mono"'
    c.fillText('AC INPUT', 72, 183)
    c.font = '700 36px "Barlow Condensed"'
    c.fillText('480 V', 72, 226)
    c.fillStyle = '#f4efdc'
    c.fillRect(391, 352, 98, 101)
    c.fillStyle = '#b92315'
    c.fillRect(391, 352, 98, 26)
    c.font = '700 20px "IBM Plex Mono"'
    c.fillStyle = '#f4efdc'
    c.fillText('DANGER', 440, 373)
    c.fillStyle = '#151412'
    c.font = '700 16px "IBM Plex Mono"'
    c.fillText('ARC', 440, 401)
    c.fillText('FLASH', 440, 421)
    c.fillText('HAZARD', 440, 441)
  })
  face.position.set(0, 1.4, 0.81)
  box.add(face)
  return box
}

function breaker(assets: Assets, i: number) {
  const base = new Scenery()
  base.box([0, 0.066, 0], [1.42, 0.132, 1.38], '#635c52')
  base.box([0, 2.13, 0], [1.07, 0.31, 0.92], '#172331')
  base.cylinder([0.39, 2.31, 0], 0.092, 0.08, '#393e41')
  const rack = base.build()
  const lamp = new T.Mesh(new T.CylinderGeometry(0.083, 0.087, 0.15, 12), new T.MeshBasicMaterial())
  lamp.position.set(0.39, 2.42, 0)
  const hardware = assets.object('gpu', 1.91, true)
  hardware.position.y = 0.14
  hardware.rotation.y = -Math.PI / 2
  const sign = label(1.05, 0.3, 512, (c, w, h) => {
    c.fillStyle = '#172331'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#a2e3e7'
    c.font = '700 31px "IBM Plex Mono"'
    c.fillText('US–WEST–FOG–' + String.fromCharCode(65 + i), 21, 40)
    c.font = '700 74px "Barlow Condensed"'
    c.fillStyle = '#f1f5fa'
    c.fillText(['INFERENCE', 'TRAINING', 'THE DEMO'][i], 16, 122)
    c.fillStyle = '#ffac4a'
    c.fillText('0' + (i + 1), 416, 122)
  })
  sign.position.set(0, 2.13, 0.462)
  const bar = new Scenery()
  bar.cylinder([0, leverLength / 2, 0], 0.021, leverLength, '#969594')
  bar.cylinder([0, leverLength - 0.026, 0], 0.026, 0.043, '#424242')
  const grip = new Scenery()
  grip.tube([-0.165, 0, 0], [0.165, 0, 0], 0.021, '#cd2215')
  for (const side of [-1, 1]) {
    grip.tube([0.154 * side, 0, 0], [0.164 * side, 0, 0], 0.026, '#851711')
    for (let k = 0.035; k < 0.15; k += 0.012) {
      grip.tube([k * side, 0, 0], [(k + 0.004) * side, 0, 0], 0.022, '#a91f12')
    }
  }
  const handle = grip.build()
  const switchArm = bar.build()
  switchArm.position.set(0, 1.4, 0.856)
  const smoke = new Vent()
  rack.add(hardware, disconnect(), lamp, sign, switchArm, handle, smoke.root)
  return { rack, lamp, switchArm, handle, smoke }
}

export class Incident extends Assignment {
  private stations: ReturnType<typeof breaker>[] = []
  private index = 0
  private hold = 0
  private left = deadline
  private cooldown = 0
  private local = new T.Vector3()
  private focus = new T.Vector3()
  private grab: ReturnType<typeof gripBar>
  private phase: 'call' | 'run' | 'answer' = 'call'
  private course: FogRun
  private engineers: { person: Actor, spot: Point }[] = []
  private notice = ''
  private noticeTime = 0

  constructor(crew: Crew) {
    super(crew, {
      id: 'thermal', name, type: 'story', area: 'Crissy Field', ...field,
      payout: 4800, promotion: 'Senior software engineer', result: 'Incident resolved',
      brief: 'Respond to a SEV-1 in the Presidio. Bring an extension cord.',
    }, 'dev', thermal, 'incident', ['fans', 'hiss', 'breaker', 'click', 'whoosh', 'applause'])
    this.grab = gripBar(crew.runner.model, 'Right', new T.Vector3(0.082, 0, 0))
    for (const [i, side] of [-5.6, 7, -5.4].entries()) {
      const p = offset(field, field.yaw, 21 + i * 25, side)
      const station = breaker(crew.assets, i)
      station.rack.position.set(p.x, crew.city.ground(p), p.z)
      station.rack.rotation.y = -field.yaw
      this.set.add(station.rack)
      this.stations.push(station)
    }
    this.course = new FogRun(crew.city, crew.assets, field, this.stations.map(({ rack }) => rack.position))
    for (const [i, name] of (['kyle', 'mei', 'toni'] as const).entries()) {
      const person = this.character(name)
      const spot = offset(this.stations[i].rack.position, field.yaw, i === 2 ? -2.6 : 0.2, i === 1 ? 2.7 : -2.7)
      this.engineers.push({ person, spot })
      this.set.add(person.root)
    }
    const tent = coolingTent()
    tent.position.copy(this.stations[2].rack.position)
    tent.rotation.y = -field.yaw
    for (const side of [-1, 1]) {
      const spare = crew.assets.object('gpu', 1.91, true)
      spare.position.set(1.22 * side, 0, -0.78)
      tent.add(spare)
    }
    this.set.add(this.course.root, tent)
  }

  protected begin() {
    this.index = this.hold = this.cooldown = 0
    this.phase = 'call'
    this.left = deadline
    this.noticeTime = 0
    this.course.reset()
    const { runner, sound, city } = this.crew
    sound.play('pager', 0.57)
    this.say(1, 4)
    runner.pose('phone')
    for (const { rack, smoke } of this.stations) {
      smoke.reset()
      this.block(rack.position, 0.65, 0.75, field.yaw).height = 2.5
    }
    for (const { point, radius } of this.course.bodies) this.block(point, radius)
    for (const [i, { person, spot }] of this.engineers.entries()) {
      person.place(city, spot, bearing(spot, this.stations[i].rack.position))
      person.borrow(this.crew.assets, 'scratch', 0, 1, i * 0.7)
      this.block(spot, 0.3)
    }
    const center = this.stations[2].rack.position
    for (const side of [-1, 1]) {
      this.block(offset(center, field.yaw, 0.78, 1.22 * side), 0.55).height = 1.91
      for (const end of [-1, 1]) this.block(offset(center, field.yaw, end * 2.31, side * 3), 0.16)
    }
  }

  private get target() { return this.stations[this.index].rack.position }

  private get cable() {
    // The last rack is reached between the tent's front poles.
    if (this.index === 2) return offset(this.target, field.yaw, -1.4, 0.5)
    // Approach from the side with a clear run to the next breaker.
    return offset(this.target, field.yaw, 0, this.index === 1 ? -1.9 : 1.9)
  }

  private get close() {
    const { runner } = this.crew
    return !runner.lift && distance(runner.position, this.target) < 2.95
  }

  // Walk around the cabinet, then line the right shoulder up with the red
  // handle. The third cabinet has a spare rack on either side at the back.
  private approach(dt: number) {
    const { runner, collision, city } = this.crew
    const { rack } = this.stations[this.index]
    const p = rack.worldToLocal(this.local.copy(runner.position))
    const side = p.x < 0 ? -1 : 1
    const clearance = this.index === 2 ? 2.21 : 1.18
    let goal = offset(this.target, field.yaw, -1.497, -0.103)
    if (p.z < -0.5 && Math.abs(p.x) < clearance - 0.1) {
      goal = offset(this.target, field.yaw, this.index === 2 ? 1.83 : 1.2, side * clearance)
    } else if (p.z < 1.14) {
      goal = offset(this.target, field.yaw, -1.3, side * clearance)
    }
    const remaining = distance(runner.position, goal)
    if (remaining < 0.012) return true
    const speed = Math.min(4.1, remaining * 10 + 0.59, remaining / dt)
    const heading = bearing(runner.position, goal)
    const step = collision.move(runner.position, Math.sin(heading) * speed * dt, -Math.cos(heading) * speed * dt, false)
    runner.freeze(remaining < 0.34 ? field.yaw : heading, dt)
    runner.position.set(step.x, city.ground(step), step.z)
    runner.speed = speed
    runner.locomotion(speed)
    return false
  }

  private get exit() {
    return offset(this.stations[this.index - 1].rack.position, field.yaw, -1.3, this.index === 1 ? 1.8 : -1.8)
  }

  // Step out from behind the breaker with a clear, visible run at the next cable.
  private clear(dt: number) {
    const { runner, collision, city } = this.crew
    const exit = this.exit
    const heading = bearing(runner.position, exit)
    const speed = Math.min(4.1, distance(runner.position, exit) / dt)
    const step = collision.move(runner.position, Math.sin(heading) * speed * dt, -Math.cos(heading) * speed * dt, false)
    const ahead = bearing(exit, this.cable)
    runner.freeze(distance(runner.position, exit) < 0.3 ? ahead : heading, dt)
    runner.position.set(step.x, city.ground(step), step.z)
    runner.speed = speed
    runner.locomotion(speed)
    runner.yawView = turn(runner.yawView, ahead, 9, dt)
  }

  protected override get interactive() {
    return this.phase === 'run' && this.cooldown <= 0
  }

  protected get task(): Objective {
    if (this.phase === 'call') return { title: name, goal: 'Take the incident call.', prompt: this.introPrompt }
    if (this.phase === 'answer') return { title: name, goal: 'Check in with the team.', detail: this.tally }
    return {
      title: name, goal: 'Cool the GPU racks   ·   ' + this.index + ' / 3',
      detail: this.noticeTime > 0 ? this.notice : this.tally + '   ·   +' + fogSeconds + ' s each',
      progress: (this.index + this.hold / pullTime) / 3, seconds: this.left,
      destination: this.target, lift: 2.88, direct: true,
      prompt: this.close ? 'Hold to throw breaker' : undefined,
      cue: this.jumpCue,
    }
  }

  private get jumpCue() {
    const { controls, runner } = this.crew
    if (this.close || !this.course.steamAhead(this.index, runner.position)) return
    const button = controls.label('Space')
    return { text: controls.touch ? 'Tap ' + button + ' to clear the steam' : button + ' · Jump the steam' }
  }

  private get tally() { return 'Fog caught ' + this.course.caught + ' / ' + this.course.total }

  private startRack() {
    const { runner } = this.crew
    const { index } = this
    const from = index ? this.exit : { x: runner.position.x, z: runner.position.z }
    const left = stageClock(this.left, index ? retrySeconds : deadline, 1)
    this.saveStage('Retry rack ' + (index + 1), () => {
      this.left = left
      this.hold = this.cooldown = this.noticeTime = 0
      this.course.reset(index)
      runner.rightGrip = undefined
      runner.travel(from, bearing(from, this.cable))
      runner.lastLook = 2
      if (index) this.say(4 + index)
    })
  }

  private flash(text: string) {
    this.notice = text
    this.noticeTime = 1.6
  }

  private dash(dt: number) {
    const { controls, runner, sound } = this.crew
    const event = this.course.step(dt, this.index, runner.position, runner.lift)
    if (event === 'fog') {
      this.left += fogSeconds
      this.flash('Fog bank   ·   +' + fogSeconds + ' s   ·   Speed boost!')
      sound.play('whoosh', 0.6)
    } else if (event === 'steam') {
      this.flash('Steam burst   ·   Jump it or go around')
      sound.play('hiss', 0.8, 1.3)
    }
    runner.look(dt, controls)
    runner.move(dt, controls, this.cable, 1, this.course.pace(controls.sprint))
  }

  private vent(dt: number) {
    const { controls, runner, sound } = this.crew
    runner.rightGrip = undefined
    this.noticeTime -= dt
    if (this.cooldown > 0) {
      this.cooldown -= dt
      return this.clear(dt)
    }
    this.left = Math.max(0, this.left - dt)
    if (this.left <= 0) {
      sound.loop('fans', 0)
      return this.fail('The GPUs overheated. Pull each breaker before time runs out.', 10)
    }
    if (!this.close || !controls.down('KeyE', 'Enter')) {
      this.dash(dt)
      this.hold = Math.max(0, this.hold - dt * 2)
      return
    }
    if (!this.approach(dt)) {
      this.hold = 0
      return
    }
    if (!this.hold) sound.play('click')
    this.hold += dt
    const { handle } = this.stations[this.index]
    runner.freeze(field.yaw, dt)
    runner.pose('idle', 0.16)
    runner.attention = handle.getWorldPosition(this.focus)
    if (this.hold < pullTime) {
      const weight = smoothstep(0.02, 0.38, this.hold) * (1 - smoothstep(0.93, pullTime, this.hold))
      runner.rightGrip = () => this.grab(handle, weight)
      return
    }
    sound.play('breaker', 0.89)
    sound.play('hiss', 0.67)
    this.index++
    this.hold = 0
    this.cooldown = 0.6
    sound.play('applause', 0.35)
    if (this.index < 3) {
      this.say(4 + this.index)
      this.left += rackSeconds
      this.flash('Rack cooled   ·   +' + rackSeconds + ' s')
      this.startRack()
      runner.lastLook = 2
    } else {
      this.phase = 'answer'
      this.clock = 0
      this.say(7, 9)
    }
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    let noise = 0
    for (const [i, { rack, smoke, lamp, switchArm, handle }] of this.stations.entries()) {
      const current = i === this.index
      const cold = i < this.index
      const t = this.elapsed + i * 0.75
      smoke.update(t, dt, cold)
      lamp.material.color.set(cold ? '#1fffa1' : Math.sin(t * 10) > 0 ? '#ff3000' : '#701421')
      const pull = cold ? 1 : current ? smoothstep(0.38, 0.91, this.hold) : 0
      switchArm.rotation.x = mix(0.46, Math.PI - 0.46, pull)
      handle.position.set(0, leverLength, 0).applyQuaternion(switchArm.quaternion).add(switchArm.position)
      handle.rotation.x = mix(0.72, -0.25, pull)
      if (!cold) noise = Math.max(noise, 1 / (1 + 0.18 * distance(rack.position, runner.position)))
    }
    this.course.animate(this.elapsed, dt, this.index, offset(runner.position, runner.yawView, -4.5))
    for (const [i, { person }] of this.engineers.entries()) {
      person.borrow(this.crew.assets, i < this.index ? 'cheer' : 'scratch')
      person.animate(dt, undefined, runner)
    }
    sound.loop('fans', 0.44 * noise, 1.16)
    if (this.phase === 'run') return this.vent(dt)
    if (this.phase === 'call') {
      this.face(dt, this.job, 'phone')
      if (this.skipIntro() || this.clock > 7.7) {
        this.phase = 'run'
        this.startRack()
        runner.yawView = bearing(runner.position, this.cable)
      }
    } else {
      // Turn out from under the switch before gesturing during the call.
      runner.freeze(field.yaw - 0.99, dt)
      runner.pose('phone')
      if (!sound.speaking) this.finish()
    }
  }

  override leave() {
    this.crew.runner.rightGrip = undefined
    super.leave()
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running') return false
    const { runner } = this.crew
    if (this.phase === 'run' && runner.rightGrip) {
      const eye = offset(this.target, field.yaw, -1.94, 1.48 - 0.19 * this.hold)
      const focus = offset(this.target, field.yaw, -1.13, -0.045)
      return frameShot(cam, eye, this.target.y + 1.68, focus, this.target.y + 1.49, cam.aspect < 1 ? 61 : 42)
    }
    if (this.phase === 'call') {
      const pan = smoothstep(0, 7.7, this.clock)
      const eye = offset(field, field.yaw, -9.1 + 4.1 * pan, 6.4 - 4.5 * pan)
      const focus = offset(field, field.yaw, 2.55 - 3.1 * pan, 0.07)
      return frameShot(cam, eye, runner.position.y + 2.9 - 1.24 * pan, focus, runner.position.y + 1.33, 53)
    }
    if (this.phase === 'answer') {
      const eye = offset(runner.position, field.yaw, -0.07, -1.68 + 0.43 * smoothstep(0, 6, this.clock))
      return frameShot(cam, eye, runner.position.y + 1.59, runner.position, runner.position.y + 1.51, 36)
    }
    return false
  }
}
