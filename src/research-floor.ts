import * as T from 'three'
import type { Assets } from './assets'
import { label, Scenery } from './scenery'

export const lab = { x: 4588.5, z: -2870, y: 10.92 }
export const sockets = [
  { x: -3.02, z: 1.9, name: 'Weights' },
  { x: 3.02, z: -0.5, name: 'Evals' },
  { x: -3.02, z: -4.4, name: 'Relays' },
]

function screen(width: number, height: number, paint: Parameters<typeof label>[3]) {
  const display = label(width, height, width > 4 ? 1536 : 576, paint)
  display.material.emissiveMap = display.material.map
  display.material.emissive.setRGB(0.72, 0.83, 1)
  return display
}

function statusBoard(headline: string, status: string, approved: boolean) {
  return screen(7.52, 2.64, (c, w, h) => {
    const tint = approved ? '#f39171' : '#73f9d3'
    c.fillStyle = '#081622'
    c.fillRect(0, 0, w, h)
    c.fillStyle = tint
    c.font = '700 54px Inter'
    c.fillText('Parallax Research', 76, 94)
    c.font = '500 34px "IBM Plex Mono"'
    c.fillText('ALL HANDS   /   LIVE', w - 475, 92)
    c.fillRect(77, 141, w - 154, 3)
    c.font = '800 147px "Barlow Condensed"'
    c.fillStyle = '#f0fbff'
    c.fillText(headline, 68, 325, w - 140)
    c.font = '500 41px "IBM Plex Mono"'
    c.fillStyle = tint
    c.fillText(status, 76, 452, w - 150)
  })
}

function terminal(name: string, id: number) {
  const root = new T.Group()
  const frame = new Scenery()
  frame.box([0, 0.54, 0], [0.59, 1.08, 0.37], '#253748')
  frame.box([0, 0.06, 0], [0.8, 0.12, 0.55], '#171e26')
  frame.box([0, 1.36, 0], [0.9, 0.62, 0.18], '#13191e', 0, -0.15)
  const display = screen(0.84, 0.54, (c, w, h) => {
    c.fillStyle = '#10283f'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#73f9d3'
    c.font = '500 49px "IBM Plex Mono"'
    c.fillText('TEST  0' + (id + 1), 42, 83)
    c.fillRect(42, 108, 491, 3)
    c.fillStyle = '#fff'
    c.font = '800 130px "Barlow Condensed"'
    c.fillText(name.toUpperCase(), 36, 263)
  })
  display.position.set(0, 1.377, 0.094)
  display.rotation.x = -0.15
  const lamp = new T.Mesh(new T.BoxGeometry(0.48, 0.063, 0.05), new T.MeshBasicMaterial())
  lamp.position.set(0, 0.9, 0.19)
  root.add(frame.build(), display, lamp)
  return { root, lamp }
}

export function researchFloor(assets: Assets) {
  const room = new T.Group()
  room.position.set(lab.x, lab.y, lab.z)
  const shell = new Scenery()
  const lights = new Scenery()
  shell.box([0, -0.16, 0], [14, 0.28, 22], '#424c58')
  shell.box([0, 4.94, 0], [14, 0.25, 22], '#243644')
  shell.box([0, 2.45, 10.96], [14, 5, 0.1], '#354454')
  shell.box([0, 2.45, -9.12], [14, 5, 0.25], '#1a2131')
  const mat = assets.textures.datafloor
  mat.repeat.set(10, 16)
  const floor = new T.Mesh(new T.PlaneGeometry(14, 22), new T.MeshStandardMaterial({
    map: mat, roughness: 0.53, metalness: 0.35, color: 0xc9e3ff,
  }))
  floor.receiveShadow = true
  floor.rotation.x = -Math.PI / 2
  room.add(floor)
  const rack = assets.object('server', 2.47, true)
  for (const side of [-1, 1]) {
    shell.box([side * 6.68, 2.4, 0], [0.18, 5, 22], '#132235')
    shell.box([side * 2.66, 0.003, 0], [0.065, 0.009, 18], '#eeae3d')
    for (let y = 0; y < 4; y++) {
      shell.box([side * (3.7 + y * 0.19), 3.36, 0], [0.1, 0.15, 22], y === 0 ? '#ed7620' : '#4a748e')
    }
    for (let i = 0; i < 15; i++) {
      const z = -7.9 + i * 1.21
      const unit = rack.clone()
      unit.rotation.y = side < 0 ? 0 : Math.PI
      unit.position.set(side * 3.95, 0, z)
      room.add(unit)
      shell.box([side * 3.95, 2.55, z], [1.12, 0.23, 1.21], '#26353c')
      for (let j = 0; j < 9; j++) {
        lights.box([side * 3.45, 0.3 + j * 0.23, z + 0.44], [0.03, 0.019, 0.047],
          (i + j * 2) % 8 ? 0x26f9e2 : 0xff7d25)
      }
      lights.box([side * 3.37, 2.54, z], [0.05, 0.047, 0.96], 0x44deef)
      if (i % 2 === 0) {
        shell.box([0, 4.32, z], [13.31, 0.42, 0.37], '#213041')
        lights.box([side * 2.19, 4.07, z], [3.3, 0.098, 0.24], 0xd6faff)
        shell.box([side * 4.85, 2.17, z], [0.36, 4.35, 0.38], '#7e8c99')
      }
    }
    for (const z of [-5.5, 4]) {
      const lamp = new T.PointLight(side === 1 ? 0x88e3ff : 0xffe4ca, 21, 9.8, 1.6)
      lamp.position.set(side * 1.87, 3.42, z)
      room.add(lamp)
    }
  }
  shell.box([0, 2.34, -8.81], [7.83, 2.86, 0.26], '#0d1721')
  const boards = [
    statusBoard('MODEL RELEASE', 'PXL-5    /    AWAITING TESTS', false),
    statusBoard('RUNNING EVALUATION', 'TASK    /    MINIMIZE PAYROLL', false),
    statusBoard('CHIEF EXECUTIVE OFFICER', 'RECOMMENDATION    /    REMOVE POSITION', true),
    statusBoard('OFFBOARDING COMPLETE', 'BADGE REVOKED    /    EFFECTIVE IMMEDIATELY', true),
    statusBoard('ROLLBACK COMPLETE', 'RESTORED    /    LAST KNOWN GOOD CEO', false),
  ]
  for (const board of boards) {
    board.position.set(0, 2.34, -8.658)
    room.add(board)
  }
  const terminals = sockets.map(({ x, z, name }, i) => {
    const unit = terminal(name, i)
    unit.root.position.set(x, 0, z)
    unit.root.rotation.y = -Math.sign(x) * 1.35
    room.add(unit.root)
    return unit
  })
  room.add(shell.build(), lights.build(new T.MeshBasicMaterial(), false))
  return { room, boards, terminals }
}
