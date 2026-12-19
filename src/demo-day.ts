import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { label, Scenery } from './scenery'

export const screen = { x: 3457.74, z: -5423.47 }
export const stage = { x: 3453.46, z: -5421.22 }
export const booth = { x: 3454.78, z: -5422.88 }
export const host = { x: 3456.11, z: -5420.85, yaw: Math.PI / 2 }
export const partner = { x: 3451.46, z: -5422.64 }

function slide(company: string, featured: string, caption: string, live: boolean) {
  return label(3.65, 2.05, 1280, (c, w, h) => {
    c.fillStyle = '#0d1726'
    c.fillRect(0, 0, w, h)
    c.fillStyle = live ? '#63f5bc' : '#ffb942'
    c.fillRect(0, 0, 24, h)
    c.font = '500 40px "IBM Plex Mono"'
    c.fillText('PIER 39    /    SEED DAY', 77, 97)
    c.textAlign = 'right'
    c.fillText(live ? 'CLOSED' : 'LIVE', w - 72, 97)
    c.textAlign = 'left'
    c.fillStyle = '#ffffff'
    c.font = 'italic 800 108px "Barlow Condensed"'
    c.fillText(company + ', Inc.', 69, 255, w - 140)
    c.font = '800 175px "Barlow Condensed"'
    c.fillStyle = '#63f5bc'
    c.fillText(featured, 67, 479, w - 130)
    c.fillStyle = '#d1d9df'
    c.font = '600 48px Inter'
    c.fillText(caption, 77, 614, w - 133)
  })
}

export function demoDay(assets: Assets, city: City) {
  const root = new T.Group()
  const stand = new T.Group()
  const trim = new Scenery()
  const y = city.ground(screen)
  stand.position.set(screen.x, y, screen.z)
  stand.rotation.y = -0.5
  trim.box([0, 2.08, -0.12], [3.75, 2.17, 0.19], '#13151a')
  for (const sign of [-1, 1]) {
    const x = 1.28 * sign
    trim.box([x, 0.87, -0.14], [0.08, 1.78, 0.1], '#313539')
    trim.box([x, 0.12, -0.14], [0.11, 0.07, 0.93], '#2d3235')
    for (const z of [-0.54, 0.26]) trim.sphere([x, 0.065, z], [0.056, 0.064, 0.077], '#17181a')
    const speaker = assets.object('speaker', 1.14, true)
    speaker.position.set(2.4 * sign, 0, 0.12)
    speaker.rotation.y = -0.23 * sign
    stand.add(speaker)
  }
  stand.add(trim.build())
  root.add(stand)
  for (const x of [3446.3, 3464.5]) {
    const z = -5416.7
    const tent = assets.object('tent', 3.34, true)
    tent.position.set(x, city.ground({ x, z }), z)
    tent.rotation.y = Math.PI - 0.08
    root.add(tent)
    const table = assets.object('desk', 1.44, true)
    table.position.set(x, tent.position.y, z - 0.65)
    table.rotation.y = Math.PI
    root.add(table)
  }

  let panel: ReturnType<typeof label> | undefined
  function show(company: string, featured: string, caption: string, closed = false) {
    if (panel) {
      panel.removeFromParent()
      panel.material.map?.dispose()
      panel.material.dispose()
      panel.geometry.dispose()
    }
    panel = slide(company, featured, caption, closed)
    panel.position.y = 2.08
    panel.material.emissiveMap = panel.material.map
    panel.material.emissive.setScalar(0.5)
    stand.add(panel)
  }
  return { root, show }
}
