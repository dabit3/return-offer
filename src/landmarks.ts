import * as T from 'three'
import { buildSutroFounder, sutroFounderSite } from './sutro-founder'
import { alamoSquare, buildAlamoSquare, buildTunnelTops, overlookWalk, tunnelTops } from './overlook-founders'
import type { Assets, Prop } from './assets'
import { runPool } from './pool'
import type { City } from './city'
import type { Collision } from './collision'
import { buildPark, parkModels, southPark } from './south-park'
import { doloresPark, missionModels, valenciaStreet, type MissionDistrict } from './mission-district'
import { hayesCafe, marinaRunClub, neighborhoodSatireModels, type NeighborhoodSatire } from './neighborhood-satire'
import { buildSatire, satireSites } from './tech-satire'
import type { Point } from './math'
import { distance } from './math'
import { freezeScenery, placeBatch } from './scenery'
import { lagoon } from './lagoon'
import { ferryClock, market } from './market'
import { baths, buildBaths, shoreline } from './baths'
import { buildSutroDetox, sutroDetox, sutroRail } from './sutro-detox'
import { buildCliffHouse, cliffHouse, cliffWalk } from './cliff-house'
import { buildStore, crissyField } from './warming-hut'
import { buildFort, fortWalk, type FortPlan } from './fort-point'
import { frontSteps, paintedLadies } from './steiner'
import { buildDragonGate, chinatown, dragonGate, dragonGateObstacles } from './chinatown'
import { buildConservatory, isConservatory } from './conservatory'
import { bonfireObstacle, buildOceanBonfire, oceanBonfire } from './ocean-bonfire'
import { buildDutchWindmill, isDutchWindmill } from './dutch-windmill'
import { buildLiteraryCorner, literaryCorner, literaryCornerObstacles } from './north-beach'
import { stealthDemo } from './stealth-demo'
import { buildPalaceLongevity, palaceLongevity, type PalaceLongevity } from './palace-longevity'
import { buildSurfFounder, surfFounder } from './surf-founder'
import { buildPlayaArtCar, playaArtCar } from './playa-art-car'
import { buildMcCoveyCove, mccoveyCove, mccoveyObstacles } from './mccovey-cove'
import { buildClarionAlley, clarionAlley, clarionObstacles, warmMissionFacade } from './clarion-alley'
import { buildGiantGlove, giantGlove, gloveObstacles } from './giant-glove'
import { buildFerrySourdough, ferrySourdough, sourdoughObstacles } from './ferry-sourdough'
import { buildTransitFounder, transitFounderObstacles, transitFounderSite } from './transit-founder'
import { buildPier14, pier14Site, pier14Walk } from './pier-14'
import { buildBaySwimmer, swimmerSite } from './bay-swimmer'
import { buildGhirardelliSquare, ghirardelliObstacles, ghirardelliSquare } from './ghirardelli-square'
import { buildGraceCathedral, cathedralObstacles } from './grace-cathedral'
import { graceCathedral } from './nob-hill-sites'
import { buildSalesforcePark, salesforcePark, salesforceParkObstacles } from './salesforce-park'
import { deYoung, sfmoma } from './museum-sites'
import { buildDeYoung, buildSfmoma, museumObstacles } from './museums'
import { buildCalAcademy, calAcademy, calAcademyObstacles } from './cal-academy'
import { buildChaseCenter, chaseCenter, chaseCenterObstacles } from './chase-center'
import { buildDeweyPlaza, deweyObstacles, isDeweyPlaza, plazaModels } from './dewey-plaza'
import { buildCityHall, cityHallSteps, isCityHall } from './city-hall'
import { buildCrissyKites, crissyKites } from './crissy-kites'
import { seaLionDocks } from './pier-sea-lions'
import { buildCoitParrots, coitParrots } from './coit-parrots'
import { buildFounderYacht, founderYachtSite } from './founder-yacht'
import { buildLombardTrial, lombardTrialSite, type LombardTrial } from './lombard-trial'
import { storyCourse } from './story-course'
import { lombardGardens } from './lombard-gardens'
import { buildFerryDash, ferryDashSite } from './ferry-dash'
import { buildMatchaCart, matchaCarts, registerMatchaCarts } from './matcha-carts'
import { buildTwinPeaksDrift, twinPeaksDriftSite, type TwinPeaksDrift } from './twin-peaks-drift'
import { buildZeroDisengagement, demoTrialSite } from './zero-disengagement'
import { buildCastroTheatre, castroTheatre } from './castro-theatre'
import { buildHaightSwag, buildTeaGarden, haightSwag, teaGarden } from './park-and-haight'
import { alcatrazDock, alcatrazWalk, buildAlcatrazDock } from './alcatraz-dock'
import { buildRedwoodPark, redwoodPark } from './redwood-park'
import type { World } from './world'
import type { View } from './render'
import { buildSlalomStreet, slalomStreet } from './slalom-street'
import type { slalomCourse } from './scooter-slalom'
import type { WindowReflection } from './reflection'
import { roofLayer } from './skylight'

// Full extents measured along the asset's local axes. Y is the base of the
// structure. The city data has separate footprints for each ground contact.
type Placement = [model: Prop, x: number, y: number, z: number, width: number, height: number, depth: number, yaw: number]
export interface Site extends Point {
  name: string
  range: number
  models: Placement[]
  paths?: number[][]
  parking?: [x: number, z: number, yaw: number][]
  fort?: FortPlan
}

// The cast-iron posts on Post Street and Civic Center Plaza carry opal glass
// globes. Light the pale, unsaturated texels of the scan once the sun is down.
const globeHeight = .88
function opalGlobes(model: T.Object3D, dusk: { value: number }) {
  model.traverse(node => {
    if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial)) return
    const material = node.material
    if (material.userData.opalGlobes) return
    material.userData.opalGlobes = true
    material.customProgramCacheKey = () => 'opal-globes'
    material.onBeforeCompile = shader => {
      shader.uniforms.dusk = dusk
      shader.fragmentShader = 'uniform float dusk;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec3 opal = diffuseColor.rgb;
        float lowest = min(opal.r,min(opal.g,opal.b));
        float glass = smoothstep(.42,.62,lowest) * (1.-smoothstep(.1,.24,max(opal.r,max(opal.g,opal.b))-lowest));
        totalEmissiveRadiance += vec3(4.6,3.05,1.62) * glass * dusk;
      `)
    }
  })
}

function architecture(assets: Assets, site: Site, dusk: { value: number }) {
  const group = new T.Group()
  const batches = new Map<Prop, T.Matrix4[]>()
  const node = new T.Object3D()
  for (const [name, x, y, z, width, height, depth, yaw] of site.models) {
    const batch = batches.get(name) ?? []
    node.position.set(x, y, z)
    node.rotation.y = yaw
    node.scale.set(width, height, depth)
    node.updateMatrix()
    batch.push(node.matrix.clone())
    batches.set(name, batch)
  }
  for (const [name, transforms] of batches) {
    const model = assets.object(name, 1, true)
    const size = new T.Box3().setFromObject(model).getSize(new T.Vector3())
    model.scale.set(1 / size.x, 1, 1 / size.z)
    if (site.name === 'Mission Dolores' && name === 'mission') warmMissionFacade(model)
    if (name === 'pavementlamp') opalGlobes(model, dusk)
    placeBatch(group, model, transforms, true)
  }
  group.traverse(node => { if (node instanceof T.Mesh) node.layers.enable(roofLayer) })
  return group
}

interface District {
  site: Site
  root: T.Group
  loading?: Promise<void>
  animate?: (time: number, point: Point) => void
  built: boolean
  resident: boolean
  retry: number
}

export class Landmarks {
  readonly course: Collision
  readonly lamps: T.Vector3[]
  private districts: District[]
  private city: City
  private assets: Assets
  private leaves: T.Material
  private collision: Collision
  private windows: WindowReflection
  private missionDistrict: MissionDistrict
  private neighborhoodSatire: NeighborhoodSatire
  private palaceLongevity: PalaceLongevity

  constructor(scene: T.Scene, assets: Assets, city: City, leaves: T.Material, collision: Collision,
    windows: WindowReflection, missionDistrict: MissionDistrict, neighborhoodSatire: NeighborhoodSatire,
    protocol: PalaceLongevity, private optionalEncounters: World['optionalEncounters'],
    private lombardTrial: LombardTrial,
    private scooterCourse: ReturnType<typeof slalomCourse>,
    private twinPeaksDrift: TwinPeaksDrift, private dusk: { value: number },
    private view: Pick<View, 'preload' | 'releaseTextures'>) {
    this.city = city
    this.assets = assets
    this.leaves = leaves
    this.collision = collision
    this.windows = windows
    this.missionDistrict = missionDistrict
    this.neighborhoodSatire = neighborhoodSatire
    this.palaceLongevity = protocol
    this.lamps = city.sites.flatMap(site => site.models.filter(([name]) => name === 'pavementlamp')
      .map(([, x, y, z, , height]) => new T.Vector3(x, y + height * globeHeight, z)))
    cliffWalk(city, collision)
    this.course = storyCourse(city, collision)
    collision.interiors.push(...this.course.interiors)
    alcatrazWalk(city, collision, this.optionalEncounters.alcatraz)
    mccoveyObstacles(collision)
    clarionObstacles(collision)
    gloveObstacles(collision)
    sourdoughObstacles(collision)
    transitFounderObstacles(collision)
    pier14Walk(city, collision, this.optionalEncounters.pier14)
    overlookWalk(city, collision)
    ghirardelliObstacles(collision)
    salesforceParkObstacles(collision)
    cathedralObstacles(collision)
    this.optionalEncounters.philanthropy.obstacle(collision)
    this.optionalEncounters.defenseTech.obstacle(collision)
    museumObstacles(collision)
    this.optionalEncounters.artProvenance.obstacle(collision)
    this.optionalEncounters.copperArchitecture.obstacle(collision)
    calAcademyObstacles(collision)
    chaseCenterObstacles(collision)
    this.optionalEncounters.biotechLongevity.obstacle(collision)
    this.optionalEncounters.courtside.obstacle(collision)
    dragonGateObstacles(collision)
    bonfireObstacle(collision)
    literaryCornerObstacles(collision)
    registerMatchaCarts(collision)
    this.optionalEncounters.verticalFarming.obstacle(collision)
    this.optionalEncounters.coldPlunge.obstacle(collision)
    this.optionalEncounters.windToken.obstacle(collision)
    this.optionalEncounters.beatPoet.obstacle(collision)
    this.optionalEncounters.dimSum.obstacle(collision)
    this.optionalEncounters.mindfulness.obstacle(collision)
    this.optionalEncounters.dessert.obstacle(collision)
    this.optionalEncounters.rooftop.obstacle(collision)
    this.optionalEncounters.mural.obstacle(collision)
    this.optionalEncounters.moneyball.obstacle(collision)
    this.optionalEncounters.marine.obstacle(collision)
    this.optionalEncounters.spatial.obstacle(collision)
    this.optionalEncounters.govTech.obstacle(collision)
    this.optionalEncounters.hydrofoil.obstacle(collision)
    this.districts = [...city.sites.filter(site => site.name !== dragonGate.name), dragonGate,
      southPark, doloresPark, valenciaStreet, marinaRunClub, hayesCafe, stealthDemo,
      palaceLongevity, surfFounder, playaArtCar, coitParrots, founderYachtSite, lombardTrialSite, demoTrialSite, twinPeaksDriftSite, ferryDashSite,
      castroTheatre, teaGarden, haightSwag, alcatrazDock, redwoodPark, slalomStreet, baths, sutroDetox, cliffHouse, crissyField,
      mccoveyCove, ferrySourdough, transitFounderSite, pier14Site, swimmerSite, sutroFounderSite, alamoSquare, tunnelTops,
      ghirardelliSquare, salesforcePark, clarionAlley, giantGlove, seaLionDocks, crissyKites, oceanBonfire, literaryCorner,
      sfmoma, deYoung, calAcademy, chaseCenter, graceCathedral, ...satireSites, ...matchaCarts].map(site => {
      const root = new T.Group()
      root.name = site.name
      if (site.name === 'Painted Ladies') frontSteps(site, city, collision)
      if (site.fort) fortWalk(site, site.fort, city, collision)
      if (isDeweyPlaza(site)) deweyObstacles(site, collision)
      if (isCityHall(site)) cityHallSteps(city)
      if (site === baths) root.add(buildBaths(assets, city, collision))
      if (site === sutroDetox) sutroRail(collision)
      scene.add(root)
      return { site, root, built: false, resident: false, retry: 0 }
    })
  }

  // Behind a loading screen there are no frames to protect.
  private arriving = false
  private paced = () => !this.arriving

  private load(district: District) {
    if (district.built || performance.now() < district.retry) return
    if (district.loading) return district.loading
    const { site, root } = district
    const procedural = isConservatory(site) || isDutchWindmill(site)
    const models = new Set(procedural ? [] : site.models.map(([name]) => name))
    if (isDeweyPlaza(site)) for (const model of plazaModels) models.add(model)
    if (site.name === 'Lagoon') {
      models.add('mallard')
      models.add('mute-swan')
    }
    if (site.name === 'Farmers Market') models.add('pigeon')
    if (site.name === 'Painted Ladies') models.add('postcard')
    if (site === baths) models.add('sealrocks')
    if (site === cliffHouse) models.add('cliffhouse')
    if (site === crissyField) models.add('warminghut')
    if (site.fort) models.add('fortpoint')
    if (site === southPark) for (const name of parkModels) models.add(name)
    if (site === doloresPark || site === valenciaStreet) for (const name of missionModels) models.add(name)
    if (site === marinaRunClub || site === hayesCafe) for (const name of neighborhoodSatireModels) models.add(name)
    district.loading = runPool(Array.from(models), 3, name => this.assets.loadModel(name)).then(async () => {
      const group = procedural ? new T.Group() : architecture(this.assets, site, this.dusk)
      if (isConservatory(site)) district.animate = buildConservatory(group, this.assets, this.city, this.optionalEncounters.verticalFarming, this.dusk)
      if (site === oceanBonfire) district.animate = buildOceanBonfire(group, this.assets, this.city, this.optionalEncounters.coldPlunge, this.dusk)
      if (isDutchWindmill(site)) district.animate = buildDutchWindmill(group, this.assets, this.city, this.optionalEncounters.windToken, this.dusk)
      if (site === literaryCorner) district.animate = buildLiteraryCorner(group, this.assets, this.city, this.optionalEncounters.beatPoet, this.dusk)
      if (site.name === 'Lagoon') district.animate = lagoon(group, this.assets, this.city, this.leaves)
      if (site.name === 'Ferry Building') district.animate = ferryClock(group, site)
      if (site.name === 'Painted Ladies') group.add(paintedLadies(site, this.assets, this.windows))
      if (site === dragonGate) {
        group.add(chinatown(this.city), buildDragonGate(this.city))
        district.animate = this.optionalEncounters.dimSum.build(group, this.assets, this.city, 'juno', 0xc1663f, { lightweight: true })
      }
      if (site.name === 'Farmers Market') district.animate = market(group, site, this.assets, this.city)
      if (site === southPark) district.animate = buildPark(group, this.assets, this.city, this.collision)
      if (site === doloresPark || site === valenciaStreet) district.animate = this.missionDistrict.build(site, group, this.assets, this.city, this.collision)
      if (site === marinaRunClub || site === hayesCafe) district.animate = this.neighborhoodSatire.build(site, group, this.assets, this.city, this.collision)
      if (site === stealthDemo) district.animate = this.neighborhoodSatire.buildDemo(site, group, this.assets, this.city, this.collision)
      if (site === palaceLongevity) district.animate = buildPalaceLongevity(group, this.assets, this.city, this.collision, this.palaceLongevity)
      if (site === surfFounder) district.animate = buildSurfFounder(group, this.assets, this.city, this.collision)
      if (site === playaArtCar) district.animate = buildPlayaArtCar(group, this.assets, this.city, this.collision, this.optionalEncounters.playa)
      if (site === mccoveyCove) district.animate = buildMcCoveyCove(group, this.assets, this.city, this.optionalEncounters.mccovey)
      if (site === clarionAlley) district.animate = buildClarionAlley(group, this.assets, this.city, this.optionalEncounters.mural)
      if (site === giantGlove) district.animate = buildGiantGlove(group, this.assets, this.city, this.optionalEncounters.moneyball)
      if (site === ferrySourdough) district.animate = buildFerrySourdough(group, this.assets, this.city, this.optionalEncounters.sourdough)
      if (site === transitFounderSite) district.animate = buildTransitFounder(group, this.assets, this.city, this.optionalEncounters.transitFounder)
      if (site === pier14Site) district.animate = buildPier14(group, this.assets, this.city, this.optionalEncounters.pier14)
      if (site === swimmerSite) district.animate = buildBaySwimmer(group, this.assets, this.city, this.optionalEncounters.swimmer)
      if (site === ghirardelliSquare) district.animate = buildGhirardelliSquare(group, this.assets, this.city, this.optionalEncounters.dessert)
      if (site === salesforcePark) district.animate = buildSalesforcePark(group, this.assets, this.city, this.optionalEncounters.rooftop)
      if (site === graceCathedral) district.animate = buildGraceCathedral(group, this.assets, this.city, this.optionalEncounters.philanthropy)
      if (site === sfmoma) district.animate = buildSfmoma(group, this.assets, this.city, this.optionalEncounters.artProvenance, this.dusk)
      if (site === deYoung) district.animate = buildDeYoung(group, this.assets, this.city, this.optionalEncounters.copperArchitecture, this.dusk)
      if (site === calAcademy) district.animate = buildCalAcademy(group, this.assets, this.city, this.optionalEncounters.biotechLongevity)
      if (site === chaseCenter) district.animate = buildChaseCenter(group, this.assets, this.city, this.optionalEncounters.courtside)
      if (site === seaLionDocks) district.animate = this.optionalEncounters.marine.build(group, this.assets, this.city, 'gabe', 0x296971)
      if (isDeweyPlaza(site)) district.animate = buildDeweyPlaza(group, site, this.assets, this.city, this.optionalEncounters.spatial, this.dusk)
      if (isCityHall(site)) district.animate = buildCityHall(group, this.assets, this.city, this.optionalEncounters.govTech, this.dusk)
      if (site === crissyKites) district.animate = buildCrissyKites(group, this.assets, this.city, this.optionalEncounters.hydrofoil)
      if (site === sutroFounderSite) district.animate = buildSutroFounder(group, this.assets, this.city, this.optionalEncounters.sutroFounder)
      if (site === alamoSquare) district.animate = buildAlamoSquare(group, this.assets, this.city, this.optionalEncounters.bark)
      if (site === tunnelTops) district.animate = buildTunnelTops(group, this.assets, this.city, this.optionalEncounters.hardware)
      if (site === coitParrots) district.animate = buildCoitParrots(group, this.assets, this.city, this.collision, this.optionalEncounters.coit)
      if (site === founderYachtSite) district.animate = buildFounderYacht(group, this.assets, this.city, this.collision, this.optionalEncounters.yacht)
      if (site === lombardTrialSite) {
        group.add(lombardGardens(this.city, this.assets))
        district.animate = buildLombardTrial(group, this.city, this.lombardTrial)
      }
      if (site === ferryDashSite) buildFerryDash(group, this.city)
      const cart = matchaCarts.find(cart => cart === site)
      if (cart) buildMatchaCart(group, this.city, cart)
      if (site === demoTrialSite) buildZeroDisengagement(group, this.city)
      if (site === twinPeaksDriftSite) district.animate = buildTwinPeaksDrift(group, this.city, this.twinPeaksDrift)
      if (site === castroTheatre) district.animate = buildCastroTheatre(group, this.assets, this.city, this.collision, this.optionalEncounters.castro)
      if (site === teaGarden) {
        const garden = buildTeaGarden(group, this.assets, this.city, this.collision, this.optionalEncounters.teaGarden)
        const mindfulness = this.optionalEncounters.mindfulness.build(group, this.assets, this.city, 'gabe', 0x4d6660, { lightweight: true })
        district.animate = (time, point) => {
          garden(time, point)
          mindfulness(time, point)
        }
      }
      if (site === haightSwag) district.animate = buildHaightSwag(group, this.assets, this.city, this.collision, this.optionalEncounters.haightSwag)
      if (site === alcatrazDock) district.animate = buildAlcatrazDock(group, this.assets, this.city, this.optionalEncounters.alcatraz)
      if (site === redwoodPark) district.animate = buildRedwoodPark(group, this.assets, this.city, this.collision, this.optionalEncounters.redwood)
      if (site === slalomStreet) district.animate = buildSlalomStreet(group, this.assets, this.city, this.collision, this.scooterCourse)
      const satire = satireSites.find(candidate => candidate === site)
      if (satire) district.animate = buildSatire(group, this.assets, this.city, satire)
      if (site === baths) district.animate = await shoreline(group, this.assets, this.city)
      if (site === sutroDetox) district.animate = buildSutroDetox(group, this.assets, this.city, this.optionalEncounters.detox)
      if (site === cliffHouse) group.add(buildCliffHouse(this.assets, this.windows))
      if (site === crissyField) district.animate = buildStore(group, this.assets, this.windows)
      if (site.fort) {
        const fort = buildFort(site, this.assets, this.dusk)
        fort.traverse(node => { if (node instanceof T.Mesh) node.layers.enable(roofLayer) })
        group.add(fort)
        freezeScenery(fort)
        district.animate = this.optionalEncounters.defenseTech.build(group, this.assets, this.city, 'gabe', 0x53676f, { lightweight: true })
      }
      if (!district.animate) {
        group.updateMatrixWorld(true)
        group.traverse(node => {
          node.matrixAutoUpdate = false
          node.matrixWorldAutoUpdate = false
        })
      }
      await this.view.preload(group, this.paced)
      root.add(group)
      root.matrixWorldAutoUpdate = !!district.animate && root.visible
      district.built = district.resident = true
    }).catch(error => {
      district.retry = performance.now() + 5000
      console.warn('Could not load', site.name, error)
    }).finally(() => { district.loading = undefined })
    return district.loading
  }

  async ready(p: Point) {
    const close = this.districts.filter(({ site }) => distance(p, site) < Math.min(550, site.range))
    // Fast travel drops the textures of every hidden district.
    for (const district of this.districts) district.resident &&= district.root.visible
    this.arriving = true
    try {
      await Promise.all(close.map(district => this.load(district)))
    } finally {
      this.arriving = false
    }
  }

  update(p: Point, time: number) {
    let left = false
    for (const district of this.districts) {
      const { site, root } = district
      const range = distance(p, site)
      if (range < site.range + 160) {
        if (!district.built) void this.load(district)
        else if (!district.resident) {
          district.resident = true
          void this.view.preload(root, this.paced, () => district.resident)
        }
      } else if (district.resident && range > site.range + 480) {
        district.resident = false
        left = true
      }
      root.visible = range < site.range
      root.matrixWorldAutoUpdate = root.visible && !!district.animate
      if (root.visible) district.animate?.(time, p)
    }
    if (!left) return
    // Districts left earlier may share textures that this one was still using.
    this.view.releaseTextures(new Set(this.districts
      .filter(({ resident, root }) => !resident && !root.visible).map(({ root }) => root)))
  }
}
