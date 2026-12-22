import * as T from 'three'
import { laptop, Vehicle } from './actors'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import type { Job, Progress } from './career'
import { roadPose, type City } from './city'
import { dealSplit, type DealTerms } from './deal'
import { finale } from './dialogue'
import { dollars } from './fundraising'
import { Liftgate } from './liftgate'
import { bearing, clamp, distance, offset, smoothstep, turn } from './math'
import { gripBar, supportLaptop } from './reach'
import { Reception } from './reception'
import { Scenery, label } from './scenery'

type Phase = 'chase' | 'stop' | 'dance' | 'trunk' | 'take' | 'return' | 'offer' | 'bell' | 'ring'

const startAt = 63
const escape = startAt + 80
const speed = 5.1
const bellAt = 59

// How far the last shot pulls back, slides right and climbs in each ending.
const closing = {
  independent: { team: [1.5, 0, .5], founder: [2.3, 0, .9] },
  acquired: { team: [1.9, .2, 1], founder: [2.9, 0, 1.2] },
}

export function returnOfferRoute(city: City) {
  const road = city.streets.get('19507000')!
  const job: Job = {
    id: 'returnoffer', name: 'Return Offer', area: 'Presidio', type: 'story',
    ...roadPose(road, bellAt, 4.35), payout: 0, result: 'Return offer delivered',
    brief: 'Cut off the runaway robotaxi and give the next intern a different first day.',
  }
  const spawn = roadPose(road, startAt, 4.15)
  // Start turned toward the road, so Miles doesn't cover the cab.
  spawn.yaw -= .24
  return { job, road, pier: roadPose(road, bellAt, 6.15), spawn, escape }
}

function ceremony() {
  const stand = new T.Group()
  const frame = new Scenery()
  for (const x of [-.94, .94]) {
    frame.box([x, .06, 0], [.37, .12, .64], 0x203039)
    frame.box([x, 1.24, 0], [.12, 2.42, .12], 0x203039)
    frame.box([x, 2.42, 0], [.17, .1, .17], 0xf4bd56)
  }
  frame.box([0, 2.27, 0], [2.18, .22, .16], 0x203039)
  const plaque = label(1.67, .19, 768, (c, w, h) => {
    c.fillStyle = '#132e37'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ffd882'
    c.font = '800 59px Inter'
    c.textAlign = 'center'
    c.fillText('R E T U R N   O F F E R', w / 2, h * .75)
  })
  plaque.position.set(0, 2.27, .082)
  const back = plaque.clone()
  back.position.z *= -1
  back.rotation.y = Math.PI
  const brass = new T.MeshStandardMaterial({ color: 0xffbb3c, metalness: .57, roughness: .23, side: T.DoubleSide })
  const bell = new T.Group()
  bell.position.y = 2.17
  const profile = [[0, 0], [.08, 0], [.08, -.1], [.19, -.16], [.24, -.24], [.26, -.43],
    [.32, -.54], [.39, -.59], [.39, -.63], [.35, -.63], [.23, -.47], [.15, -.2], [0, -.1]]
  const dome = new T.Mesh(new T.LatheGeometry(profile.map(([x, y]) => new T.Vector2(x, y)), 36), brass)
  dome.castShadow = true
  const clapper = new T.Mesh(new T.SphereGeometry(.085, 16, 12), brass)
  clapper.position.y = -.66
  bell.add(dome, clapper)
  const handle = new T.Mesh(new T.CylinderGeometry(.033, .033, .92, 16).rotateZ(Math.PI / 2), brass)
  handle.position.set(0, 1.24, .17)
  const rope = new T.Mesh(new T.CylinderGeometry(.017, .017, 1, 8), new T.MeshStandardMaterial({ color: 0xffedbb }))
  stand.add(frame.build(), plaque, back, bell, handle, rope)
  const end = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  function swing(time: number) {
    const age = Math.max(0, time - .6)
    bell.rotation.z = Math.sin(age * 11) * Math.exp(-age * 1.35) * .74
    handle.position.y = 1.24 - .28 * smoothstep(.25, .6, time) * (1 - smoothstep(.65, 1.13, time))
    end.copy(clapper.position).applyQuaternion(bell.quaternion).add(bell.position)
    rope.position.lerpVectors(end, handle.position, .5)
    rope.scale.y = end.distanceTo(handle.position)
    rope.quaternion.setFromUnitVectors(up, end.sub(handle.position).normalize())
  }
  return { stand, handle, swing }
}

export class ReturnOffer extends Assignment {
  private route: ReturnType<typeof returnOfferRoute>
  private taxi: Vehicle
  private gate: Liftgate
  private intern = this.character('asha')
  private device = laptop()
  private nearEdge = new T.Group()
  private support = supportLaptop(this.intern.model)
  private shoulder = this.intern.model.getObjectByName('RightArm')!
  private armpit = new T.Vector3()
  private bell = ceremony()
  private guests = {
    Dev: this.character('dev'), Kim: this.character('kim'), Toni: this.character('toni'), Mei: this.character('mei'),
  }
  private reception: Reception
  private scanner = new T.Mesh(new T.RingGeometry(.82, .88, 64), new T.MeshBasicMaterial({
    color: 0x68ffe0, transparent: true, opacity: .83, side: T.DoubleSide, depthWrite: false,
  }))
  private phase: Phase = 'chase'
  private at = 0
  private internAt = 0
  private hits = 0
  private missed = 0
  private hailed = false
  private started = false
  private late = false
  private greeted = false
  private afterRing = 0
  private acquired = false
  private terms?: DealTerms
  private ending = ''
  private payout?: string

  constructor(crew: Crew) {
    const route = returnOfferRoute(crew.city)
    super(crew, route.job, 'priya', finale, 'chase', ['steiner', 'ding', 'door'])
    this.route = route
    const { pier } = route
    this.closedStreet = route.road.id
    this.taxi = new Vehicle(crew.assets, 'car', true)
    this.gate = new Liftgate(this.taxi)
    this.scanner.rotation.x = -Math.PI / 2
    this.bell.stand.position.set(pier.x, crew.city.ground(pier), pier.z)
    this.bell.stand.rotation.y = -pier.yaw
    this.reception = new Reception(crew.assets, this.guests)
    this.bell.stand.add(this.reception.decor)
    this.set.add(this.taxi.root, this.intern.root, this.scanner, this.bell.stand,
      ...Object.values(this.guests).map(guest => guest.root))
    // Keep passers-by out of the ceremony and its camera.
    this.closedDriveway = { ...offset(pier, pier.yaw, 1), yaw: pier.yaw, radius: 5, halfLength: 13 }
    this.intern.root.add(this.device)
    this.nearEdge.rotation.y = Math.PI
    this.device.add(this.nearEdge)
  }

  override get spawn() { return this.route.spawn }

  private enter(phase: Phase) {
    this.phase = phase
    this.clock = 0
  }

  protected begin({ outcome, terms, company }: Progress) {
    this.terms = terms
    this.acquired = outcome === 'acquired'
    this.ending = this.acquired ? 'Apex acquisition' : 'Independent Series B'
    this.payout = undefined
    if (outcome && terms) {
      const { founder, team, teamDays } = dealSplit(outcome, terms)
      this.ending += '  ·  You ' + dollars(founder)
      this.payout = 'Team: ' + dollars(team) + (teamDays ? ' in ' + teamDays + ' days' : ' today')
    }
    this.enter('chase')
    this.hits = this.missed = 0
    this.hailed = this.started = this.greeted = false
    this.at = startAt + 12
    this.internAt = startAt + 5
    this.device.visible = this.scanner.visible = false
    this.contact.pose('wave')
    this.bell.swing(0)
    this.block(this.bell.stand.position, 1, .14, this.job.yaw)
    this.reception.set(this.crew.city, this.bell.stand.position, this.route.pier.yaw,
      this.acquired ? 'acquired' : 'independent', terms, company ?? 'SyncHole')
    this.crew.collision.objects.add(this.taxi)
    this.gate.reset()
    this.drive(0)
    this.runIntern(0)
    this.say(1)
  }

  private drive(dt: number) {
    this.taxi.speed = speed
    this.at += dt * speed
    this.taxi.roll(dt * speed)
    const p = roadPose(this.route.road, this.at, 1.7)
    this.taxi.place(this.crew.city, p, p.yaw)
    this.taxi.brake(false)
  }

  private runIntern(dt: number) {
    this.internAt += dt * 4.1
    const p = roadPose(this.route.road, this.internAt, .7 + 2.15 * smoothstep(0, 4, this.clock))
    this.intern.place(this.crew.city, p, p.yaw)
    this.intern.locomotion(4.1)
  }

  private get cutoff() { return roadPose(this.route.road, this.at + 6, 4.05) }
  private get besideCab() { return distance(this.crew.runner.position, this.taxi) < 6.5 }
  private get canFlag() {
    const p = this.crew.runner.position
    // Sprinting on past the cab still leaves a few seconds to flag it.
    return distance(p, this.taxi) < 10 && this.route.road.closest(p).s > this.at + .5
  }

  private get chaseHint() {
    const { controls } = this.crew
    if (controls.touch) return 'Push the stick all the way to sprint, tap ACT as you pass'
    return controls.gamepad ? 'Hold RB to sprint, press A as you pass' : 'Hold W + Shift to sprint, press E as you pass'
  }

  private get trunk() { return offset(this.taxi, this.taxi.yaw, -this.taxi.halfLength) }

  private timing(time: number) {
    return { cursor: .5 - .48 * Math.cos(time * 2.2), center: [.36, .66, .47][this.hits], tolerance: .16 }
  }

  private onBeat(time: number) {
    const { cursor, center, tolerance } = this.timing(time)
    return Math.abs(cursor - center) <= tolerance
  }

  private get moving() {
    const { forward, side } = this.crew.controls
    return !!(forward || side)
  }

  protected override get interactive() {
    return (this.phase === 'chase' && (this.started || this.moving)) || this.phase === 'dance' || this.phase === 'return' ||
      this.phase === 'bell' || (this.phase === 'trunk' && this.clock >= 1.1)
  }

  protected get task(): Objective {
    const title = this.job.name
    const reach = this.crew.runner.position
    switch (this.phase) {
      case 'chase': return {
        title, goal: this.hailed ? 'Keep going! Get ahead of the cab.'
          : 'Sprint past the cab on its right.' + (this.started ? '' : ' It leaves when you move.'), destination: this.cutoff, direct: true,
        seconds: (escape - this.at) / speed, detail: this.chaseHint,
        prompt: this.canFlag ? 'Flag down robotaxi' : this.besideCab && !this.hailed ? 'Flag it as you pass' : undefined,
      }
      case 'stop': return { title, goal: 'Robotaxi stopped.', dialogue: true }
      case 'dance': return {
        title, goal: 'Dance for Asha. Tap on green.', detail: 'Human check  ·  ' + this.hits + ' / 3 moves',
        timing: this.timing(this.clock), progress: this.hits / 3, actionOnly: true,
        feedback: this.missed > 0 ? (this.late ? 'Too late!' : 'Too early!') + ' Tap inside the green.' : undefined,
        prompt: this.onBeat(this.clock) ? 'Dance now' : 'Wait for green',
      }
      case 'trunk': return {
        title, goal: 'Recover the demo laptop.', destination: this.trunk, direct: true, lift: 1.65, pinned: true,
        prompt: this.clock >= 1.1 && distance(reach, this.trunk) < 1.55 ? 'Take laptop' : undefined,
      }
      case 'take': return { title, goal: 'Laptop recovered.', dialogue: true }
      case 'return': return {
        title, goal: 'Give the laptop to the new intern.', destination: this.intern.position, direct: true,
        prompt: distance(reach, this.intern.position) < 2.05 ? 'Hand laptop to Asha' : undefined,
      }
      case 'offer': return { title, goal: 'A return offer.', dialogue: true }
      case 'bell': return {
        title, goal: 'Meet Asha at the bell.', destination: this.bell.stand.position, direct: true, lift: 2.86,
        detail: this.ending, prompt: distance(reach, this.bell.stand.position) < 2.25 && this.internAt === bellAt
          ? 'Ring together' : undefined,
      }
      case 'ring': return { title, goal: this.ending, detail: this.payout }
    }
  }

  protected play(dt: number) {
    const { runner, sound, controls } = this.crew
    const taxi = this.taxi, intern = this.intern
    const time = this.clock
    const use = this.use
    // Walking can take Miles out of range on the same frame as the tap.
    const promptBeforeMove = use && this.task.prompt
    switch (this.phase) {
      case 'chase': {
        // Time to read: the cab and the clock wait for the first step.
        this.started ||= this.moving
        if (!this.started) {
          this.clock = 0
          this.walk(dt, this.cutoff)
          intern.pose('wave')
          break
        }
        const inReach = this.canFlag
        this.drive(dt)
        this.runIntern(dt)
        this.walk(dt, this.cutoff)
        // A tap beside the cab counts once Miles gets in front of it.
        this.hailed = this.besideCab && (this.hailed || use)
        if ((inReach || this.canFlag) && (use || this.hailed || controls.down('KeyE'))) {
          taxi.speed = 0
          taxi.brake(true)
          intern.pose('idle')
          sound.play('screech', .48)
          this.say(2)
          this.enter('stop')
        } else if (this.at >= escape) {
          intern.pose('idle')
          this.fail('The cab got away. ' + this.chaseHint + ' on its right.')
        }
        break
      }
      case 'stop':
        this.face(dt, taxi, 'wave')
        if (time >= 1.05) {
          runner.travel(offset(taxi, taxi.yaw, -4.95), taxi.yaw)
          runner.pose('dance')
          this.scanner.position.copy(runner.position)
          this.scanner.visible = true
          this.enter('dance')
        }
        break
      case 'dance':
        this.face(dt, taxi, 'dance')
        this.scanner.position.copy(runner.position)
        this.scanner.position.y += .12 + 1.54 * this.timing(time).cursor
        this.missed = this.onBeat(time) ? 0 : Math.max(0, this.missed - dt)
        this.greeted ||= this.onBeat(time)
        // Presses left over from flagging the cab don't count before the first green.
        if (use && !this.missed && this.greeted) {
          // Allow for the delay between seeing green and the tap arriving.
          if (![0, dt, .05, .1].some(ago => this.onBeat(time - ago))) {
            const { cursor, center } = this.timing(time)
            this.late = (cursor - center) * Math.sin(time * 2.2) > 0
            this.mistake()
            this.missed = .42
            sound.play('bump', .32)
          } else if (++this.hits === 3) {
            this.scanner.visible = false
            runner.pose('idle')
            sound.play('unlock', .8)
            this.enter('trunk')
          } else {
            sound.play('ding', .7)
            this.clock = 0
          }
        }
        break
      case 'trunk':
        this.gate.open(time)
        if (time < 1.1) this.face(dt, taxi, 'idle')
        else this.walk(dt, this.trunk)
        if (use && (promptBeforeMove || this.task.prompt)) {
          runner.travel(offset(taxi, taxi.yaw, -2.91, -.04), taxi.yaw)
          runner.pose('pick', 0, 0, .52)
          runner.carry(true)
          this.gate.take()
          runner.rightGrip = () => runner.tuckLaptop(this.gate.device,
            smoothstep(.53, 1.38, this.clock), smoothstep(.11, .51, this.clock))
          this.enter('take')
        }
        break
      case 'take':
        runner.freeze(taxi.yaw, dt)
        runner.current!.time = .52 + .458 * smoothstep(0, .54, time) * (1 - smoothstep(.65, 1.36, time))
        if (time >= .53 && time - dt < .53) sound.play('take')
        if (time >= 1.54) {
          runner.carry(true)
          // Step out past the bumper during the cut. With the cab right behind
          // Miles, the follow camera has no room and falls back to his eyes.
          const side = offset(taxi, taxi.yaw, -3.65, -1.2)
          runner.travel(side, bearing(side, intern.position))
          runner.pose('idle', 0)
          runner.yawView = bearing(runner.position, intern.position)
          runner.lastLook = 2
          intern.pose('wave')
          sound.score('steiner')
          for (const taken of this.reception.gather(this.bell.stand.position, this.route.pier.yaw)) {
            this.block(taken, .27)
          }
          this.enter('return')
        }
        break
      case 'return':
        this.walk(dt, intern.position)
        intern.yaw = turn(intern.yaw, bearing(intern.position, runner.position), 8, dt)
        if (distance(runner.position, this.trunk) > 1.25 && this.gate.close(dt)) sound.play('door', .46)
        if (use && (promptBeforeMove || this.task.prompt)) this.offer()
        break
      case 'offer':
        this.face(dt, intern.position, sound.line?.speaker === 'Miles' ? 'talk' : 'listen')
        intern.pose(sound.line?.speaker === 'Asha' ? 'talk' : 'idle')
        if (time >= .85 && !this.device.visible) {
          runner.carry(false)
          runner.rightGrip = () => runner.support(this.nearEdge, 1 - smoothstep(.85, 1.12, this.clock))
          this.device.visible = true
          sound.play('take')
        }
        if (time >= 1.12) runner.rightGrip = undefined
        this.tuck(smoothstep(.97, 1.5, time))
        if (time >= 1.5 && !sound.speaking) {
          runner.yawView = bearing(runner.position, this.bell.stand.position)
          runner.lastLook = 2
          // Her wave leans far enough to hit the guests beside her.
          this.contact.pose('idle')
          this.enter('bell')
        }
        break
      case 'bell': {
        this.walk(dt, this.bell.stand.position)
        this.tuck(1)
        this.internAt = Math.max(bellAt, this.internAt - 6 * dt)
        const aside = smoothstep(bellAt, bellAt + 18, this.internAt)
        const p = roadPose(this.route.road, this.internAt, 6.61 - 3.76 * aside)
        intern.place(this.crew.city, offset(p, p.yaw, -.65 * (1 - aside)), p.yaw + Math.PI)
        intern.locomotion(this.internAt > bellAt ? 6 : 0)
        if (use && (promptBeforeMove || this.task.prompt)) this.ring()
        break
      }
      case 'ring':
        this.tuck(1)
        this.bell.swing(time)
        if (time >= .6 && time - dt < .6) {
          sound.play('ipoBell', .85)
          this.announce()
        }
        if (time >= 1.36) {
          runner.rightGrip = intern.leftGrip = undefined
          if (this.terms !== 'founder' || time < 3.4) runner.pose('cheer')
          else runner.pose(this.acquired ? 'shrug' : 'scratch')
          this.contact.pose('talk')
        }
        if (time > 2.6 && !sound.speaking) {
          this.finish()
          if (this.terms === 'founder') runner.pose(this.acquired ? 'shrug' : 'scratch')
        }
        break
    }
    intern.animate(dt, sound, this.phase === 'chase' ? taxi : runner)
  }

  private announce() {
    const lead = this.acquired ? 5 : 6
    const replies = this.acquired ? { team: [9], founder: [10, 11] } : { team: [7], founder: [8] }
    // Saves from before the final extension don't say who was paid.
    const cast = this.terms ? replies[this.terms] : []
    this.crew.sound.say(...[lead, ...cast].map(cue => this.lines[cue - 1]))
  }

  override step(dt: number, cityTime: number) {
    super.step(dt, cityTime)
    if (this.status !== 'running' && this.status !== 'done') return
    const { sound, city, runner } = this.crew
    // The guests carry on behind the mission card.
    if (this.status === 'done') this.afterRing += dt
    else this.afterRing = this.phase === 'ring' ? this.clock : 0
    this.reception.update(dt, sound, city, this.route.pier.yaw, runner, this.afterRing || undefined)
  }

  // Pass the laptop across, then hold it under the arm against the hip.
  private tuck(lift: number) {
    const { x, y, z } = this.intern.root.worldToLocal(this.shoulder.getWorldPosition(this.armpit))
    this.device.position.set((.287 + (x - .19) * .37) * lift, 1.14 + (y - .407 - 1.14) * lift, -.52 + (z + .155) * lift)
    this.device.rotation.set(-.15 * lift, -.04 * lift, 1.43 * lift, 'YXZ')
  }

  private offer() {
    const { runner } = this.crew
    const yaw = this.intern.yaw = roadPose(this.route.road, this.internAt).yaw
    runner.travel(offset(this.intern.position, yaw, 1.03), yaw + Math.PI)
    this.tuck(0)
    this.intern.rightGrip = () => this.support(this.device, this.phase === 'offer' ? smoothstep(.2, .65, this.clock) : 1)
    runner.rightGrip = () => runner.tuckLaptop(this.nearEdge, 1 - smoothstep(0, .65, this.clock))
    this.say(3, 4)
    this.enter('offer')
  }

  private ring() {
    const { runner, city } = this.crew
    const { stand, handle } = this.bell
    const yaw = -stand.rotation.y
    runner.travel(offset(stand.position, yaw, -.65, -.46), yaw)
    this.intern.place(city, offset(stand.position, yaw, -.65, .46), yaw)
    runner.pose('idle')
    this.intern.pose('idle')
    const pull = gripBar(runner.model, 'Right', new T.Vector3(-.24, 0, 0))
    const join = gripBar(this.intern.model, 'Left', new T.Vector3(.24, 0, 0))
    const weight = () => smoothstep(0, .24, this.clock) * (1 - smoothstep(1.07, 1.35, this.clock))
    runner.rightGrip = () => pull(handle, weight())
    this.intern.leftGrip = () => join(handle, weight())
    this.enter('ring')
  }

  override leave() {
    this.crew.collision.objects.delete(this.taxi)
    this.intern.rightGrip = this.intern.leftGrip = this.crew.runner.rightGrip = undefined
    super.leave()
  }

  override camera(cam: T.PerspectiveCamera) {
    const { runner } = this.crew
    const taxi = this.taxi, yaw = taxi.yaw, y = taxi.root.position.y
    const p = runner.position
    switch (this.phase) {
      case 'stop': return frameShot(cam, offset(taxi, yaw, 6, 5), y + 2.2, taxi, y + 1, 41)
      // From the closed road, so nobody on the promenade walks in front.
      case 'dance': return frameShot(cam, offset(p, yaw, -1.8, -4.2), p.y + 1.4, offset(p, yaw, .96 * clamp((cam.aspect - .5) / .8, 0, 1)), p.y + .84, 39)
      case 'trunk':
        if (this.clock < 1.1) return frameShot(cam, offset(taxi, yaw, -4.52, -1.22), y + 1.32, this.trunk, y + 1.18, 43)
        return false
      case 'take': return frameShot(cam, offset(taxi, yaw, -3.18, 1.41), y + 1.34, this.trunk, y + 1.1, 48)
      case 'offer': {
        const mid = offset(this.intern.position, this.intern.yaw, .515)
        return frameShot(cam, offset(mid, this.intern.yaw, -.67, -2.61), p.y + 1.48, mid, p.y + 1.15, 37)
      }
      case 'ring': {
        const center = this.bell.stand.position
        const move = this.status === 'done' ? 1 : smoothstep(.8, 4.6, this.clock)
        const [back, side, climb] = closing[this.acquired ? 'acquired' : 'independent'][this.terms ?? 'team']
        const yaw = -this.bell.stand.rotation.y
        // Narrow screens aim left of the bell and widen, so everyone stays in frame.
        const aim = offset(center, yaw, 0, -.65 * clamp((1.6 - cam.aspect) / .4, 0, 1) * move)
        const wide = 2 * Math.atan(.46 / cam.aspect) * 180 / Math.PI
        return frameShot(cam, offset(center, yaw, -4.9 - back * move, -.65 + side * move),
          center.y + 1.6 + climb * move, aim, center.y + 1.4, 43 + Math.max(0, wide - 43) * move)
      }
      default: return false
    }
  }
}
