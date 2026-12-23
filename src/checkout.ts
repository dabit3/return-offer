import * as T from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import { checkout } from './dialogue'
import { stalls } from './market'
import { offset, smoothstep, type Point } from './math'
import { contact } from './actors'
import { label, Scenery } from './scenery'

const name = 'Tip of the Cap Table'
const buttons = ['No tip', 'Yes, I’m sure', 'Decline equity']

function counter() {
  const table = new Scenery()
  for (const x of [-0.44, 0.44]) {
    for (const z of [-0.22, 0.22]) {
      table.box([x, 0.456, z], [0.056, 0.91, 0.056], '#805438')
    }
    table.box([x, 0.18, 0], [0.033, 0.087, 0.48], '#946740')
  }
  for (let i = -1; i <= 1; i++) {
    table.box([0, 0.917, i * 0.201], [1.02, 0.044, 0.198], i ? '#c29366' : '#c5986f')
  }
  for (const z of [-0.24, 0.24]) table.box([0, 0.81, z], [0.91, 0.18, 0.035], '#885d39')
  table.cylinder([0, 0.95, 0], 0.113, 0.021, '#22252b')
  table.cylinder([0, 1.015, 0], 0.014, 0.11, '#45464b')
  for (const x of [-0.37, 0.37]) {
    table.box([x, 0.95, 0], [0.226, 0.022, 0.45], '#97582d')
    for (const side of [-1, 1]) {
      table.box([x, 0.988, 0.228 * side], [0.233, 0.092, 0.012], '#b5804e')
      table.box([x + side * 0.109, 0.988, 0], [0.012, 0.092, 0.45], '#c18f54')
      for (let i = -1; i <= 1; i++) {
        const dx = x + side * 0.05, dz = i * 0.139
        const skin = i === side ? '#424025' : '#495921'
        table.sphere([dx, 1.004, dz], [0.048, 0.044, 0.058], skin)
        table.sphere([dx, 1.014, dz + side * 0.043], [0.035, 0.034, 0.037], skin)
      }
    }
  }
  const root = table.build()
  const sign = label(0.78, 0.145, 768, (ctx, width, height) => {
    ctx.fillStyle = '#214731'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#fff3cc'
    ctx.font = 'italic bold 72px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.fillText('Fallbrook Avocados', 384, 96)
  })
  sign.position.set(0, 0.807, 0.26)
  root.add(sign, contact(1.6, 0.92, 0.88))
  return root
}

function register() {
  const tablet = new Scenery()
  tablet.box([0, 0, 0], [0.387, 0.257, 0.022], '#999fa4')
  tablet.box([0, 0, 0.011], [0.385, 0.256, 0.006], '#08090c')
  tablet.sphere([0, 0.121, 0.014], [0.003, 0.003, 0.001], '#515a72')
  const root = tablet.build()
  const screen = label(0.351, 0.222, 1024, ctx => {
    ctx.fillStyle = '#f8f7f0'
    ctx.fillRect(0, 0, 1024, 648)
    ctx.fillStyle = '#122d24'
    ctx.font = 'bold 34px Inter'
    ctx.fillText('Fallbrook Avocados', 48, 69)
    ctx.fillText('$8.00', 863, 69)
    ctx.fillRect(48, 104, 928, 2)
    ctx.textAlign = 'center'
    ctx.font = 'bold 68px Inter'
    ctx.fillText('Add a tip?', 512, 207)
    for (const [i, percent] of [20, 25, 30].entries()) {
      const x = 194 + 318 * i
      ctx.fillStyle = '#16513e'
      ctx.beginPath()
      ctx.roundRect(x - 146, 255, 292, 159, 16)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 64px Inter'
      ctx.fillText(percent + '%', x, 332)
      ctx.font = '500 30px Inter'
      ctx.fillText('of your company', x, 384)
    }
    ctx.fillStyle = '#c5c9bc'
    ctx.fillRect(48, 478, 928, 111)
    ctx.fillStyle = '#262b28'
    for (const [y, dir] of [[450, 1], [615, -1]]) {
      ctx.beginPath()
      ctx.moveTo(493, y)
      ctx.lineTo(531, y)
      ctx.lineTo(512, y + dir * 23)
      ctx.fill()
    }
  })
  screen.position.z = 0.0142
  screen.material.emissiveMap = screen.material.map
  screen.material.emissive.setScalar(0.48)
  screen.receiveShadow = false
  root.add(screen)
  const choices = buttons.map(text => {
    const button = label(0.101, 0.034, 384, (ctx, width, height) => {
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.roundRect(0, 0, width, height, 18)
      ctx.fill()
      ctx.fillStyle = '#0d1916'
      ctx.textAlign = 'center'
      ctx.font = 'bold 46px Inter'
      ctx.fillText(text, width / 2, 81, width - 30)
    })
    button.position.set(0, -0.0716, 0.0148)
    button.receiveShadow = false
    button.visible = false
    root.add(button)
    return button
  })
  return { root, choices }
}

export class Checkout extends Assignment {
  private tablet = register()
  private stand: Point
  private yaw: number
  private phase: 'intro' | 'confirm' | 'bag' | 'equity' = 'intro'
  private stage = 0

  constructor(crew: Crew) {
    const avocado = stalls(crew.city)[0]
    const { yaw } = avocado
    const stand = offset(avocado, yaw, -2.51, 0.48)
    super(crew, {
      id: 'tip', name, area: 'Ferry Plaza', type: 'gig', yaw, ...offset(stand, yaw, 0.65, 0.11),
      payout: 8, result: 'Lunch expensed', brief: 'Buy an avocado without giving away 20% of your company.',
    }, 'juno', checkout, 'mission', ['decline', 'ding', 'paperbag'])
    this.stand = stand
    this.yaw = yaw
    const table = counter()
    table.position.set(stand.x, crew.city.ground(stand), stand.z)
    table.rotation.y = -yaw
    this.tablet.root.position.y = 1.135
    table.add(this.tablet.root)
    this.site.add(table)
    crew.collision.objects.add({ ...stand, yaw, radius: 0.51, halfLength: 0.302 })
    this.screen(0, 0)
  }

  override get spawn() {
    return { ...offset(this.stand, this.yaw, -0.74, -0.07), yaw: this.yaw }
  }

  protected begin() {
    this.stage = 0
    this.clock = 0
    this.phase = this.failedBefore ? 'confirm' : 'intro'
    if (this.phase === 'intro') this.say(1, 5)
    this.screen(0, this.phase === 'confirm' ? 1 : 0)
  }

  private get hit() {
    return Math.abs(this.tablet.choices[this.stage].position.x) < 0.0505
  }

  protected override get interactive() {
    return this.phase === 'confirm'
  }

  protected get task(): Objective {
    if (this.phase === 'intro') return { title: name, goal: 'Buy an avocado.' }
    if (this.phase === 'bag') return { title: name, goal: 'Collect the receipt.' }
    if (this.phase === 'equity') return { title: name, goal: 'Check the receipt.' }
    return {
      title: name, goal: 'Press when the button turns green.', progress: this.stage / buttons.length,
      prompt: buttons[this.stage] + '   ·   ' + (this.stage + 1) + ' / ' + buttons.length,
    }
  }

  private screen(t: number, flip = 1) {
    const { root, choices } = this.tablet
    root.rotation.set(-0.49, Math.PI * (1 - flip), 0, 'YXZ')
    for (const [i, button] of choices.entries()) button.visible = i === this.stage
    const button = choices[this.stage]
    button.position.x = 0.107 * Math.cos(t * (2.16 + this.stage * 0.76)) * (this.stage === 1 ? -1 : 1)
    button.material.color.set(this.hit ? '#4bf791' : '#ffffff')
    button.material.emissive.set(this.hit ? '#11753b' : '#555555')
  }

  protected play(dt: number) {
    const { sound } = this.crew
    const line = sound.line?.audio
    const talks = sound.line?.speaker === 'Vendor'
    this.contact.pose(talks ? 'talk' : 'idle')
    const confused = line === 'checkout04' || line === 'checkout07'
    this.face(dt, this.contact.position, confused ? 'shrug' : line === 'checkout02' ? 'talk' : 'idle')
    if (this.phase === 'intro') {
      this.screen(Math.max(0, this.clock - 9.36), smoothstep(2.6, 3.72, this.clock))
      if (!sound.speaking) {
        this.phase = 'confirm'
        this.clock = 0
        this.screen(0)
      }
    } else if (this.phase === 'confirm') {
      // Judge the button the player actually saw on the preceding frame.
      if (this.use && this.clock > 0.18) {
        this.clock = 0
        if (!this.hit) {
          this.phase = 'equity'
          sound.play('decline')
          this.say(9)
          return
        }
        sound.play('ding', 0.66, 1 + this.stage * 0.18)
        if (this.stage === buttons.length - 1) {
          this.phase = 'bag'
          sound.play('paperbag')
          this.say(6, 8)
          return
        }
        this.stage++
      }
      this.screen(this.clock)
    } else if (!sound.speaking) {
      if (this.phase === 'bag') this.finish()
      else this.fail('You tipped 20% of the company.')
    }
  }

  override camera(cam: T.PerspectiveCamera) {
    const { runner, sound } = this.crew
    const floor = runner.position.y
    const line = sound.line?.audio
    const at = (forward: number, side = 0) => offset(this.stand, this.yaw, forward, side)
    if (this.status !== 'running') return false
    if (this.phase === 'confirm' || line === 'checkout02' || line === 'checkout04') {
      const lens = 2 * Math.atan(Math.max(0.345, 0.38 / cam.aspect))
      return frameShot(cam, at(-0.53, 0.012), floor + 1.445, this.stand, floor + 1.143, T.MathUtils.radToDeg(lens))
    }
    if (this.phase === 'intro' && this.clock < 3.82) {
      const drift = smoothstep(0, 3.82, this.clock)
      return frameShot(cam, at(-1.56 + drift * 0.56, -2.34 + drift * 0.75), floor + 1.38,
        at(0.02, 0.03), floor + 1.29, 44)
    }
    if (line === 'checkout07' || this.phase === 'equity' && this.clock > 1.94) {
      return frameShot(cam, at(0.5, 0.54), floor + 1.46, runner.position, floor + 1.52, 37)
    }
    const close = line === 'checkout05' || line === 'checkout08'
    return frameShot(cam, at(-0.77, 0.44), floor + 1.53, this.contact.position, floor + 1.423, close ? 27 : 39)
  }
}
