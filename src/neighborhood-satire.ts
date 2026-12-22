import * as T from 'three'
import { Actor, contact } from './actors'
import type { Assets, Character } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, type Point } from './math'
import { label, ModelBatch, Scenery } from './scenery'
import type { Line } from './sound'
import { buildStealthDemo, StealthDemo, stealthDemo } from './stealth-demo'
import { spoken } from './voice'

export const marinaRunClub: Site = { name: 'Marina Run Club', x: 760, z: -5145, range: 150, models: [] }
export const hayesCafe: Site = { name: 'Hayes Valley Cafe', x: 2251, z: -1818, range: 125, models: [] }
export const neighborhoodSatireModels = [
  'cone', 'shake', 'smoothie', 'vitamins', 'coldbrew', 'osteriachair', 'potted', 'booktote',
] as const

interface Encounter {
  site: Site
  id: string
  title: string
  goal: string
  keywords: string
  prompt: string
  actor: Character
  pose: string
  dialogue: readonly [speaker: string, text: string][]
  color: string
  ink: string
  ad: readonly [strap: string, headline: string, kicker: string]
  reveal: readonly [strap: string, headline: string, kicker: string]
  position: Point
  sign: Point
  yaw: number
}

function makeEncounters(): Encounter[] {
  const runYaw = -0.35
  const runPos = { x: 760, z: -5145 }
  const cafeYaw = 0.16
  const cafePos = { x: 2251, z: -1818 }
  return [
    {
      site: marinaRunClub,
      id: 'founder-run-club',
      title: 'Founder Run Club',
      goal: 'Marina · Crissy Field Strava loop',
      keywords: 'Marina Crissy Field Founder Run Club Strava jogging vest stealth AI splits',
      prompt: 'Join the warm-up',
      actor: 'kyle',
      pose: 'talk',
      dialogue: [
        ['Pace Captain', 'Five-forty-eight split to Crissy Field. If it’s not on Strava, the round didn’t close.'],
        ['Pace Captain', 'We’re building stealth AI for Zone 2 heart rate. Vests stay zipped until Series A.'],
        ['Pace Captain', 'You look pre-revenue. Drop back to the six-minute group, and pitch me at the turnaround.'],
      ],
      color: '#112536',
      ink: '#c9ff59',
      ad: ['MARINA · CRISSY FIELD 5K', 'FOUNDER RUN CLUB', 'ZONE 2 PACE · STEALTH AI PITCHES ONLY'],
      reveal: ['STRAVA KUDOS +47', '5:48/MI · PRE-SEED', 'RAISED $4M BEFORE MILE TWO'],
      position: runPos,
      sign: offset(runPos, runYaw, 2.05, 3.1),
      yaw: runYaw,
    },
    {
      site: hayesCafe,
      id: 'vibe-coding-cafe',
      title: 'Cerebral Valley Cafe',
      goal: 'Hayes Valley · Vibe-coding patio',
      keywords: 'Hayes Valley Cerebral Valley Vibe-Coding Cafe matcha AGI wrapper laptop',
      prompt: 'Check the live demo',
      actor: 'juno',
      pose: 'talk',
      dialogue: [
        ['Vibe Founder', 'Please don’t look at the repo. I vibe-coded the whole AGI wrapper before my fourteen-dollar matcha melted.'],
        ['Vibe Founder', 'It’s a system prompt inside a system prompt, but the landing page has dark mode and a waitlist.'],
        ['Vibe Founder', 'Demo Day is at four. If the café Wi-Fi holds, we’re raising at eighty post on the patio.'],
      ],
      color: '#1b3529',
      ink: '#d9ff9c',
      ad: ['CEREBRAL VALLEY · HAYES ST', 'VIBE-CODING CAFE', '$14 CEREMONIAL MATCHA · WI-FI FOR SEED+'],
      reveal: ['SHIPPED ON PUBLIC WI-FI', 'AGI WRAPPER v0.1', 'IT WORKED ONCE · $80M CAP'],
      position: cafePos,
      sign: offset(cafePos, cafeYaw, 2.25, 2.45),
      yaw: cafeYaw,
    },
  ]
}

export class NeighborhoodSatire {
  readonly demo = new StealthDemo()
  private encounters = makeEncounters()
  private revealed = new Set<string>()

  get places(): Place[] {
    return this.encounters.map(stop => {
      const start = offset(stop.position, stop.yaw, -3.35)
      const focus = offset(stop.position, stop.yaw, 1.2, 0.55)
      return {
        id: stop.id,
        name: stop.title,
        area: stop.goal,
        type: 'place',
        keywords: stop.keywords,
        ...start,
        yaw: bearing(start, focus),
        pitch: -0.05,
      }
    })
  }

  near(point: Point) {
    let closest: Encounter | undefined
    let range = 4.2
    for (const stop of this.encounters) {
      const d = distance(point, stop.position)
      if (d >= range) continue
      range = d
      closest = stop
    }
    return closest
  }

  interact(stop: Encounter): Line[] {
    this.revealed.add(stop.id)
    return stop.dialogue.map(([speaker, text]) => spoken(speaker, text))
  }

  hasRevealed(id: string) {
    return this.revealed.has(id)
  }

  build(site: Site, root: T.Group, assets: Assets, city: City, collision: Collision) {
    const stop = this.encounters.find(item => item.site === site)
    if (!stop) return
    const props = new ModelBatch()
    const fixtures = new Scenery()
    const cast: Actor[] = []

    const host = new Actor(assets, stop.actor, undefined, stop.dialogue[0][0])
    host.place(city, stop.position, stop.yaw + Math.PI)
    host.pose(stop.pose, 0)
    if (site === marinaRunClub) attachVest(host, '#262d36', '#c9ff59')
    root.add(host.root)
    cast.push(host)
    collision.objects.add({ ...stop.position, yaw: stop.yaw, radius: 0.28, halfLength: 0.24, height: 1.75 })

    const board = billboard(root, fixtures, city, collision, stop)

    if (site === marinaRunClub) {
      const runners = buildRunClub(root, props, fixtures, assets, city, collision, stop)
      cast.push(...runners.actors)
      root.add(props.build(assets), fixtures.build())
      let last = 0
      return (time: number) => {
        const dt = Math.min(0.08, Math.max(0.001, time - last))
        last = time
        host.animate(dt)
        runners.update(time, dt)
        board.reveal.visible = this.hasRevealed(stop.id)
        board.ad.visible = !board.reveal.visible
      }
    }

    const patrons = buildVibeCafe(root, props, fixtures, assets, city, collision, stop)
    cast.push(...patrons)
    root.add(props.build(assets), fixtures.build())
    let last = 0
    return (time: number) => {
      const dt = Math.min(0.08, Math.max(0.001, time - last))
      last = time
      for (const actor of cast) actor.animate(dt)
      board.reveal.visible = this.hasRevealed(stop.id)
      board.ad.visible = !board.reveal.visible
    }
  }

  buildDemo(site: Site, root: T.Group, assets: Assets, city: City, collision: Collision) {
    if (site !== stealthDemo) return
    return buildStealthDemo(root, assets, city, collision, this.demo, attachVest)
  }
}

function attachVest(actor: Actor, vestColor: string, accentColor: string) {
  const chest = actor.model.getObjectByName('Spine02')
  if (!chest) return
  actor.root.updateMatrixWorld(true)
  const worldScale = new T.Vector3()
  chest.getWorldScale(worldScale)
  const s = worldScale.y > 0.0001 ? 1 / worldScale.y : 100

  const vest = new T.Group()
  const mat = new T.MeshStandardMaterial({ color: vestColor, roughness: 0.88, metalness: 0.04 })
  const trim = new T.MeshStandardMaterial({ color: accentColor, roughness: 0.55, metalness: 0.1 })
  const zip = new T.MeshStandardMaterial({ color: '#9aa7b8', roughness: 0.4, metalness: 0.45 })

  const torso = new T.Mesh(new T.BoxGeometry(0.35 * s, 0.41 * s, 0.23 * s), mat)
  torso.position.set(0, 0.02 * s, 0.01 * s)
  vest.add(torso)

  const collar = new T.Mesh(new T.CylinderGeometry(0.095 * s, 0.11 * s, 0.075 * s, 12, 1, true), mat)
  collar.position.set(0, 0.24 * s, 0.01 * s)
  vest.add(collar)

  const zipper = new T.Mesh(new T.BoxGeometry(0.014 * s, 0.41 * s, 0.01 * s), zip)
  zipper.position.set(0, 0.02 * s, 0.126 * s)
  vest.add(zipper)

  const badge = new T.Mesh(new T.BoxGeometry(0.065 * s, 0.026 * s, 0.008 * s), trim)
  badge.position.set(0.09 * s, 0.11 * s, 0.126 * s)
  vest.add(badge)

  chest.add(vest)
}

function billboard(root: T.Group, fixtures: Scenery, city: City, collision: Collision, stop: Encounter) {
  const { sign, yaw } = stop
  const { x, z } = sign
  const front = offset(sign, yaw, -0.07)
  const y = city.ground(sign)
  const width = 2.38
  const height = 1.24
  const center = 1.66
  const angle = -yaw

  fixtures.box([x, y + center, z], [width + 0.1, height + 0.1, 0.12], 0x262b30, angle)
  for (const side of [-1, 1]) {
    const leg = offset(sign, yaw, 0, side * width * 0.38)
    fixtures.box([leg.x, y + center / 2, leg.z], [0.06, center, 0.08], 0x353e44, angle)
  }

  const faces = [stop.ad, stop.reveal].map(([strap, headline, kicker], index) => {
    const face = label(width, height, 1024, (ctx, w, h) => {
      const dark = index ? stop.ink : stop.color
      const light = index ? stop.color : stop.ink
      ctx.fillStyle = dark
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = light
      ctx.fillRect(40, h * 0.22, w - 80, 5)
      const drawText = (text: string, size: number, at: number, font: string) => {
        ctx.font = '800 ' + size + 'px ' + font
        ctx.textAlign = 'center'
        ctx.fillText(text, w / 2, h * at, w - 104)
      }
      drawText(strap, 34, 0.15, 'monospace')
      drawText(headline, 98, 0.56, 'sans-serif')
      ctx.fillRect(40, h * 0.74, w - 80, h * 0.18)
      ctx.fillStyle = dark
      drawText(kicker, 30, 0.86, 'monospace')
    })
    face.material.emissiveMap = face.material.map
    face.material.emissive.setScalar(0.24)
    face.position.set(front.x, y + center, front.z)
    face.rotation.y = angle
    face.visible = index === 0
    root.add(face)
    return face
  })

  const shade = contact(width + 0.4, 0.9, 0.28)
  shade.position.set(x, y + 0.025, z)
  shade.rotation.z = yaw
  root.add(shade)

  collision.objects.add({ ...sign, yaw, halfLength: 0.1, radius: width / 2, height: center + height / 2 })
  return { ad: faces[0], reveal: faces[1] }
}

function placard(
  root: T.Group,
  fixtures: Scenery,
  city: City,
  point: Point,
  yaw: number,
  colors: readonly [bg: string, accent: string, text: string],
  lines: readonly [string, string, string],
) {
  const y = city.ground(point)
  const angle = -yaw
  const back = offset(point, yaw, 0.14)
  fixtures.box([point.x, y + 0.48, point.z], [0.76, 0.92, 0.055], 0x2d3338, angle)
  fixtures.box([back.x, y + 0.46, back.z], [0.76, 0.88, 0.045], 0x242a2e, angle)

  const face = label(0.68, 0.8, 512, (ctx, w, h) => {
    const [bg, accent, text] = colors
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = accent
    ctx.lineWidth = 8
    ctx.strokeRect(18, 18, w - 36, h - 36)
    ctx.textAlign = 'center'
    ctx.fillStyle = accent
    ctx.font = '800 54px sans-serif'
    ctx.fillText(lines[0], w / 2, h * 0.34, w - 64)
    ctx.fillStyle = text
    ctx.font = '700 44px sans-serif'
    ctx.fillText(lines[1], w / 2, h * 0.58, w - 64)
    ctx.font = '700 30px monospace'
    ctx.fillText(lines[2], w / 2, h * 0.80, w - 64)
  })
  const front = offset(point, yaw, -0.032)
  face.position.set(front.x, y + 0.49, front.z)
  face.rotation.y = angle
  root.add(face)
}

function buildRunClub(
  root: T.Group,
  props: ModelBatch,
  fixtures: Scenery,
  assets: Assets,
  city: City,
  collision: Collision,
  stop: Encounter,
) {
  const { position, yaw } = stop
  const angle = -yaw

  // Start/Finish arch behind the Pace Captain framing the Marina Green & Bay view.
  const archCenter = offset(position, yaw, 2.7, -0.4)
  const archY = city.ground(archCenter)
  const span = 4.2
  const postHeight = 3.05
  for (const side of [-1, 1]) {
    const p = offset(archCenter, yaw, 0, side * (span / 2))
    fixtures.box([p.x, archY + postHeight / 2, p.z], [0.2, postHeight, 0.2], 0x16293d, angle)
    fixtures.box([p.x, archY + 0.08, p.z], [0.46, 0.16, 0.46], 0x2f3b47, angle)
    collision.objects.add({ ...p, yaw, radius: 0.24, halfLength: 0.24, height: postHeight })
  }
  fixtures.box([archCenter.x, archY + postHeight - 0.34, archCenter.z], [span + 0.36, 0.68, 0.24], 0x112536, angle)

  const banner = label(span + 0.1, 0.56, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#112536'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c9ff59'
    ctx.fillRect(0, h - 14, w, 14)
    ctx.textAlign = 'center'
    ctx.font = '800 58px sans-serif'
    ctx.fillText('FOUNDER RUN CLUB  ·  MARINA → CRISSY', w / 2, h * 0.64, w - 48)
  })
  banner.material.emissiveMap = banner.material.map
  banner.material.emissive.setScalar(0.32)
  const bannerFront = offset(archCenter, yaw, -0.125)
  banner.position.set(bannerFront.x, archY + postHeight - 0.34, bannerFront.z)
  banner.rotation.y = angle
  root.add(banner)

  // Live split clock mounted above the arch.
  const clockCanvas = document.createElement('canvas')
  clockCanvas.width = 512
  clockCanvas.height = 128
  const clockCtx = clockCanvas.getContext('2d')!
  const clockTex = new T.CanvasTexture(clockCanvas)
  clockTex.colorSpace = T.SRGBColorSpace
  const drawClock = (seconds: number) => {
    const mins = 5
    const sec = 40 + (Math.floor(seconds) % 19)
    const tenths = Math.floor((seconds * 10) % 10)
    const pace = `${String(mins).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths} /MI`
    clockCtx.fillStyle = '#090f14'
    clockCtx.fillRect(0, 0, 512, 128)
    clockCtx.strokeStyle = '#c9ff59'
    clockCtx.lineWidth = 6
    clockCtx.strokeRect(6, 6, 500, 116)
    clockCtx.fillStyle = '#c9ff59'
    clockCtx.font = '800 60px monospace'
    clockCtx.textAlign = 'center'
    clockCtx.fillText(pace, 256, 84)
    clockTex.needsUpdate = true
  }
  drawClock(0)
  const clockMat = new T.MeshStandardMaterial({
    map: clockTex, emissiveMap: clockTex, emissive: new T.Color('#ffffff'), emissiveIntensity: 0.45, roughness: 0.4,
  })
  const clockFace = new T.Mesh(new T.PlaneGeometry(1.72, 0.43), clockMat)
  const clockPos = offset(archCenter, yaw, -0.13)
  clockFace.position.set(clockPos.x, archY + postHeight + 0.28, clockPos.z)
  clockFace.rotation.y = angle
  root.add(clockFace)
  fixtures.box([archCenter.x, archY + postHeight + 0.28, archCenter.z], [1.82, 0.5, 0.2], 0x161d24, angle)

  // Hydration & electrolyte table to the left of the arch.
  const tablePos = offset(position, yaw, 0.85, -2.55)
  const tableY = city.ground(tablePos)
  fixtures.box([tablePos.x, tableY + 0.78, tablePos.z], [1.7, 0.07, 0.75], 0xe9eef2, angle)
  for (const lx of [-0.74, 0.74]) {
    for (const lz of [-0.3, 0.3]) {
      const leg = offset(tablePos, yaw, lz, lx)
      fixtures.box([leg.x, tableY + 0.38, leg.z], [0.05, 0.76, 0.05], 0x3b454f, angle)
    }
  }
  collision.objects.add({ ...tablePos, yaw, radius: 0.88, halfLength: 0.42, height: 0.85 })
  const tableItems: readonly [typeof neighborhoodSatireModels[number], number, number, number][] = [
    ['shake', -0.52, -0.05, 0.24],
    ['smoothie', -0.16, 0.06, 0.24],
    ['vitamins', 0.22, -0.04, 0.2],
    ['coldbrew', 0.54, 0.05, 0.22],
  ]
  for (const [model, across, along, size] of tableItems) {
    const p = offset(tablePos, yaw, along, across)
    props.add(model, [p.x, tableY + 0.815, p.z], size, angle + across)
  }

  placard(
    root, fixtures, city,
    offset(position, yaw, 0.35, -1.35),
    yaw + 0.28,
    ['#112536', '#c9ff59', '#f2f7ec'],
    ['ELECTROLYTES', '$9 / SCOOP', 'SEED STAGE ONLY'],
  )

  // Oval jogging loop cones on the Marina Green grass right behind the arch.
  const loopCenter = offset(position, yaw, 10.6, -0.4)
  const rx = 7.4
  const rz = 4.6
  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2
    const p = offset(loopCenter, yaw, Math.sin(theta) * rz, Math.cos(theta) * rx)
    props.add('cone', [p.x, city.ground(p), p.z], 0.56, theta)
  }

  // Three vested founders actively jogging the Strava split loop.
  const jogSpecs: readonly [Character, number, number, string, string][] = [
    ['blake', 0, 3.65, '#1d2d44', '#c9ff59'],
    ['otto', (Math.PI * 2) / 3, 3.45, '#2b313a', '#7cf0ff'],
    ['dev', (Math.PI * 4) / 3, 3.85, '#243a32', '#ffd166'],
  ]
  const joggers = jogSpecs.map(([name, phase, speed, vestColor, accent]) => {
    const actor = new Actor(assets, name)
    const p = offset(loopCenter, yaw, Math.sin(phase) * (rz + 1.15), Math.cos(phase) * (rx + 1.15))
    actor.place(city, p, yaw)
    attachVest(actor, vestColor, accent)
    actor.locomotion(speed)
    root.add(actor.root)
    return { actor, phase, speed }
  })

  let lastClockTick = -1
  return {
    actors: joggers.map(j => j.actor),
    update(time: number, dt: number) {
      const tick = Math.floor(time * 5)
      if (tick !== lastClockTick) {
        lastClockTick = tick
        drawClock(time)
      }
      for (const runner of joggers) {
        const angular = runner.speed / 7.2
        const theta = runner.phase + time * angular
        const nextTheta = theta + 0.08
        const pos = offset(loopCenter, yaw, Math.sin(theta) * (rz + 1.15), Math.cos(theta) * (rx + 1.15))
        const ahead = offset(loopCenter, yaw, Math.sin(nextTheta) * (rz + 1.15), Math.cos(nextTheta) * (rx + 1.15))
        runner.actor.root.position.set(pos.x, city.ground(pos), pos.z)
        runner.actor.yaw = bearing(pos, ahead)
        runner.actor.locomotion(runner.speed)
        runner.actor.animate(dt)
      }
    },
  }
}

function addMatchaCup(root: T.Group, x: number, y: number, z: number) {
  const cup = new T.Group()
  cup.position.set(x, y, z)
  const drink = new T.Mesh(
    new T.CylinderGeometry(0.041, 0.033, 0.13, 14),
    new T.MeshStandardMaterial({ color: '#61b846', roughness: 0.25, metalness: 0.05 }),
  )
  drink.position.y = 0.068
  const foam = new T.Mesh(
    new T.CylinderGeometry(0.042, 0.041, 0.022, 14),
    new T.MeshStandardMaterial({ color: '#e6f5d4', roughness: 0.6 }),
  )
  foam.position.y = 0.138
  const straw = new T.Mesh(
    new T.CylinderGeometry(0.005, 0.005, 0.09, 8),
    new T.MeshStandardMaterial({ color: '#1b3529', roughness: 0.4 }),
  )
  straw.position.set(0.008, 0.18, 0)
  straw.rotation.z = -0.15
  cup.add(drink, foam, straw)
  root.add(cup)
}

function addLaptop(root: T.Group, x: number, y: number, z: number, yaw: number) {
  const laptop = new T.Group()
  laptop.position.set(x, y, z)
  laptop.rotation.y = -yaw
  const metal = new T.MeshStandardMaterial({ color: '#bfc7cf', metalness: 0.65, roughness: 0.28 })
  const base = new T.Mesh(new T.BoxGeometry(0.34, 0.016, 0.24), metal)
  base.position.y = 0.008
  const lid = new T.Group()
  lid.position.set(0, 0.016, -0.115)
  lid.rotation.x = -0.34
  const back = new T.Mesh(new T.BoxGeometry(0.34, 0.23, 0.012), metal)
  back.position.set(0, 0.115, 0)
  const screen = new T.Mesh(
    new T.PlaneGeometry(0.31, 0.2),
    new T.MeshStandardMaterial({
      color: '#122126', emissive: '#6ef2b5', emissiveIntensity: 0.55, roughness: 0.2,
    }),
  )
  screen.position.set(0, 0.115, 0.007)
  lid.add(back, screen)
  laptop.add(base, lid)
  root.add(laptop)
}

function buildVibeCafe(
  root: T.Group,
  props: ModelBatch,
  fixtures: Scenery,
  assets: Assets,
  city: City,
  collision: Collision,
  stop: Encounter,
) {
  const { position, yaw } = stop
  const angle = -yaw

  // Matcha bar counter & timber canopy frame on the left side of Patricia's Green.
  const barPos = offset(position, yaw, 1.35, -1.95)
  const barY = city.ground(barPos)
  fixtures.box([barPos.x, barY + 0.52, barPos.z], [0.85, 1.04, 2.25], 0x264436, angle)
  fixtures.box([barPos.x, barY + 1.07, barPos.z], [0.94, 0.07, 2.34], 0xd9c2a3, angle)
  for (const end of [-1.06, 1.06]) {
    const post = offset(barPos, yaw, end, -0.38)
    fixtures.box([post.x, barY + 1.72, post.z], [0.08, 1.34, 0.08], 0x4b382a, angle)
  }
  fixtures.box([barPos.x, barY + 2.42, barPos.z], [1.18, 0.14, 2.44], 0x1b3529, angle)
  collision.objects.add({ ...barPos, yaw, radius: 0.52, halfLength: 1.2, height: 2.4 })

  const barSign = label(2.2, 0.34, 768, (ctx, w, h) => {
    ctx.fillStyle = '#1b3529'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#d9ff9c'
    ctx.font = '800 54px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('MATCHA $14  ·  SHIPPING AGI', w / 2, h * 0.68, w - 40)
  })
  barSign.material.emissiveMap = barSign.material.map
  barSign.material.emissive.setScalar(0.32)
  const signSpot = offset(barPos, yaw, 0, 0.605)
  barSign.position.set(signSpot.x, barY + 2.42, signSpot.z)
  barSign.rotation.y = angle + Math.PI / 2
  root.add(barSign)

  // Front-facing awning sign so the matcha bar reads cleanly from the approach.
  const frontAwning = label(1.16, 0.34, 512, (ctx, w, h) => {
    ctx.fillStyle = '#1b3529'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#d9ff9c'
    ctx.font = '800 62px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('$14 MATCHA', w / 2, h * 0.68, w - 28)
  })
  frontAwning.material.emissiveMap = frontAwning.material.map
  frontAwning.material.emissive.setScalar(0.32)
  const frontSpot = offset(barPos, yaw, -1.23, 0)
  frontAwning.position.set(frontSpot.x, barY + 2.42, frontSpot.z)
  frontAwning.rotation.y = angle
  root.add(frontAwning)

  // Matcha cups & coldbrew lined along the counter top.
  for (const along of [-0.65, -0.25, 0.25]) {
    const cupAt = offset(barPos, yaw, along, 0.14)
    addMatchaCup(root, cupAt.x, barY + 1.105, cupAt.z)
  }
  const brewAt = offset(barPos, yaw, 0.72, 0.08)
  props.add('coldbrew', [brewAt.x, barY + 1.105, brewAt.z], 0.22, angle)

  // Sidewalk chalkboard menu placard right beside the matcha bar, clear of the minimap.
  placard(
    root, fixtures, city,
    offset(position, yaw, 0.55, -1.1),
    yaw + 0.24,
    ['#18261f', '#d9ff9c', '#f4f7ec'],
    ['MATCHA $14', 'OAT MILK +$3', 'PROMPT ADVICE +2%'],
  )

  // Potted plants framing the Cerebral Valley patio.
  for (const [along, across] of [[0.2, 2.55], [5.2, -2.35], [5.2, 2.35]] as const) {
    const p = offset(position, yaw, along, across)
    props.add('potted', [p.x, city.ground(p), p.z], 1.15, along)
  }

  // Two vibe-coding patio tables with glowing laptops, $14 matcha cups, and seated founders.
  const patrons: Actor[] = []
  const tables: readonly [number, number, Character, number][] = [
    [4.1, -0.95, 'nik', 0.2],
    [4.7, 0.65, 'mei', 2.6],
  ]
  for (const [along, across, name, offsetPhase] of tables) {
    const tPos = offset(position, yaw, along, across)
    const ty = city.ground(tPos)
    fixtures.cylinder([tPos.x, ty + 0.37, tPos.z], 0.045, 0.74, 0x2f3438)
    fixtures.cylinder([tPos.x, ty + 0.03, tPos.z], 0.28, 0.06, 0x252a2e)
    fixtures.cylinder([tPos.x, ty + 0.76, tPos.z], 0.5, 0.045, 0xd8c3a5)
    collision.objects.add({ ...tPos, yaw, radius: 0.56, halfLength: 0.56, height: 0.8 })

    const laptopPos = offset(tPos, yaw, -0.05, 0)
    addLaptop(root, laptopPos.x, ty + 0.785, laptopPos.z, yaw)
    const cupPos = offset(tPos, yaw, -0.1, 0.28)
    addMatchaCup(root, cupPos.x, ty + 0.785, cupPos.z)

    const seatPos = offset(tPos, yaw, 0.66, 0)
    props.add('osteriachair', [seatPos.x, city.ground(seatPos), seatPos.z], 0.85, angle + Math.PI)
    const patron = new Actor(assets, name)
    patron.place(city, seatPos, yaw + Math.PI)
    patron.sitAtTable(assets, offsetPhase)
    root.add(patron.root)
    patrons.push(patron)
  }

  const toteAt = offset(position, yaw, 3.55, -1.55)
  props.add('booktote', [toteAt.x, city.ground(toteAt), toteAt.z], 0.32, angle + 0.4)

  return patrons
}
