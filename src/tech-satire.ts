import * as T from 'three'
import { Actor, contact } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Site } from './landmarks'
import { distance, offset, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'

const scenes = [
  {
    id: 'founder-content', name: 'The Content Shoot', area: 'Embarcadero',
    x: 5051, z: -3852, yaw: -2.26, range: 130,
    ad: ['AGENT OVER AGENT', 'An AI wrapper for your AI wrapper.', 'NOW WITH ONE MORE LAYER'],
    colors: ['#162931', '#b6ff79', '#e8ffd8'],
    encounter: {
      character: 'toni', pose: 'talk', speaker: 'Thought Leader', prompt: 'Interrupt the take',
      goal: 'Embarcadero · LinkedIn in the wild',
      dialogue: [
        'I missed my ferry. Here are three things that taught me about founder resilience.',
        'Could you miss yours too? The first take didn’t feel authentic.',
      ],
    },
  },
  {
    id: 'stealth-mode', name: 'Stealth Mode', area: 'Ferry Plaza',
    x: 4950, z: -3929, yaw: -0.94, range: 130,
    ad: ['STEALTH MODE', 'We can’t tell you what we do.', 'ASK ABOUT OUR PUBLICITY PACKAGE'],
    colors: ['#2a1743', '#ffb4ea', '#ffedf9'],
    encounter: undefined,
  },
  {
    id: 'fractional-cto', name: 'The Fractional CTO', area: 'Financial District',
    x: 4778, z: -3928, yaw: 1.52, range: 130,
    ad: ['SEED ROUND', 'No product. Two oversubscribed rounds.', 'THE NEXT ROUND IS ALREADY FULL'],
    colors: ['#f7d341', '#23171b', '#342524'],
    encounter: {
      character: 'isaac', pose: 'explain', speaker: 'Fractional CTO', prompt: 'Hear the equity-only pitch',
      goal: 'Financial District · Unsolicited advice',
      dialogue: [
        'Cash is so transactional. I charge two percent equity to tell you to use Postgres.',
        'The second two percent is for telling you not to put a blockchain in it.',
      ],
    },
  },
] as const

type Scene = typeof scenes[number]
type Encounter = NonNullable<Scene['encounter']>
type SatireSite = Scene & Site

export const satireSites: SatireSite[] = scenes.map(scene => ({ ...scene, models: [] }))

export const satireApproach = (site: SatireSite) =>
  site.encounter ? offset(site, site.yaw, 3.32, 1.12) : offset(site, site.yaw, 4.6)

export function satireEncounter(player: Point) {
  const site = satireSites.find(site => site.encounter && distance(player, site) < 3.6)
  if (site?.encounter) return { title: site.name, ...site.encounter }
}

export function satireDialogue({ speaker, dialogue }: Encounter): Line[] {
  return dialogue.map(text => spoken(speaker, text))
}

function poster(width: number, height: number, colors: Scene['colors'], copy: readonly string[]) {
  const [background, headline, text] = colors
  const face = label(width, height, 1024, (ctx, w, h) => {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = headline
    ctx.fillRect(w * 0.055, h * 0.12, w * 0.075, h * 0.016)
    ctx.font = width < height ? '800 162px sans-serif' : '800 96px sans-serif'
    ctx.fillText(copy[0], w * 0.055, h * 0.44, w * 0.89)
    ctx.fillStyle = text
    ctx.font = width < height ? '700 104px sans-serif' : '500 47px sans-serif'
    ctx.fillText(copy[1], w * 0.055, h * 0.63, w * 0.89)
    ctx.font = width < height ? '700 76px monospace' : '700 28px monospace'
    ctx.fillText(copy[2], w * 0.055, h * 0.86, w * 0.89)
  })
  face.material.emissiveMap = face.material.map
  face.material.emissive.setScalar(0.27)
  return face
}

function billboard(local: T.Group, solid: Scenery, site: SatireSite) {
  const x = site.encounter ? -2.65 : 0
  const z = site.encounter ? -0.7 : 0
  const width = 4.36, height = 2.1, y = 1.99
  solid.box([x, y, z], [width + 0.13, height + 0.13, 0.18], 0x343d43)
  for (const side of [-1, 1]) {
    solid.box([x + side * 1.38, 0.51, z - 0.03], [0.09, 1.03, 0.12], 0x4c545b)
    solid.box([x + side * 1.38, 0.035, z - 0.03], [0.29, 0.07, 0.34], 0x353c3d)
  }
  const face = poster(width, height, site.colors, site.ad)
  face.position.set(x, y, z + 0.094)
  local.add(face)
  const shade = contact(width + 0.45, 1.1, 0.28)
  shade.position.set(x, shade.position.y, z)
  local.add(shade)
}

function clipRig(local: T.Group, solid: Scenery) {
  const x = 1.02, z = 1.13, y = 1.44
  for (const angle of [0, 2.094, 4.189]) {
    solid.tube([x, 0.78, z], [x + Math.sin(angle) * 0.27, 0.025, z + Math.cos(angle) * 0.27], 0.018, 0x2a333d)
  }
  solid.cylinder([x, 0.81, z], 0.025, 1.55, 0x40464e)
  const ring = new T.Mesh(new T.TorusGeometry(0.205, 0.032, 10, 36),
    new T.MeshStandardMaterial({ color: 0xffeac3, emissive: 0xffdea8, emissiveIntensity: 0.55 }))
  ring.position.set(x, y, z)
  local.add(ring)
  solid.box([x, y, z], [0.084, 0.16, 0.023], 0x25282b)
  solid.box([x, y, z + 0.013], [0.072, 0.144, 0.004], 0x2c4e57)
  solid.sphere([x, y + 0.05, z + 0.016], [0.012, 0.012, 0.005], 0xff3038)
}

function placard(local: T.Group, solid: Scenery, x: number, copy: readonly string[], colors: Scene['colors']) {
  solid.box([x, 0.52, 0.08], [0.87, 0.96, 0.06], 0x374348, 0, -0.13)
  solid.box([x, 0.49, -0.08], [0.87, 0.96, 0.06], 0x374348, 0, 0.17)
  const face = poster(0.78, 0.81, colors, copy)
  face.position.set(x, 0.524, 0.112)
  face.rotation.x = -0.13
  local.add(face)
}

export function buildSatire(root: T.Group, assets: Assets, city: City, site: SatireSite) {
  const local = new T.Group()
  const ground = city.ground(site)
  local.position.set(site.x, ground, site.z)
  local.rotation.y = Math.PI - site.yaw
  const solid = new Scenery()
  billboard(local, solid, site)
  if (site.id === 'founder-content') clipRig(local, solid)
  else if (site.id === 'stealth-mode') {
    placard(local, solid, 2.94, ['NDA REQUIRED', 'FREE SAMPLE', 'EVEN THE FLAVOR'], site.colors)
    solid.box([2.92, 0.53, -0.72], [0.95, 1.06, 0.91], 0x262137)
    solid.box([2.92, 1.09, -0.72], [0.99, 0.075, 0.95], 0x383148)
    const sample = new T.Mesh(new T.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new T.MeshStandardMaterial({ color: 0xb3a5c5, metalness: 0.65, roughness: 0.28 }))
    sample.position.set(2.92, 1.13, -0.72)
    local.add(sample)
  } else placard(local, solid, 0.94, ['2% EQUITY', '15 MINUTES', 'NO REFUNDS'], site.colors)

  local.add(solid.build())
  root.add(local)
  if (!site.encounter) return
  const actor = new Actor(assets, site.encounter.character, undefined, site.encounter.speaker)
  actor.place(city, site, site.yaw)
  actor.pose(site.encounter.pose, 0)
  root.add(actor.root)
  let last = 0
  return (time: number) => {
    actor.animate(Math.min(0.08, time - last))
    last = time
  }
}
