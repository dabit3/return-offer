import * as T from 'three'
import { contact } from './actors'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import type { Street } from './city'
import { invert } from './dialogue'
import { bearing, clamp, distance, mix, offset, smoothstep, turn } from './math'
import { label, Scenery } from './scenery'
import { roadPose } from './streets'

function diagram(mirrored: boolean) {
  const face = label(1.83, 1.04, 1280, (c, w, h) => {
    const marker = '#143855'
    c.fillStyle = '#fafcf8'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#e3eae7'
    for (let y = 16; y < h; y += 32) {
      for (let x = 16; x < w; x += 32) c.fillRect(x, y, 2, 2)
    }
    c.lineCap = 'round'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = marker
    c.font = 'italic 800 76px "Barlow Condensed"'
    c.fillText(mirrored ? 'BINARY TREE INVERTED' : 'INVERT THIS BINARY TREE', w / 2, 82)
    const nodes = [[640, 212], [378, 365], [902, 365], [221, 543], [510, 539], [765, 551], [1059, 541]]
    const values = mirrored ? [4, 7, 2, 9, 6, 3, 1] : [4, 2, 7, 1, 3, 6, 9]
    for (let i = 1; i < nodes.length; i++) {
      const [x, y] = nodes[i]
      const [a, b] = nodes[Math.floor((i - 1) / 2)]
      c.beginPath()
      c.moveTo(a, b)
      c.quadraticCurveTo((a + x) / 2 - 16, (b + y) / 2 + 8, x, y)
      c.lineWidth = 7
      c.strokeStyle = marker
      c.stroke()
    }
    for (const [i, [x, y]] of nodes.entries()) {
      c.beginPath()
      c.ellipse(x, y, 65, 58, 0.28 * Math.sin(i * 5), 0, Math.PI * 2)
      c.strokeStyle = mirrored ? '#09795e' : '#245ab1'
      c.fillStyle = '#fafcf8'
      c.fill()
      c.stroke()
      c.font = 'italic 700 71px Inter'
      c.fillStyle = marker
      c.fillText(String(values[i]), x, y + 4)
    }
    c.fillStyle = '#b92b25'
    c.font = 'italic 700 39px Inter'
    c.fillText(mirrored ? 'O(1) time     O(1) space' : 'You have 45 minutes. Don’t ask the AI.', 640, 663)
    c.translate(1110, 140)
    c.rotate(0.11)
    c.fillStyle = '#ffec79'
    c.fillRect(-92, -45, 175, 156)
    c.font = 'italic 800 40px "Barlow Condensed"'
    c.fillStyle = marker
    c.fillText(mirrored ? 'STRONG' : 'ROUND', -5, 7)
    c.fillText(mirrored ? 'HIRE' : '07', -5, 54)
  })
  face.position.z = mirrored ? -0.032 : 0.032
  if (mirrored) face.rotation.y = Math.PI
  return face
}

function whiteboard() {
  const stand = new Scenery()
  const board = new Scenery()
  const steel = '#626d77'
  const trim = '#bcc4c5'
  stand.cylinder([0, 0.45, 0], 0.044, 0.65, steel)
  stand.box([0, 0.15, 0], [1.45, 0.065, 0.086], steel)
  for (const side of [-1, 1]) {
    const x = side * 0.68
    stand.beam([x, 0.15, 0], [0, 0.59, 0], 0.036, trim)
    stand.box([x, 0.15, 0], [0.062, 0.068, 0.82], trim)
    for (const z of [-0.34, 0.34]) {
      stand.tube([x - 0.037, 0.066, z], [x + 0.037, 0.066, z], 0.066, '#11161b')
      stand.tube([x - 0.04, 0.066, z], [x + 0.04, 0.066, z], 0.023, trim)
    }
    board.box([0, side * 0.54, 0], [1.92, 0.041, 0.079], trim)
    board.box([side * 0.937, 0, 0], [0.042, 1.1, 0.08], steel)
  }
  board.box([0, 0, 0], [1.85, 1.06, 0.06], '#edf1f3')
  board.box([0, -0.543, 0.068], [1.24, 0.02, 0.095], steel)
  for (const [i, color] of ['#d33122', '#26589e', '#282421'].entries()) {
    board.tube([-0.4 + i * 0.18, -0.515, 0.079], [-0.26 + i * 0.18, -0.515, 0.079], 0.017, color)
  }
  const frame = stand.build()
  frame.add(contact(2.65, 1.42, 0.41))
  for (const x of [-0.68, 0.68]) {
    for (const z of [-0.34, 0.34]) {
      const wheelShadow = contact(0.29, 0.33, 0.84)
      wheelShadow.position.set(x, 0.015, z)
      frame.add(wheelShadow)
    }
  }
  const panel = board.build()
  panel.position.y = 1.29
  panel.add(diagram(false), diagram(true))
  frame.add(panel)
  return { frame, panel }
}

type Phase = 'brief' | 'rolling' | 'catch' | 'spin' | 'offer'

const boardStart = 21.7
const boardEnd = 133
const boardSpeed = 5.67
const snagSpeed = 2.4
const gustSpeed = 7.2
const gustTime = 1.5
const reach = 3.4
// Driveway lips along the hill. Each one hops the casters and costs the board a stride.
const lips = [46, 62, 82, 102, 120]
const lipLength = 6
const slipStart = 1.88
const slipEnd = 3.34

export class Interview extends Assignment {
  private road: Street
  private board = whiteboard()
  private at = 0
  private phase: Phase = 'brief'
  private stumble = 0
  private pace = 0
  private gust = gustTime

  constructor(crew: Crew) {
    const road = crew.city.streets.get('8451000')!
    const start = roadPose(road, 20, road.halfWidth + 3.02)
    super(crew, {
      id: 'whiteboard', name: 'Whiteboard Interview', type: 'story', area: 'Russian Hill',
      ...start, payout: 2500, promotion: 'Software engineer', result: 'Return offer signed',
      brief: 'Meet Gabe on the sidewalk at the top of Lombard Street.',
    }, 'gabe', invert, 'mission', ['caster', 'flip'])
    this.road = road
    this.closedStreet = road.id
    this.set.add(this.board.frame)
  }

  override get spawn() {
    return roadPose(this.road, 16.3, this.road.halfWidth + 1.69)
  }

  protected begin() {
    this.phase = 'brief'
    this.stumble = 0
    this.at = boardStart
    this.board.panel.rotation.y = 0
    this.roll()
    this.say(1, 3)
    this.saveStage('Retry chase', () => {
      const { runner, city } = this.crew
      runner.travel(this.spawn, this.spawn.yaw)
      this.contact.place(city, this.job, bearing(this.job, runner.position))
      this.chase()
    })
  }

  private chase() {
    // The smoothstep ramp averages half speed. Keep the same head start.
    this.at = boardStart + boardSpeed * (slipEnd - slipStart) / 2
    this.roll()
    this.pursue()
  }

  private pursue() {
    const { runner } = this.crew
    this.phase = 'rolling'
    this.pace = 0
    this.gust = gustTime
    this.contact.pose('explain')
    runner.yawView = bearing(runner.position, this.board.frame.position)
    runner.pitch = -0.25
    runner.lastLook = 2
    this.clock = 0
  }

  private path(at: number) {
    const lane = 1.36 + 0.5 * Math.sin(at / 8)
    const side = mix(this.road.halfWidth + 1.18, lane, smoothstep(boardStart, boardStart + 11, at))
    return roadPose(this.road, at, side)
  }

  private roll() {
    const p = this.path(this.at)
    const { city } = this.crew
    const slope = city.ground(offset(p, p.yaw, 0.5)) - city.ground(offset(p, p.yaw, -0.5))
    const bounce = this.lip ?? lipLength
    const hop = Math.max(0, 1 - bounce / 4)
    this.board.frame.position.set(p.x, city.ground(p) + 0.16 * hop * Math.abs(Math.sin(bounce * 1.9)), p.z)
    const tilt = 0.009 * Math.cos(this.at * 4) + 0.13 * hop * Math.sin(bounce * 2.4)
    this.board.frame.rotation.set(Math.atan(slope), -p.yaw, tilt, 'YXZ')
    const heading = bearing(this.path(this.at - 0.15), this.path(this.at + 0.15))
    this.board.frame.rotateY(p.yaw - heading)
  }

  private get window() {
    return { cursor: 0.5 + 0.48 * Math.sin(this.clock * 3.77 - 1.57), center: 0.5, tolerance: 0.132 }
  }

  private get gap() {
    return distance(this.crew.runner.position, this.board.frame.position)
  }

  private get close() {
    return this.gap < reach
  }

  // Meters past the lip the casters are still bouncing from.
  private get lip() {
    const start = lips.find(lip => this.at >= lip && this.at < lip + lipLength)
    return start === undefined ? undefined : this.at - start
  }

  // A long lead gets caught in the pavement seams, so a late start is
  // recoverable. The board still outruns a walk until Miles is well behind.
  private get rollSpeed() {
    const free = this.gusting ? gustSpeed : mix(boardSpeed, snagSpeed, smoothstep(12, 40, this.gap))
    return this.lip === undefined ? free : free * mix(0.55, 1, smoothstep(1, lipLength, this.lip))
  }

  // One last burst as Miles closes in, slower than a sprint so he never loses ground.
  private get gusting() {
    return this.gust > 0 && this.gust < gustTime
  }

  private get sprintCue() {
    const { controls } = this.crew
    if (controls.touch) return 'PUSH STICK FULLY UP TO SPRINT'
    if (controls.gamepad) return 'HOLD ' + controls.label('ShiftLeft') + ' + STICK UP TO SPRINT'
    return 'HOLD SHIFT + W / ↑ TO SPRINT'
  }

  private get chaseCue(): Objective['cue'] {
    const { controls, runner } = this.crew
    if (this.close) return { text: 'GRAB IT!' }
    if (!controls.sprint || !(controls.forward || controls.side)) return { text: this.sprintCue, warning: true }
    if (this.gusting) return { text: 'IT’S SPEEDING UP  /  KEEP GOING', warning: true }
    const gap = Math.round(this.gap) + ' m'
    return runner.speed > this.pace ? { text: gap + '  /  GAINING' } : { text: gap + '  /  KEEP SPRINTING', warning: true }
  }

  protected override get interactive() {
    return this.phase === 'rolling' || this.phase === 'catch'
  }

  protected get task(): Objective {
    const title = this.job.name
    switch (this.phase) {
      case 'brief': return {
        title, goal: this.clock < slipStart ? 'Listen to the interview question.' : 'It’s getting away! Get ready to sprint.',
        prompt: this.introPrompt, cue: this.clock < slipStart ? undefined : { text: this.sprintCue, warning: true },
      }
      case 'rolling': return {
        title, goal: 'Sprint after the whiteboard!', destination: this.board.frame.position, lift: 2.4,
        detail: 'Board ' + Math.round(this.gap) + ' m ahead  ·  ' + Math.ceil(Math.max(0, boardEnd - this.at)) + ' m of hill left',
        prompt: this.close ? 'Grab the whiteboard' : undefined, progress: clamp(1 - (this.gap - reach) / 30, 0, 1),
        cue: this.chaseCue, direct: true,
      }
      case 'catch': return {
        title, goal: 'Flip when the pointer hits green.',
        prompt: this.stumble > 0 ? 'Missed. Try again' : 'Invert tree', timing: this.window,
      }
      case 'spin': return { title, goal: 'Optimizing time complexity…' }
      case 'offer': return { title, goal: 'Hear the hiring decision.' }
    }
  }

  private followBoard(dt: number) {
    const { city, runner, sound } = this.crew
    const gabe = this.contact
    const p = offset(this.board.frame.position, this.job.yaw!, -0.5, 1.41)
    const span = distance(gabe.position, p)
    const heading = bearing(gabe.position, p)
    if (span > 0.15) {
      const jog = Math.min(6.2, span * 5)
      gabe.place(city, offset(gabe.position, heading, jog * dt), turn(gabe.yaw, heading, 9, dt))
      gabe.locomotion(jog)
    } else {
      gabe.yaw = turn(gabe.yaw, bearing(gabe.position, runner.position), 10, dt)
      gabe.pose(sound.line?.speaker === 'Gabe' ? 'talk' : 'idle')
    }
  }

  protected play(dt: number) {
    const { sound, runner, controls } = this.crew
    const board = this.board.frame.position
    const heading = this.job.yaw!
    this.stumble -= dt
    if (this.phase === 'brief') {
      // Let the audience see the casters slip before handing control back.
      const slip = smoothstep(slipStart, slipEnd, this.clock)
      this.face(dt, slip > 0 ? board : this.job, 'idle')
      const skipped = this.skipIntro()
      if (skipped) return this.chase()
      if (this.clock < slipEnd) {
        if (slip > 0) {
          this.at += dt * boardSpeed * slip
          this.roll()
          sound.loop('caster', 0.45 * slip)
        }
        return
      }
      this.pursue()
    }
    if (this.phase === 'rolling') {
      const inReach = this.close
      const bouncing = this.lip !== undefined
      if (this.gap < 6 || this.gusting) this.gust -= dt
      this.pace = this.rollSpeed
      this.at += dt * this.pace
      if (!bouncing && this.lip !== undefined) sound.play('bump', 0.3)
      this.roll()
      sound.loop('caster', 0.53 / (1 + 0.023 * distance(board, runner.position)))
      this.walk(dt, board)
      if (this.clock > 1.4) this.followBoard(dt)
      if ((inReach || this.close) && (this.use || controls.down('KeyE'))) {
        sound.loop('caster', 0)
        sound.play('take')
        runner.travel(offset(board, heading, -0.95, -0.91), heading)
        this.phase = 'catch'
        this.clock = 0
      } else if (this.at >= boardEnd) {
        sound.loop('caster', 0)
        sound.play('bump', 0.52)
        this.fail('The whiteboard declined to proceed. Sprint to keep up.', 9)
      }
      return
    }
    this.followBoard(dt)
    if (this.phase === 'catch') {
      this.face(dt, board, 'scheme')
      if (this.use && this.stumble <= 0) {
        const { center, tolerance, cursor } = this.window
        if (Math.abs(cursor - center) > tolerance) {
          this.mistake()
          this.stumble = 0.47
          sound.play('bump', 0.34)
        } else {
          this.phase = 'spin'
          this.clock = 0
          sound.play('flip', 0.86)
        }
      }
    } else if (this.phase === 'spin') {
      this.face(dt, board, 'debate')
      this.board.panel.rotation.y = Math.PI * smoothstep(0.06, 0.86, this.clock)
      if (this.clock > 1.16) {
        this.say(4, 8)
        this.phase = 'offer'
        this.clock = 0
      }
    } else {
      this.face(dt, this.contact.position, sound.line?.speaker === 'Miles' ? 'shrug' : 'idle')
      if (!sound.speaking) {
        sound.play('pager')
        this.finish()
      }
    }
  }

  override camera(cam: T.PerspectiveCamera) {
    if (this.status !== 'running') return false
    const { runner, sound, city } = this.crew
    const yaw = this.job.yaw!
    const board = this.board.frame.position
    if (this.phase === 'brief') {
      const drift = smoothstep(slipStart, slipEnd, this.clock)
      const eye = offset(this.job, yaw, -3.22 + 0.24 * drift, -1.83)
      const focus = offset(this.job, yaw, 0.39 + 1.15 * drift, -0.82 - 0.76 * drift)
      const fov = 41 * clamp(1.29 / cam.aspect, 1, 2.2)
      return frameShot(cam, eye, city.ground(eye) + 1.52, focus, city.ground(focus) + 1.18, fov)
    }
    if (this.phase === 'rolling') return false
    if (this.phase === 'offer' && this.clock > 2.8) {
      if (sound.line?.speaker === 'Miles') {
        const eye = offset(runner.position, yaw, -0.68, 2.04)
        return frameShot(cam, eye, runner.position.y + 1.42, runner.position, runner.position.y + 1.29, 39)
      }
      const gabe = this.contact.position
      const eye = offset(gabe, yaw, -1.72, -1.85)
      const focus = offset(gabe, yaw, 0, -0.28)
      return frameShot(cam, eye, gabe.y + 1.44, focus, gabe.y + 1.23, 38)
    }
    const push = this.phase === 'offer' ? 0.22 * smoothstep(0, 8, this.clock) : 0
    const eye = offset(board, yaw, -3.44 + push, 0.34)
    const focus = offset(board, yaw, 0, -0.2)
    return frameShot(cam, eye, board.y + 1.95, focus, board.y + 1.2, 39)
  }
}
