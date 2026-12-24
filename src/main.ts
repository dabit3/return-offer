import './game.css'
import './founder-phone.css'
import { Assets } from './assets'
import { City } from './city'
import { Controls } from './controls'
import { devinCredit } from './credits'
import { Game } from './game'
import { openingLines, recallLines } from './dialogue'
import { View } from './render'
import { Sound } from './sound'
import { tailor } from './tailoring'

const intro = document.querySelector<HTMLElement>('#intro')!
const bar = document.querySelector<HTMLElement>('#bar')!
const status = document.querySelector<HTMLElement>('#status')!
intro.append(devinCredit())

async function launch() {
  const canvas = document.querySelector<HTMLCanvasElement>('#hud')!
  const controls = new Controls(canvas)
  const world = document.querySelector<HTMLCanvasElement>('#world')!
  const view = new View(world)
  const sound = new Sound()
  const assets = new Assets(controls.touch, sound)
  document.addEventListener('visibilitychange', () => sound.pause(document.hidden, 'hidden'))
  world.addEventListener('webglcontextlost', () => sound.pause(true, 'webgl'))
  world.addEventListener('webglcontextrestored', () => sound.pause(false, 'webgl'))
  // The back/forward cache would keep this whole page, over 2 GB with its GPU memory, beside
  // the next one. An unload listener opts out where it is supported. Elsewhere, free the GPU
  // memory and start again if the player comes back.
  window.addEventListener('unload', () => {})
  window.addEventListener('pagehide', () => view.gl.forceContextLoss())
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload() })
  controls.onAction = code => {
    if (code === 'KeyU') sound.switchPlayback()
    else sound.start()
  }
  let progress = 3
  const advance = (n: number) => { progress += n; bar.style.width = progress + '%' }
  const [city] = await Promise.all([
    City.load().then(city => { advance(17); return city }),
    assets.load(() => advance(59 / Assets.total)),
    sound.prepare([...openingLines, ...recallLines]).then(() => advance(9)),
    document.fonts.load('italic 800 46px "Barlow Condensed"'),
    document.fonts.load('700 21px "Barlow Condensed"'),
    document.fonts.load('600 22px Inter'),
    document.fonts.load('700 16px Inter'),
    document.fonts.load('500 16px "IBM Plex Mono"'),
  ])
  tailor(assets.models)
  const game = new Game(city, assets, controls, view, sound, canvas)
  if (new URLSearchParams(location.search).has('profile-campaign')) Object.assign(window, { game, profileGame: () => {
    let objects = 0, visible = 0
    const geometries = new Set(), materials = new Set(), textures = new Set()
    view.scene.traverse(node => {
      objects++
      if ('geometry' in node) geometries.add(node.geometry)
      if ('material' in node) {
        for (const item of Array.isArray(node.material) ? node.material : [node.material]) materials.add(item)
      }
    })
    view.scene.traverseVisible(() => visible++)
    for (const material of materials) {
      for (const value of Object.values(material as object)) {
        if (value?.isTexture) textures.add(value)
      }
    }
    const info = view.gl.info
    return { objects, visible, geometries: geometries.size, materials: materials.size, textures: textures.size,
      glGeometries: info.memory.geometries, glTextures: info.memory.textures, programs: info.programs?.length,
      models: Object.keys(assets.models).length, webgl: view.gl.getContext().isContextLost() }
  } })
  status.textContent = 'San Francisco  /  California'
  advance(6)
  await game.prepare(() => {
    status.textContent = 'Reconnecting your verified run. This can take up to 35 seconds.'
  })
  bar.style.width = '100%'
  intro.inert = true
  intro.classList.add('ready')
  intro.addEventListener('transitionend', e => { if (e.target === intro) intro.remove() })
  requestAnimationFrame(game.frame)
}

void launch().catch(error => {
  console.error(error)
  status.textContent = 'Couldn’t load San Francisco. Check WebGL 2 and refresh.'
})
