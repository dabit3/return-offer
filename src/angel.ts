import * as T from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import { exit } from './dialogue'
import { bearing, clamp, distance, mix, smoothstep, turn } from './math'
import { gripBar } from './reach'
import { paintedSurface } from './scenery'
import { bookOffsets, bookStand, parkPoint, parkYaw } from './south-park'

const title = 'First Check'
const wind = 24
const isaac = parkPoint(7.76, 4.84)
const miles = parkPoint(6.04, 4.92)
const launch = parkPoint(6.04, 5.76)
const bookmark = { x: bookStand.x + 0.528, z: bookStand.z + 0.228 }
const flights = [[19.82, 6.72, 2.86], [36.7, 2.36, 5.77], [59, -6.65, 9.51]]
const path = flights.map(([x, z]) => parkPoint(x, z))
type Phase = 'offer' | 'books' | 'gust' | 'chase' | 'lost' | 'return' | 'deal' | 'wire' | 'post' | 'feed'

function agreement(page: number) {
  const ink = paintedSurface(384, 512, (c, w, h) => {
    c.fillStyle = '#fffef9'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#22201b'
    c.font = 'bold 20px Georgia'
    c.fillText('Asset Purchase Agreement', 34, 52)
    c.font = '14px Georgia'
    c.fillText('San Francisco, California', 35, 76)
    c.fillText(page + ' / 3', w - 61, h - 24)
    const clauses = [
      ['Assets', 'Miles Chen transfers all rights in the browser extension,',
        'including its source code, documentation and store listing.',
        'The transfer is effective on receipt of payment.'],
      ['Purchase price', 'The buyer will pay the seller two thousand dollars',
        '($2,000.00) on delivery of the signed agreement.',
        'The parties will each pay their own closing expenses.'],
      ['Handover', 'The seller will transfer the repository and publishing',
        'rights to the buyer. The seller agrees to provide support',
        'for a period of thirty days after closing.'],
    ]
    for (const [i, clause] of clauses.entries()) {
      const y = 126 + i * 92
      c.font = 'bold 14px Georgia'
      c.fillText((i + 1) + '. ' + clause[0], 35, y)
      c.font = '12px Georgia'
      for (let j = 1; j < clause.length; j++) c.fillText(clause[j], 35, y + j * 17, 315)
    }
    c.fillRect(35, 461, 182, 1)
    c.font = 'italic 22px cursive'
    c.fillStyle = '#223b89'
    c.fillText('Miles Chen', 38, 455)
  })
  ink.side = T.DoubleSide
  const geometry = new T.PlaneGeometry(0.226, 0.301, 5, 6)
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) position.setZ(i, 0.011 * Math.sin(position.getY(i) * 24 + page * 0.28))
  geometry.computeVertexNormals()
  const sheet = new T.Mesh(geometry, ink)
  sheet.castShadow = sheet.receiveShadow = true
  return sheet
}

export class Angel extends Assignment {
  private phase: Phase = 'offer'
  private pages = path.map((_, i) => agreement(i + 1))
  private packet = new T.Group()
  private opposite = new T.Group()
  private give: ReturnType<typeof gripBar>
  private receive: ReturnType<typeof gripBar>
  private caught = 0
  private waypoint = 0
  private checked = new Set<number>()
  private readonly stand: T.Vector3

  constructor(crew: Crew) {
    super(crew, {
      id: 'exit', name: title, type: 'gig', area: 'South Park',
      keywords: 'angel investor LinkedIn acquisition book swap South Park exit pre-seed SoMa',
      ...isaac, yaw: parkYaw, payout: 2000, result: 'Angel investor',
      brief: 'Sell your browser extension to Isaac at the book swap. Bring the signed agreement.',
    }, 'isaac', exit, 'equity', ['looseleaf', 'page', 'catch', 'meadow', 'buzz', 'click', 'ding'])
    this.set.add(...this.pages)
    this.opposite.rotation.y = Math.PI
    this.packet.add(this.opposite)
    // Take opposite corners so their knuckles clear one another.
    const corner = new T.Vector3(0.069, 0, 0.128)
    this.give = gripBar(crew.runner.model, 'Right', corner)
    this.receive = gripBar(this.contact.model, 'Right', corner)
    const at = parkPoint(bookStand.x, bookStand.z)
    this.stand = new T.Vector3(at.x, crew.city.ground(at) + bookStand.height, at.z)
  }

  override get spawn() { return { ...miles, yaw: bearing(miles, isaac) } }

  override get result() {
    return this.alternate ? '$2,000 exit   ·   $2,000 invested' : '$2,000 exit   ·   $500 invested'
  }

  protected begin() {
    this.phase = 'offer'
    this.selected = 1
    this.checked.clear()
    this.block(isaac, 0.32)
    this.crew.sound.loop('meadow', 0.26)
    this.stackPages()
    this.say(1, 11)
  }

  private stackPages() {
    this.caught = 0
    for (const [i, page] of this.pages.entries()) {
      this.set.add(page)
      const edge = parkPoint(bookmark.x + i * 0.005, bookmark.z)
      page.position.set(edge.x, this.stand.y + 0.001 + 0.0007 * i, edge.z)
      page.rotation.set(-Math.PI / 2, -parkYaw + i * 0.026, 0, 'YXZ')
      page.scale.z = 0.025
      page.visible = true
    }
  }

  private signOver() {
    const { runner, city } = this.crew
    this.phase = 'deal'
    this.clock = 0
    runner.travel(parkPoint(6.29, 4.9), this.spawn.yaw)
    this.contact.place(city, parkPoint(7.5, 4.84), bearing(isaac, miles))
    this.set.add(this.packet)
    for (const [i, page] of this.pages.entries()) {
      this.packet.add(page)
      page.position.set(0, i * 0.006, 0)
      page.rotation.set(-Math.PI / 2, i * 0.045, 0, 'YXZ')
      page.visible = true
    }
    runner.rightGrip = () => this.give(this.packet, 1 - smoothstep(0.93, 1.23, this.clock))
    this.contact.rightGrip = () => this.receive(this.opposite,
      smoothstep(0.31, 0.74, this.clock) * (1 - smoothstep(1.67, 2.08, this.clock)))
    this.transfer()
    this.say(22, 28)
  }

  private transfer() {
    const { runner } = this.crew
    const extend = smoothstep(0.07, 0.76, this.clock)
    const take = smoothstep(1.03, 1.59, this.clock)
    const drop = clamp((this.clock - 1.67) / 0.36, 0, 1)
    const p = parkPoint(6.65 + 0.38 * extend + 0.16 * take - 0.04 * drop,
      5.05 - 0.17 * extend - 0.39 * take - 0.53 * drop)
    const height = 1.046 + 0.27 * extend - 0.191 * take
    const landing = smoothstep(0.91, 1, drop)
    for (const [i, page] of this.pages.entries()) {
      page.scale.z = mix(1, 0.025, landing)
      page.position.y = i * mix(0.006, 0.0007, landing)
    }
    const lift = (height - bookStand.height) * (1 - drop ** 2) + 0.18 * drop * (1 - drop)
    this.packet.position.set(p.x, this.stand.y + 0.001 + lift, p.z)
    this.packet.rotation.set(0.24 * (1 - extend), -parkYaw, -0.07 * (1 - drop), 'YXZ')
    this.packet.updateMatrixWorld()
    if (this.clock < 1.28) runner.attention = this.packet.position
    else runner.rightGrip = undefined
    if (this.clock < 2.31) this.contact.attention = this.packet.position
    if (this.clock > 2.31) this.contact.rightGrip = undefined
  }

  override leave() {
    this.crew.runner.rightGrip = this.contact.rightGrip = undefined
    super.leave()
  }

  private get nearIsaac() { return distance(this.crew.runner.position, isaac) < 2.3 }

  protected override get interactive() {
    return ['chase', 'return', 'lost'].includes(this.phase) ||
      (!this.crew.sound.speaking && ['books', 'wire', 'post'].includes(this.phase))
  }

  protected get task(): Objective {
    if (this.phase === 'chase') {
      return {
        title, goal: 'Run through the pages.   ' + this.caught + ' / 3',
        destination: this.pages[this.caught].position, direct: true, lift: 1.73,
        progress: this.caught / 3, seconds: wind - this.clock,
      }
    }
    if (this.phase === 'lost') {
      return { title, goal: 'The agreement blew into the street.', prompt: 'Retry chase', actionOnly: true }
    }
    if (this.phase === 'return') {
      return {
        title, goal: 'Bring all three pages back to Isaac.',
        destination: this.waypoint < 0 ? isaac : path[this.waypoint],
        direct: true, lift: 1.47, prompt: this.nearIsaac ? 'Hand over agreement' : undefined,
      }
    }
    const task: Objective = { title, goal: '', dialogue: true }
    if (this.crew.sound.speaking) return task
    if (this.phase === 'books') {
      const items = ['By the donation box', 'Middle stack', 'Next to the coffee']
      if (this.checked.has(0)) items[0] = 'Isaac’s copy'
      if (this.checked.has(1)) items[1] = 'Microdosing receipt'
      const question = this.checked.has(1) ? 'Isaac saw it under your coffee.' : 'Which stack did you bring?'
      task.choices = { selected: this.selected, items, meetup: { screen: 'books', question } }
      task.prompt = 'Check bookmark'
    } else if (this.phase === 'wire') {
      task.choices = {
        selected: this.selected, items: ['$500   ·   Keep $1,500', '$2,000   ·   Reinvest it all'],
        meetup: { screen: 'wire', question: 'How much will you invest in Isaac?' },
      }
      task.prompt = 'Commit'
    } else if (this.phase === 'post') {
      task.choices = { selected: 0, items: [], meetup: { screen: 'post', question: 'Miles Chen' } }
      task.prompt = 'Post'
    }
    return task
  }

  private startChase() {
    this.phase = 'gust'
    this.clock = 0
    this.crew.runner.travel(miles, parkYaw + 0.08)
    this.crew.runner.pose('idle')
    this.crew.sound.play('looseleaf', 0.74)
    this.say(20, 21)
  }

  private blowPages() {
    for (let i = this.caught; i < this.pages.length; i++) {
      const mesh = this.pages[i]
      const age = this.clock + (this.phase === 'chase' ? 1.21 : 0)
      const [x, z, duration] = flights[i]
      const flight = Math.max(0, age - (2 - i) * 0.1)
      if (!flight) continue
      const t = clamp(flight / duration, 0, 1)
      const progress = t * (1.43 - t * 0.43)
      const wave = age * (5.56 + i * 0.46) + i
      const across = mix(3.88, z, progress) + Math.sin(wave * 0.65) * 0.24
      const lift = smoothstep(0.1, 0.46, flight)
      const slide = smoothstep(0, 0.12, flight)
      const point = parkPoint(
        mix(bookmark.x + i * 0.005 - slide * 0.126, mix(7.46, x, progress), lift),
        mix(bookmark.z + slide * 0.12, across, lift),
      )
      const y = this.crew.city.ground(point) + 0.71 + 0.24 * Math.sin(wave)
        + 1.76 * smoothstep(0, 0.97, age) * (1 - smoothstep(1.1, 2.35, age))
      mesh.position.set(point.x, mix(this.stand.y + 0.001 + i * 0.0007, y, lift), point.z)
      mesh.scale.z = mix(0.025, 1, lift)
      mesh.rotation.set(mix(-Math.PI / 2, Math.sin(wave) * 0.94 - 0.7, lift),
        mix(-parkYaw + i * 0.026, age * 3.35 + i, lift), Math.sin(wave * 1.34) * 0.85 * lift, 'YXZ')
    }
  }

  private chase(dt: number) {
    const { sound, runner } = this.crew
    this.blowPages()
    const goal = this.pages[this.caught]
    this.walk(dt, goal.position)
    if (distance(runner.position, goal.position) < 1.61) {
      goal.visible = false
      this.caught++
      sound.play('catch', 0.83, 0.96 + 0.05 * this.caught)
      if (this.caught === this.pages.length) {
        this.phase = 'return'
        this.waypoint = path.length - 2
        runner.yawView = bearing(runner.position, path[this.waypoint])
        runner.lastLook = 2
        return
      }
    }
    if (this.clock >= wind) {
      for (const page of this.pages) page.visible = false
      this.phase = 'lost'
      this.mistake()
      sound.play('fail', 0.53)
      this.say(42)
    }
  }

  protected play(dt: number) {
    const { sound, runner, city } = this.crew
    const waiting = this.phase === 'chase' || this.phase === 'return' || this.phase === 'lost'
    const phone = this.phase === 'wire' || this.phase === 'post' || this.phase === 'feed'
    const browsing = this.phase === 'books'
    const talking = sound.line?.speaker
    if (this.phase === 'feed') this.contact.text(this.crew.assets)
    else this.contact.pose(talking === 'Isaac' ? 'talk' : 'idle')
    this.contact.yaw = turn(this.contact.yaw, bearing(isaac, browsing ? this.stand : runner.position), 6, dt)
    if (browsing) this.contact.attention = this.stand
    if (!waiting && this.phase !== 'gust') {
      const gesturing = talking === 'Miles' && !runner.rightGrip
      this.face(dt, browsing ? this.stand : this.job, phone ? 'text' : gesturing ? 'talk' : 'idle')
    }
    switch (this.phase) {
      case 'offer':
        if (!sound.speaking) this.phase = 'books'
        break
      case 'books':
        if (sound.speaking || !this.select(3)) break
        sound.play('page', 0.83)
        if (this.selected === 2) this.startChase()
        else {
          this.mistake()
          this.checked.add(this.selected)
          if (this.selected === 0) this.say(39, 41)
          else this.say(12, 19)
        }
        break
      case 'gust':
        this.blowPages()
        runner.place(city, parkPoint(6.04, mix(4.92, 5.76, smoothstep(0, 0.86, this.clock))),
          bearing(launch, path[0]))
        runner.locomotion(this.clock < 0.86 ? 1.15 : 0)
        runner.attention = this.pages[0].position
        if (this.clock >= 1.21) {
          this.phase = 'chase'
          this.clock = 0
          runner.lastLook = 2
        }
        break
      case 'chase':
        this.chase(dt)
        break
      case 'lost':
        runner.freeze(runner.yaw, dt)
        runner.pose('scratch')
        if (this.use) {
          sound.clear()
          this.stackPages()
          this.startChase()
        }
        break
      case 'return':
        if (this.waypoint >= 0 && distance(runner.position, path[this.waypoint]) < 3.3) this.waypoint--
        this.walk(dt, this.waypoint < 0 ? isaac : path[this.waypoint])
        if (this.nearIsaac && this.use) this.signOver()
        break
      case 'deal':
        if (this.contact.rightGrip) this.transfer()
        if (!sound.speaking) {
          this.phase = 'wire'
          this.selected = 0
          sound.play('buzz', 0.64)
        }
        break
      case 'wire':
        if (sound.speaking || !this.select(2)) break
        this.alternate = this.selected === 1
        if (this.alternate) this.say(31, 33)
        else this.say(29, 30)
        sound.play('ding', 0.65)
        this.phase = 'post'
        break
      case 'post':
        if (!sound.speaking && this.use) {
          sound.play('click', 0.64)
          this.phase = 'feed'
          this.say(34, 38)
        }
        break
      case 'feed':
        if (!sound.speaking) this.finish()
    }
  }

  override camera(camera: T.PerspectiveCamera) {
    if (this.status !== 'running' || ['return', 'chase', 'lost'].includes(this.phase)) return false
    const portrait = camera.aspect < 1
    const y = this.stand.y - bookStand.height
    const { sound } = this.crew
    const line = Number(sound.line?.audio.slice(-2))
    const drift = Math.sin(this.elapsed * 0.42) * 0.083
    if (line === 22) {
      return frameShot(camera, parkPoint(6.81, 6.74 - this.clock * 0.22), y + 1.57,
        parkPoint(6.85 + this.clock * 0.09, 4.84), y + 1.295, portrait ? 62 : 36)
    }
    if (this.phase === 'gust') {
      const t = smoothstep(0, 1.21, this.clock)
      const target = parkPoint(7.83 + t * 6.42, 3.93)
      return frameShot(camera, parkPoint(6.48 + t * 3.1, 5.37 + t * 2.95), y + 1.59, target, y + 1.15 + t * 1.22, portrait ? 62 : 43)
    }
    if ((this.phase === 'books' && !sound.speaking) || (line >= 8 && line <= 11) || line === 12 || line === 19) {
      const x = bookStand.x + (line === 19 ? 0.62 : 0)
      const zoom = this.phase === 'books' && !sound.speaking
      const aim = zoom ? bookOffsets[this.selected] : 0
      const eye = parkPoint(x + aim * 0.71, zoom || line === 12 || line === 19 ? 4.56 : 4.93)
      const focus = parkPoint(x + aim + (zoom && !portrait ? 0.26 : 0), 3.76)
      return frameShot(camera, eye, y + 1.184, focus, y + (portrait && zoom ? 0.78 : 0.945), portrait ? 56 : 34)
    }
    const screen = !sound.speaking && (this.phase === 'wire' || this.phase === 'post')
    if (screen && portrait) {
      return frameShot(camera, parkPoint(7.34, 6.27), y + 1.535, parkPoint(6.18, 4.9), y + 1.17, 51)
    }
    if (line < 3 || line === 25 || line === 35 || screen) {
      const eye = parkPoint(screen ? 7.24 : 6.84 + drift, screen ? 6.47 : 8.36)
      const target = parkPoint(screen ? 6.84 : 6.9, 4.8)
      return frameShot(camera, eye, y + 1.533, target, y + (screen ? 1.38 : 1.25), portrait ? 70 : 35)
    }
    const onIsaac = sound.line?.speaker === 'Isaac'
    const side = onIsaac ? 1 : -1
    const eye = parkPoint(6.9 - side * 0.679, 5.79 + drift)
    const target = parkPoint(6.9 + side * 0.69, 4.875)
    return frameShot(camera, eye, y + 1.57, target, y + 1.522, portrait ? 48 : 31)
  }
}
