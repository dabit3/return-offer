import * as T from 'three'
import { dealSplit, dealTotal, type DealOutcome, type DealTerms } from './deal'
import { dollars } from './fundraising'
import { label, Scenery } from './scenery'

export const colors = { founder: '#ffcf58', team: '#65f3bb', independent: '#8ed4ff', acquired: '#ffad75' }
const ink = '#132631', paper = '#fffbea', coral = '#ff6f52'
const sans = '"Barlow Condensed", sans-serif'

function ring(radius: number, color: string) {
  const mesh = new T.Mesh(new T.RingGeometry(radius - .12, radius, 48), new T.MeshBasicMaterial({ color }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = .06
  return mesh
}

function card(width: number, height: number, text: string, fill: string, color = ink) {
  const face = label(width, height, 512, (ctx, w, h) => {
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 ' + Math.floor(h * .78) + 'px ' + sans
    ctx.fillText(text, w / 2, h * .54, w * .9)
  })
  face.material.emissiveMap = face.material.map
  face.material.emissive.setScalar(.6)
  return face
}

export function folder(terms: DealTerms) {
  const kit = new Scenery()
  kit.box([0, 0, 0], [.34, .035, .46], colors[terms])
  kit.box([0, .021, .01], [.29, .012, .4], paper)
  return kit.buildMerged()
}

export function extensionStand(terms: DealTerms) {
  const root = new T.Group()
  const kit = new Scenery()
  kit.box([0, .05, 0], [.62, .1, .62], ink)
  kit.box([0, .5, 0], [.34, .9, .34], ink)
  kit.box([0, .97, 0], [.66, .06, .62], colors[terms])
  const title = card(1.7, .42, terms === 'founder' ? 'BIGGER CUT' : 'PAY TEAM TODAY', colors[terms])
  title.position.set(0, 1.78, 0)
  const item = folder(terms)
  item.position.y = 1.03
  root.add(kit.buildMerged(), title, item, ring(1.15, colors[terms]))
  return { root, item }
}

export function lawyerMark() {
  const root = new T.Group()
  const tag = card(1.05, .34, 'LAWYER', coral)
  tag.position.y = 2.12
  const arrow = new T.Group()
  const tip = new T.Mesh(new T.CircleGeometry(.3, 3, Math.PI / 2), new T.MeshBasicMaterial({ color: coral }))
  tip.rotation.x = -Math.PI / 2
  tip.position.set(0, .06, -1.3)
  arrow.add(tip)
  const strip = new T.Group()
  const path = new T.Mesh(new T.PlaneGeometry(1.7, 5.5), new T.MeshBasicMaterial({ color: coral, transparent: true, opacity: .45, depthWrite: false }))
  path.rotation.x = -Math.PI / 2
  path.position.set(0, .05, -2.75)
  strip.add(path)
  strip.visible = false
  arrow.add(strip)
  root.add(tag, ring(.92, coral), arrow)
  return { root, arrow, strip }
}

export function lawyerRoute(near: number, far: number, at: (depth: number) => { x: number, y: number, z: number }) {
  const root = new T.Group()
  const shape = new T.CircleGeometry(.11, 16), paint = new T.MeshBasicMaterial({ color: coral })
  for (let i = 0; i <= 8; i++) {
    const p = at(near + (far - near) * i / 8)
    const dot = new T.Mesh(shape, paint)
    dot.rotation.x = -Math.PI / 2
    dot.position.set(p.x, p.y + .05, p.z)
    root.add(dot)
  }
  return root
}

// The board separates the cash paid out from the name of the round. Its last
// two lines appear when the bidder has raised as far as it will go.
export function offerBoard(outcome: DealOutcome) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 640
  const ctx = canvas.getContext('2d')!
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const root = new T.Group()
  const face = new T.Mesh(new T.PlaneGeometry(3.5, 2.19), new T.MeshBasicMaterial({ map, toneMapped: false }))
  face.position.set(0, 2.45, .06)
  const kit = new Scenery()
  kit.box([0, 2.45, 0], [3.66, 2.35, .09], ink)
  for (const x of [-1.5, 1.5]) kit.box([x, .7, 0], [.12, 1.4, .12], ink)
  const pad = ring(1.35, colors[outcome])
  root.add(kit.buildMerged(), face)
  const apex = outcome === 'acquired'

  function paint(share: number, terms?: DealTerms) {
    ctx.fillStyle = ink
    ctx.fillRect(0, 0, 1024, 640)
    ctx.fillStyle = colors[outcome]
    ctx.fillRect(0, 0, 1024, 190)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const text = (value: string, y: number, size: number, color: string, weight = 800) => {
      ctx.fillStyle = color
      ctx.font = weight + ' ' + size + 'px ' + sans
      ctx.fillText(value, 44, y, 936)
    }
    text(apex ? 'SELL TO APEX' : 'SERIES B', 80, 122, ink)
    text(apex ? 'Hand over the company' : 'Redwood + Harbor. Keep the company', 158, 46, ink, 700)
    if (share === 1 && terms) {
      const { founder, team, teamDays } = dealSplit(outcome, terms)
      text(teamDays ? 'CASH PAID OUT' : 'CASH PAID OUT AT CLOSE', 244, 54, paper, 700)
      text('YOU  ' + dollars(founder), 362, 128, colors.founder)
      text('TEAM  ' + dollars(team), 490, 128, colors.team)
      text(teamDays ? 'Team waits ' + teamDays + ' days' : 'Team paid today', 588, 54, paper, 700)
    } else {
      text('CASH PAID TO YOU + TEAM', 270, 66, paper, 700)
      text(dollars(share * dealTotal(outcome)), 410, 176, '#ffffff')
      text(share < 1 && terms ? 'Can go higher' : 'Opening offer', 556, 66, colors[outcome], 700)
    }
    map.needsUpdate = true
  }
  return { root, pad, paint }
}
