import * as T from 'three'
import { laptop } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Point } from './math'
import { label, Scenery } from './scenery'

export class MeetingAgent {
  readonly root = new T.Group()
  readonly computer = laptop()
  private screen = new T.Group()
  private eyes = new T.Group()
  private voice: T.Mesh[] = []
  private mute = label(0.49, 0.11, 416, (c, w, h) => {
    c.fillStyle = '#dc443a'
    c.fillRect(0, 0, w, h)
    c.font = '700 54px "IBM Plex Mono"'
    c.textAlign = 'center'
    c.fillStyle = '#fff'
    c.fillText('MUTED', w / 2, 65)
  })

  constructor(assets: Assets) {
    const base = assets.object('cart', 0.91)
    base.rotation.y = Math.PI / 2
    const body = new Scenery()
    body.cylinder([0, 0.856, -0.018], 0.037, 0.43, '#384146')
    body.cylinder([0, 0.985, -0.018], 0.048, 0.046, '#1b2128')
    body.box([0, 1.26, 0], [0.731, 0.512, 0.084], '#10131c')
    body.box([0, 1.26, -0.045], [0.698, 0.47, 0.012], '#0a1e31')
    body.sphere([0, 1.504, -0.044], [0.008, 0.008, 0.005], '#525965')
    body.sphere([0, 1.504, -0.048], [0.006, 0.006, 0.002], '#102644')
    body.box([0, 0.785, 0.15], [0.48, 0.048, 0.31], '#202632')
    this.computer.position.set(0, 0.821, 0.152)
    const name = label(0.654, 0.26, 512, (c, w, h) => {
      c.fillStyle = '#f8b331'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#15181c'
      c.font = '800 101px "Barlow Condensed"'
      c.textAlign = 'center'
      c.fillText('MILES', w / 2, 108)
      c.font = '500 44px "IBM Plex Mono"'
      c.fillText('ENGINEERING', w / 2, 170)
    })
    name.position.set(0, 1.26, 0.044)
    const light = new T.MeshBasicMaterial({ color: new T.Color(0.13, 1.94, 1.48) })
    for (const side of [-1, 1]) {
      const eye = new T.Mesh(new T.CapsuleGeometry(0.032, 0.074, 5, 12), light)
      eye.position.x = side * 0.133
      this.eyes.add(eye)
    }
    this.eyes.position.y = 0.049
    for (let i = -5; i <= 5; i++) {
      const bar = new T.Mesh(new T.BoxGeometry(0.022, 0.089, 0.006), light)
      bar.position.set(0.031 * i, -0.121, 0)
      this.voice.push(bar)
      this.screen.add(bar)
    }
    this.mute.position.set(0, -0.114, -0.008)
    this.mute.rotation.y = Math.PI
    this.screen.position.set(0, 1.26, -0.054)
    this.screen.add(this.mute, this.eyes)
    this.root.add(base, body.build(), name, this.screen, this.computer)
  }

  place(city: City, pos: Point, yaw: number) {
    this.root.position.set(pos.x, city.ground(pos) + 0.015, pos.z)
    this.root.rotation.y = -yaw
  }

  update(time: number, talking: boolean, muted = false) {
    this.screen.visible = this.computer.visible
    this.eyes.scale.y = time % 3.7 < 0.113 ? 0.1 : 1
    this.mute.visible = muted
    for (const [i, bar] of this.voice.entries()) {
      bar.visible = !muted
      bar.scale.y = talking ? 0.36 + Math.abs(Math.sin(time * 13 + i)) * (1.3 - Math.abs(i - 5) / 5) : 0.16
      bar.position.y = -0.128 + 0.0015 * (i - 5) ** 2
    }
  }
}
