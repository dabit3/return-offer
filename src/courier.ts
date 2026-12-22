import * as T from 'three'
import { contact } from './actors'
import type { Assets } from './assets'
import { label, Scenery } from './scenery'

const messages = {
  airport: ['SFO   T2', '#70fbd4'],
  ferryDispatch: ['#482', '#ffdb58'],
  ferryDelivered: ['#481', '#ffdb58'],
  pilotDispatch: ['#204', '#ffcf4b'],
  keynote: ['H-204', '#ffcf4b'],
  keynoteCopy: ['H-204', '#c8b5ff'],
  warning: ['SCAN', '#ffcf4b'],
  scanning: ['FREEZE', '#ff5a4a'],
  escape: ['HUMAN!', '#ff5a4a'],
  locked: ['2FA', '#ffc14f'],
  call: ['CALLING', '#95dcff'],
  verified: ['VERIFIED', '#70fbd4'],
}

type Signal = keyof typeof messages

function handset() {
  const frame = new Scenery()
  frame.box([0, 0, 0], [0.097, 0.191, 0.014], 0x11151b)
  frame.box([0.049, 0.036, 0], [0.003, 0.029, 0.009], 0x929493)
  const phone = frame.build()
  const screen = label(0.09, 0.184, 384, (c, w, h) => {
    const background = c.createLinearGradient(0, 0, w, h)
    background.addColorStop(0, '#204f64')
    background.addColorStop(1, '#091422')
    c.fillStyle = background
    c.fillRect(0, 0, w, h)
    c.textAlign = 'center'
    c.fillStyle = '#cccfd6'
    c.font = '500 26px Inter'
    c.fillText('Incoming call', w / 2, 102)
    c.fillStyle = 'white'
    c.font = '700 58px Inter'
    c.fillText('Miles', w / 2, 174)
    c.fillStyle = '#5b8397'
    c.beginPath()
    c.arc(w / 2, 348, 93, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = 'white'
    c.font = 'bold 95px Inter'
    c.fillText('M', w / 2, 382)
    c.font = '500 25px Inter'
    for (const x of [94, w - 94]) {
      c.fillStyle = x < w / 2 ? '#e84f45' : '#36ca72'
      c.beginPath()
      c.arc(x, 615, 52, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = 'white'
      c.fillText(x < w / 2 ? 'Decline' : 'Accept', x, 707)
      c.strokeStyle = 'white'
      c.lineWidth = 11
      c.beginPath()
      c.arc(x, 615, 22, 0.2, Math.PI - 0.2, x < w / 2)
      c.stroke()
    }
  })
  screen.position.z = 0.0075
  screen.material.emissiveMap = screen.material.map
  screen.material.emissive.setScalar(0.81)
  phone.add(screen)
  return { phone, screen }
}

export class Courier {
  root = new T.Group()
  bag: T.Group
  private mobile = handset()
  private pole = new T.Group()
  private light = new T.MeshBasicMaterial()
  private display = label(0.58, 0.193, 480, () => {})
  private scan = new T.Mesh(new T.PlaneGeometry(7, 0.16), new T.MeshBasicMaterial({
    transparent: true, opacity: 0.72, depthWrite: false, blending: T.AdditiveBlending,
  }))
  private message?: Signal

  constructor(assets: Assets) {
    const body = assets.object('cart', 1.06)
    body.rotation.y = Math.PI / 2
    const trim = new Scenery()
    trim.box([0, 0.567, 0.523], [0.635, 0.245, 0.041], 0x1b262e)
    trim.box([0, 0.859, 0], [0.55, 0.05, 0.51], 0x2d3435)
    trim.cylinder([-0.292, 1.127, 0.27], 0.009, 0.61, 0x141719)
    this.pole.position.set(-0.292, 1.43, 0.27)
    const flag = label(0.273, 0.16, 256, (c, w, h) => {
      c.fillStyle = '#ff5319'
      c.beginPath()
      c.moveTo(w, 0)
      c.lineTo(w, h)
      c.lineTo(0, h / 2)
      c.fill()
      c.fillStyle = '#fff'
      c.font = 'italic 800 76px "Barlow Condensed"'
      c.fillText('b.it', 140, 99)
    })
    flag.material.side = T.DoubleSide
    flag.position.set(-0.136, -0.1, 0)
    this.pole.add(flag)
    this.bag = assets.object('parcel', 0.49, true)
    this.bag.rotation.y = -Math.PI / 2
    this.bag.position.set(-0.054, 0.883, 0)
    this.mobile.phone.position.set(0.147, 0.991, 0.098)
    this.mobile.phone.rotation.x = -0.24
    const lights = new Scenery()
    lights.box([0, 0.389, 0.523], [0.61, 0.032, 0.024], 0xffffff)
    lights.sphere([-0.292, 1.438, 0.27], [0.033, 0.031, 0.033], 0xffffff)
    const badges = label(0.64, 0.238, 512, (c, w, h) => {
      c.fillStyle = '#183232'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#e4fc50'
      c.font = 'italic 800 118px "Barlow Condensed"'
      c.fillText('burrito.it', 50, 117)
      c.fillStyle = '#fff'
      c.font = '500 20px "IBM Plex Mono"'
      c.fillText('AUTONOMOUS LUNCH DELIVERY', 60, 157)
    })
    for (const sign of [-1, 1]) {
      const sticker = badges.clone()
      sticker.position.set(0.389 * sign, 0.593, 0)
      sticker.rotation.y = sign * Math.PI / 2
      this.root.add(sticker)
    }
    this.display.position.set(0, 0.567, 0.545)
    this.display.material.emissiveMap = this.display.material.map
    this.display.material.emissive.setScalar(0.75)
    this.scan.rotation.x = -Math.PI / 2
    this.root.add(body, trim.build(), this.bag, this.pole, this.display, this.mobile.phone,
      lights.build(this.light, false), this.scan, contact(1.32, 1.57, 0.91))
  }

  signal(message: Signal) {
    if (message === this.message) return
    this.message = message
    const [text, color] = messages[message]
    const map = this.display.material.map!
    const canvas = map.image as HTMLCanvasElement
    const c = canvas.getContext('2d')!
    c.fillStyle = '#08151a'
    c.fillRect(0, 0, canvas.width, canvas.height)
    c.fillStyle = color
    c.font = '500 97px "IBM Plex Mono"'
    c.textAlign = 'center'
    c.fillText(text, canvas.width / 2, 115, canvas.width - 18)
    map.needsUpdate = true
    this.light.color.set(color).multiplyScalar(2.2)
    this.scan.material.color.copy(this.light.color)
    this.scan.visible = message === 'scanning' || message === 'warning'
    this.mobile.screen.visible = message === 'call'
  }

  animate(time: number, speed: number, sweep: number) {
    const ringing = this.message === 'call'
    this.mobile.phone.rotation.z = ringing ? 0.058 * Math.sin(time * 122) : 0
    this.pole.rotation.y = Math.sin(time * 23) * 0.1 + Math.min(1, speed * 0.21)
    this.scan.position.set(0, 0.082, 0.7 + sweep * 9)
  }
}
