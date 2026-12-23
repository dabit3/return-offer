import { openBrowser, useCompactAssets } from './browser.mjs'
import { actTwo, actThree, actFour, actFive, installMissionInput } from './mission-input.mjs'
import { installTwinDriftPilot } from './twin-drift-capture.mjs'
import { execFileSync } from 'node:child_process'
import { finished } from 'node:stream/promises'
import { writeFile, mkdir } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { once } from 'node:events'
const [cut = 'opening', fpsArg = '60', wArg = '1920', durArg, port = '3000'] = process.argv.slice(2)
const width = +wArg,
  height = Math.round((width * 9) / 16),
  fps = +fpsArg,
  duration = Number(durArg ?? (cut.endsWith('marinahayes') ? 44 : 36))
if (
  !/^[a-zA-Z0-9_-]+$/.test(cut) ||
  !Number.isInteger(fps) ||
  fps <= 0 ||
  !Number.isInteger(width) ||
  width <= 0 ||
  width % 2 ||
  height % 2 ||
  !Number.isFinite(duration) ||
  duration <= 0 ||
  !/^\d+$/.test(port)
) {
  throw Error('Use npm run record -- SCENE FPS WIDTH SECONDS PORT. Use even dimensions.')
}
const draft = cut.startsWith('check')
const zeroDemo = cut === 'zerodemo' || cut === 'checkzerodemo'
const twinDrift = /^(check)?twin(sunset|dash)$/.test(cut)
const stunt = cut === 'stunt' || cut === 'checkstunt'
const stuntHill = process.env.STUNT_HILL || 'Filbert St Russian Hill Drop'
const out = 'shots/' + cut
const ready = [
  'localhost',
  'whiteboard',
  'thermal',
  'labels',
  'driver',
  'alignment',
  'found',
  'podcast',
  'pitch',
  ...actTwo,
  ...actThree,
  ...actFour,
  ...actFive,
]
const reel = cut === 'actii' ? actTwo : cut === 'actiii' ? actThree : cut === 'activ' ? actFour : cut === 'actv' ? actFive : undefined
const before = ready.indexOf(reel?.[0] ?? cut.split('-')[1])
await mkdir(out, { recursive: true })
const b = await openBrowser()
const phone = cut.includes('thumb')
const ctx = await b.newContext(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : undefined)
const p = await ctx.newPage()
await useCompactAssets(p, port)
p.on('crash', () => console.error('Chrome renderer crashed; try COMPACT_ASSETS=1 on a low-memory runner.'))
if (phone) {
  const screen = await ctx.newCDPSession(p)
  await p.exposeFunction('thumb', async (gesture) => {
    const issue = (type, touchPoints = []) => screen.send('Input.dispatchTouchEvent', { type, touchPoints })
    const x = 128,
      y = Math.floor(height / 2) - 112
    if (gesture === 'run' || gesture === 'left' || gesture === 'right') {
      await issue('touchStart', [{ x, y }])
      await issue('touchMove', [gesture === 'run' ? { x, y: y - 64 } : { x: x + (gesture === 'left' ? -64 : 64), y }])
    }
    if (gesture.startsWith('steer')) {
      const dx = { steerleft: -45, steerright: 45 }[gesture] ?? 0
      await issue('touchMove', [{ x: x + dx, y: y - (dx ? 45 : 64) }])
    }
    if (gesture === 'stop') await issue('touchEnd')
    if (gesture === 'act') await p.touchscreen.tap(Math.floor(width / 2) - 61, Math.floor(height / 2) - 73)
  })
}
await p.routeWebSocket(
  (url) => url.port === port && url.searchParams.has('token'),
  (socket) => socket.onMessage(() => {}),
)
p.on('response', (r) => {
  if (!r.ok() && r.status() !== 304) {
    errors++
    console.log('HTTP error', r.url())
  }
})
await p.setViewportSize(phone ? { width: width / 2, height: height / 2 } : { width, height })
let errors = 0
p.on('console', (msg) => {
  if (['error', 'log', 'warning'].includes(msg.type())) console.log(msg.text().slice(0, 850))
  if (msg.type() === 'error' || msg.text().includes('GL_INVALID')) errors++
})
p.on('pageerror', (err) => {
  console.log(err.message, err.stack)
  errors++
})
const stream = draft ? null : createWriteStream(out + '/video.h264')
await p.exposeFunction('writeChunk', async (base64) => {
  if (!stream.write(Buffer.from(base64, 'base64'))) await once(stream, 'drain')
})
await p.exposeFunction('storeData', (name, data) => writeFile(out + '/' + name, Buffer.from(data, 'base64')))
await p.exposeFunction('buttons', async () => {
  const style = await p.addStyleTag({
    content: 'canvas, #intro { visibility:hidden !important; } body { background: transparent !important; }',
  })
  try {
    return (await p.screenshot({ omitBackground: true })).toString('base64')
  } finally {
    await style.evaluate((el) => el.remove())
  }
})
await p.addInitScript(installMissionInput)
// Cuts start from the opening mission, not the first-launch flyover.
await p.addInitScript(() => localStorage.setItem('return-offer.flyover.v1', '1'))
if (twinDrift || stunt || cut.endsWith('lombardtrial')) {
  if (twinDrift) await p.addInitScript(installTwinDriftPilot)
  await p.route('**/src/main.ts*', async (route) => {
    const response = await route.fetch()
    const body = (await response.text()).replace('requestAnimationFrame(game.frame);',
      'window.captureGame = game; requestAnimationFrame(game.frame);')
    await route.fulfill({ response, body })
  })
}
await p.addInitScript(
  ({ duration, completed, cut, reel, zeroDemo, twinDrift, stunt, stuntHill }) => {
    window.addEventListener(
      'blur',
      (e) => {
        if (e.target === window) e.stopImmediatePropagation()
      },
      true,
    )
    if (completed.length)
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed, discovered: [], company: 'SyncHole',
          sprint: cut.endsWith('buyer-runwayweather') ? { buyer: true, deferred: 'shift', crews: 28 } : undefined,
          ...(completed.includes('termsheetwar') && (cut.includes('acquired')
            ? { outcome: 'acquired', terms: cut.includes('team') ? 'team' : 'founder' }
            : { outcome: 'independent', terms: cut.includes('founder') ? 'founder' : 'team' })),
        }),
      )
    if (twinDrift || stunt || cut === 'clarionglove' || cut === 'checkclarionglove' || cut.endsWith('dragontea'))
      localStorage.setItem('return-offer.progress.v1', JSON.stringify({ completed: ['localhost'] }))
    if (twinDrift || cut.endsWith('dragontea')) localStorage.setItem('return-offer-weather', 'neon-dusk')
    if (cut === 'castroslalom' || cut === 'checkcastroslalom')
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({ completed: ['localhost'], position: { x: 1306, z: -231.4, yaw: 2.03 } }),
      )
    if (cut.endsWith('alcatrazredwood'))
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({ completed: ['localhost'], position: { x: 4014.98, z: -5411.74, yaw: -0.57 } }),
      )
    if (cut.endsWith('baytraffic') || cut.endsWith('bayfog')) {
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: ['localhost'],
          position: { x: -1986, z: -5443, yaw: -.43 },
        }),
      )
      localStorage.setItem('return-offer-weather', cut.endsWith('bayfog') ? 'karl-fog' : 'neon-dusk')
    }
    if (cut === 'shortcut')
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: ['localhost'],
          discovered: [],
          position: { x: -1894, z: -5395, yaw: 1.2 },
        }),
      )
    if (cut.endsWith('streetlife'))
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: ['localhost'],
          discovered: [],
          position: { x: 3055.24, z: -483.92, yaw: 2.79 },
        }),
      )
    if (cut === 'radiodrive')
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: ['localhost'],
          discovered: [],
          position: { x: 3531, z: -4491, yaw: -1.731 },
        }),
      )
    if (cut.includes('autofinish')) {
      const [x, z, yaw] = {
        mission: [2715.34, 10.96, 3.066],
        california: [3790.93, -3599.94, 1.412],
        montgomery: [4023.81, -4468.68, 2.97956],
        hyde: [2662.87, -4738.2, -0.1557],
        marine: [-1956.23, -5427.61, -1.747],
        market: [4627.45, -3317.37, -2.353],
        haight: [265.46, -1104.18, -1.724],
        mural: [2732.15, 110.84, -0.076],
        geary: [3784.18, -3040.9, -1.76],
        noe: [1903.52, 574.96, 1.497],
      }[cut.split('_')[1]]
      const position = { x, z, yaw }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'podcast',
            'pitch',
          ],
          discovered: [],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('fortwalk')) {
      const [u, v, floor, dir] = {
        arrival: [26.96, 19.31, 0, -0.948],
        gate: [7.4, 16.43, 0, 0],
        room: [3.33, -28.64, 0, 0.037],
        climb: [12.12, -14.25, 2, Math.PI / 2],
        roof: [26.2, -7.663, 3, -Math.PI / 2],
        lantern: [0.66, -39.29, 3, -Math.PI / 2],
        guns: [13.21, -38.95, 3, -Math.PI / 2],
        inside: [7.44, -1.721, 0, 0],
        wall: [46.97, -3.18, 0, -0.55],
      }[cut.split('_')[1]]
      const a = Math.atan2(2, 3)
      const position = {
        x: -2382.75 + u * Math.cos(a) + v * Math.sin(a),
        z: -5590.5 - u * Math.sin(a) + v * Math.cos(a),
        y: 2.76 + floor * 4.03,
        yaw: dir - a,
      }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'podcast',
            'pitch',
          ],
          discovered: ['fort', 'hut', 'wharf'],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('baywalk')) {
      const [cx, cz, a, u, v, dir] = {
        lobby: [-1824.25, -5365.625, -1.9635, 0, -21.87, 0],
        shelf: [-1824.25, -5365.625, -1.9635, -0.22, -9.42, 0],
        pier: [-1819.3, -5385.6, 0.481, 0, -3.58, 0],
        rod: [-1819.3, -5385.6, 0.481, 14.52, 111.56, -Math.PI / 2],
        wake: [-1819.3, -5385.6, 0.481, -0.76, 76.5, Math.PI],
      }[cut.split('_')[1]]
      const position = {
        x: cx + u * Math.cos(a) + v * Math.sin(a),
        z: cz + u * Math.sin(a) - v * Math.cos(a),
        yaw: dir + a,
      }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'podcast',
            'pitch',
          ],
          discovered: ['hut', 'wharf'],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('steinerwalk')) {
      const [u, v, dir] = {
        approach: [3.88, 53.44, -0.23],
        square: [10.6, 65, -0.15],
        down: [23.66, 24.82, -Math.PI * 0.5],
        rise: [-9.105, 13.26, 0],
        azure: [11.955, 12.93, 0],
        lead: [-2.085, 12.96, 0],
        parlor: [-1.24, 10.97, Math.PI],
        blues: [8.14, 10.98, Math.PI],
        up: [-27.3, 23.1, Math.PI * 0.5],
        detour: [24.4, 11.01, -Math.PI * 0.5],
        bay: [11.955, 6.21, Math.PI],
        trees: [-20, 10.975, Math.PI * 0.5],
      }[cut.split('_')[1]]
      const a = -Math.PI / 2 + 0.158
      const position = {
        x: 1519 + u * Math.cos(a) + v * Math.sin(a),
        z: -1806 - u * Math.sin(a) + v * Math.cos(a),
        yaw: dir - a,
      }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'podcast',
            'pitch',
          ],
          discovered: ['steiner'],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('darkroom')) {
      const position = { x: -5637.45, z: -2029.38, yaw: -1.94711236627 }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'podcast',
            'pitch',
          ],
          discovered: ['cliff'],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('cliffwalk')) {
      const [u, v, dir] = {
        drive: [25.2, 6.1, -1.57],
        door: [12.2, -32.8, Math.PI],
        front: [10.4, -8.4, Math.PI],
        stairs: [12.23, 13.31, -Math.PI / 2],
        camera: [-5.7, 13.81, -Math.PI / 2],
        sea: [-19.67, 6.77, 0],
        trail: [23.49, -43.52, 0],
        bistro: [-19.84, -16.65, 0],
      }[cut.split('_')[1]]
      const a = Math.PI / 8
      const position = {
        x: -5633.6 + u * Math.cos(a) + v * Math.sin(a),
        z: -2045.7 - u * Math.sin(a) + v * Math.cos(a),
        yaw: dir - a,
      }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'podcast',
            'pitch',
          ],
          discovered: ['cliff'],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('saltwalk')) {
      const [x, z, yaw] = {
        bath: [-5590.5, -2284.6, -1.82],
        west: [-5623.92, -2264.22, -Math.PI * 0.5],
        rail: [-5644.67, -2259.64, Math.PI],
        rock: [-5659.6, -2214.4, 3.115],
        ocean: [-5554.2, -1116, -0.035],
        wash: [-5557.68, -1122.3, -1.46],
        print: [-5555.4, -1125.6, -0.018],
        strand: [-5555.2, -1712, -0.05],
        walkline: [-5555.4, -1125.6, -0.018],
        wade: [-5558.65, -1113, 0.079],
        sides: [-5559.14, -1113.6, 0.05],
        jog: [-5557.2, -1120, 0.076],
        wetshoe: [-5556.2, -1125.6, 0.207],
        foam: [-5558.87, -1113.6, 0.066],
        fromsea: [-5557.68, -1114.1, 0.085],
      }[cut.split('_')[1]]
      const position = { x, z, yaw }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'podcast',
            'pitch',
          ],
          discovered: [],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('oceanwalk')) {
      const position = { x: 3450.6, z: -5415.7, yaw: -0.677 }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'pitch',
          ],
          discovered: ['pier'],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('junction') || cut.includes('walkup')) {
      const yaw = Math.atan2(13.5, -178)
      const [s, r] = cut.includes('junction') ? [148, 4.33] : [70, 9.76]
      const position = {
        x: 2713 + s * Math.sin(yaw) + r * Math.cos(yaw),
        z: -26.25 - s * Math.cos(yaw) + r * Math.sin(yaw),
        yaw,
      }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'pitch',
          ],
          discovered: ['mission'],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    let time = 0
    if (cut.includes('windowtour')) {
      const [id, sign, s, d, look] = {
        mission: ['mission', -1, 25.8, 1.28, -1],
        storefront: ['mission', -1, 10.1, 1.94, 1],
        office: ['mission', -1, 6.85, 1.72, 1],
        haight: ['haight', -1, 16.6, 0.94, -1],
        drain: ['haight', -1, 16.6, -1.02, -1],
        hill: ['hill', 1, 88.5, -1.23, 1],
        hillwalk: ['hill', -1, 17, 1.23, -1],
        cross: ['mission', -1, 7.9, -5.52, 0],
        fog: ['mission', -1, 113.5, -4.4, 1],
      }[cut.split('_')[1]]
      const [x, z, dx, dz, w] = {
        mission: [2753.25, 506.75, 13.5, 177.75, 7.7],
        haight: [270.25, -1111.25, -145, 23.25, 6.4],
        hill: [2693.5, -4560, -16.5, -103.5, 5.4],
      }[id]
      const l = Math.hypot(dx, dz),
        r = sign * (w + d)
      const yaw = Math.atan2(dx, -dz) + (look < 0 ? Math.PI : look === 0 ? -Math.PI / 2 : 0)
      const position = { x: x + (dx * s - dz * r) / l, z: z + (dz * s + dx * r) / l, yaw }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'podcast',
            'pitch',
          ],
          discovered: [],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('arbor')) {
      const [x, z, yaw] = {
        sky: [2765.23, 532.71, -0.076],
        gold: [2764.91, 531.44, -0.076],
        green: [-3022, -950, 2.09],
        tree: [1899, -3101, -2.86],
        marine: [-1963, -5426.5, -1.72],
        fog: [-1984, -5436, -0.438],
        park: [4938.3, -2396, -0.82],
        grove: [-2239.3, -3673, -2.98],
      }[cut.split('_')[1]]
      const position = { x, z, yaw }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'podcast',
            'pitch',
          ],
          discovered: [],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
    }
    if (cut.includes('pedlight')) {
      const [x, z, yaw, step, start, turn] = [
        [2744.893812704685, 526.6600008509695, 0.6539895169746981, 11, 12, -0.537648008758258],
        [253.86988895840656, -1117.2726208800714, 2.2959796178270038, 7, 8, -0.5874837769110473],
        [105.03890168414905, -1093.3216073574636, 2.067020318741672, 11, 9, -0.46231897082011075],
        [1842.1348700095143, -3288.205679771284, 2.4133917594046834, 7, 11, -0.7048959184887211],
        [2455.829644319266, -710.3331755864504, 0.7975260109466193, 7, 7, -0.7647383754424897],
        [2496.821812463418, -172.9904115077978, 0.7984940648553046, 7, 8, -0.7647383754425338],
        [2550.8134213023704, 538.3132345401809, 0.7980668437765689, 7, 8, -0.7647383754424947],
        [2757.9982970569467, 695.8038487072569, 1.1641224619377823, 3.3, 11, -1.0095049259751394],
        [2650.024414883922, -725.3890917323777, 0.8664997742568702, 7, 6, -0.646049619577003],
        [2676.637156302977, -359.9456456984328, 0.7054363817561038, 11, 12, -0.5905180935525222],
        [2690.577150476538, -191.31751205986293, 1.1713074269311041, 3.3, 10, -0.6719082706916201],
      ][+cut.split('_')[1]]
      const position = { x, z, yaw }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'pitch',
          ],
          discovered: [],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
      window.stripe = { step, start: start + 4, turn }
    }
    if (cut.includes('glasswalk')) {
      const route = cut.split('_')[1]
      const byDoor = (x, z, yaw, d, s) => [x + d * Math.cos(yaw), z + d * Math.sin(yaw), yaw, s, -1]
      const [x, z, yaw, start, wall] = {
        houston: byDoor(2951, -4864.249, 3.08281, 2.53, -5.27),
        brick: byDoor(3975.001, -4427.619, 2.98411, 2.53, -4.96),
        leavenworth: byDoor(2822.625, -4737.75, 2.964964, 2.99, -5.36),
        green: byDoor(4007.494, -4441.332, -1.76302, 2.05, -4.63),
        pipes: byDoor(2514.59, -4414.41, -1.72525, 1.53, -3.8),
        lobby: byDoor(2581.863, -4427.623, -1.72209, 1.78, -4.2),
        brunette: byDoor(2488.495, -4194.124, -1.71949, 2.44, -4.66),
        downtown: [4018.073, -4486.76972, 2.97956409, -1.1, 1],
        filbert: [2534.921145, -4418.292191, -1.73005777, -3.38, -1],
        dining: [2822.47556117, -206.40409472, -1.72060879, -3.65, -1],
        noodles: [2921.64888994, -34.77688243, -1.73070944, -4.74, -1],
        california: [3830.9260357, -3585.93657, -1.72945159, -6.52, -1],
        bikes: [138.24132747, -1189.27832, -1.72422035, -4.12, -1],
        vested: [1065.23370472, -361.22545282, -1.67046498, -4.85, -1],
        merge: [2365.13811022, -4603.82557991, -1.78322834, -5.01, -1],
        mural: [2701.54426178, -12.17078263, -0.03224688, -3.68, -1],
        chestnut: [2774.72061638, -4777.82638729, -1.73309728, -3.8, -1],
        geary: [3761.23335836, -3042.95724088, -1.75969351, -4.8, -1],
        haight: [148.48821964, -1084.288397, -1.667270106, -4.91, -1],
        pivot: [4088.6707467, -3030.9706113, -2.34804872, -2.84, -1],
        pine: [4018.8465151, -3510.0174246, -1.7681919, -4.55, -1],
        lombard: [2907.69, -4705.4, -1.78, -0.68, -1],
        landing: [4018.073, -4486.76972, 2.97956409, 1.4, 1],
        iron: [4018.073, -4486.76972, 2.97956409, 3.55, 1],
        stairs: [4018.073, -4486.76972, 2.97956409, 9.4, 1],
        ladder: [4018.073, -4486.76972, 2.97956409, 11.9, 1],
        lookout: [4021.605, -4487.347, 2.97956409, 5.67, 1],
        trolley: [2660.52554, -4717.5994, -0.1557335, -3.1, -1],
        burritos: [2731.898534, 94.66706, 3.065894876, -2.65, -1],
        cafe: [4631.8056473, -3328.93559, -2.35297907, -4.35, 1],
        market: [2708.828497, 47.27602916, 3.065894876, -5.34, 1],
        montgomery: [4018.073, -4486.76972, 2.97956409, -6.4, 1],
      }[route]
      const position = { x: x + start * Math.sin(yaw), z: z - start * Math.cos(yaw), yaw }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'pitch',
          ],
          discovered: [],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
      const progress = JSON.parse(localStorage.getItem('return-offer.progress.v1'))
      progress.completed.splice(-1, 0, 'podcast')
      localStorage.setItem('return-offer.progress.v1', JSON.stringify(progress))
      window.shop = { route, wall }
    }
    if (cut.includes('hilltread')) {
      const [x, z, dir, at, facing, uphill] = {
        filbert: [2534.921145, -4418.292191, -1.73005777, 14, -1, true],
        montgomery: [4018.073, -4486.76972, 2.97956409, 0.5, 1, false],
        noe: [1895.724, 579.2444, 1.49713848, 15, 1, true],
        larkin: [3000.232, -4453.647, -0.15374083, 0, -1, false],
        hyde: [2660.52555, -4717.59944, -0.1557335, 0, -1, false],
        california: [3825.0074, -3584.9511, 1.412141, 0, 1, false],
      }[cut.split('_')[1]]
      const position = {
        x: x + at * Math.sin(dir),
        z: z - at * Math.cos(dir),
        yaw: dir + (uphill ? Math.PI : 0),
      }
      localStorage.setItem(
        'return-offer.progress.v1',
        JSON.stringify({
          completed: [
            'localhost',
            'whiteboard',
            'thermal',
            'labels',
            'driver',
            'alignment',
            'found',
            'pitch',
          ],
          discovered: [],
          position,
          company: 'SyncHole',
          round: 1,
        }),
      )
      window.hill = { uphill, facing }
    }
    let offline
    window.AudioContext = function () {
      offline = new OfflineAudioContext(2, Math.round(duration * 44100), 44100)
      Object.defineProperty(offline, 'currentTime', { get: () => time })
      let running = false
      Object.defineProperty(offline, 'state', { get: () => (running ? 'running' : 'suspended') })
      offline.resume = async () => {
        running = true
      }
      offline.suspend = async () => {
        running = false
      }
      // OfflineAudioContext records the mix after the last game frame. Anchor the
      // master volume changes to the input timestamp during the sound-control demo.
      if (cut === 'speaker') {
        const makeGain = offline.createGain.bind(offline)
        offline.createGain = () => {
          offline.createGain = makeGain
          const master = makeGain()
          Object.defineProperty(master.gain, 'value', {
            set: (value) => master.gain.setValueAtTime(value, time),
          })
          return master
        }
      }
      const make = offline.createBufferSource.bind(offline)
      offline.createBufferSource = function () {
        const node = make()
        const start = node.start.bind(node),
          stop = node.stop.bind(node)
        node.start = (t = 0, ...args) => start(t || time, ...args)
        node.stop = (t = 0) => stop(t || time)
        return node
      }
      return offline
    }
    function toBase64(bytes) {
      const s = []
      for (let i = 0; i < bytes.length; i += 16384)
        s.push(String.fromCharCode(...bytes.subarray(i, i + 16384)))
      return btoa(s.join(''))
    }
    const renderQueue = new Map()
    window.tickCapture = () => {
      const queue = Array.from(renderQueue.values())
      renderQueue.clear()
      for (const fn of queue) fn(110000)
    }
    let key = 0
    window.requestAnimationFrame = (fn) => {
      renderQueue.set(++key, fn)
      return key
    }
    window.cancelAnimationFrame = (id) => renderQueue.delete(id)
    let labels = []
    const print = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (str, ...args) {
      if (this.canvas.id === 'hud') labels.push(str)
      return print.call(this, str, ...args)
    }
    window.renderGame = async ({ fps, width, height, draft, cut }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const c = canvas.getContext('2d', { alpha: false })
      const scene = document.getElementById('world')
      const hud = document.getElementById('hud')
      const pending = []
      let encoder, error
      if (!draft) {
        const config = {
          codec: 'avc1.64002a',
          width,
          height,
          bitrate: width > 1600 ? 24000000 : 15000000,
          framerate: fps,
          avc: { format: 'annexb' },
          latencyMode: 'realtime',
          hardwareAcceleration: 'no-preference',
        }
        const ok = await VideoEncoder.isConfigSupported(config)
        if (!ok.supported) throw Error('H264 profile not available')
        encoder = new VideoEncoder({
          error: (e) => {
            error = e
          },
          output: (chunk) => {
            const array = new Uint8Array(chunk.byteLength)
            chunk.copyTo(array)
            pending.push(window.writeChunk(toBase64(array)))
          },
        })
        encoder.configure(config)
      }
      const down = (code, on = true) =>
        window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true }))
      const up = (code) => down(code, false)
      let action = 0,
        approached = 0,
        verified = 0,
        taken = 0
      const press = (code) => {
        down(code)
        up(code)
      }
      const runframe = () => {
        const queue = Array.from(renderQueue.values())
        renderQueue.clear()
        for (const frame of queue) frame(time * 1000 + 100)
        if (!queue.length) throw Error('No frame callback at ' + time)
      }
      async function atlas(id, action = 'travel') {
        press('KeyM')
        runframe()
        const place = document.querySelector('#stops button[data-id="' + id + '"]')
        if (!place) throw Error('Cannot find ' + id)
        place.click()
        if (cut.includes('transfer') || (cut.includes('bellfilm') && id === 'streetcar')) {
          const chooser = document.querySelector('#boarding')
          chooser.selectedIndex = cut.includes('bellfilm') ? 2 : +cut.match(/transfer(\d+)/)[1]
          chooser.dispatchEvent(new Event('change', { bubbles: true }))
          console.log('Stop', chooser.value)
        }
        document.querySelector('[data-action="' + action + '"]').click()
        while (!document.getElementById('transit').hidden) await new Promise((r) => setTimeout(r, 8))
      }
      const alcatrazRedwoodTour = cut.endsWith('alcatrazredwood')
      const bayTour = cut.endsWith('baytraffic')
      const bayFog = cut.endsWith('bayfog')
      const [, requestedSite, destination] = alcatrazRedwoodTour ? [] : cut.split('-')
      let site = reel?.[0] ?? requestedSite
      const reelScreens = new Set()
      const parkTour = cut.endsWith('southpark')
      const missionTour = cut === 'missiondistrict' || cut === 'checkmissiondistrict'
      const marinaHayesTour = cut === 'marinahayes' || cut === 'checkmarinahayes'
      const lanternDemoTour = cut === 'lanterndemo'
      const arrDemo = cut.endsWith('arrdemo')
      const satireTour = cut === 'waterfrontsatire'
      const playaCoitTour = cut === 'playacoit' || cut === 'checkplayacoit'
      const sutroTour = cut === 'sutro' || cut === 'checksutro'
      const shorelinePair = cut === 'shorelinepair' || cut === 'checkshorelinepair'
      const clarionGloveTour = cut === 'clarionglove' || cut === 'checkclarionglove'
      const lombardYachtTour = cut === 'lombardyacht' || cut === 'checklombardyacht'
      const hairpins = cut.endsWith('lombardtrial')
      const castroSlalomTour = cut === 'castroslalom' || cut === 'checkcastroslalom'
      const parkHaightTour = cut === 'parkhaight' || cut === 'checkparkhaight'
      const dragonTeaTour = cut === 'dragontea' || cut === 'checkdragontea'
      const overlookTour = cut === 'overlooks'
      const travelEncounter = async (name) => {
        press('KeyJ')
        runframe()
        document.querySelector('[aria-controls="tracker-encounters"]').click()
        document.querySelector('[aria-label="Fast travel · ' + name + '"]').click()
        while (!document.getElementById('transit').hidden) await new Promise((r) => setTimeout(r, 8))
      }
      let overlookLines = 0
      const streetTour = cut.endsWith('streetlife')
      let arcX = 0,
        arcY = 0
      const drag = (x, y) => {
        const pointer = (type, movementX = 0, movementY = 0) =>
          hud.dispatchEvent(
            new PointerEvent(type, {
              pointerType: 'mouse',
              pointerId: 1,
              buttons: 1,
              movementX,
              movementY,
              bubbles: true,
            }),
          )
        const dx = Math.round(x / 0.0032),
          dy = Math.round(-y / 0.0029)
        if (dx === arcX && dy === arcY) return
        pointer('pointerdown')
        pointer('pointermove', dx - arcX, dy - arcY)
        pointer('pointerup')
        arcX = dx
        arcY = dy
      }
      if (cut.startsWith('ultra') || cut.startsWith('checkultra')) {
        press('KeyM')
        runframe()
        document.querySelector('[data-action="quality"]').click()
        document.querySelector('[data-action="close"]').click()
      }
      if (site && site !== 'start') await atlas(site)
      if (parkTour) await atlas('south-park')
      if (missionTour) await atlas('series-picnic')
      if (arrDemo) await atlas('stealth-demo')
      if (marinaHayesTour) await atlas('founder-run-club')
      if (lanternDemoTour) {
        await atlas('dragon')
        press('KeyL')
      }
      if (satireTour) await atlas('founder-content')
      if (parkHaightTour) {
        await atlas('tea-garden-bison')
        press('KeyB')
      }
      if (dragonTeaTour) {
        await atlas('dragon')
        press('KeyB')
      }
      if (overlookTour) {
        await atlas('barkllm')
        press('KeyB')
      }
      if (playaCoitTour) {
        await atlas('playa-art-car')
        press('KeyL')
      }
      if (sutroTour) {
        await atlas('lands-end-golden-gate')
        press('KeyE')
      }
      if (shorelinePair) {
        await atlas('mccovey-cove')
        press('KeyB')
      }
      if (clarionGloveTour) await travelEncounter('Mission Dolores & Clarion Alley Murals')
      if (lombardYachtTour || hairpins) await atlas('lombard-trial')
      if (stunt) {
        press('KeyJ')
        runframe()
        document.querySelector('[aria-controls="tracker-stunts"]').click()
        document.querySelector('[aria-label="Fast travel · ' + stuntHill + '"]').click()
        while (!document.getElementById('transit').hidden) await new Promise((r) => setTimeout(r, 8))
      }
      if (zeroDemo || twinDrift) {
        press('KeyJ')
        runframe()
        document.querySelector('[aria-controls="tracker-hustles"]').click()
        const title = twinDrift ? 'Twin Peaks Sunset Drift' : 'Zero-Disengagement Demo Run'
        document.querySelector('[aria-label="Fast travel · ' + title + '"]').click()
        while (!document.getElementById('transit').hidden) await new Promise((r) => setTimeout(r, 8))
      }
      if (castroSlalomTour || bayTour || bayFog) {
        press('KeyM')
        runframe()
        document.querySelector('[data-action="roam"]').click()
        if (castroSlalomTour) press('KeyL')
      }
      if (destination) await atlas(destination, 'route')
      if (site) await new Promise((r) => setTimeout(r, 250))
      let log = ''
      let lastButtonState, controls
      const travel = document.getElementById('fast-travel'),
        sound = document.getElementById('sound'),
        launcher = document.getElementById('phone-launch'),
        radio = document.getElementById('tech-radio'),
        fund = document.getElementById('fundraise')
      const startWall = performance.now()
      let lanternDemoRoast = false
      let arrPitch = false
      const landmarkPitches = new Set()
      let demoFinished = false
      if ((twinDrift || stunt || hairpins) && !window.captureGame) throw Error('Launch the Vite dev server to record ' + cut)
      const driftPilot = twinDrift ? window.makeTwinDriftPilot(window.captureGame) : undefined
      const drift = window.captureGame?.world.twinPeaksDrift
      const driving = stunt ? window.captureGame.driving : undefined
      let stuntAir = false, stuntDone = false
      let driftFinished = false
      const shots = [
        0, 2.7, 3.45, 4.35, 5.7, 7.2, 9.8, 11.5, 12.9, 14.7, 16.9, 18.5, 20.5, 22.5, 23.5, 25.5, 27.3, 30,
        32.8, 35, 37, 40, 41.5, 43, 44.25, 46.85, 48, 50.6, 52, 56.8, 60, 63, 65, 68, 71, 75,
      ].map((t) => Math.round(t * fps))
      if (playaCoitTour)
        for (const t of [1.2, 3.2, 7, 11, 13.2, 17.1]) shots.push(Math.round(t * fps))
      if (sutroTour)
        for (const t of [1.2, 2.4, 5.2, 6.5, 7.6, 12.1, 16.6]) shots.push(Math.round(t * fps))
      if (lombardYachtTour)
        for (const t of [0.5, 2.6, 5.2, 8.0, 10.6, 14.5, 16.5]) shots.push(Math.round(t * fps))
      if (castroSlalomTour) for (const t of [3, 6, 19, 21.7, 23.2, 26.8, 28.5]) shots.push(Math.round(t * fps))
      if (parkHaightTour) for (const t of [2.5, 6.5, 11.5, 15.5]) shots.push(Math.round(t * fps))
      if (overlookTour) for (const t of [2, 8, 10.5, 15.5]) shots.push(Math.round(t * fps))
      if (cut.includes('duskride'))
        for (const t of [3.55, 6.1, 9.1, 10.85, 12.2, 14.2]) shots.push(Math.round(t * fps))
      if (streetTour)
        for (const t of [1.55, 3.2, 3.72, 4.05, 5.1, 5.45, 6.15, 6.5, 7, 11.72, 12.1, 12.45, 13.35])
          shots.push(Math.round(t * fps))
      if (site === 'burrito')
        for (const t of [
          1.2, 6.6, 8.7, 10.1, 11.2, 13.9, 17.4, 19.4, 21.6, 23.1, 24.4, 25.7, 26.4, 27.15, 27.75, 28.6,
          31.65, 33.5, 36.8, 38.4, 40.2,
        ])
          shots.push(Math.round(t * fps))
      if (site === 'labels')
        for (const t of [
          0.36, 0.71, 0.88, 1.04, 1.46, 1.72, 2.38, 2.65, 3.15, 3.7, 3.93, 4.14, 4.4, 4.67, 4.91, 5.22, 5.78,
          6.58, 7.83, 8.65, 9.18, 10.15, 11.68, 13.6, 14.5, 15.04, 15.44, 15.91, 16.05,
        ])
          shots.push(Math.round(t * fps))
      if (site === 'attendance')
        for (const t of [
          1.49, 2.31, 4.13, 6.89, 7.64, 10.52, 13.43, 15.78, 18.98, 19.17, 20.4, 21.33, 23.83, 24.75, 26.1,
          28.49, 29.33, 31.43, 33.53, 35.12, 37.78, 39.5, 41, 42.34, 43.51, 45.56, 47.2, 48.55,
        ])
          shots.push(Math.round(t * fps))
      if (site === 'chairs')
        for (const t of [
          1.2, 6.2, 7.9, 10.1, 13.3, 14.96, 15.34, 15.54, 15.66, 15.84, 16.03, 16.26, 17.55, 18.25, 19.37,
          21.22, 24.45, 26.18, 28.47, 28.9, 29.48, 30.21, 31.22, 32.89, 34.35, 36.14, 37.11, 39.85, 40.9,
        ])
          shots.push(Math.round(t * fps))
      if (site === 'found')
        for (const t of [
          1.88, 2.05, 2.24, 2.95, 3.96, 4.46, 5.13, 5.32, 5.48, 5.96, 6.1, 7.5, 8.1, 8.3, 9.13, 9.6, 10.1,
          10.35, 10.82, 11.04, 11.87, 13.32, 15.37, 17.53, 19.3,
        ])
          shots.push(Math.round(t * fps))
      let blankFrames = 0
      const parkLines = new Set()
      const missionLines = new Set()
      let backupTape = ''
      const briefings = new Set()
      if (missionTour) for (const t of [1, 6, 10.5, 16, 21, 26.5]) shots.push(Math.round(t * fps))
      const marinaHayesLines = new Set()
      if (marinaHayesTour) for (const t of [0.8, 3.5, 11.5, 15, 18, 25]) shots.push(Math.round(t * fps))
      if (lanternDemoTour) for (const t of [2.5, 7.35, 11.5, 16.2, 20.2]) shots.push(Math.round(t * fps))
      if (alcatrazRedwoodTour) for (const t of [0.45, 2.5, 9.55, 14.75]) shots.push(Math.round(t * fps))
      if (bayTour) for (const t of [0.2, 1.8, 3.4, 5, 6.6, 8.2, 9.7, 11, 15.8]) shots.push(Math.round(t * fps))
      let bayPitch = false
      const satireLines = new Set()
      const playaCoitLines = new Set()
      const dockGroveScenes = new Set()
      const shorelineDialogue = shorelinePair ? [
        [0.7, /The glove’s for the ball/],
        [7, /Public markets are closed today|that’s a down round/],
        [15.7, /I feed it twice a day/],
        [24.5, /We’re staying single-origin|I bake at four on Saturdays/],
      ] : []
      const missingShorelineLines = new Set(shorelineDialogue
        .filter(([start]) => start < duration)
        .map(([, line]) => line))
      // Speech lengths vary. E is ignored until the interaction prompt returns.
      const talk = (prompt, start, count) => {
        if (time >= start && taken < count && labels.includes(prompt)) {
          press('KeyE')
          taken++
        }
      }
      const parkHaightLines = new Set()
      const clarionGloveLines = new Set()
      if (clarionGloveTour) for (const t of [1.4, 9.4, 13]) shots.push(Math.round(t * fps))
      const lombardYachtEvents = new Set()
      let premiereSeen = false, slalomDone = false, slalomWeave = 0, steerUntil = 0
      const slalomCalls = ['PARKED IN PRODUCTION', 'MATCHA QUEUE BYPASSED', 'YOU DODGED THE PIVOT', 'SURGE PRICING EVADED']
      if (satireTour)
        for (const t of [1, 2.2, 6, 12, 13.2, 17, 21.2, 23, 27])
          shots.push(Math.round(t * fps))
      if (cut.includes('hatch')) for (let t = 17.25; t < 23; t += 0.25) shots.push(Math.round(t * fps))
      if (site === 'thermal') for (let t = 7; t < duration; t += 0.255) shots.push(Math.round(t * fps))
      let inCar = 0,
        moveTime = 0,
        switched = false,
        step = 0
      if (site === 'routine') for (let t = 29; t < duration; t += 0.79) shots.push(Math.round(t * fps))
      if (site === 'dinner') for (let t = 1.1; t < duration; t += 0.75) shots.push(Math.round(t * fps))
      if (site === 'exit') for (let t = 0.8; t < duration; t += 0.73) shots.push(Math.round(t * fps))
      if (site === 'theft') {
        for (let t = 0.8; t < duration; t += 0.74) shots.push(Math.round(t * fps))
        for (let t = 12; t < 15.62; t += 0.12) shots.push(Math.round(t * fps))
      }
      if (
        cut.includes('pedlight') ||
        cut.includes('autofinish') ||
        cut.includes('saltwalk') ||
        cut.includes('cliffwalk')
      )
        for (let t = 0.6; t < duration; t += 0.6) shots.push(Math.round(t * fps))
      if (cut.includes('arbor') || cut.includes('windowtour') || cut.includes('steinerwalk'))
        for (let t = 0.6; t < duration; t += 0.47) shots.push(Math.round(t * fps))
      if (cut.includes('hilltread') || cut.includes('glasswalk'))
        for (const t of [
          0.42, 0.75, 1.12, 1.66, 1.97, 2.42, 3.28, 3.72, 3.88, 4.13, 4.62, 4.9, 5.11, 5.32, 5.65, 5.94, 6.29,
          6.56, 6.9,
        ])
          shots.push(Math.round(t * fps))
      if (cut.includes('secondround'))
        for (const t of [
          32.7, 33.8, 34.7, 35.55, 35.94, 36.23, 36.6, 36.75, 37.42, 38.0, 38.39, 38.56, 38.77, 39, 39.25,
          39.5, 39.75, 40, 40.36, 40.51, 40.77, 41.1, 41.45, 41.9, 42.19, 42.75, 43.25, 43.83,
        ])
          shots.push(Math.round(t * fps))
      if (cut.includes('carry')) for (let t = 18; t < duration; t += 0.23) shots.push(Math.round(t * fps))
      let reelIndex = 0
      let reelStart = 0
      let reelCompleted
      for (let i = 0; i < duration * fps; i++) {
        time = i / fps
        if (reel && labels.includes('MISSION COMPLETE')) reelCompleted ??= time
        if (reel && reelIndex < reel.length - 1 && reelCompleted !== undefined &&
            (cut === 'actii' ? time - reelStart >= 13 : time - reelCompleted >= 1.5)) {
          reelStart = time
          reelCompleted = undefined
          site = reel[++reelIndex]
          await atlas(site)
          action = approached = verified = taken = 0
          labels = []
        }
        if (site === 'pitch' && i % 4 === 0) {
          const wait = startWall + time * 1000 - performance.now()
          if (wait > 0) await new Promise((r) => setTimeout(r, wait))
        }
        if (cut === 'retries-driver' && action < 2) {
          if (labels.includes('Get behind the wheel')) {
            press('KeyR')
            runframe()
            while (!document.getElementById('transit').hidden) await new Promise(r => setTimeout(r, 8))
            action++
          }
        } else if (stunt) {
          if (i === 0) {
            press('KeyF')
            down('KeyW')
          }
          if (i === Math.round(.25 * fps) && window.captureGame.runner.firstPerson) press('KeyB')
        } else if (driftPilot) {
          if (i === 0) drag(-0.36, 0.14)
          if (i === Math.round(1.1 * fps)) drag(0, 0)
          if (i === Math.round(1.2 * fps)) press('KeyF')
          if (i === Math.round(2.1 * fps)) press('KeyE')
          if (cut.endsWith('twindash') && i === Math.round(5.2 * fps) && !window.captureGame.runner.firstPerson) press('KeyB')
          driftFinished ||= drift.best !== undefined
          if (driftFinished) down('Space')
          if (time > 2.1) driftPilot(driftFinished)
        } else if (zeroDemo) {
          const at = (t) => i === Math.round(t * fps)
          if (at(1.15)) press('KeyF')
          if (at(1.7)) press('KeyE')
          if (at(2.0)) down('KeyW')
          if (at(8.0)) down('KeyA')
          if (at(8.5)) {
            up('KeyA')
            down('KeyD')
          }
          if (at(9.0)) up('KeyD')
          if (!demoFinished && localStorage.getItem('return-offer.zero-disengagement.best.v1')) {
            demoFinished = true
            up('KeyW')
            down('Space')
          }
        } else if (bayTour || bayFog) {
          const at = (t) => i === Math.round(t * fps)
          if (at(0)) press('KeyB')
          if (!bayTour || time < 8.5) {
            const t = Math.min(1, time / 8)
            drag(-.035 + .075 * t * t * (3 - 2 * t), .085)
          } else {
            if (at(8.55)) await atlas('bay-swimmer')
            if (at(8.75)) press('KeyL')
            if (at(9.7) || at(14.7)) press('KeyE')
          }
        } else if (alcatrazRedwoodTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(0)) {
            press('KeyB')
            drag(-0.15, -0.19)
          }
          if (at(0.15)) down('KeyW')
          if (at(1.2)) {
            up('KeyW')
            down('KeyX')
          }
          if (at(1.28)) drag(-0.39, -0.02)
          if (at(1.48)) press('KeyE')
          if (at(5.8)) drag(-0.15, -0.06)
          if (at(6.04)) down('KeyW')
          if (at(7.7)) up('KeyX')
          if (at(8.88) || labels.includes('Peer at Alcatraz Island')) up('KeyW')
          if (at(9.05)) press('KeyE')
          if (at(11.35)) await atlas('redwood-park')
          if (at(11.6)) {
            down('KeyW')
            down('KeyX')
          }
          if (at(13.04)) up('KeyW')
          if (at(13.2)) press('KeyE')
        } else if (cut === 'radiodrive') {
          const at = (t) => i === Math.round(t * fps)
          if (at(0.25)) press('KeyF')
          if (at(0.58)) press('KeyT')
          if (at(0.75)) down('KeyW')
          if (at(3.65)) up('KeyW')
          if (at(2.7) && radio.querySelector('button').getAttribute('aria-pressed') !== 'true')
            throw Error('SF Tech Radio did not tune in')
          if (at(11.8)) down('Space')
          if (at(12.9)) {
            up('Space')
            press('KeyF')
          }
          if (at(13.75) && !radio.hidden) throw Error('SF Tech Radio stayed visible after exiting the car')
        } else if (streetTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(0)) down('KeyX')
          if (at(0.12)) down('KeyW')
          if (at(2.3)) up('KeyW')
          if (at(2.85)) drag(-0.62, 0)
          if (at(6.7)) drag(-0.32, 0)
          if (at(8.2)) press('KeyF')
          if (at(9)) down('KeyW')
          if (at(9.6)) down('KeyD')
          if (at(10.04)) up('KeyD')
          if (at(10.43)) down('KeyA')
          if (at(10.76)) up('KeyA')
          if (at(11.5) || at(12.25)) press('KeyH')
          if (at(12.4)) {
            up('KeyW')
            down('Space')
          }
          if (at(14.3)) up('Space')
          if (at(16.1)) press('KeyF')
          if (at(18.1)) down('KeyW')
          if (at(22.2)) up('KeyW')
        } else if (sutroTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(2.7)) {
            press('KeyE')
            runframe()
            await atlas('lands-end-overlook')
          }
          if (at(3) || at(5.45)) press('KeyE')
          talk('Talk to the Digital Detox Founder', 6.7, 3)
          if (at(5.65)) {
            await atlas('sutro-detox')
            press('KeyB')
          }
        } else if (missionTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(0)) press('KeyB')
          if (at(10)) await atlas('human-yoga')
          if (at(20)) await atlas('rent-service')
          if (at(2) || at(12) || at(22)) press('KeyE')
        } else if (marinaHayesTour) {
          if (!i) press('KeyB')
          if (taken === 0) talk('Join the warm-up', 1.2, 1)
          else if (taken === 1 && labels.includes('Join the warm-up')) {
            await atlas('vibe-coding-cafe')
            taken++
          } else if (taken === 2) talk('Check the live demo', 0, 3)
        } else if (satireTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(0)) press('KeyB')
          if (at(1.4) || at(22)) press('KeyE')
          if (at(11)) await atlas('stealth-mode')
          if (at(12)) {
            drag(0.33, -0.15)
            down('KeyX')
            down('KeyW')
          }
          if (at(12.75)) {
            up('KeyX')
            up('KeyW')
          }
          if (at(15)) drag(0, 0)
          if (at(20)) await atlas('fractional-cto')
        } else if (parkTour) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          if (at(0)) {
            press('KeyB')
            down('KeyX')
            down('KeyW')
          }
          if (at(1.16)) {
            up('KeyX')
            up('KeyW')
          }
          if (at(2.7) || at(17.2)) press('KeyE')
          if (at(10)) down('KeyD')
          if (at(10.63)) up('KeyD')
          drag(0.345 * ease(10.95, 11.35) - 0.04 * ease(15.55, 16.65), -0.13 * ease(15.55, 16.65))
          if (at(11.4)) down('KeyW')
          if (at(15.45)) up('KeyW')
        } else if (cut.includes('fortwalk')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          const zoom = (n) => {
            for (let j = 0; j < Math.abs(n); j++)
              hud.dispatchEvent(new WheelEvent('wheel', { deltaY: n > 0 ? 90 : -90, bubbles: true }))
          }
          const key = cut.split('_')[1]
          if (at(0)) {
            down('KeyW')
            if (!['gate', 'roof', 'climb'].includes(key)) down('KeyX')
            if (!['gate', 'guns', 'wall'].includes(key)) press('KeyB')
          }
          if (key === 'arrival') {
            if (at(0.1)) zoom(-4)
            drag(-0.15 + 0.166 * ease(0.01, 5.82), 0.442 - 0.254 * ease(0.01, 4.52))
          } else if (key === 'gate') {
            if (at(0.17)) zoom(1)
            if (at(7.16)) down('KeyX')
            drag(
              -0.012 * ease(0.23, 2.65) - 0.385 * ease(7.71, 10.12),
              0.032 + 0.065 * ease(0.04, 1.78) - 0.148 * ease(2.069, 4.037) + 0.128 * ease(5.8, 9.44),
            )
          } else if (key === 'inside') {
            if (at(0.1)) zoom(-4)
            drag(0.277 * ease(0.08, 2.53) - 0.543 * ease(3.21, 6.6), 0.084 - 0.032 * ease(0.01, 4.87))
          } else if (key === 'room') {
            if (at(0.15)) zoom(-4)
            if (at(5.46)) up('KeyW')
            drag(-0.086 + 0.167 * ease(1.89, 5.49), 0.237 - 0.353 * ease(0.15, 5.08))
          } else if (key === 'climb') {
            if (at(0.14)) zoom(-2)
            if (at(2.53)) down('KeyX')
            if (at(2.75)) up('KeyW')
            drag(-2.368 * ease(2.28, 5.92), 0.427 - 0.291 * ease(1.816, 3.42) + 0.158 * ease(3.91, 5.69))
          } else if (key === 'roof') {
            if (at(0.14)) zoom(-4)
            if (at(3.41)) down('KeyX')
            drag(0.482 * ease(2.28, 5.91), 0.022 + 0.44 * ease(0.14, 4.82))
          } else if (key === 'lantern') {
            if (at(0.14)) zoom(-4)
            drag(-0.672 + 0.761 * ease(1.18, 5.61), 0.339 + 0.133 * ease(0.17, 3.99))
          } else if (key === 'guns') {
            if (at(0.26)) zoom(1)
            drag(-0.176 + 0.293 * ease(1.58, 6.4), 0.01 + 0.232 * ease(0.32, 6.03))
          } else if (key === 'wall') {
            drag(-0.05 - 0.365 * ease(0.1, 4.89), 0.065 + 0.218 * ease(0.14, 4.65))
          }
        } else if (cut.includes('baywalk')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          const key = cut.split('_')[1]
          if (at(0)) {
            down('KeyW')
            if (key !== 'pier') down('KeyX')
            if (key !== 'pier' && key !== 'wake') press('KeyB')
          }
          if (key === 'lobby') {
            if (at(0.1))
              for (let j = 0; j < 4; j++)
                hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -90, bubbles: true }))
            drag(0, 0.194 - 0.16 * ease(0.1, 5.15))
          } else if (key === 'shelf') {
            if (at(0.2))
              for (let j = 0; j < 5; j++)
                hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -90, bubbles: true }))
            if (at(1.48)) {
              up('KeyW')
              down('KeyD')
            }
            drag(
              -0.114 - 1.23 * ease(0.15, 2.32) + 0.8 * ease(3.27, 5.84),
              -0.03 - 0.109 * ease(0.17, 2.72) + 0.102 * ease(3.12, 6.22),
            )
          } else if (key === 'pier') {
            if (at(2.46)) down('ShiftLeft')
            drag(0.02 * ease(0.11, 3.52), 0.059 * ease(0.11, 3.08))
          } else if (key === 'rod') {
            if (at(0.13))
              for (let j = 0; j < 5; j++)
                hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -90, bubbles: true }))
            drag(0.171 + 0.592 * ease(0.25, 4.83), 0.016 + 0.144 * ease(1.52, 5.33))
          } else if (key === 'wake') {
            if (at(0.18))
              for (let j = 0; j < 5; j++)
                hud.dispatchEvent(new WheelEvent('wheel', { deltaY: 90, bubbles: true }))
            drag(1.67 * ease(0.12, 4.44), 0.123 * ease(0.18, 3.79))
          }
        } else if (cut.includes('steinerwalk')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          const key = cut.split('_')[1]
          const zoom = (n) => {
            for (let j = 0; j < Math.abs(n); j++)
              hud.dispatchEvent(new WheelEvent('wheel', { deltaY: n > 0 ? 90 : -90, bubbles: true }))
          }
          if (at(0)) {
            down('KeyX')
            down('KeyW')
          }
          if (key === 'approach') {
            if (at(0.17)) zoom(2)
            if (at(1.2)) up('KeyX')
            if (at(4.66)) down('KeyX')
            drag(-0.084 + 0.362 * ease(0.1, 5.21), 0.041 - 0.094 * ease(0.2, 3.78) + 0.138 * ease(3.55, 6.6))
          } else if (key === 'square') {
            if (at(0)) {
              press('KeyB')
              up('KeyW')
              down('KeyA')
            }
            if (at(0.19)) zoom(-5)
            drag(-0.195 + 0.339 * ease(0.19, 6.73), 0.027 + 0.06 * ease(1, 5.74))
          } else if (key === 'down' || key === 'up') {
            const mirror = key === 'down' ? 1 : -1
            if (at(0)) {
              press('KeyB')
              down(mirror > 0 ? 'KeyA' : 'KeyD')
            }
            if (at(0.16)) zoom(-4)
            if (at(2.72)) up('KeyX')
            if (at(5.12)) down('KeyX')
            drag((0.471 + 0.494 * ease(0.17, 5.99)) * mirror, 0.279 - 0.083 * ease(0.4, 4.54))
          } else if (key === 'azure' || key === 'rise' || key === 'lead') {
            if (at(0.08)) zoom(-2)
            if (at(4.54)) up('KeyW')
            drag(0, 0.245 + 0.127 * ease(0.1, 2.77) - 0.367 * ease(2.54, 4.96))
            if (key !== 'rise') {
              if (at(4.73)) press('KeyB')
              if (at(5.79)) down('KeyS')
              if (at(6.82)) up('KeyS')
              drag(
                1.016 * ease(6.86, 8.99),
                0.245 + 0.127 * ease(0.1, 2.77) - 0.367 * ease(2.54, 4.96) + 0.157 * ease(4.73, 6.76),
              )
            }
          } else if (key === 'parlor' || key === 'blues') {
            if (at(0)) {
              press('KeyB')
              up('KeyW')
              down('KeyD')
            }
            if (at(0.17)) zoom(-2)
            drag(-Math.PI - 0.493 + 0.951 * ease(0.08, 5.66), 0.449 - 0.132 * ease(0.1, 4.27))
          } else if (key === 'bay') {
            if (at(0)) press('KeyB')
            if (at(0.17)) zoom(-1)
            if (at(1.58)) up('KeyW')
            drag(-0.115 - 1.736 * ease(0.2, 3.97), -0.253 + 0.526 * ease(0.25, 4.18))
          } else if (key === 'detour' || key === 'trees') {
            if (at(0.2)) zoom(-3)
            if (at(1.71)) up('KeyX')
            if (at(5.57)) down('KeyX')
            drag(0, 0.194 - 0.134 * ease(0.17, 2.58) + 0.18 * ease(4.9, 6.5))
          }
        } else if (cut.includes('darkroom')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          if (at(0)) {
            down('KeyW')
            down('KeyX')
          }
          if (at(2.76)) {
            up('KeyW')
            up('KeyX')
          }
          if (at(3.54)) press('KeyE')
          if (at(5.52)) down('KeyW')
          if (at(6.52)) up('KeyW')
          if (at(8.06)) down('KeyS')
          if (at(9.09)) up('KeyS')
          if (time >= 4.4 && time < 17.6) {
            const sweep = ease(8.62, 13.58)
            drag(
              -0.209 * ease(4.58, 7.56) - 4.254 * sweep - 0.238 * ease(13.58, 17.45),
              -0.019 * ease(4.55, 8.6) - 0.177 * ease(8.46, 11.23) + 0.255 * ease(11.3, 14.8),
            )
          }
          if (at(17.63)) {
            press('KeyE')
            arcX = 0
            arcY = 0
          }
          if (time > 17.9) drag(-1.568 * ease(17.9, 19.57) + 0.37 * ease(20, 22), -0.14 * ease(18.18, 21.5))
          if (at(18.35)) {
            down('KeyX')
            down('KeyA')
          }
          if (at(18.99)) {
            up('KeyA')
            down('KeyW')
          }
          if (at(21.31)) up('KeyW')
        } else if (cut.includes('cliffwalk')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          const key = cut.split('_')[1]
          const zoom = (n) => {
            for (let j = 0; j < Math.abs(n); j++)
              hud.dispatchEvent(new WheelEvent('wheel', { deltaY: n > 0 ? 90 : -90, bubbles: true }))
          }
          if (at(0)) {
            down('KeyW')
            down('KeyX')
          }
          if (key === 'drive') {
            if (at(0.11)) zoom(2)
            if (at(1.35)) up('KeyX')
            if (at(4.6)) up('KeyW')
            drag(
              0.54 + 0.1 * ease(0.1, 2.2) - 0.458 * ease(2.33, 5.8),
              0.245 + 0.092 * ease(0.11, 2.83) - 0.285 * ease(3, 5.88),
            )
          } else if (key === 'door') {
            if (at(0)) {
              press('KeyB')
              down('KeyA')
            }
            if (at(0.1)) zoom(-2)
            if (at(1.16)) up('KeyX')
            if (at(3.8)) down('KeyX')
            if (at(5.3)) {
              up('KeyW')
              up('KeyA')
            }
            drag(0.59 + 0.225 * ease(0.15, 3.1) + 0.64 * ease(3.92, 6.73), 0.15 - 0.142 * ease(0.1, 4.5))
          } else if (key === 'front') {
            if (at(0)) {
              press('KeyB')
              up('KeyW')
              down('KeyA')
            }
            if (at(0.1)) zoom(-1)
            if (at(6.14)) up('KeyA')
            drag(1.23 + 0.62 * ease(0.19, 6.22), 0.111 - 0.026 * ease(0.1, 4.77))
          } else if (key === 'stairs') {
            if (at(0.11)) zoom(1)
            if (at(0.99)) up('KeyX')
            if (at(5.05)) down('KeyX')
            if (at(8.4)) up('KeyW')
            drag(0.013 - 0.058 * ease(4.3, 6.44), -0.218 - 0.11 * ease(0.38, 2.97) + 0.251 * ease(4.17, 6.99))
          } else if (key === 'camera') {
            if (at(0)) press('KeyB')
            if (at(0.1)) zoom(-2)
            if (at(4.38)) up('KeyW')
            drag(0.34 - 0.51 * ease(0, 5.52), 0.013 + 0.15 * ease(1.8, 5.71))
          } else if (key === 'sea') {
            if (at(1.13)) up('KeyX')
            if (at(3.8)) down('ShiftLeft')
            if (at(6.2)) up('ShiftLeft')
            drag(-0.131 + 0.245 * ease(0.24, 5.82), -0.154 + 0.206 * ease(0.27, 4.36))
          } else if (key === 'trail') {
            if (at(0.15)) zoom(1)
            if (at(0.94)) up('KeyX')
            if (at(3.77)) down('ShiftLeft')
            if (at(6.33)) up('ShiftLeft')
            if (at(6.83)) up('KeyW')
            drag(
              0.006 - 0.009 * ease(0.2, 3.4) - 1.276 * ease(6.94, 9.51),
              -0.36 + 0.153 * ease(0.49, 5.54) + 0.22 * ease(6.99, 9.34),
            )
          } else if (key === 'bistro') {
            if (at(0)) {
              up('KeyW')
              down('KeyA')
            }
            if (at(0.1)) zoom(1)
            if (at(4.6)) up('KeyA')
            drag(1.26 + 0.431 * ease(0.34, 4.3), 0.025 + 0.112 * ease(1, 4.3))
          }
        } else if (cut.includes('saltwalk')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          const key = cut.split('_')[1]
          const zoom = (n) => {
            for (let j = 0; j < Math.abs(n); j++)
              hud.dispatchEvent(new WheelEvent('wheel', { deltaY: n > 0 ? 90 : -90, bubbles: true }))
          }
          if (at(0)) {
            down('KeyX')
            if (key !== 'wash') down('KeyW')
            if (['west', 'wash', 'strand'].includes(key)) press('KeyB')
          }
          if (key === 'walkline' || key === 'wetshoe') {
            if (at(0.19)) zoom(1)
            if (at(3.92)) up('KeyW')
            if (at(3.98)) {
              press('KeyB')
              zoom(-6)
            }
            drag(
              -3.142 * ease(4.06, 5.33) - 0.29 * ease(8.62, 10.56),
              -0.19 - 0.53 * ease(0.34, 4.28) + 0.17 * ease(4.4, 5.8) + 0.24 * ease(8.76, 10.7),
            )
          } else if (key === 'wade') {
            if (at(0)) {
              press('KeyB')
              up('KeyX')
            }
            if (at(0.14)) zoom(-3)
            if (at(3.4)) down('KeyX')
            if (at(6.1)) up('KeyW')
            drag(-0.95 * ease(6.24, 8.74), -0.07 - 0.727 * ease(0.35, 2.66) + 0.86 * ease(6.2, 8.19))
          } else if (key === 'foam' || key === 'fromsea') {
            const face = key === 'fromsea'
            if (at(0)) {
              up('KeyW')
              down('KeyD')
              up('KeyX')
              if (face) down('KeyS')
            }
            if (at(0.13)) zoom(face ? -1 : 0)
            if (at(4.24)) down('ShiftLeft')
            if (at(7.61)) up('ShiftLeft')
            if (at(8.46)) {
              up('KeyD')
              up('KeyS')
            }
            drag(
              -Math.PI * (face ? 0.75 : 0.5) - 0.027 * ease(0.63, 4.23) + 0.084 * ease(4.25, 6.87),
              -0.092 + 0.19 * ease(0.4, 4.2) - 0.113 * ease(6.07, 8.1),
            )
          } else if (key === 'sides' || key === 'jog') {
            const sprint = key === 'sides'
            if (at(0)) {
              up('KeyW')
              down('KeyD')
              up('KeyX')
            }
            if (at(0.13)) zoom(-1)
            if (at(3.63) && sprint) down('ShiftLeft')
            if (at(6.99)) up('ShiftLeft')
            if (at(7.14)) up('KeyD')
            drag(
              -Math.PI * 0.5 - 0.051 * ease(0.63, 4.23) + 0.084 * ease(4.25, 6.87),
              -0.062 + 0.236 * ease(0.4, 5.17),
            )
          } else if (key === 'bath') {
            if (at(0.04)) zoom(2)
            drag(-0.52 + 0.26 * ease(0.2, 3.15) + 0.368 * ease(3.22, 7.18), -0.21 + 0.145 * ease(1, 4.2))
            if (at(2.23)) up('KeyX')
          } else if (key === 'west') {
            if (at(1.25)) up('KeyX')
            drag(-0.023, -0.117 - 0.386 * ease(0.36, 2.55) + 0.481 * ease(2.73, 4.87))
            if (at(5.55)) up('KeyW')
            if (time > 5.55) drag(-0.023 - 1.529 * ease(5.55, 7.18), -0.022)
          } else if (key === 'rail') {
            if (at(0)) up('KeyX')
            if (at(0.42)) down('ShiftLeft')
            if (at(4.49)) up('ShiftLeft')
            if (at(5.01)) up('KeyW')
            drag(0.469 * ease(5.03, 7.12), -0.19 + 0.22 * ease(0.8, 4.82))
          } else if (key === 'rock') {
            if (at(1)) up('KeyX')
            drag(0.398 * ease(1.62, 5.4), -0.012 - 0.092 * ease(0.24, 2.82))
          } else if (key === 'wash') {
            if (at(0.26)) zoom(-5)
            drag(0.14 - 0.693 * ease(0.18, 5.48), -0.155 - 0.48 * ease(1.22, 4.86) + 0.693 * ease(5.08, 7.39))
          } else if (key === 'print') {
            if (at(0.24)) zoom(1)
            if (at(1.83)) up('KeyX')
            if (at(3.62)) up('KeyW')
            drag(3.27 * ease(3.68, 7.72), -0.085 - 0.79 * ease(0.28, 4.18) + 0.654 * ease(5.27, 7.68))
          } else {
            if (at(0.82)) up('KeyX')
            if (at(2.87)) down('ShiftLeft')
            if (at(5.46)) {
              up('ShiftLeft')
              up('KeyW')
            }
            drag(-0.93 * ease(5.65, 7.91), -0.055 + 0.104 * ease(0.6, 4.53))
          }
        } else if (cut.includes('autofinish')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          const key = cut.split('_')[1]
          if (at(0)) press('KeyF')
          const cabin = cut.includes('seatview')
          if (at(0.14))
            for (let j = 0; j < (cabin ? 10 : 5); j++)
              hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -90, bubbles: true }))
          if (at(0.2)) down('Space')
          const side = key === 'mission' || key === 'market' ? -1 : 1
          if (cabin) {
            drag(3.045 - 1.38 * ease(0.47, 3.08) - 1.72 * ease(3.74, 7.26), 0.158 - 0.076 * ease(3.35, 7.26))
            if (at(3.55))
              for (let j = 0; j < 5; j++)
                hud.dispatchEvent(new WheelEvent('wheel', { deltaY: 90, bubbles: true }))
          } else
            drag(
              side * (2.34 - 2.51 * ease(0.62, 6.14) + 0.17 * ease(6.14, 7.3)),
              0.223 - 0.105 * ease(4.25, 7.91),
            )
          if (at(cabin ? 3.11 : 1.51)) {
            up('Space')
            down('KeyW')
          }
          if (at(5.84)) up('KeyW')
          if (at(6.38)) down('Space')
          if (at(8.46)) up('Space')
        } else if (cut.includes('telescope')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          if (at(0)) {
            down('KeyX')
            down('KeyW')
          }
          if (at(3.93)) {
            up('KeyX')
            up('KeyW')
          }
          if (at(4.82)) press('KeyE')
          if (at(5.9)) down('KeyW')
          if (at(7.6)) up('KeyW')
          if (at(9.38)) down('KeyS')
          if (at(11.24)) up('KeyS')
          if (time >= 7.42 && time < 11.7) drag(-1.38 * ease(7.42, 9.62), 0.079 * ease(7.42, 9.62))
          if (at(11.75)) {
            press('KeyE')
            arcX = 0
            arcY = 0
          }
          if (time > 12.35) drag(-1.43 * ease(12.4, 15.9), 0.042 * ease(12.4, 15.9))
        } else if (cut.includes('windowtour')) {
          const key = cut.split('_')[1]
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          if (at(0)) {
            down('KeyX')
            down('KeyW')
            if (key !== 'cross' && key !== 'hillwalk' && key !== 'haight') press('KeyB')
          }
          if (at(0.1) && key !== 'cross' && key !== 'hillwalk' && key !== 'haight')
            for (let j = 0; j < 4; j++)
              hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -90, bubbles: true }))
          if (key === 'fog') {
            if (at(.62) || at(5.63)) press('KeyV')
            if (at(3.62)) up('KeyW')
            if (at(6.12)) down('KeyW')
            if (at(9.22)) up('KeyW')
            drag(
              -.08 - .54 * ease(.76, 4.38) + .62 * ease(6.82, 9.79),
              .03 - .24 * ease(1.33, 4.42) + .3 * ease(6.65, 9.66),
            )
          } else if (key === 'mission' || key === 'storefront' || key === 'office') {
            const sign = key === 'mission' ? 1 : -1
            const sideways = sign < 0 ? 'KeyD' : 'KeyA'
            if (at(1.21)) {
              up('KeyW')
              down(sideways)
            }
            if (at(5.67)) {
              up(sideways)
              down('KeyW')
            }
            drag(
              sign * (0.11 + 1.18 * ease(0.16, 1.55) + 0.51 * ease(1.48, 5.56) - 1.8 * ease(5.49, 7.36)),
              0.017 + 0.122 * ease(0.62, 2.31) - 0.134 * ease(4.54, 6.81),
            )
          } else if (key === 'drain' || key === 'hill') {
            if (at(2.83)) up('KeyW')
            if (at(4.82)) down('KeyW')
            drag(
              0.14 + 0.54 * ease(0.6, 3.17) - 0.68 * ease(3.38, 5.32),
              -0.19 - 0.54 * ease(0.08, 2.93) + 0.82 * ease(3.1, 5.83),
            )
          } else if (key === 'cross') {
            if (at(3.36)) up('KeyW')
            if (at(5)) down('KeyW')
            drag(
              -0.065 + 0.121 * ease(0.1, 2.6) + 1.515 * ease(3.36, 5.49),
              -0.095 - 0.095 * ease(0.25, 3.08) + 0.189 * ease(3, 5.6),
            )
          } else {
            if (at(3.73)) up('KeyW')
            if (at(5.16)) down('KeyW')
            drag(
              -0.01 - 0.084 * ease(0.23, 3.89) - 1.43 * ease(3.69, 5.35),
              -0.157 + 0.196 * ease(1.12, 5.84),
            )
          }
        } else if (cut.includes('arbor')) {
          const key = cut.split('_')[1]
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          if (at(0)) {
            down('KeyX')
            down('KeyW')
            if (key === 'sky' || key === 'green' || key === 'fog') press('KeyB')
          }
          if (key === 'fog') {
            if (at(0.05))
              for (let n = 0; n < 5; n++)
                hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -93, bubbles: true }))
            up('KeyW')
            down('KeyD')
            drag(-0.28 + 0.36 * ease(-1.2, 6.3), 0.052 + 0.122 * ease(-1, 4.6))
          } else if (key === 'sky') {
            if (at(2.58)) up('KeyW')
            if (at(7.48)) down('KeyW')
            drag(
              -0.43 * ease(0.07, 3.5) + 0.46 * ease(3.72, 7.35) + 0.07 * ease(7.4, 10),
              0.088 + 0.72 * ease(0.36, 3.92) - 1.04 * ease(3.88, 7.76) + 0.37 * ease(7.69, 9.68),
            )
          } else if (key === 'gold') {
            if (at(0.35))
              for (let j = 0; j < 2; j++)
                hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -90, bubbles: true }))
            drag(-0.012 - 0.056 * ease(1.1, 4.6), -0.118 - 0.22 * ease(0.3, 3.04) + 0.363 * ease(4.45, 6.43))
            if (at(5.93)) up('KeyX')
          } else if (key === 'green') {
            drag(0.062 + 0.46 * ease(1.67, 6), 0.19 + 0.53 * ease(0, 3.24) - 0.52 * ease(3.35, 6.83))
          } else if (key === 'marine') {
            drag(0.04 - 0.12 * ease(0, 4.31), 0.022 + 0.097 * ease(0.3, 4.04))
            if (at(1)) up('KeyX')
          } else {
            drag(-0.058 + 0.128 * ease(0.22, 4.33), 0.031 + 0.15 * ease(0.5, 4.5))
            if (at(2.84)) up('KeyX')
          }
        } else if (cut.includes('pedlight')) {
          const { step, start, turn } = window.stripe
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          const angle = Math.atan2(2.14, step) - turn
          if (at(0)) {
            down('KeyX')
            if (cut.includes('eyes')) press('KeyB')
          }
          if (at(0.2) && cut.includes('eyes'))
            for (let j = 0; j < 5; j++)
              hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -90, bubbles: true }))
          if (at(0.01) && step > 4) down('KeyW')
          const stop = (step - 0.66) / 1.46
          if (at(0) && step <= 4) down('KeyW')
          if (at(stop)) up('KeyW')
          const yaw = -angle + 0.24 * ease(stop - 2.1, stop + 0.44)
          const last = Math.PI * 0.5 - angle
          const spin = ease(stop - 0.18, Math.min(stop + 3.81, start - 1))
          drag(
            yaw * (1 - spin) +
              last * spin +
              0.18 * ease(stop + 4, start - 1.5) -
              0.18 * ease(start - 1.5, start + 0.4) +
              0.031 * ease(start + 1, start + 5) -
              0.134 * ease(start + 6, start + 9),
            cut.includes('eyes')
              ? 0.03 + 0.047 * ease(stop, start - 0.2) - 0.044 * ease(start + 1, start + 4)
              : 0.093 + 0.028 * ease(1, start),
          )
          if (at(start + 0.48)) down('KeyW')
        } else if (cut.includes('glasswalk')) {
          const { route, wall } = window.shop
          const cross = wall < 0 ? 'KeyD' : 'KeyA'
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          if (cut.includes('detail')) {
            if (at(0)) {
              press('KeyB')
              down('KeyX')
              down(cross)
            }
            const tilt = route === 'pipes' ? -0.135 : route === 'brunette' ? 0.21 : 0.079
            const pan = 0.962 + 0.496 * ease(0, 2.06) + 0.476 * ease(2.1, 5.1)
            drag(wall * pan, 0.07 + tilt * ease(0, 2.5) + 0.054 * ease(2.86, 5.96))
          } else if (route === 'burritos' || route === 'cafe') {
            if (at(0)) {
              down('KeyX')
              down(cross)
            }
            drag(
              wall * (1.37 + 0.14 * ease(0.25, 2.44) - 1.426 * ease(2.55, 5.72)),
              0.131 - 0.098 * ease(2.64, 5.93),
            )
            if (at(3.32)) down('KeyW')
            if (at(4.32)) up(cross)
            if (at(4.66)) up('KeyX')
          } else if (route === 'landing' || route === 'stairs' || route === 'lookout') {
            if (at(0)) {
              down('KeyX')
              down(cross)
            }
            drag(
              wall * (1.12 + 0.4 * ease(0.02, 2.8) - 0.96 * ease(3.16, 6.66)),
              0.21 + 0.097 * ease(0.2, 2.82) - 0.33 * ease(3.1, 6.6),
            )
            if (at(4.64)) down('KeyW')
            if (at(5.36)) up(cross)
          } else if (route === 'iron' || route === 'ladder') {
            if (at(0)) {
              press('KeyB')
              down('KeyW')
              down('KeyX')
            }
            if (at(1.0)) {
              up('KeyW')
              down(cross)
            }
            if (at(5.75)) {
              up(cross)
              down('KeyW')
            }
            drag(
              0.59 + 0.72 * ease(0.1, 1.23) + 0.45 * ease(1.23, 5.4) - 1.72 * ease(5.45, 7.5),
              0.11 + 0.772 * ease(0.1, 2.58) - 0.84 * ease(3.41, 5.68),
            )
          } else if (cut.includes('browse')) {
            if (at(0)) {
              press('KeyB')
              down('KeyW')
              down('KeyX')
            }
            if (at(1.42)) {
              up('KeyW')
              down(cross)
            }
            if (at(5.64)) {
              up(cross)
              down('KeyW')
            }
            drag(
              wall * (0.67 + 0.72 * ease(0, 1.73) + 0.34 * ease(1.74, 5.57) - 1.73 * ease(5.57, 7)),
              0.25 + 0.54 * ease(0.2, 2.49) - 0.596 * ease(4.23, 6.21),
            )
          } else if (cut.includes('eye')) {
            if (at(0)) {
              press('KeyB')
              down('KeyW')
              down('KeyX')
            }
            if (at(1.15)) up('KeyW')
            if (at(3.6)) down('KeyW')
            if (at(4.7)) up('KeyX')
            drag(
              wall * (0.12 + 0.98 * ease(0.6, 2.42) - 1.1 * ease(2.62, 3.95)),
              0.019 + 0.108 * ease(0.81, 1.68) - 0.132 * ease(2.97, 4.85),
            )
          } else if (route === 'filbert' || route === 'montgomery' || route === 'pine') {
            drag(wall * Math.PI * 0.5 * (1 - ease(2.4, 4.77)), 0.122 - 0.197 * ease(1.93, 4.73))
            if (at(0)) {
              down('KeyX')
              down(cross)
            }
            if (at(3.08)) down('KeyW')
            if (at(3.97)) up(cross)
            if (at(4.44)) up('KeyX')
          } else {
            if (at(0)) {
              down('KeyX')
              down(cross)
            }
            if (cut.includes('signs') && at(0.03))
              for (let n = 0; n < 2; n++)
                hud.dispatchEvent(new WheelEvent('wheel', { deltaY: 90, bubbles: true }))
            drag(
              wall * (Math.PI * 0.5 - 0.13 + 0.24 * ease(0.5, 6.5)),
              cut.includes('signs') ? 0.164 + 0.015 * ease(0.2, 3.8) : 0.051 + 0.016 * ease(0.45, 3.75),
            )
            if (at(5.74)) up('KeyX')
          }
        } else if (cut.includes('hilltread')) {
          const { uphill, facing } = window.hill
          const sign = uphill ? -facing : facing
          const side = sign > 0 ? 'KeyA' : 'KeyD',
            at = (v) => i === Math.round(v * fps)
          const smooth = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * (3 - 2 * t)
          }
          if (cut.includes('montgomery') || cut.includes('hyde')) {
            drag(sign * 1.57 * (1 - smooth(0.82, 2.52)), -0.045 - 0.042 * smooth(1.02, 3.3))
            if (at(0)) {
              down('KeyX')
              down(side)
            }
            if (at(1.39)) down('KeyW')
            if (at(2.02)) up(side)
            if (at(2.34)) up('KeyX')
            if (at(4.32)) down('ShiftLeft')
          } else {
            drag(
              sign * Math.PI * 0.5 * smooth(0.15, 1.55),
              0.028 - 0.051 * smooth(0.22, 1.41) + 0.031 * smooth(4.4, 6.1),
            )
            if (at(1.48)) {
              down('KeyX')
              down(side)
            }
            if (at(4.8)) up('KeyX')
            if (at(6.6)) up(side)
          }
        } else if (cut.includes('duskride')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (a, b) => {
            const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
            return t * t * t * (10 + t * (-15 + 6 * t))
          }
          if (at(.02)) press('KeyL')
          if (at(.62)) press('KeyE')
          if (time >= .7 && time < 8.1) {
            drag(.44 * ease(.7, 3.5) - 1.72 * ease(3.75, 7.85), -.11 * ease(.7, 3.5) + .17 * ease(4, 8))
          }
          if (at(8.35)) {
            press('KeyB')
            arcX = arcY = 0
          }
          if (time >= 8.4 && time < 13) drag(.65 * ease(8.4, 10.45) - .8 * ease(11.1, 13), -.055 * ease(8.4, 9.8))
          if (at(10.72)) press('KeyH')
          if (at(13.8)) press('Space')
        } else if (cut.includes('gripfilm')) {
          const at = (t) => i === Math.round(t * fps)
          const ease = (start, end) => {
            const f = Math.min(Math.max((time - start) / (end - start), 0), 1)
            return f * f * (3 - 2 * f)
          }
          if (at(0.38)) press('KeyE')
          if (at(1.53)) press('KeyB')
          if (time > 1.6 && time < 5.08)
            drag(
              -0.231 * ease(1.69, 2.83) + 0.42 * ease(3.45, 4.93),
              -0.35 * ease(1.66, 2.81) + 0.36 * ease(3.45, 4.92),
            )
          if (at(5.11)) {
            press('KeyF')
            arcX = arcY = 0
          }
          if (time > 5.15 && time < 10.28)
            drag(
              -0.317 * ease(5.19, 6.61) + 0.852 * ease(8.21, 10.1),
              -0.19 * ease(5.2, 6.45) + 0.28 * ease(6.5, 8.13) - 0.017 * ease(8.7, 9.87),
            )
          if (at(10.4)) {
            press('KeyF')
            arcX = arcY = 0
          }
          if (time > 10.57 && time < 13.9) drag(-0.198 * ease(10.7, 12), -0.15 * ease(10.7, 12.38))
          if (at(13.83)) press('KeyB')
        } else if (cut.includes('bellfilm')) {
          const at = (t) => i === Math.round(t * fps)
          const amp = (start, end) => {
            const f = Math.min(Math.max((time - start) / (end - start), 0), 1)
            return f * f * (3 - 2 * f)
          }
          if (at(1.34)) press('KeyE')
          if (at(2.11)) press('KeyB')
          if (time > 2.18 && time < 16.2) {
            drag(
              -0.34 * amp(2.23, 4.7) +
                0.36 * amp(4.74, 7.25) +
                1.63 * amp(8.8, 11.97) -
                1.6 * amp(13.42, 16.08),
              0.145 * amp(2.39, 5.05) - 0.172 * amp(8.2, 11.7) + 0.23 * amp(13.44, 16.2),
            )
          }
          if (at(6.4)) press('Space')
          if (at(16.52)) press('KeyB')
          if (at(19.52)) press('KeyB')
          if (at(24.5)) {
            await atlas('hyde')
            arcX = arcY = 0
          }
          if (at(24.72)) press('KeyE')
          if (time > 25) drag(0.46 * amp(25.35, 28.4) - 0.65 * amp(28.35, 32.31), -0.04 * amp(25.79, 28.37))
        } else if (cut.includes('seatfilm')) {
          const at = (t) => i === Math.round(t * fps)
          const amp = (start, end) => {
            const f = Math.min(Math.max((time - start) / (end - start), 0), 1)
            return f * f * (3 - 2 * f)
          }
          if (at(0.15)) down('KeyW')
          if (at(1.28)) press('KeyB')
          if (at(3.7)) {
            up('KeyW')
            await atlas('hut')
            press('KeyF')
          }
          if (at(4.17)) down('KeyW')
          if (time > 4.04 && time < 6.01) drag(-0.018 * amp(4.07, 5.66), -0.114 + 0.114 * amp(4.19, 5.22))
          if (at(8.05)) press('KeyH')
          if (at(7.97)) press('KeyB')
          if (at(9.87)) press('KeyB')
          if (at(10.73)) up('KeyW')
          if (at(11.95)) {
            await atlas('mission')
            down('KeyW')
            arcX = arcY = 0
          }
          if (time > 12 && time < 15) drag(-0.032 + 0.134 * amp(12, 14.55), 0.034 * amp(12.56, 14.52))
          if (at(14.97)) {
            up('KeyW')
            press('KeyF')
          }
          if (at(15.3)) down('KeyW')
          if (at(17.83)) press('KeyH')
          if (at(19.14)) up('KeyW')
          if (at(20.26)) down('Space')
          if (at(22.46)) {
            up('Space')
            await atlas('palace')
            arcX = arcY = 0
            down('KeyX')
            down('KeyW')
          }
          if (time > 22.46) drag(-0.32 + 0.44 * amp(22.46, 26.84), -0.16 + 0.15 * amp(22.46, 25.64))
        } else if (overlookTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(8)) {
            await atlas('tunnel-tops-overlook')
            arcX = arcY = 0
          }
          if (at(1.2) || at(9.2)) press('KeyE')
          down('KeyS', time < .18)
          drag(time < 8 ? .12 - .20 * Math.min(time / 7, 1) : .08 * Math.min((time - 8) / 7, 1),
            time < 8 ? -.05 : -.015)
        } else if (parkHaightTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(13)) {
            await atlas('haight-swag')
            arcX = arcY = 0
            taken = 0
          }
          if (time < 13) {
            drag(-0.09 + 0.18 * Math.min(1, time / 8), -0.02)
            talk('Hear the Grass-Fed Compute pitch', 1.3, 2)
          } else talk('Ask about the vintage swag', 14.1, 2)
        } else if (dragonTeaTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(4)) {
            await travelEncounter('Dragon Gate · Dim-Sum Logistics')
            arcX = arcY = 0
          }
          if (at(5.1) || at(20.0)) press('KeyE')
          if (at(11.4)) press('KeyL')
          if (at(13.1)) {
            await atlas('tea-garden-bison')
            arcX = arcY = 0
          }
          if (time >= 13.1 && time < 18.7)
            drag(-0.41 + 0.16 * (time - 13.1) / 5.6, -0.01)
          if (at(18.7)) {
            await travelEncounter('Japanese Tea Garden · Mindfulness SaaS')
            arcX = arcY = 0
          }
        } else if (hairpins) {
          if (i === Math.round(.3 * fps)) press('KeyF')
          if (i === Math.round(.9 * fps)) press('KeyE')
          if (time >= 1.1) {
            const { city, driving, world } = window.captureGame
            const car = driving.active
            if (!car || driving.bumped) throw Error('Lombard drive obstructed at ' + time)
            const road = city.streets.get('8448000')
            const aim = road.sample(road.closest(car).s + 7)
            const angle = Math.atan2(aim.x - car.x, car.z - aim.z) - car.yaw
            const error = Math.atan2(Math.sin(angle), Math.cos(angle))
            const finished = world.lombardTrial.best !== undefined
            down('KeyW', !finished && car.speed < 6.35)
            down('KeyA', !finished && error < -.045)
            down('KeyD', !finished && error > .045)
            down('Space', finished)
          }
        } else if (lombardYachtTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(0.3)) press('KeyF')
          if (at(0.9)) press('KeyE')
          if (time >= 1.1 && time < 8.4) {
            down('KeyW')
            if ((time > 2.0 && time < 2.9) || (time > 5.0 && time < 6.0)) down('KeyD')
            else if ((time > 3.5 && time < 4.5) || (time > 6.6 && time < 7.5)) down('KeyA')
          }
          if (at(8.7)) press('KeyF')
          if (at(9.3)) {
            await atlas('founder-yacht')
            arcX = arcY = 0
          }
          if (time >= 9.6 && time < 10.48) down('KeyW')
          if (at(10.65)) press('KeyE')
          if (time >= 14.0 && time < 14.55) {
            down('KeyS')
            down('KeyA')
          }
          talk('Hear the liquidity pitch', 15, 1)
          if (time > 15.2) drag(0.08 * Math.min(1, (time - 15.2) / 1.8), 0.03)
        } else if (castroSlalomTour) {
          const at = (t) => i === Math.round(t * fps)
          if (time < 4.15) drag(-0.12 * Math.min(1, time / 3), 0.42)
          if (at(4.2)) {
            await atlas('castro-premiere')
            arcX = arcY = 0
            drag(0, -0.18)
            press('KeyB')
          }
          if (at(4.8)) press('KeyE')
          if (at(18.8)) {
            await atlas('scooter-slalom')
            arcX = arcY = 0
            press('KeyB')
            press('KeyL')
          }
          if (at(20.1)) {
            press('KeyE')
            down('KeyW')
            down('ShiftLeft')
          }
          if (at(20.23)) {
            down('KeyD')
            steerUntil = time + 0.33
          }
          if (steerUntil && time >= steerUntil - 0.5 / fps) {
            up('KeyA')
            up('KeyD')
            steerUntil = 0
          }
          if (slalomWeave < slalomCalls.length && labels.includes(slalomCalls[slalomWeave])) {
            if (slalomWeave < 3) {
              down(slalomWeave === 1 ? 'KeyD' : 'KeyA')
              steerUntil = time + (slalomWeave === 2 ? 0.27 : 0.46)
            }
            slalomWeave++
          }
        } else if (clarionGloveTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(0.35)) press('KeyB')
          if (at(0.8) || at(8.8)) press('KeyE')
          if (at(8)) {
            await travelEncounter('Oracle Park Giant Glove & Promenade')
            arcX = arcY = 0
          }
          if (time > 8) drag(-.14 * Math.min(1, (time - 8) / 2), .25)
        } else if (shorelinePair) {
          const at = (t) => i === Math.round(t * fps)
          if (at(15)) {
            await atlas('ferry-sourdough')
            arcX = arcY = 0
            taken = 0
          }
          if (time < 15) {
            talk('Talk to the kayaker', .7, 2)
            drag(-0.24 + 0.25 * Math.max(0, Math.min(1, (time - 2) / 6)), -0.065)
          } else {
            talk('Talk to the baker', 15.7, 2)
            if (time > 16.1) drag(0.06 * Math.min(1, (time - 16.1) / 4), -0.035)
          }
        } else if (playaCoitTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(0.3)) press('KeyB')
          if (time > 0.6 && time < 8.8) drag(-0.11 * Math.min(1, (time - 0.6) / 5), 0.075)
          if (at(1.6) || at(11.6)) press('KeyE')
          if (at(9.5)) {
            await atlas('coit-parrots')
            press('KeyL')
            arcX = arcY = 0
          }
          if (time > 10.3) drag(0.12 * Math.min(1, (time - 10.3) / 5), 0.11)
        } else if (arrDemo) {
          if (!i) press('KeyB')
          drag(0, 0.14)
          talk('Roast the pitch', 16, 1)
        } else if (lanternDemoTour) {
          const at = (t) => i === Math.round(t * fps)
          if (at(1.7)) {
            down('KeyX')
            down('KeyW')
          }
          if (time > 2.5 && time < 8.7) drag(-0.23 * Math.min(1, (time - 2.5) / 5), 0.04)
          if (at(8.7)) {
            up('KeyW')
            up('KeyX')
          }
          if (at(9.5)) {
            await atlas('stealth-demo')
            arcX = arcY = 0
          }
          if (at(10.2)) press('KeyB')
          if (time > 10.2) drag(0, 0.14)
          talk('Roast the pitch', 11.6, 2)
        } else if (cut.includes('postcard')) {
          const tour = [
            [0, 'palace'],
            [4.5, 'coit'],
            [7.65, 'steiner'],
            [10.7, 'civic'],
            [13.45, 'flowers'],
            [16.2, 'ferry'],
            [19.65, 'market'],
          ]
          const [when, place] = tour.findLast(([at]) => i >= Math.round(at * fps))
          const elapsed = time - when
          if (i === Math.round(fps * when)) {
            arcX = arcY = 0
            if (i > 0) await atlas(place)
            down('KeyX')
            down('KeyW')
            if (place === 'coit') up('KeyX')
            if (place === 'steiner' || place === 'ferry') {
              down('KeyD')
              up('KeyW')
            }
            if (place === 'market')
              for (let j = 0; j < 4; j++) hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -1 }))
          }
          const amp = (start, end) => {
            const x = Math.min(Math.max((elapsed - start) / (end - start), 0), 1)
            return x * x * (3 - 2 * x)
          }
          if (place === 'palace') {
            drag(-0.23 + 0.28 * amp(0.1, 4.36), 0.044 - 0.07 * amp(1.38, 4.32))
            if (elapsed > 2.81) up('KeyW')
          } else if (place === 'coit') {
            drag(-0.126 + 0.198 * amp(0, 3.1), -0.336 + 0.49 * amp(0.08, 3.1))
            if (elapsed > 2.19) up('KeyW')
          } else if (place === 'steiner') {
            drag(-0.225 + 0.38 * amp(0, 3.3), 0.027)
          } else if (place === 'civic') {
            drag(-0.097 + 0.17 * amp(0, 3.0), -0.061 + 0.118 * amp(-0.33, 2.63))
          } else if (place === 'flowers') {
            drag(-0.114 + 0.24 * amp(0, 3.1), -0.087 + 0.091 * amp(-0.18, 2.64))
          } else if (place === 'ferry') {
            drag(-0.216 + 0.224 * amp(0, 3.97), -0.152 + 0.205 * amp(0.12, 3.38))
          } else if (place === 'market') {
            drag(-0.028 - 0.27 * amp(2.91, 5.89), -0.022 - 0.253 * amp(1.67, 5.67))
            if (elapsed > 4.51) up('KeyW')
          }
        } else if (site === 'theft') {
          if (
            labels.includes('Check the rear passenger window.') ||
            labels.includes('Follow the signal to your backpack.')
          ) {
            if (!moveTime) moveTime = time
            if (
              !labels.includes('Check the car') &&
              !labels.includes('Open backpack') &&
              time - moveTime > 0.3
            ) {
              down('KeyW')
              down('ShiftLeft')
            }
          }
          const prompt = [
            'Take photo',
            'Check the car',
            'Lock & play sound',
            'Open backpack',
            'Pick up laptop',
          ][action]
          if (prompt && labels.includes(prompt)) {
            if (!verified) {
              verified = time
              if (action === 1 || action === 3) {
                up('KeyW')
                up('ShiftLeft')
              }
            }
            if (time - verified > 1.05 && action === 4 && !switched) {
              press('KeyA')
              switched = true
            }
            if (time - verified > [1.33, 0.49, 1.59, 0.48, 2.07][action]) {
              press('KeyE')
              action++
              verified = moveTime = 0
            }
          }
        } else if (site === 'exit') {
          const cue = [
            'Which stack did you bring?',
            'Isaac saw it under your coffee.',
            'How much will you invest in Isaac?',
            'Humbled to announce that following my first',
          ][action]
          if (cue && labels.includes(cue)) {
            if (!verified) verified = time
            const dt = time - verified
            if (dt > 1.38 && !switched && (action === 1 || action === 2)) {
              press('KeyD')
              switched = true
            }
            if (dt > (action === 3 ? 3.15 : 2.47)) {
              press('KeyE')
              action++
              verified = 0
              switched = false
            }
          }
          if (labels.some((t) => t.startsWith('Run through the pages.'))) {
            if (!moveTime) moveTime = time
            if (time - moveTime > 0.28) {
              down('KeyW')
              down('ShiftLeft')
            }
          }
          if (
            labels.includes('Bring all three pages back to Isaac.') &&
            labels.includes('Hand over agreement')
          ) {
            up('ShiftLeft')
            up('KeyW')
            if (!approached) approached = time
            if (time - approached > 0.61) press('KeyE')
          }
        } else if (site === 'dinner') {
          if (labels.includes('Meet Kim at table 6.')) {
            if (!moveTime) moveTime = time
            if (time - moveTime > 0.44 && !verified) down('KeyW')
            if (labels.includes('Sit down')) {
              if (!verified) verified = time
              if (time - verified > 0.12) up('KeyW')
              if (time - verified > 0.66) {
                press('KeyE')
                verified = 0
              }
            }
          } else {
            const cue = [
              'Which table did you book for Kim?',
              'What do you ask her?',
              'Send Kim the place for Thursday.',
              'Kim requested edit access.',
            ][action]
            if (cue && labels.includes(cue)) {
              if (!verified) verified = time
              const dt = time - verified
              if (!switched && dt > 1.08 && (action < 3 || cut.includes('private'))) {
                press('KeyD')
                switched = true
              }
              if (dt > 2.32) {
                press('KeyE')
                action++
                verified = 0
                switched = false
              }
            }
          }
        } else if (site === 'routine') {
          const stop = [
            ['Check the cold plunge.', 'Start chiller'],
            ['Make breakfast.', 'Blend breakfast'],
            ['Get dressed.', 'Open wardrobe'],
            ['Bring Joy’s shoes to the robotaxi.', 'Get in'],
            ['Find Joy inside Orbit.', 'Give Joy her shoes'],
            ['Check in at the front desk.', 'Scan membership'],
            ['Find the yellow V1.', 'Start climbing'],
          ][action]
          if (stop && labels.includes(stop[0])) {
            if (!moveTime) {
              moveTime = time
            }
            if (time - moveTime > 0.4 && !verified) {
              if (!labels.includes(stop[1])) {
                down('KeyW')
                if (action < 2) down('KeyX')
              } else verified = time
            }
            if (verified) {
              const dt = time - verified
              if (dt > (action < 2 ? 0.48 : 0.1)) {
                up('KeyW')
                up('KeyX')
              }
              if (dt > (action < 2 ? 0.94 : 0.64)) {
                action++
                press('KeyE')
                verified = moveTime = 0
              }
            }
          } else if (labels.includes('Wear and grab the bag')) {
            if (!verified) verified = time
            if (time - verified > 1.13 && !switched) {
              press('KeyD')
              switched = true
            }
            if (time - verified > 2.49) {
              press('KeyE')
              verified = 0
            }
          } else if (action === 4) {
            if (!inCar) inCar = time
            const t = time - inCar
            if (t > 4.6 && !taken) {
              press('KeyB')
              taken = 1
            }
            if (t > 9.2 && taken === 1) {
              press('KeyB')
              taken = 2
            }
            if (t > 10.46 && labels.includes('Skip ride')) press('KeyE')
            if (labels.includes('Exit on the curb side')) {
              if (!verified) verified = time
              if (time - verified > 0.6) {
                press('KeyE')
                verified = 0
              }
            }
          } else if (labels.includes('Reach')) {
            if (!verified) verified = time
            if (time - verified > (step % 2 ? 0.42 : 0.63) * (1.54 - step * 0.074) - 0.03) {
              press('KeyE')
              verified = 0
              step++
            }
          }
        } else if (site === 'attendance') {
          if (labels.some((t) => t.endsWith('Send to Devin')) && action === 0) {
            if (!verified) verified = time
            if (time - verified > 0.85 && cut.includes('wifi') && !taken) {
              press('KeyD')
              taken = time
            }
            if (time - verified > 2.8) {
              press('KeyE')
              verified = 0
              action = 1
            }
          } else if (labels.includes('Merge and deploy') && action === 1) {
            if (!verified) verified = time
            if (time - verified > 2.9) {
              press('KeyE')
              verified = 0
              action = 2
            }
          } else if (labels.includes('VERIFIED') && !cut.includes('miss')) {
            if (!verified) verified = time
            if (time - verified > 0.38) {
              press('KeyE')
              verified = 0
              action++
            }
          }
        } else if (site === 'coffeerun') {
          if (time >= 1.8 && action === 0 && labels.includes('Pick up coffee')) {
            press('KeyE')
            down('ShiftLeft')
            down('KeyW')
            action++
          } else if (action === 1 && labels.includes('Hand off coffee')) {
            up('KeyW')
            up('ShiftLeft')
            press('KeyE')
            action++
          }
          if (labels.some(label => label?.includes?.('Coffee delivered'))) verified = true
        } else if (site === 'tip' || site === 'market') {
          if (site === 'market' && !verified) {
            if (i === 0) {
              down('KeyX')
              down('KeyW')
              for (let j = 0; j < 3; j++) hud.dispatchEvent(new WheelEvent('wheel', { deltaY: -1 }))
            }
            drag(-0.04 + 0.061 * Math.sin(time * 0.83), -0.041 - 0.026 * time)
            if (time >= 3.22 && labels.includes('Start Tip of the Cap Table')) {
              up('KeyX')
              up('KeyW')
              press('KeyE')
              runframe()
              while (!document.getElementById('transit').hidden) await new Promise((r) => setTimeout(r, 5))
              verified = i
            }
          }
          if (labels.some((s) => s?.includes?.(' / 3') && s?.includes?.('   ·   '))) {
            if (!approached) approached = i
            const delay = [0.73, 0.54, 0.425][action]
            if (i - approached >= Math.round(fps * (cut.includes('miss') ? 0.28 : delay))) {
              press('KeyE')
              action++
              approached = i
            }
          }
        } else if (site === 'chairs') {
          if (labels.includes('Push off') && !approached) approached = i
          if (approached && !verified && i - approached > fps * 0.64) {
            press('KeyE')
            verified = i
          }
          if (verified) {
            const step = i - verified - 1
            const list = cut.includes('spill')
              ? [
                  [9.1, 0.62],
                  [11.9, -0.62],
                  [14.4, 0.62],
                  [17, -0.31],
                ]
              : [
                  [2.8, 0.62],
                  [5.8, -0.62],
                  [8.55, 0.62],
                  [11.2, -0.62],
                  [13.46, 0.62],
                  [15.68, -0.31],
                ]
            for (const [start, move] of list) {
              const key = move > 0 ? 'KeyD' : 'KeyA'
              if (step === Math.round(start * fps)) down(key)
              if (step === Math.round(start * fps) + Math.round(Math.abs(move) * fps)) up(key)
            }
          }
        } else if (site === 'burrito') {
          if (labels.includes('SPRINT') || labels.includes('SPOTTED   /   RUN')) {
            down('ShiftLeft')
            down('KeyW')
          }
          if (!cut.includes('panic') && labels.includes('FREEZE')) {
            up('KeyW')
            up('ShiftLeft')
          }
          if (labels.includes('Intercept delivery')) {
            up('KeyW')
            up('ShiftLeft')
            press('KeyE')
          }
          if (labels.includes('Call burrito')) {
            if (!approached) approached = time
            if (time - approached > 0.89 && !verified) {
              press('KeyE')
              verified = time
            }
          }
        } else if (['hyde', 'california', 'streetcar'].includes(site)) {
          if (i === Math.round(1.4 * fps)) press('KeyE')
          if (i === Math.round(14.35 * fps)) press('KeyE')
        } else if (cut.includes('oceanwalk')) {
          if (i === 0) {
            down('KeyX')
            down('KeyW')
          }
          if (i === Math.round(4.8 * fps)) up('KeyW')
          if (i === Math.round(2.0 * fps)) down('KeyO')
          if (i === Math.round(2.36 * fps)) up('KeyO')
        } else if (cut.includes('junction')) {
          if (i === 0) {
            down('KeyX')
            down('KeyW')
          }
          if (i === Math.round(1.35 * fps)) up('KeyX')
          if (i === Math.round(4.14 * fps)) up('KeyW')
          if (i === Math.round(5.72 * fps)) press('KeyF')
          if (i === Math.round(17.74 * fps)) down('KeyW')
        } else if (cut.includes('walkup')) {
          if (i === 0) {
            down('KeyX')
            down('KeyW')
          }
          if (i === Math.round(1.76 * fps)) up('KeyX')
          if (i === Math.round(5.63 * fps)) down('ShiftLeft')
        } else if (cut === 'speaker') {
          if ([0.88, 3.05, 4.21].some((t) => i === Math.round(t * fps))) sound.click()
          if (i === Math.round(1.38 * fps)) {
            down('KeyW')
            down('ShiftLeft')
          }
          if (!action && labels.includes('Open trunk')) {
            up('KeyW')
            up('ShiftLeft')
            press('KeyE')
            action = 1
          }
        } else if (cut === 'shortcut') {
          if (i === Math.round(0.9 * fps)) sound.click()
          if (i === Math.round(2.75 * fps)) {
            travel.click()
            while (!document.getElementById('transit').hidden) await new Promise((r) => setTimeout(r, 8))
          }
          if (i === Math.round(7.15 * fps)) {
            down('KeyW')
            down('ShiftLeft')
          }
          if (action === 0 && labels.includes('Grab the whiteboard')) {
            up('KeyW')
            up('ShiftLeft')
            press('KeyE')
            action = 1
            approached = time
          }
        } else if (cut.includes('cityloop')) {
          if (i === 0) {
            await atlas('fort', 'route')
            press('KeyF')
          }
          if (i === Math.round(0.35 * fps)) down('KeyW')
          if (i === Math.round(5.6 * fps)) up('KeyW')
          if (i === Math.round(6.6 * fps)) down('Space')
          if (i === Math.round(8.5 * fps)) {
            up('Space')
            await atlas('tower')
            press('KeyF')
            down('KeyW')
          }
          if (i === Math.round(11.3 * fps)) press('KeyH')
          if (i === Math.round(12.45 * fps)) {
            up('KeyW')
            await atlas('castro')
            press('KeyF')
            down('KeyW')
          }
          if (i === Math.round(15.13 * fps)) {
            up('KeyW')
            down('Space')
          }
          if (i === Math.round(16.65 * fps)) {
            up('Space')
            press('KeyF')
          }
          if (i === Math.round(17.2 * fps)) {
            down('KeyW')
            down('ShiftLeft')
          }
        } else if (cut.includes('road')) {
          if (i === Math.round(0.08 * fps)) press('KeyF')
          if (i === Math.round(0.35 * fps)) down('KeyW')
          if (i === Math.round(2.68 * fps)) press('KeyH')
          if (i === Math.round(5.38 * fps)) {
            up('KeyW')
            down('Space')
          }
          if (i === Math.round(7.55 * fps)) {
            up('Space')
            press('KeyF')
          }
          if (i === Math.round(8.5 * fps)) {
            down('KeyW')
            down('ShiftLeft')
          }
        } else if (cut.includes('drive') && site !== 'driver') {
          if (i === Math.round(0.4 * fps)) press('KeyF')
          if (i === Math.round(0.8 * fps)) down('KeyW')
          if (i === Math.round(3.8 * fps)) up('KeyW')
          if (i === Math.round(6.1 * fps)) down('Space')
          if (i === Math.round(8 * fps)) {
            up('Space')
            press('KeyF')
          }
          if (i === Math.round(9.5 * fps)) {
            down('KeyW')
            down('ShiftLeft')
          }
        } else {
          const state = await window.playMissionFrame({
            site,
            cut,
            i: i - Math.round(reelStart * fps),
            fps,
            time: time - reelStart,
            labels,
            down,
            up,
            press,
            drag,
            action,
            approached,
            verified,
            taken,
          })
          ;({ action, approached, verified, taken } = state)
        }
        labels = []
        runframe()
        blankFrames =
          labels.length || site === 'routine' || site === 'dinner' || site === 'exit' || site === 'theft'
            ? 0
            : blankFrames + 1
        const handoff =
          !site &&
          ((action === 2 && time - verified > 3.35 && time - verified < 4.64) ||
            (action === 3 && time - taken < 1.61))
        if (!handoff && blankFrames > 0.28 * fps + 2) throw Error('Game paused at ' + time)
        const state = labels.filter((s) => !/^\d+ m$/.test(s) && !/^\d+:\d+\.\d$/.test(s)).join(' ')
        if (site === 'thekeynote' && state.includes('YESTERDAY ·')) backupTape = state
        if (cut === 'retries-driver' && state.includes('waterfront')) {
          briefings.add(labels.find(label => label.includes('waterfront')))
        }
        if (overlookTour) {
          if (state.includes('confidence score')) overlookLines |= 1
          if (state.includes('end-to-end')) overlookLines |= 2
        }
        if (bayTour && state.includes('that’s retention')) bayPitch = true
        if (sutroTour) {
          if (state.includes('Leave the view')) approached |= time < 2.7 ? 1 : 2
          if (state.includes('Starlink Wi-Fi')) action |= 1
          if (state.includes('offline as a subscription')) action |= 2
          if (state.includes('Unlimited breathing')) action |= 4
        }
        if (parkTour) {
          if (/the only way we can keep up|have to know somebody|showed him our waitlist/.test(state)) parkLines.add('founder')
          if (/our cooling tier|cooling plan|cooling tier for the cubes/.test(state)) parkLines.add('barista')
        }
        if (cut.includes('duskride')) {
          if (state.includes('MUNI  /  ON BOARD')) approached = 1
          if (state.includes('MUNI  /  BELL RUNG')) verified = 1
          if (state.includes('MUNI  /  STOP REQUESTED')) taken = 1
        }
        if (missionTour) {
          if (/fold the blanket|ride home|pack up the blanket/.test(state)) missionLines.add('picnic')
          if (/still breathe in|exhaling to the paid plan|Plus to let it out/.test(state)) missionLines.add('yoga')
          if (/You pay her|here to feed hers|suggested tip/.test(state)) missionLines.add('rent')
        }
        if (marinaHayesTour) {
          if (/Strava|watch running/.test(state)) marinaHayesLines.add('run-club-1')
          if (/pitch me at the turnaround|Pitch on the way home|Investors are at/.test(state)) marinaHayesLines.add('run-club-3')
          if (/AGI wrapper|working AGI demo|emotional reasons/.test(state)) marinaHayesLines.add('vibe-cafe-1')
          if (/raising at eighty post|Eighty million post|worth eighty million/.test(state)) marinaHayesLines.add('vibe-cafe-3')
        }
        if (arrDemo && state.includes('$3.65M ARR')) arrPitch = true
        if ((lanternDemoTour || arrDemo) &&
          /down round|FAQ back on|wrapped the NDA|surprised about tomorrow|recurs is this slide|again on weekends/.test(state))
          lanternDemoRoast = true
        if (dragonTeaTour) {
          if (state.includes('Palantir for soup dumplings')) landmarkPitches.add('dim sum')
          if (state.includes('Zen contemplation')) landmarkPitches.add('mindfulness')
        }
        if (satireTour) {
          if (/about founder resilience|immediately opened LinkedIn|pilgrimage to San Francisco/.test(state)) satireLines.add('thought leader')
          if (/second two percent|your blockchain guy|a separate engagement/.test(state)) satireLines.add('fractional CTO')
        }
        if (playaCoitTour) {
          if (state.includes('post-playa existential dread')) playaCoitLines.add('playa')
          if (state.includes('founder aura')) playaCoitLines.add('coit')
        }
        for (const line of missingShorelineLines) {
          if (line.test(state)) missingShorelineLines.delete(line)
        }
        if (parkHaightTour) {
          for (const line of [/idle grazing/, /renewable grass|business chews/, /The stain is original/, /one deck and no revenue|store credit/])
            if (line.test(state)) parkHaightLines.add(line.source)
        }
        if (clarionGloveTour) {
          if (state.includes('AI paint-roller wrapper')) clarionGloveLines.add('mural')
          if (state.includes('launch-angle telemetry')) clarionGloveLines.add('glove')
        }
        if (lombardYachtTour) {
          if (state.includes('Lombard Hairpin Time Trial') || state.includes('Hairpin')) lombardYachtEvents.add('lombard')
          if (state.includes('Secondary Liquidity as a Lifestyle')) lombardYachtEvents.add('founder')
          if (state.includes('S/V Lockup Expired')) lombardYachtEvents.add('bell')
        }
        if (castroSlalomTour) {
          if (/stock options to vest|intern’s stock options|shares to vest/.test(state)) premiereSeen = true
          if (!slalomDone && state.includes('Best times')) {
            slalomDone = true
            up('KeyW')
            up('ShiftLeft')
          }
        }
        if (alcatrazRedwoodTour) {
          if (/last ferry is our retention strategy|last boat up to four|look at our retention/.test(state)) dockGroveScenes.add('founder')
          if (state.includes('Extremely low employee turnover')) dockGroveScenes.add('binoculars')
          if (state.includes('we can align asynchronously')) dockGroveScenes.add('vc')
        }
        if (state !== log) {
          console.log(time.toFixed(2), state)
          log = state
        }
        const stuntFlightFrame = stunt && !stuntAir && driving.stuntTelemetry?.seconds >= .38
        const stuntLandingFrame = stunt && !stuntDone && window.captureGame.stuntProgress.total > 0
        const launching = site === 'publicbeta' && !reelScreens.has(site) &&
          window.hasHudLabel(labels, 'Invites away to cart 02.') && labels.includes('INVITES IN FLIGHT')
        if (!draft || i % fps === 0 || shots.includes(i) || stuntFlightFrame || stuntLandingFrame || launching) {
          c.drawImage(scene, 0, 0, width, height)
          if (!cut.includes('cinema')) c.drawImage(hud, 0, 0, width, height)
          // The canvas also moves the HTML controls when a panel changes shape.
          const state = [
            hud.parentElement.style.cssText, sound?.dataset.state, sound?.dataset.stacked,
            launcher?.hidden, launcher?.className, travel?.hidden, travel?.className, travel?.textContent,
            fund?.hidden, radio?.hidden, radio?.hidden ? '' : radio.querySelector('.radio-bulletin').textContent,
          ].join(' ')
          if (!parkTour && state !== lastButtonState) {
            controls = new Image()
            controls.src = 'data:image/png;base64,' + (await window.buttons())
            await controls.decode()
            lastButtonState = state
          }
          if (!cut.includes('cinema') && controls) c.drawImage(controls, 0, 0)
        }
        const shuttleChase = site === 'acquihirerumor' && labels.some(label => label.includes('Dev stayed'))
        const herding = site === 'firsthire' && labels.includes('STEP ASIDE')
        const projecting = site === 'seriesaroom' && action === 6 && time - reelStart - approached > 0.8
        const captureChoice = site === 'boardbudget' ? window.hasHudLabel(labels, 'Spend reserve on Support') :
          site === 'morningafter' ? labels.includes('Is this a cause? If not, back away.') && labels.includes('Take photo') :
          site === 'paidpilot' ? labels.includes('SIGNED  /  #204') :
          site === 'renewal' ? labels.includes('Bank 30 days') :
          site === 'notafeature' ? labels.includes('2 / 2 SLOTS') :
          site === 'secondshift' ? labels.includes('Patch Jobs to Toni') :
          site === 'showyourwork' ? labels.includes('Project proof') :
          site === 'thekeynote' ? labels.some(label => /^LIVE  .* \/ 4s$/.test(label)) :
          site === 'termsheetwar' ? window.hasHudLabel(labels, 'Run the Apex bid to Series B.') :
          action === 1 && labels.includes('E')
        if ((herding || launching || projecting || (reel && (captureChoice || shuttleChase))) && !reelScreens.has(site)) {
          await window.storeData(site + '.png', canvas.toDataURL().split(',')[1])
          reelScreens.add(site)
        }
        if (twinDrift && i === Math.round(0.8 * fps))
          await window.storeData('starting-line.png', canvas.toDataURL().split(',')[1])
        if (twinDrift && drift.checkpoint === 1 && !verified) {
          verified = 1
          await window.storeData('descent-rings.png', canvas.toDataURL().split(',')[1])
        }
        if (stuntFlightFrame) {
          stuntAir = true
          await window.storeData('airborne.png', canvas.toDataURL().split(',')[1])
        }
        if (stuntLandingFrame) {
          stuntDone = true
          up('KeyW')
          down('Space')
          await window.storeData('completed.png', canvas.toDataURL().split(',')[1])
        }
        if (draft && i % fps === 0)
          await window.storeData(
            'img' + String(i / fps).padStart(3, '0') + '.jpg',
            canvas.toDataURL('image/jpeg', 0.92).split(',')[1],
          )
        else if (
          !draft &&
          (shots.includes(i) ||
            (cut.includes('postcard') && i % 40 === 14) ||
            (site === 'pitch' && i % 60 === 29) ||
            (site === 'market' && i % 30 === 6))
        )
          await window.storeData(
            'frame' + String(i).padStart(4, '0') + '.png',
            canvas.toDataURL().split(',')[1],
          )
        if (encoder) {
          if (error) throw error
          const frame = new VideoFrame(canvas, {
            timestamp: Math.round((i * 1e6) / fps),
            duration: Math.round(1e6 / fps),
          })
          encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
          frame.close()
          while (encoder.encodeQueueSize > 5) await new Promise((r) => setTimeout(r, 2))
        }
        if (i % 18 === 0) {
          if (pending.length) await Promise.all(pending.splice(0))
          await new Promise((r) => setTimeout(r, 0))
        }
      }
      if (cut === 'retries-driver' && briefings.size !== 3)
        throw Error('Expected three different waterfront briefings, heard ' + briefings.size)
      if (parkTour && duration >= 24 && parkLines.size !== 2)
        throw Error('South Park capture missed a conversation: ' + [...parkLines].join(', '))
      if (zeroDemo && duration >= 24 && !demoFinished) throw Error('Capture did not finish the demo run')
      if (twinDrift && duration >= 34 && !driftFinished) throw Error('Capture did not finish Sunset Drift')
      if (hairpins && !window.captureGame.world.lombardTrial.best) throw Error('Capture did not finish Lombard')
      if (stunt && (!stuntAir || !stuntDone)) throw Error('Capture did not finish ' + stuntHill)
      if (bayTour && duration >= 11 && !bayPitch) throw Error('Bay capture missed the swimmer’s pitch')
      if (overlookTour && duration >= 12 && overlookLines !== 3) throw Error('Overlook capture missed a founder pitch')
      if (cut.includes('duskride') && (!approached || duration >= 11 && !verified || duration >= 14 && !taken))
        throw Error('Dusk ride missed boarding, ringing the bell, or requesting a stop')
      if (satireTour && duration >= 31 && satireLines.size !== 2)
        throw Error('Waterfront capture missed a conversation: ' + [...satireLines].join(', '))
      if (site === 'coffeerun' && duration >= 16 && !verified) throw Error('Coffee run did not reach the handoff')
      if (cut.endsWith('-notafeature') && duration >= 26) {
        const saved = JSON.parse(localStorage.getItem('return-offer.progress.v1'))
        const relay = cut.endsWith('relay-notafeature')
        if (!saved.completed.includes('notafeature') || !saved.sprint?.buyer ||
            saved.sprint.deferred !== (relay ? 'dispatch' : 'shift') || saved.sprint.crews !== (relay ? 8 : 16))
          throw Error('Sprint capture did not save the buyer and expected backlog')
      }
      if (cut === 'mission-firsthire' && duration >= 30 && !JSON.parse(localStorage.getItem('return-offer.progress.v1')).completed.includes('firsthire'))
        throw Error('Meeting bots did not reach the conference room')
      if (cut === 'mission-publicbeta' && duration >= 24 && !JSON.parse(localStorage.getItem('return-offer.progress.v1')).completed.includes('publicbeta'))
        throw Error('Invites did not land in all three carts')
      if (cut.endsWith('-boardbudget') && duration >= 52 && !JSON.parse(localStorage.getItem('return-offer.progress.v1')).completed.includes('boardbudget'))
        throw Error('The lunch rush did not finish')
      if (cut.endsWith('-thekeynote') && duration >= 40) {
        const saved = JSON.parse(localStorage.getItem('return-offer.progress.v1'))
        if (!saved.completed.includes('thekeynote')) throw Error('The broadcast did not finish')
        if (cut.includes('cover') && !backupTape.includes('One miss erased')) throw Error('Miss not covered')
        if (cut.includes('save') && !backupTape.includes('Shot covered')) throw Error('Saved tape not used')
      }
      if (cut.endsWith('-termsheetwar') && duration >= 36) {
        const saved = JSON.parse(localStorage.getItem('return-offer.progress.v1'))
        const apex = cut.includes('acquired')
        const premium = cut.includes('founder') || (apex && !cut.includes('team'))
        if (!saved.completed.includes('termsheetwar') || saved.outcome !== (apex ? 'acquired' : 'independent') ||
            saved.terms !== (premium ? 'founder' : 'team'))
          throw Error('Negotiation did not save the selected deal')
      }
      if (cut.endsWith('-runwayweather') && duration >= 38) {
        const saved = JSON.parse(localStorage.getItem('return-offer.progress.v1'))
        if (!saved.completed.includes('runwayweather')) throw Error('Runway capture did not finish the quarter')
        if (cut.includes('buyer') && (!saved.sprint?.buyer || saved.sprint.crews !== 28))
          throw Error('Runway capture lost the deferred crews')
      }
      if (reel) {
        const saved = JSON.parse(localStorage.getItem('return-offer.progress.v1'))
        if (reel.some(id => !saved.completed.includes(id) || !reelScreens.has(id))) {
          throw Error(cut + ' reel did not capture all four missions')
        }
      }
      if (missionTour && duration >= 30 && missionLines.size !== 3)
        throw Error('Mission District capture missed a conversation: ' + [...missionLines].join(', '))
      if (marinaHayesTour && duration >= 36 && (marinaHayesLines.size !== 4 || !labels.includes('Check the live demo')))
        throw Error('Marina/Hayes capture ended before both conversations finished: ' + [...marinaHayesLines].join(', '))
      if (lanternDemoTour && duration >= 20 && !lanternDemoRoast)
        throw Error('Demo Day capture missed the pitch roast')
      if (arrDemo && duration >= 30 && !(arrPitch && lanternDemoRoast))
        throw Error('Demo Day capture missed the ARR pitch or its roast')
      if (playaCoitTour && duration >= 17 && playaCoitLines.size !== 2)
        throw Error('Playa/Coit capture missed a conversation: ' + [...playaCoitLines].join(', '))
      if (sutroTour && duration >= 23 && (approached !== 3 || action !== 7))
        throw Error('Sutro capture missed the overlook or a founder line: ' + JSON.stringify({ approached, action }))
      if (missingShorelineLines.size)
        throw Error('Shoreline capture missed dialogue: ' + [...missingShorelineLines].join(', '))
      if (parkHaightTour && duration >= 21 && parkHaightLines.size !== 4)
        throw Error('Park/Haight capture missed a line: ' + [...parkHaightLines].join(', '))
      if (dragonTeaTour && duration >= 21 && landmarkPitches.size !== 2)
        throw Error('Dragon Gate/Tea Garden capture missed a pitch: ' + [...landmarkPitches].join(', '))
      if (clarionGloveTour && duration >= 12 && clarionGloveLines.size !== 2)
        throw Error('Clarion/Glove capture missed a founder: ' + [...clarionGloveLines].join(', '))
      if (lombardYachtTour && duration >= 16 && lombardYachtEvents.size < 2)
        throw Error('Lombard/Yacht capture missed an event: ' + [...lombardYachtEvents].join(', '))
      if (castroSlalomTour && duration >= 28 && (!premiereSeen || !slalomDone || slalomWeave !== slalomCalls.length))
        throw Error('Capture missed the premiere or a slalom checkpoint: ' + JSON.stringify({ premiereSeen, slalomDone, slalomWeave }))
      if (alcatrazRedwoodTour && duration >= 19 && dockGroveScenes.size !== 3)
        throw Error('Capture missed a dock/grove encounter: ' + [...dockGroveScenes].join(', '))
      if (encoder) {
        await encoder.flush()
        encoder.close()
        await Promise.all(pending)
      }
      const result = await offline.startRendering()
      const pcm = new Float32Array(result.length * 2)
      for (let i = 0; i < 2; i++) {
        const data = result.getChannelData(i)
        for (let j = 0; j < data.length; j++) pcm[j * 2 + i] = data[j]
      }
      await window.storeData('audio.f32', toBase64(new Uint8Array(pcm.buffer)))
      return { action, approached, verified, taken, save: localStorage.getItem('return-offer.progress.v1') }
    }
  },
  { duration, completed: ready.slice(0, Math.max(0, before)), cut, reel, zeroDemo, twinDrift, stunt, stuntHill },
)
try {
  await p.goto('http://localhost:' + port + '/', { waitUntil: 'load' })
  await p.waitForFunction(
    () => !document.getElementById('intro') || document.getElementById('intro').classList.contains('ready'),
    null,
    { polling: 120, timeout: 120000 },
  )
  const result = await p.evaluate((args) => window.renderGame(args), { fps, width, height, draft, cut })
  console.log(JSON.stringify(result), errors, 'errors')
  if (errors) throw Error('Capture had browser errors. See the log above.')
  if (stunt) {
    await p.keyboard.press('j')
    await p.evaluate(() => window.tickCapture())
    await p.locator('[aria-controls="tracker-stunts"]').click()
    const rows = p.locator('#tracker-stunts .tracker-row')
    const record = await rows.filter({ hasText: stuntHill }).textContent()
    if (await rows.count() !== 5 || !record.includes('Best ')) throw Error('Tracker is missing the stunt jump completion')
    await p.screenshot({ path: out + '/tracker.png' })
  }
  if (zeroDemo || twinDrift) {
    await p.keyboard.press('j')
    await p.evaluate(() => window.tickCapture())
    await p.locator('[aria-controls="tracker-hustles"]').click()
    const rows = p.locator('#tracker-hustles .tracker-row')
    const title = twinDrift ? 'Twin Peaks Sunset Drift' : 'Zero-Disengagement Demo Run'
    const record = await rows.filter({ hasText: title }).textContent()
    if (await rows.count() !== 7 ||
        duration >= (twinDrift ? 34 : 24) && !record.includes(twinDrift ? 'Best ·' : 'Best scored'))
      throw Error('Tracker is missing a side hustle or the ' + title + ' record')
    if (twinDrift && height < 720) await p.setViewportSize({ width, height: 720 })
    await p.screenshot({ path: out + '/tracker.png' })
  }
  if (cut.split('-')[1] === 'pitch') {
    const receipt = JSON.parse(result.save).receipt
    if (!receipt) throw Error('missing receipt')
    await p.keyboard.press('j')
    await p.evaluate(() => window.tickCapture())
    await p.locator('#tracker').waitFor()
    await p.locator('[data-page="career"]').click()
    await p.waitForSelector('.fundraising a', { timeout: 5000 })
    await p.screenshot({ path: out + '/career.png' })
    const link = await p.locator('.fundraising a').first().getAttribute('href')
    console.log('Receipt linked', link.endsWith(receipt))
    const page = await ctx.newPage()
    await page.goto('http://localhost:' + port + '/raise/' + receipt)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: out + '/owner.png' })
    await page.locator('summary').click()
    await page.locator('#issue').click()
    await page.waitForFunction(() => document.querySelector('output')?.value?.length === 16)
    const code = await page.locator('output').textContent()
    const guest = await b.newContext({ viewport: { width: 1920, height: 1080 } })
    const visitor = await guest.newPage()
    await visitor.goto(page.url())
    await visitor.evaluate(() => document.fonts.ready)
    await visitor.screenshot({ path: out + '/public.png' })
    await visitor.locator('summary').click()
    await visitor.locator('input').fill(code)
    await visitor.locator('form button').click()
    await visitor.waitForFunction(() => document.querySelector('output')?.value?.startsWith('Verified'))
    console.log('Ownership code verified once')
    await visitor.screenshot({ path: out + '/verified.png' })
    await visitor.locator('input').fill(code)
    await visitor.locator('form button').click()
    await visitor.waitForFunction(() => document.querySelector('output')?.value?.startsWith('Code invalid'))
    await visitor.reload()
    await visitor.setViewportSize({ width: 390, height: 844 })
    await visitor.evaluate(() => document.fonts.ready)
    await visitor.screenshot({ path: out + '/mobile.png' })
    console.log('Repeat rejected')
    await guest.close()
  }
} finally {
  if (stream) stream.end()
  await ctx.close()
  await b.close()
}
if (stream) {
  await finished(stream)
  const output = out + '/gameplay.mp4'
  execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-y',
      '-loglevel',
      'error',
      '-r',
      String(fps),
      '-f',
      'h264',
      '-i',
      out + '/video.h264',
      '-f',
      'f32le',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-i',
      out + '/audio.f32',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      output,
    ],
    { stdio: 'inherit' },
  )
  console.log('Saved', output)
}
