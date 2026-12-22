import * as T from 'three'
import type { Assets } from './assets'
import type { City, Block } from './city'
import type { Collision } from './collision'
import { Waterfront } from './waterfront'
import { BayTraffic } from './bay-traffic'
import { beatPoetFounder, NorthBeach } from './north-beach'
import { Landmarks } from './landmarks'
import { MissionDistrict } from './mission-district'
import { CastroPremiere } from './castro-theatre'
import { slalomCourse } from './scooter-slalom'
import { NeighborhoodSatire } from './neighborhood-satire'
import { PalaceLongevity } from './palace-longevity'
import { PlayaArtCar } from './playa-art-car'
import { McCoveyCove } from './mccovey-cove'
import { FerrySourdough } from './ferry-sourdough'
import { barkFounder, hardwareFounder } from './overlook-founders'
import { Pier14Founder } from './pier-14'
import { dessertFounder } from './ghirardelli-square'
import { defenseTechFounder } from './fort-point'
import { philanthropyFounder } from './grace-cathedral'
import { muralFounder } from './clarion-alley'
import { moneyballFounder } from './giant-glove'
import { rooftopFounder } from './salesforce-park'
import { artProvenanceFounder, copperArchitectureFounder } from './museums'
import { biotechLongevityFounder } from './cal-academy'
import { courtsideFounder } from './chase-center'
import { marineFounder } from './pier-sea-lions'
import { spatialFounder } from './dewey-plaza'
import { govTechFounder } from './city-hall'
import { hydrofoilFounder } from './crissy-kites'
import { dimSumFounder } from './chinatown'
import { verticalFarmingFounder } from './conservatory'
import { coldPlungeFounder } from './ocean-bonfire'
import { windTokenFounder } from './dutch-windmill'
import { BaySwimmer } from './bay-swimmer'
import { CoitParrots } from './coit-parrots'
import { SutroDetox } from './sutro-detox'
import { haightSwagEncounter, mindfulnessFounder, teaGardenEncounter } from './park-and-haight'
import { AlcatrazDock } from './alcatraz-dock'
import { RedwoodPark } from './redwood-park'
import { FounderYacht } from './founder-yacht'
import { LombardTrial } from './lombard-trial'
import { FerryDash } from './ferry-dash'
import { ZeroDisengagement } from './zero-disengagement'
import { TwinPeaksDrift } from './twin-peaks-drift'
import { rails } from './rails'
import { Crossings } from './crossings'
import type { Point } from './math'
import { distance, offset } from './math'
import { buildings, facadeMaterial } from './buildings'
import type { View } from './render'
import { WindowReflection } from './reflection'
import { RoadReflection } from './road-reflection'
import { prepareVehicles } from './bodywork'
import { addSky } from './sky'
import { Terrain } from './terrain'
import { bridgeBeacons, goldenGate } from './golden-gate'
import { bayBridge } from './bay-bridge'
import { sutroBeacons, sutroTower } from './sutro-tower'
import { SutroFounder } from './sutro-founder'
import { TransitFounder } from './transit-founder'
import { downtown } from './skyline'
import { localRange, Neighborhoods } from './neighborhoods'
import { Grove, foliageMaterial, prepareTrees, treeWells } from './groves'
import { gateLights } from './vault'
import { LeafFall } from './leaf-fall'
import { presidio } from './presidio'
import { sidewalk, streetDecor, streetMaterials } from './streets'
import { curbMaterial, curbs } from './curbs'
import { stuntCrests, type StuntCrest } from './locations'

interface Detail {
  close: boolean
  nearTrees: boolean
  streets: boolean
  sidewalk: boolean
}

interface Tile {
  detail: Detail
  buildings?: T.Group
  grove?: T.Group
  roads?: T.Group
  lamps?: T.Vector3[]
  crossings?: Crossings
  fixtures?: T.Group
}

function retire(root: T.Group) {
  root.removeFromParent()
  root.traverse(child => {
    if (child instanceof T.InstancedMesh) child.dispose()
    else if (child instanceof T.Mesh) child.geometry.dispose()
  })
}

function freeze(root: T.Object3D) {
  root.updateMatrixWorld(true)
  root.traverse(node => {
    node.matrixAutoUpdate = false
    node.matrixWorldAutoUpdate = false
  })
}

function launchMarkers(city: City, sites: readonly StuntCrest[]) {
  const material = new T.MeshBasicMaterial({ color: 0xffbb43, toneMapped: false, side: T.DoubleSide })
  const shape = [[-1.04, -.8], [0, .06], [1.04, -.8], [1.04, -.36], [0, .51], [-1.04, -.36]]
  return sites.map(site => {
    const vertices: number[] = []
    for (const along of [-3.9, -2.15, -.4]) {
      for (const i of [0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4]) {
        const [side, forward] = shape[i]
        const p = offset(site, site.yaw, along + forward, site.markerOffset + side)
        vertices.push(p.x - site.x, city.ground(p) + 0.09, p.z - site.z)
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(site.x, 0, site.z)
    freeze(mesh)
    mesh.visible = false
    return { site, mesh }
  })
}

export class World {
  private scene: T.Scene
  private city: City
  private assets: Assets
  private collision: Collision
  private skyline = new Map<number, T.Group>()
  private distant = new T.Group()
  private neighborhoods: Neighborhoods
  private eye: T.Vector3
  private sky: ReturnType<typeof addSky>
  private buildings: ReturnType<typeof facadeMaterial>
  private roadside: RoadReflection
  private leaves: T.Material
  private mulch: T.Material
  private fallen: LeafFall
  private streets: ReturnType<typeof streetMaterials>
  private curb: T.Material
  private time: { value: number }
  private blocks = new Map<number, Tile>()
  private pending: { block: Block, detail: Detail }[] = []
  private last = { x: Infinity, z: Infinity }
  private crossings = new Set<Crossings>()
  private coast: T.Group
  private waterfront: Waterfront
  private bayTraffic = new BayTraffic()
  private tracks: { section: T.Object3D, bounds: T.Sphere }[]
  private beacons: ReturnType<typeof bridgeBeacons>
  private northBeach: NorthBeach
  private landmarks: Landmarks
  get course() { return this.landmarks.course }
  readonly missionDistrict: MissionDistrict
  readonly neighborhoodSatire: NeighborhoodSatire
  readonly palaceLongevity = new PalaceLongevity()
  readonly lombardTrial = new LombardTrial()
  readonly ferryDash = new FerryDash()
  readonly zeroDisengagement = new ZeroDisengagement()
  readonly twinPeaksDrift = new TwinPeaksDrift()
  readonly optionalEncounters = {
    playa: new PlayaArtCar(), coit: new CoitParrots(), yacht: new FounderYacht(), castro: new CastroPremiere(),
    mindfulness: mindfulnessFounder(), teaGarden: teaGardenEncounter(), haightSwag: haightSwagEncounter(),
    alcatraz: new AlcatrazDock(), redwood: new RedwoodPark(),
    mccovey: new McCoveyCove(), sourdough: new FerrySourdough(), detox: new SutroDetox(), swimmer: new BaySwimmer(),
    sutroFounder: new SutroFounder(), transitFounder: new TransitFounder(),
    pier14: new Pier14Founder(),
    bark: barkFounder(), hardware: hardwareFounder(),
    dessert: dessertFounder(), rooftop: rooftopFounder(),
    mural: muralFounder(), moneyball: moneyballFounder(),
    marine: marineFounder(), spatial: spatialFounder(),
    govTech: govTechFounder(), hydrofoil: hydrofoilFounder(),
    dimSum: dimSumFounder(),
    verticalFarming: verticalFarmingFounder(), coldPlunge: coldPlungeFounder(),
    windToken: windTokenFounder(), beatPoet: beatPoetFounder(),
    artProvenance: artProvenanceFounder(), copperArchitecture: copperArchitectureFounder(),
    biotechLongevity: biotechLongevityFounder(), courtside: courtsideFounder(),
    philanthropy: philanthropyFounder(), defenseTech: defenseTechFounder(),
  }
  readonly slalomCourse: ReturnType<typeof slalomCourse>
  readonly terrain: Terrain
  readonly stuntCrests: readonly StuntCrest[]
  private stuntMarkers: ReturnType<typeof launchMarkers>

  constructor(private view: View, city: City, assets: Assets, collision: Collision) {
    const { scene } = view
    this.scene = scene
    this.time = view.uniforms.time
    view.uniforms.weather.value = assets.textures.noise
    this.city = city
    this.assets = assets
    this.collision = collision
    this.stuntCrests = stuntCrests(city)
    this.stuntMarkers = launchMarkers(city, this.stuntCrests)
    scene.add(...this.stuntMarkers.map(({ mesh }) => mesh))
    const { dusk, fog } = view.uniforms
    this.sky = addSky(scene, assets, city, dusk, fog)
    view.updateDusk(0)
    this.terrain = new Terrain(scene, city, assets, this.time, view.uniforms.detailed, this.sky, view.weather)
    this.eye = view.camera.position
    view.lamps.blocks = this.blocks
    view.lamps.interior = gateLights
    this.neighborhoods = new Neighborhoods(city, assets, dusk, fog)
    this.distant.add(this.neighborhoods)
    view.windows = new WindowReflection(city, this.distant)
    this.buildings = facadeMaterial(assets, view.windows, dusk)
    this.roadside = new RoadReflection(view.gl, city, assets)
    prepareVehicles(assets, this.roadside, dusk, fog)
    this.leaves = foliageMaterial(assets.textures.grove, this.time)
    this.mulch = prepareTrees(assets, this.time)
    this.fallen = new LeafFall(assets.textures.planeleaf)
    scene.add(this.fallen.mesh)
    this.streets = streetMaterials(assets, dusk)
    this.curb = curbMaterial(assets)
    this.coast = presidio(city, assets, this.leaves)
    this.waterfront = new Waterfront(assets, city, collision, this.leaves)
    this.northBeach = new NorthBeach(city)
    this.missionDistrict = new MissionDistrict(city)
    this.neighborhoodSatire = new NeighborhoodSatire()
    this.slalomCourse = slalomCourse(city)
    this.landmarks = new Landmarks(scene, assets, city, this.leaves, collision, view.windows,
      this.missionDistrict, this.neighborhoodSatire, this.palaceLongevity, this.optionalEncounters,
      this.lombardTrial, this.slalomCourse, this.twinPeaksDrift, dusk, view)
    view.lamps.fixtures = this.landmarks.lamps
    const bridge = goldenGate()
    this.beacons = bridgeBeacons(bridge, dusk, fog)
    const easternBridge = bayBridge(this.time, dusk)
    const tower = sutroTower()
    tower.add(sutroBeacons(this.time, dusk, fog))
    const cityCore = downtown(city, dusk)
    const tracks = rails(city, assets, collision)
    for (const staticGroup of [this.distant, this.coast, bridge, easternBridge, tower, cityCore, tracks, this.northBeach.neighborhood]) freeze(staticGroup)
    scene.add(this.distant, this.coast, this.waterfront.root, bridge, easternBridge, tower, cityCore, tracks, this.northBeach.neighborhood)
    scene.add(this.bayTraffic)
    this.tracks = tracks.children.map(section => ({ section, bounds: new T.Box3().setFromObject(section).getBoundingSphere(new T.Sphere()) }))
    // The skyline remains visible across the bay. Swap just the blocks we
    // approach for full-height shadow casters with detailed lobbies.
    for (const [id, towers] of city.towers) {
      const skyline = buildings(city, this.buildings, towers)
      freeze(skyline)
      this.skyline.set(id, skyline)
      this.distant.add(skyline)
    }
  }

  async prepare(p: Point) {
    this.update(p, this.time.value)
    await Promise.all([this.terrain.ready(p), this.landmarks.ready(p)])
    while (this.pending.length) this.loadBlock()
    await this.view.upload(this.roadside.textures)
    this.roadside.update(p, this.blocks, this.buildings.walls)
  }

  private loadBlock() {
    const tile = this.pending.pop()
    if (!tile) return
    const { block, detail } = tile
    const { close, nearTrees, streets, sidewalk: fixtures } = detail
    const previous = this.blocks.get(block.id)
    const next: Tile = previous ?? { detail }
    if (block.buildings.length && previous?.detail.close !== close) {
      if (next.buildings) retire(next.buildings)
      // Code 4 holds the ground-level solids of a separately rendered landmark.
      const skyline = this.skyline.get(block.id)
      if (skyline) skyline.visible = !close
      const local = block.buildings.filter(b => (close || b.height <= 39) && b.code !== 4)
      if (local.length) {
        next.buildings = buildings(this.city, this.buildings, local, close ? this.collision : undefined)
        freeze(next.buildings)
        const parent = close ? this.scene : this.distant
        parent.add(next.buildings)
      } else next.buildings = undefined
    }
    if ((block.trees.length || block.scrub) && previous?.detail.nearTrees !== nearTrees) {
      if (next.grove) retire(next.grove)
      const grove = new Grove()
      for (const tree of block.trees) grove.tree(this.city, tree, nearTrees)
      if (block.scrub) grove.brush(this.city, block.scrub, nearTrees)
      next.grove = grove.build(this.assets, this.leaves, nearTrees)
      if (nearTrees) {
        const beds = treeWells(this.city, block.trees, this.mulch)
        if (beds) next.grove.add(beds)
      }
      freeze(next.grove)
      const parent = nearTrees ? this.scene : this.distant
      parent.add(next.grove)
    }
    if (streets && !next.roads) {
      next.lamps = []
      next.roads = streetDecor(this.city, block.sections, this.streets, next.lamps)
      const edges = curbs(this.city, block.sections, this.curb)
      if (edges) next.roads.add(edges)
      if (block.corners.length) {
        next.crossings = new Crossings(this.city, block.corners, this.assets)
        next.crossings.update(this.time.value)
        next.roads.add(next.crossings)
        this.crossings.add(next.crossings)
      }
      freeze(next.roads)
      this.scene.add(next.roads)
    } else if (!streets && next.roads) {
      if (next.crossings) this.crossings.delete(next.crossings)
      retire(next.roads)
      next.roads = next.crossings = undefined
      next.lamps = undefined
    }
    if (fixtures && !next.fixtures) {
      next.fixtures = sidewalk(this.city, block.fixtures, this.assets)
      freeze(next.fixtures)
      this.scene.add(next.fixtures)
    } else if (!fixtures && next.fixtures) {
      retire(next.fixtures)
      next.fixtures = undefined
    }
    next.detail = detail
    this.blocks.set(block.id, next)
  }

  private queue(p: Point) {
    this.last = { x: p.x, z: p.z }
    const nearby = this.city.nearby(p, localRange).filter(b => distance(p, b) <= localRange)
    nearby.sort((a, b) => distance(p, b) - distance(p, a))
    this.pending = []
    const visible = new Set<number>()
    for (const block of nearby) {
      const old = this.blocks.get(block.id)?.detail
      const range = distance(p, block)
      const streets = !!(block.sections.length || block.corners.length) && range < (old?.streets ? 424 : 374)
      const sidewalk = block.fixtures.length > 0 && range < (old?.sidewalk ? 216 : 178)
      if (!streets && !sidewalk && !block.trees.length && !block.scrub && !block.buildings.length) continue
      visible.add(block.id)
      const close = range < (old?.close ? 334 : 288)
      const nearTrees = !!(block.trees.length || block.scrub) && range < (old?.nearTrees ? 207 : 166)
      if (old?.close === close && old.nearTrees === nearTrees && old.streets === streets && old.sidewalk === sidewalk) continue
      this.pending.push({ block, detail: { close, nearTrees, streets, sidewalk } })
    }
    for (const [id, entry] of this.blocks) {
      if (visible.has(id)) continue
      const skyline = this.skyline.get(id)
      if (skyline) skyline.visible = true
      if (entry.buildings) retire(entry.buildings)
      if (entry.grove) retire(entry.grove)
      if (entry.fixtures) retire(entry.fixtures)
      if (entry.crossings) this.crossings.delete(entry.crossings)
      if (entry.roads) retire(entry.roads)
      this.blocks.delete(id)
    }
  }

  update(p: Point, time: number) {
    this.time.value = time
    this.fallen.update(this.city, p, time)
    this.sky.update(time, p)
    this.terrain.tracks.update(p, time)
    this.waterfront.update(p, time)
    this.bayTraffic.update(p, time)
    this.beacons(time)
    this.northBeach.update(p)
    this.landmarks.update(p, time)
    const start = performance.now()
    this.terrain.update(p)
    if (distance(p, this.last) > 33) {
      this.queue(p)
      // Rails are thinner than a pixel well before the streets around them end.
      for (const { section, bounds } of this.tracks) section.visible = distance(p, bounds.center) - bounds.radius < 520
      for (const { site, mesh } of this.stuntMarkers) mesh.visible = distance(site, p) < 165
      this.coast.visible = distance(p, { x: -2100, z: -5440 }) < 980
    }
    while (this.pending.length && performance.now() - start < 2.5) this.loadBlock()
    const next = this.pending.at(-1)
    if (!next || distance(next.block, p) > 245) this.roadside.update(p, this.blocks, this.buildings.walls)
    this.neighborhoods.update(this.last, this.eye.y)
    for (const crossing of this.crossings) crossing.update(time)
  }
}
