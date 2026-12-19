import * as T from 'three'
import type { Assets, Character } from './assets'
import { Street, type City } from './city'
import type { Site } from './landmarks'
import { offset, randomSource } from './math'
import { label, paintedSurface } from './scenery'

export function ferryClock(group: T.Group, site: Site) {
  const tower = site.models.find(([model]) => model === 'ferryclock')!
  const [, x, base, z, width, height, , yaw] = tower
  const face = paintedSurface(512, 512, (ctx, w, h) => {
    ctx.translate(w / 2, h / 2)
    const radial = ctx.createRadialGradient(0, 0, 107, 0, 0, 247)
    radial.addColorStop(0, '#fffdf1')
    radial.addColorStop(0.9, '#ece8d9')
    radial.addColorStop(1, '#958b7c')
    ctx.fillStyle = radial
    ctx.beginPath()
    ctx.arc(0, 0, 250, 0, 2 * Math.PI)
    ctx.fill()
    ctx.strokeStyle = ctx.fillStyle = '#252123'
    ctx.lineWidth = 11
    ctx.stroke()
    for (let i = 0; i < 60; i++) {
      ctx.fillRect(-2, -236, 4, i % 5 ? 11 : 18)
      ctx.rotate(Math.PI / 30)
    }
    ctx.font = 'bold 54px Georgia, serif'
    ctx.textAlign = 'center'
    for (const digit of ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']) {
      ctx.fillText(digit, 0, -164)
      ctx.rotate(Math.PI / 6)
    }
  })
  face.emissiveMap = face.map
  face.emissive.setScalar(0.35)
  const dial = new T.PlaneGeometry(8.65, 8.65)
  const bronze = new T.MeshStandardMaterial({ color: 0x241e18, roughness: 0.54 })
  const short = new T.BoxGeometry(0.29, 3.1, 0.12).translate(0, 1.08, 0.12)
  const long = new T.BoxGeometry(0.19, 4.14, 0.15).translate(0, 1.48, 0.26)
  const hands: { hour: T.Mesh, minute: T.Mesh }[] = []
  for (let i = 0; i < 4; i++) {
    const angle = yaw + i * Math.PI / 2
    const clock = new T.Mesh(dial, face)
    clock.position.set(x + Math.sin(angle) * width * 0.458, base + height * 0.599, z + Math.cos(angle) * width * 0.458)
    clock.rotation.y = angle
    const hour = new T.Mesh(short, bronze)
    const minute = new T.Mesh(long, bronze)
    clock.add(hour, minute)
    group.add(clock)
    hands.push({ hour, minute })
  }
  return (time: number) => {
    const minutes = 17 * 60 + 8 + time / 60
    for (const pair of hands) {
      pair.minute.rotation.z = -Math.PI * minutes / 30
      pair.hour.rotation.z = pair.minute.rotation.z / 12
    }
  }
}

const farms = [
  ['FALLBROOK', 'AVOCADOS', 'Hass  •  $8 ea'],
  ['ORCHARD', 'APPLES', 'Honeycrisp  •  $4/lb'],
  ['MISSION FIG', 'FIGS', '2 lbs for $8'],
  ['PACIFIC', 'PEACHES', 'Picked this morning'],
  ['FRESNO', 'ORANGES', 'Local navels'],
  ['GOLDEN GATE', 'PEARS', 'Bartlett  •  $3/lb'],
  ['SUNSET', 'LEMONS', 'Organic  •  $2 ea'],
  ['HALF MOON', 'APRICOTS', 'Free sample'],
]

export function stalls(city: City) {
  const site = city.sites.find(site => site.name === 'Farmers Market')!
  return site.models.filter(([name]) => name === 'marketstall').map(([, x, , z, , , , yaw]) =>
    ({ x, z, yaw: 1.5 * Math.PI - yaw }))
}

// Use short paths perpendicular to the tables so shoppers can step aside.
export function marketCrowd(city: City) {
  const tables = stalls(city)
  const positions: [Character, number, number, number, number, string][] = [
    ['carmen', 3, 1.93, 0.41, 0.16, 'idle'],
    ['mei', 1, 1.86, -0.82, 2.51, 'talk'],
    ['toni', 1, 2.84, 0.09, -0.62, 'idle'],
    ['nik', 5, 2.2, 0.44, 0.23, 'idle'],
    ['dev', 2, 2.36, 1.06, -0.57, 'phone'],
    ['joy', 6, 2.3, 0.73, -0.35, 'idle'],
    ['isaac', 4, 1.95, 0.65, -2.56, 'talk'],
    ['asha', 4, 2.86, -0.17, 0.73, 'idle'],
    ['lou', 7, 2.19, -0.45, 0.44, 'text'],
  ]
  const shoppers = new Map(positions.map(([name, index, front, side, angle, pose], i) => {
    const table = tables[index]
    const p = offset(table, table.yaw, -front, side)
    const ends = [-8, 8].flatMap(forward => {
      const end = offset(p, table.yaw, forward)
      return [end.x * 4, end.z * 4]
    })
    const line = new Street(['stall' + i, 'Ferry Plaza', 'Embarcadero', 7, 12, 14, 0, ...ends])
    return [name, { ...p, line, yaw: table.yaw + angle, pose }] as const
  }))
  return { center: tables[0], shoppers }
}

export function market(group: T.Group, site: Site, assets: Assets, city: City) {
  let index = 0
  for (const [model, x, y, z, width, height, , yaw] of site.models) {
    if (model !== 'marketstall') continue
    const [farm, fruit, copy] = farms[index++ % farms.length]
    const board = label(1.18, 0.82, 512, (ctx, w, h) => {
      ctx.fillStyle = '#252f29'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#a57a50'
      ctx.lineWidth = 18
      ctx.strokeRect(0, 0, w, h)
      ctx.textAlign = 'center'
      ctx.fillStyle = '#e6dfc8'
      ctx.font = 'italic bold 46px Georgia, serif'
      ctx.fillText(farm, w / 2, h * 0.28)
      ctx.font = 'bold 72px Georgia, serif'
      ctx.fillStyle = '#ffc26a'
      ctx.fillText(fruit, w / 2, h * 0.56, w * 0.87)
      ctx.fillStyle = '#f4efda'
      ctx.font = 'italic 39px Georgia, serif'
      ctx.fillText(copy, w / 2, h * 0.81, w * 0.9)
    })
    board.position.set(x + Math.cos(yaw) * width * 0.499, y + height * 0.195, z - Math.sin(yaw) * width * 0.499)
    board.rotation.y = yaw + Math.PI / 2
    group.add(board)
  }

  const rng = randomSource(1898)
  const flock = Array.from({ length: 12 }, () => {
    const bird = assets.object('pigeon', 0.31 + rng() * 0.06)
    const x = site.x - 5 + 6 * rng()
    const z = site.z + 5 + 8 * rng()
    const phase = rng() * 2 * Math.PI
    group.add(bird)
    return { bird, x, z, phase }
  })
  return (time: number) => {
    for (const { bird, x, z, phase } of flock) {
      const angle = phase + time * 0.23
      const stride = phase + time * 11
      bird.position.x = x + 1.25 * Math.sin(angle)
      bird.position.z = z + 1.25 * Math.cos(angle)
      bird.position.y = city.ground(bird.position) + 0.014 * Math.sin(stride)
      bird.rotation.set(Math.sin(stride) * 0.11, angle + Math.PI / 2, 0, 'YXZ')
    }
  }
}
