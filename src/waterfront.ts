import * as T from 'three'
import type { Assets, Prop } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { Grove } from './groves'
import { distance, randomSource } from './math'
import type { Point } from './math'
import { label, Scenery } from './scenery'
import { roadPose } from './streets'

function warehouse(assets: Assets, pier: number, depth: number) {
  const root = new T.Group()
  const stone = new Scenery()
  const cream = 0xe6daad
  const roof = 0x8c8174
  stone.box([0, 3.8, -depth / 2], [32, 8.2, depth], roof)
  stone.box([0, 7.93, -depth / 2], [32.6, 0.23, depth + 0.54], 0x6e736f)
  stone.box([0, 8.83, -3], [33.4, 0.49, 7.2], 0xae9d7f)
  stone.box([0, 8.32, -3], [32.6, 0.68, 6.7], cream)
  stone.box([0, 9.58, -3], [10.8, 2.93, 7], cream)
  stone.box([0, 11.14, -3], [11.32, 0.37, 7.78], 0xc48c67)
  const front = assets.textures.portwall
  front.repeat.set(2, 1)
  const frontPanel = new T.Mesh(new T.PlaneGeometry(32.3, 8.2), new T.MeshStandardMaterial({ map: front }))
  frontPanel.receiveShadow = true
  frontPanel.position.set(0, 3.96, 0.055)
  root.add(frontPanel)
  const shed = assets.textures.piershed
  shed.repeat.set(10, 1)
  const sideWall = new T.Mesh(new T.PlaneGeometry(depth, 8.3), new T.MeshStandardMaterial({ map: shed }))
  sideWall.receiveShadow = true
  for (const sign of [-1, 1]) {
    const side = sideWall.clone()
    side.position.set(sign * 16.03, 3.74, -depth / 2)
    side.rotation.y = sign * Math.PI / 2
    root.add(side)
    for (let i = 0; i < 3; i++) {
      const x = (5.24 + 5.3 * i) * sign
      stone.box([x, 4.22, 0.13], [0.63, 8.4, 0.83], cream)
      stone.box([x, 7.56, 0.16], [0.84, 0.43, 1], 0xcbb99e)
      stone.box([x, 0.53, 0.24], [0.94, 1.36, 1.11], 0x9d9282)
    }
    for (let j = 0; j < 8; j++) {
      const z = -12 - j * depth / 8
      stone.box([sign * 16, 3.93, z], [0.64, 7.89, 0.72], cream)
      stone.box([sign * 11, 8.57, z], [4.4, 1.18, 6.2], 0x8e9d9a)
    }
  }
  const plaque = label(9.73, 1.91, 1024, (c, w, h) => {
    c.fillStyle = '#e6d6ad'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#183d40'
    c.textAlign = 'center'
    c.font = 'bold 124px Georgia, serif'
    c.fillText('P I E R   ' + pier, w / 2, 129)
    c.font = '700 36px Inter'
    c.fillText('P O R T   O F   S A N   F R A N C I S C O', w / 2, 181)
  })
  plaque.position.set(0, 9.73, 0.52)
  root.add(stone.build(), plaque)
  return root
}

export class Waterfront {
  readonly root = new T.Group()
  private ferry: T.Group
  private center: Point

  constructor(assets: Assets, city: City, collision: Collision, leaves: T.Material) {
    const road = city.streets.get('12556202')!
    this.center = road.sample(219)
    const { root } = this
    const props = new Scenery()
    const trees = new Grove()
    const random = randomSource(1932)
    const at = (s: number, across: number) => roadPose(road, s, across)
    const add = (name: Prop, size: number, s: number, across: number, rotation: number, width: number, length = width) => {
      const p = at(s, across)
      const prop = assets.object(name, size, true)
      prop.position.set(p.x, city.ground(p), p.z)
      prop.rotation.y = rotation - p.yaw
      root.add(prop)
      collision.objects.add({ ...p, radius: width, halfLength: length })
    }
    for (const [s, pier, depth] of [[177, 19, 161], [280, 23, 145]]) {
      const building = warehouse(assets, pier, depth)
      const front = at(s, 26)
      building.rotation.y = -front.yaw - Math.PI / 2
      building.position.set(front.x, city.ground(front), front.z)
      root.add(building)
      collision.objects.add({ ...at(s, 26 + depth / 2), radius: depth / 2 + 0.4, halfLength: 16.2 })
    }
    for (let i = 0; i < 24; i++) {
      const s = 33 + i * 16.18
      const p = at(s, 14.8)
      const y = city.ground(p)
      trees.tree(city, { ...p, height: 10.4 + random() * 3.9, kind: 3 }, true)
      props.box([p.x, y, p.z], [1.71, 0.095, 1.71], '#766956', -p.yaw)
      collision.objects.add({ ...p, radius: 0.24, halfLength: 0.24 })
      if (i % 2 === 0) {
        add('lamp', 5.4, s + 4.83, 12.65, 0, 0.17)
        add('bin', 1.06, s + 7.5, 14.1, 0, 0.33)
        add('bench', 1.08, s + 9, 16.35, Math.PI / 2, 0.38, 0.78)
      } else {
        add('bike', 1.07, s + 0.31, 15.29, 0, 0.21, 0.86)
      }
      if (i % 3 === 0 && i !== 21) add('hydrant', 0.85, s + 3.57, 9.87, 0, 0.22)
    }
    for (const s of [119, 228, 346]) {
      const boat = assets.object('trawler', 12.4)
      const dock = at(s, s === 228 ? 108 : 65)
      boat.rotation.y = s * 1.78
      boat.position.set(dock.x, -0.95, dock.z)
      root.add(boat)
    }
    this.ferry = assets.object('ferry', 28)
    root.add(props.build(), trees.build(assets, leaves, true), this.ferry)
  }

  update(p: Point, time: number) {
    this.root.visible = distance(p, this.center) < 1150
    if (!this.root.visible) return
    const leg = time * 0.023
    const x = Math.sin(leg)
    this.ferry.position.set(4940 + 264 * x, -1.72 + 0.17 * Math.sin(time), -5150 + 336 * x)
    this.ferry.rotation.y = -0.905 + (Math.cos(leg) < 0 ? Math.PI : 0)
    this.ferry.rotation.z = Math.sin(1.42 * time) * 0.013
  }
}
