import { story } from './story'
import { modelNames } from './actors'
import type { AlcatrazDock } from './alcatraz-dock'
import type { Assets } from './assets'
import type { Assignment, Crew, Objective } from './assignment'
import { Atlas, dialogInput } from './atlas'
import type { MenuAction, Page } from './atlas'
import { CameraObscura } from './camera-obscura'
import { replayPrompt } from './campaign'
import { reconnectMessage } from './reconnect-notice'
import { Career } from './career'
import { historyVersion } from './player-history'
import { tick } from './story-input'
import { Pitch } from './pitch'
import type { Job } from './career'
import { CoffeeRun, coffeeRunId } from './coffee-run'
import { ScooterSlalom } from './scooter-slalom'
import { sideJobs } from './side-jobs'
import { isTimedRun, TimedRun } from './timed-run'
import type { City } from './city'
import { Collision, type Obstacle } from './collision'
import type { Controls } from './controls'
import { DeckDrop, deckDropId } from './deck-drop'
import { ferryDashId, ferryDashTitle } from './ferry-dash'
import { lombardTrialId } from './lombard-trial'
import { Directions, Guidance } from './directions'
import { Driving } from './driving'
import { DrivingEffects } from './driving-effects'
import { PressDrone } from './press-drone'
import { FounderPhone, type PhoneAction, type PhoneContext } from './founder-phone'
import { dollars } from './fundraising'
import { BoulderingGym } from './gym'
import { Hud } from './hud'
import { Marina } from './marina'
import { arrival, neighborhoods } from './locations'
import type { Place } from './locations'
import { bearing, distance, type Point } from './math'
import { FounderMode } from './matcha-carts'
import { follow, nearFade } from './near-fade'
import { splashKayak } from './mccovey-cove'
import { Opening } from './opening'
import { Flyover, flyoverWatched } from './flyover'
import { Pedestrians } from './pedestrians'
import { PhotoMode } from './photo-mode'
import { playaArtCar } from './playa-art-car'
import { teaGarden } from './park-and-haight'
import { oceanBonfire } from './ocean-bonfire'
import { Railway } from './railway'
import type { View } from './render'
import { Runner } from './runner'
import { TechRadio } from './tech-radio'
import { Residence } from './residence'
import type { Line, Sound } from './sound'
import { parkDialogue, parkEncounter } from './south-park'
import { satireDialogue, satireEncounter, satireSites } from './tech-satire'
import { surfFounderEncounter, surfFounderLines, surfFounderStop } from './surf-founder'
import { trackerPanel } from './tracker'
import { SutroOverlook, sutroBridgeOverlook, sutroOverlook } from './sutro-detox'
import { overhearDistance, reactionDistance, StreetBanter, type StreetLine } from './street-banter'
import { StreetFights } from './tenderloin'
import { StreetRiders } from './street-riders'
import { StuntProgress, type JumpTelemetry } from './stunt-jumps'
import { Traffic } from './traffic'
import { expose } from './viewfinder'
import { TwinPeaks } from './twin-peaks'
import { outsideDriftRoad, twinPeaksDriftId } from './twin-peaks-drift'
import { ViralityHeat, type HeatTrigger } from './virality-heat'
import { showInterruption, unsavedFinish } from './update-notice'
import { canSummonValet } from './valet'
import { NeighborhoodBanner } from './neighborhood-banner'
import { World } from './world'
import { Finish } from './finish'
import { moodNames } from './weather'
import { Rides } from './rides'
import { upgrades, Wallet } from './wallet'
import { zeroDisengagementId } from './zero-disengagement'

const presets: [string, number][] = [['Performance', 0.7], ['High', 1], ['Ultra', 1.26]]

export class Game {
  private controls: Controls
  private view: View
  private city: City
  private sound: Sound
  private radio: TechRadio
  private handheldRadio = false
  private radioPanel = document.querySelector<HTMLElement>('#tech-radio')!
  private radioButton = this.radioPanel.querySelector('button')!
  private radioKind = this.radioPanel.querySelector('.radio-bulletin strong')!
  private radioText = this.radioPanel.querySelector('.radio-bulletin span')!
  private world: World
  private marina: Marina
  private runner: Runner
  private opening: Opening
  private flyover: Flyover
  private collision: Collision
  private course: Collision
  private storyCrew: Crew
  private traffic: Traffic
  private railway: Railway
  private pedestrians: Pedestrians
  private streetFights: StreetFights
  private fightLine?: StreetLine
  private streetRiders: StreetRiders
  private streetBanter = new StreetBanter()
  private passenger?: { speaker: string, text: string }
  private passengerLine?: Line
  private virality = new ViralityHeat()
  private pressDrone: PressDrone
  private neighborhoodBanner = new NeighborhoodBanner()
  private stuntProgress: StuntProgress
  private stuntBanner?: { jump: JumpTelemetry, until: number }
  private peakCarPitch?: number
  private scooterHits = new Map<number, number>()
  private driving: Driving
  private drivingEffects: DrivingEffects
  private hud: Hud
  private atlas: Atlas
  private readonly encounterPlaces: Place[]
  private readonly encounterIds: ReadonlySet<string>
  private readonly runIds: ReadonlySet<string>
  private finish: Finish
  private photo: PhotoMode
  private phone: FounderPhone
  private district = 'San Francisco'
  private route: Guidance
  private career: Career
  private firstJob: Job
  private assignments: Assignment[]
  private house: Residence
  private gym: BoulderingGym
  private twinPeaks: TwinPeaks
  private obscura: CameraObscura
  private viewer?: TwinPeaks | CameraObscura | AlcatrazDock | SutroOverlook
  private sideWalls = new Map<string, Pick<Collision, 'interiors'> & { objects: Obstacle[] }>()
  private coffee = new CoffeeRun()
  private slalom: ScooterSlalom
  private deckDrop = new DeckDrop()
  private founderMode = new FounderMode()
  private wallet = new Wallet({
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  })
  private rides: Rides
  private active?: Assignment
  private get campaign() { return this.career.campaign }
  private award?: string
  private scorecard?: ReturnType<Career['scorecard']>
  private inOpening = true
  private target?: Place
  private tip = ''
  private tipTime = 0
  private alert = false
  private time = 0
  private last = 0
  private quality = 1
  private busy = true
  private started = false
  private lastSave = 0
  private shownNotice?: Career['campaign']['notice']
  private updateNotice?: HTMLDialogElement
  private transit = document.querySelector<HTMLElement>('#transit')!
  private shortcut = document.querySelector<HTMLButtonElement>('#fast-travel')!
  private shortcutLabel = this.shortcut.querySelector('span')!
  private fundraise = document.querySelector<HTMLButtonElement>('#fundraise')!

  constructor(city: City, assets: Assets, controls: Controls, view: View, sound: Sound, canvas: HTMLCanvasElement) {
    this.controls = controls
    this.city = city
    this.view = view
    this.sound = sound
    this.radio = new TechRadio(sound)
    const scene = view.scene
    this.pressDrone = new PressDrone(scene, p => city.ground(p), () => sound.pressShutter())
    const directions = new Directions(city)
    this.collision = new Collision(city)
    this.world = new World(view, city, assets, this.collision)
    this.stuntProgress = new StuntProgress({
      getItem: key => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
    }, this.world.stuntCrests)
    this.slalom = new ScooterSlalom(this.world.slalomCourse.start, this.world.slalomCourse.gates, {
      getItem: key => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
    })
    this.twinPeaks = new TwinPeaks(city, assets, this.collision)
    this.obscura = new CameraObscura(assets)
    scene.add(this.twinPeaks.root)
    this.course = this.world.course
    this.marina = new Marina(assets, city, this.course)
    for (const body of this.course.objects) this.collision.objects.add(body)
    scene.add(this.marina.root)
    this.runner = new Runner(assets, city, this.collision, sound, this.world.terrain.tracks)
    this.opening = new Opening(scene, city, assets, this.runner, sound, this.collision)
    this.flyover = new Flyover(city)
    scene.add(this.runner.root)
    this.firstJob = {
      id: 'localhost', name: 'Localhost', type: 'story', area: 'Presidio',
      x: this.runner.position.x, z: this.runner.position.z, yaw: this.runner.yaw,
      payout: 0, result: 'Second interview secured',
      brief: 'Recover the only copy of the company’s demo.',
    }
    this.route = new Guidance(directions)
    this.traffic = new Traffic(scene, assets, city, directions, this.collision, sound)
    this.railway = new Railway(assets, city, this.collision, sound, this.runner, view.lamps)
    scene.add(this.railway.root)
    this.pedestrians = new Pedestrians(scene, assets, city, directions, this.collision, this.traffic)
    this.streetFights = new StreetFights(scene, assets, city, this.collision)
    this.streetRiders = new StreetRiders(scene, assets, city, this.collision)
    this.driving = new Driving(scene, assets, city, this.collision, this.runner, sound)
    this.driving.paint(this.wallet.paint)
    this.drivingEffects = new DrivingEffects(scene)
    view.lamps.headlights = this.drivingEffects.beams
    const groundContacts = this.world.terrain.lawn.contacts
    for (const toe of this.runner.toes) groundContacts.set(toe, 0.155)
    const crew = {
      scene, assets, city, controls, sound, groundContacts,
      runner: this.runner, collision: this.collision, driving: this.driving,
    }
    this.storyCrew = { ...crew }
    const interiors = this.collision.interiors.length
    this.house = new Residence(crew)
    this.course.interiors.push(...this.collision.interiors.slice(interiors))
    const gymWalls = this.collision.interiors.length
    this.gym = new BoulderingGym(crew)
    this.sideWalls.set('routine', { objects: [], interiors: this.collision.interiors.slice(gymWalls) })
    this.assignments = [
      ...story.map(create => create(this.storyCrew, this.marina, this.house)),
      ...Object.entries(sideJobs).map(([id, create]) => this.sideJob(id, create)),
    ]
    const cityPlaces = neighborhoods(city)
    const localEncounters = [
      ...this.world.missionDistrict.places, ...this.world.neighborhoodSatire.places, this.world.neighborhoodSatire.demo.place,
      this.world.palaceLongevity.place, ...Object.values(this.world.optionalEncounters).map(encounter => encounter.place),
    ]
    const encounterIds = new Set([surfFounderStop.id, 'south-park', ...satireSites.filter(site => site.encounter).map(site => site.id)])
    this.encounterPlaces = [...localEncounters, ...cityPlaces.filter(place => encounterIds.has(place.id))]
    this.encounterIds = new Set(this.encounterPlaces.map(place => place.id))
    this.runIds = new Set([
      coffeeRunId, deckDropId, this.slalom.place.id, lombardTrialId, zeroDisengagementId, twinPeaksDriftId, ferryDashId,
    ])
    this.career = new Career([this.firstJob, ...this.assignments.map(item => item.job)], [
      ...cityPlaces, ...localEncounters,
      sutroOverlook, sutroBridgeOverlook,
    ])
    this.rides = new Rides(scene, assets, city, directions, this.collision,
      this.career.places.filter(place => place.type === 'place' && !place.platform && !place.id.startsWith('stunt-')))
    this.runner.wear(this.career.state.outfit)
    this.hud = new Hud(canvas, assets, city, controls)
    // The map already lists timed runs as side jobs.
    const landmarks = this.career.places.filter(place => !isTimedRun(place.id))
    this.atlas = new Atlas(city, assets.map, directions, landmarks, (action, place) => this.menuAction(action, place))
    this.photo = new PhotoMode(view, p => city.ground(p),
      (p, height, subject) => !!this.collision.cameraBlocked(p, height, subject), () => this.closePhoto())
    this.phone = new FounderPhone(canvas, () => this.phoneContext, open => {
      controls.reset()
      controls.phoneOpen = open
    }, action => this.phoneAction(action), id => this.buy(id))
    this.finish = new Finish(() => this.nextMission(), () => this.pause('career'))
    this.fundraise.onclick = () => this.pause('career')
    this.hud.soundButton.addEventListener('click', () => {
      sound.switchPlayback()
      canvas.focus({ preventScroll: true })
    })
    this.radioButton.addEventListener('click', () => {
      if (!this.driving.active || this.active || this.busy || this.atlas.visible) return
      sound.start()
      this.toggleRadio()
      canvas.focus({ preventScroll: true })
    })
    this.shortcut.addEventListener('click', () => {
      const target = this.fastTravelTarget
      if (!target || this.busy || this.atlas.visible) return
      sound.start()
      this.started = true
      void this.travel(target)
    })
    controls.onBlur = () => { if (this.started && !this.busy && !this.atlas.visible && !this.photo.active && !this.finish.visible) this.pause('map') }
    this.interruptOnExit()
    const reloadIfErased = () => {
      if (!this.career.erased) return
      this.busy = true
      location.reload()
    }
    window.addEventListener('storage', event => { if (event.key === historyVersion) reloadIfErased() })
    window.addEventListener('pageshow', reloadIfErased)
  }

  async prepare(onWait?: () => void) {
    const saved = this.career.state.position
    if (saved || this.career.done(this.firstJob)) {
      const resume = this.career.available.find(job => job.id === this.career.state.assignment)
      this.roam()
      if (saved) this.runner.travel(this.collision.safePoint(saved, .32, saved.y), saved.yaw, saved.y)
      if (resume) this.career.state.assignment = resume.id
      if (!resume) this.notify('Welcome back   ·   Esc  map & restart game    J  tracker', 4)
    }
    if (this.controls.touch) {
      this.quality = 0
      this.view.resize(presets[this.quality][1])
    }
    await Promise.all([this.world.prepare(this.runner.position), this.campaign.connect(this.career, onWait)])
    if (this.inOpening && this.career.done(this.firstJob)) this.roam()
    if (this.inOpening && !flyoverWatched()) {
      this.flyover.begin()
      this.notify(this.controls.touch ? 'Tap to skip' : 'Press any key to skip', this.flyover.duration)
    }
    if (!this.inOpening) {
      this.target = this.career.available.find(job => job.id === this.career.state.assignment) ?? this.career.next
    }
    this.populate(0)
    this.runner.camera(this.view.camera, 1)
    await this.view.warmup()
    this.view.render(this.runner.firstPerson ? this.runner.model : undefined)
    this.busy = false
    if (this.career.isScoreRun && this.career.state.campaign && !this.campaign.online) this.pause('career')
    else if (this.career.unverified) this.notify(replayPrompt(this.career.unverified), 8)
  }

  private get locked() {
    return this.inOpening && this.opening.locked
  }

  private dropping?: { key: string, booking?: object, until: number }
  private pinned?: { x: number, z: number, ahead: number, back: number, tries: number }

  // Small and touch screens leave out key hints and only show alerts.
  private notify(message: string, seconds = 2.7, alert = false) {
    this.tipTime = seconds
    this.tip = message
    this.alert = alert
  }

  private announce(text: string, seconds: number) {
    const line = this.sound.comment('Robotaxi traffic', text)
    this.notify('SF Tech Radio  /  ' + line.text, Math.max(seconds, line.duration + .14))
  }

  private updatePassenger() {
    const passenger = this.rides.commentary ?? this.world.ferryDash.commentary ?? this.world.twinPeaksDrift.commentary ??
      this.world.zeroDisengagement.commentary
    if (passenger !== this.passenger) {
      this.passenger = passenger
      this.passengerLine = passenger && this.sound.comment(passenger.speaker, passenger.text)
      if (passenger && this.passengerLine) {
        passenger.remaining = Math.max(passenger.remaining, this.passengerLine.duration + .14)
      }
    }
    // Keep the caption through a delayed start, but let the next gate interrupt.
    if (passenger && this.sound.commenting) passenger.remaining = Math.max(passenger.remaining, .14)
  }

  private get phoneContext(): PhoneContext {
    return {
      opening: this.inOpening, mission: !!this.active, dialogue: this.sound.speaking,
      viewer: !!this.viewer, photo: this.photo.active, menu: this.atlas.visible,
      loading: this.busy || this.view.contextLost,
    }
  }

  private streetUser = (p: Point, radius: number) => {
    const inLane = (at: Point) => {
      const gap = distance(at, p)
      return gap < radius ? gap : Infinity
    }
    return !!(this.pedestrians.nearbySpeaker(inLane) || this.streetRiders.nearest(inLane))
  }

  private get valetAvailable() {
    return canSummonValet({
      onFoot: !this.driving.active && !this.railway.aboard,
      busy: Object.values(this.phoneContext).some(Boolean) || this.slalom.running ||
        [this.coffee, this.deckDrop, this.world.lombardTrial, this.world.zeroDisengagement, this.world.twinPeaksDrift, this.world.ferryDash]
          .some(hustle => hustle.seconds !== undefined),
    })
  }

  private toggleRadio(handheld = false) {
    this.radio.toggle(true)
    this.handheldRadio = handheld && this.radio.enabled
  }

  private buy(id: string) {
    const outcome = this.wallet.choose(id)
    if (!outcome || outcome === 'short') return
    this.driving.paint(this.wallet.paint)
    this.sound.start()
    this.sound.play(outcome === 'bought' ? 'ipoBell' : 'take', .45)
  }

  private phoneAction(action: PhoneAction) {
    this.sound.start()
    if (action === 'rides') {
      const { riding, engaged, booking } = this.rides
      const ending = 'Timed run in progress. Tap Rides again to end it and go back to rides.'
      // The run can time out between the warning and the second tap.
      const expired = engaged && !this.hustling && this.dropping?.key === ending && this.time <= this.dropping.until
      const resuming = expired || engaged && this.hustling
      const loss = expired ? undefined : resuming ? ending
        : riding ? 'Passenger aboard. Tap Rides again to cancel with no fare.'
        : engaged && booking ? 'A rider is waiting. Tap Rides again to cancel the pickup.'
        : !engaged && this.hustling ? 'Timed run in progress. Tap Rides again to end it.' : undefined
      if (loss && !this.repeated(loss)) return this.phone.notify(loss)
      const onDuty = resuming || this.rides.toggle()
      if (onDuty) {
        this.dropping = undefined
        this.cancelHustles()
      }
      if (onDuty || riding) {
        this.updatePhone()
        this.phone.close()
      }
    } else if (action === 'weather') this.view.weather.cycle()
    else if (action === 'radio') this.toggleRadio(true)
    else if (action === 'photo') this.openPhoto()
    else if (action === 'tracker') this.pause('tracker')
    else if (this.valetAvailable) {
      if (this.driving.summonValet(this.traffic.closedStreet, this.streetUser)) {
        this.sound.play('unlock', 0.46)
        this.phone.close()
        this.phone.notify('Valet arrived · 4.9★ on BurnRate')
      } else this.phone.notify('Valet couldn’t find a clear lane nearby')
    }
    this.phone.sync()
  }

  private updatePhone() {
    this.phone.sync(this.controls.touch, !!this.driving.active)
    if (!this.phone.open) return
    this.phone.update({
      rank: this.career.rank,
      completed: this.career.jobs.filter(job => job.type === 'story' && this.career.done(job)).length,
      total: this.career.mission(this.firstJob)!.total,
      district: this.district,
      heat: this.virality.stars,
      jump: Math.max(0, ...this.world.stuntCrests.map(({ approach }) => this.stuntProgress.best(approach.id) ?? 0)) || undefined,
      matcha: this.founderMode.district
        ? { district: this.founderMode.district, active: this.founderMode.seconds > 0 } : undefined,
      hustles: [
        { name: 'Coffee Run', best: this.coffee.best },
        { name: 'Deck Drop', best: this.deckDrop.best },
        { name: 'Scooter Slalom', best: this.slalom.best },
        { name: 'Lombard Time Trial', best: this.world.lombardTrial.best },
        { name: 'Zero Disengagement (scored)', best: this.world.zeroDisengagement.best },
        { name: 'Twin Peaks Drift', best: this.world.twinPeaksDrift.best },
        { name: ferryDashTitle, best: this.world.ferryDash.best },
      ],
    }, moodNames[this.view.weather.mood], this.radio.enabled, this.valetAvailable, {
      cash: this.wallet.cash, rides: this.wallet.rides, stored: this.wallet.stored, onDuty: this.rides.engaged,
      items: upgrades.map(item => ({ ...item, owned: this.wallet.owns(item.id), equipped: this.wallet.equipped(item.id) })),
    })
  }

  private pause(page: Page) {
    const { runner, sound, career } = this
    this.neighborhoodBanner.suppress()
    this.hud.clearNeighborhoodBanner()
    this.clearStuntBanner()
    this.shortcut.hidden = true
    this.fundraise.hidden = true
    this.hud.soundButton.hidden = true
    this.radioPanel.hidden = true
    this.finish.cover()
    this.controls.reset()
    sound.pause(true)
    this.atlas.open(page, {
      player: runner.position, yaw: runner.yawView, driving: !!this.driving.active,
      activities: career.available, pay: place => this.placePay(place), locked: this.locked, stakes: this.stakes,
      kinds: {
        done: new Set(career.available.filter(job => career.done(job)).map(job => job.id)),
        runs: this.runIds, encounters: this.encounterIds,
      },
      target: this.inOpening ? this.firstJob : this.active?.job ?? this.target,
      quality: presets[this.quality][0], muted: sound.muted, mood: this.view.weather.mood,
      career: career.profile(place => this.atlas.locate(place), {
        cash: this.wallet.cash,
        inMission: this.inOpening ? this.opening.stage !== 'ready' && this.opening.stage !== 'done' :
          this.active?.status === 'running',
      }),
      tracker: travel => {
        const places = new Map(neighborhoods(this.city).map(place => [place.id, place]))
        const trials = this.world.lombardTrial
        const demo = this.world.zeroDisengagement
        const drift = this.world.twinPeaksDrift
        const ferry = this.world.ferryDash
        const hustles = [
          { place: places.get(coffeeRunId)!, best: this.coffee.best, running: this.coffee.seconds !== undefined },
          { place: places.get(deckDropId)!, best: this.deckDrop.best, running: this.deckDrop.seconds !== undefined },
          { place: this.slalom.place, title: 'Valencia ' + this.slalom.place.name, best: this.slalom.best, running: this.slalom.running },
          { place: places.get(lombardTrialId)!, best: trials.best, running: trials.seconds !== undefined },
          { place: places.get(zeroDisengagementId)!, best: demo.best, bestLabel: 'Best scored', running: demo.seconds !== undefined },
          { place: places.get(twinPeaksDriftId)!, best: drift.best, rank: drift.rankLabel, running: drift.seconds !== undefined },
          { place: places.get(ferryDashId)!, best: ferry.best, bestLabel: 'Best scored', rank: ferry.rankLabel, running: ferry.seconds !== undefined },
        ]
        const current = this.inOpening && (this.opening.stage !== 'done' || !career.done(this.firstJob))
          ? this.firstJob : this.active?.job ?? career.available.find(job => job.id === career.state.assignment)
        const { dessert, rooftop, mural, moneyball, marine, spatial, govTech, hydrofoil, dimSum, mindfulness,
          verticalFarming, coldPlunge, windToken, beatPoet, artProvenance, copperArchitecture, philanthropy, defenseTech,
          biotechLongevity, courtside } = this.world.optionalEncounters
        return trackerPanel(career, current, hustles, this.encounterPlaces, this.locked, travel,
          new Set([dessert, rooftop, mural, moneyball, marine, spatial, govTech, hydrofoil, dimSum, mindfulness,
            verticalFarming, coldPlunge, windToken, beatPoet, artProvenance, copperArchitecture, philanthropy, defenseTech,
            biotechLongevity, courtside].map(encounter => encounter.place.id)),
          this.world.stuntCrests.map(({ approach }) => ({ place: approach, best: this.stuntProgress.best(approach.id) })),
          this.stuntProgress.total, this.controls.touch ? 'Tap CAR' : 'Press ' + this.controls.label('KeyF'), this.stakes)
      },
    })
    this.atlas.setGamepadHint(this.controls.gamepad)
  }

  private menuAction(action: MenuAction, place: Place) {
    const { atlas, sound } = this
    if (action === 'photo') return this.openPhoto()
    if (action === 'sound' || action === 'quality' || action === 'lighting' || action === 'weather') {
      if (action === 'sound') sound.toggle()
      else if (action === 'lighting') this.view.setDusk(!this.view.duskEnabled)
      else if (action === 'weather') this.view.weather.cycle()
      else {
        this.quality = (this.quality + 1) % presets.length
        this.view.resize(presets[this.quality][1])
      }
      atlas.setOptions(presets[this.quality][0], sound.muted, this.view.weather.mood)
      return
    }
    atlas.close()
    this.controls.reset()
    this.last = 0
    sound.pause(false)
    sound.start()
    if (action === 'close') return
    this.started = true
    if (action === 'restart') return void this.restart()
    if (action === 'travel') return void this.travel(place)
    this.roam(action !== 'route' && !this.stakes)
    if (action === 'route') {
      this.target = place
      this.sound.play('turn')
      this.notify('GPS   /   ' + place.name)
    } else this.notify('Free roam   ·   F  car    M  map    J  tracker    Tab  paid rides', 5)
    this.career.checkpoint(this.runner.position, this.runner.yawView)
  }

  private openPhoto() {
    if (this.busy || this.view.contextLost) return
    this.neighborhoodBanner.suppress()
    this.hud.clearNeighborhoodBanner()
    this.clearStuntBanner()
    if (this.atlas.visible) this.atlas.close()
    this.view.camera.clearViewOffset()
    this.controls.reset()
    this.sound.pause(true)
    this.view.updateDusk(10)
    if (this.driving.active) this.updateHeadlights()
    const assignment = this.active
    const train = this.railway.aboard
    const vehicle = this.driving.active ?? assignment?.ride ?? train
    const heading = vehicle ? vehicle.yaw + (vehicle === train ? .55 : 0) : this.runner.yawView
    this.photo.open(vehicle ? vehicle.root.position : this.runner.position, heading, vehicle,
      assignment && (camera => assignment.photoFrame(camera)))
  }

  private closePhoto() {
    this.photo.close()
    this.controls.reset()
    this.last = 0
    this.sound.pause(false)
  }

  private updateHeadlights() {
    const { dusk, fog } = this.view.weather
    this.drivingEffects.lights(this.driving.active, dusk.value, fog.value)
  }

  private beginMission(job: Job) {
    this.rides.clear()
    this.campaign.begin(job, this.career, this.sound)
    if (!this.campaign.recording) return
    // Random free-roam traffic and crowds must not push a player off the
    // path the verifier sees. Keep city geometry and the mission's own bodies.
    this.storyCrew.collision = this.runner.collision = this.driving.collision = this.course
    if (job === this.firstJob) this.course.objects.add(this.opening.taxi)
    const walls = this.sideWalls.get(job.id)
    if (!walls) return
    for (const body of walls.objects) this.course.objects.add(body)
    this.course.interiors.push(...walls.interiors)
  }

  // The verifier builds only the side job being played, so the course gets
  // its walls and props while it runs and loses them afterward.
  private sideJob(id: string, create: typeof sideJobs[string]) {
    const { collision, house, gym, traffic, coffee, slalom, deckDrop } = this
    const { lombardTrial, zeroDisengagement, twinPeaksDrift, ferryDash } = this.world
    const before = new Set(collision.objects)
    const interiors = collision.interiors.length
    const assignment = create(this.storyCrew, { house, gym, traffic,
      runs: { coffee, slalom, deckDrop, lombardTrial, zeroDisengagement, twinPeaksDrift, ferryDash } })
    this.sideWalls.set(id, {
      objects: [...collision.objects].filter(body => !before.has(body)),
      interiors: [...this.sideWalls.get(id)?.interiors ?? [], ...collision.interiors.slice(interiors)],
    })
    return assignment
  }

  private interruptOnExit() {
    // A page restored from the back/forward cache reloads, which hides it again. Count one exit.
    window.addEventListener('pagehide', () => {
      if (this.inOpening || this.active) this.interruptMission()
      else if (!this.busy) this.career.checkpoint(this.runner.position, this.runner.yawView)
    }, { once: true })
  }

  private interruptMission(abandoned = true) {
    // Reloading from the update notice isn't giving up.
    if (this.updateNotice) abandoned = false
    if (this.career.erased) return
    if ((this.inOpening || this.active) && this.campaign.adoptRestart(this.career)) return
    if (abandoned && (this.inOpening || this.active)) this.campaign.flush(this.sound, 'running')
    if (this.active?.status === 'running' && !this.active.settled) this.career.interrupt(this.active.job, abandoned && this.active.playing)
    if (this.inOpening && this.opening.stage !== 'ready' && this.opening.stage !== 'done') {
      this.career.interrupt(this.firstJob, abandoned && !this.opening.locked)
    }
  }

  private cancelHustles() {
    this.coffee.cancel()
    this.deckDrop.cancel()
    this.world.lombardTrial.cancel()
    this.world.zeroDisengagement.cancel()
    this.world.twinPeaksDrift.cancel()
    this.world.ferryDash.cancel()
    this.slalom.cancel()
  }

  private get hustling() {
    return this.slalom.running || this.timedHustles.some(hustle => 'seconds' in hustle && hustle.seconds !== undefined)
  }

  // What traveling or starting a mission would cancel.
  private get stakes() {
    return [this.rides.engaged && 'ride', this.hustling && 'timed run'].filter(Boolean).join(' + ') || undefined
  }

  private get timedHustles() {
    const { ferryDash, twinPeaksDrift, zeroDisengagement, lombardTrial } = this.world
    return [ferryDash, twinPeaksDrift, zeroDisengagement, lombardTrial, this.slalom, this.deckDrop, this.coffee]
  }

  private roam(cancelHustles = true) {
    this.interruptMission()
    if (this.viewer) this.leaveViewer()
    if (cancelHustles) {
      this.cancelHustles()
      this.rides.clear()
    }
    this.fundraise.hidden = true
    if (this.finish.visible) {
      this.finish.close()
      this.view.camera.clearViewOffset()
    }
    const leaving = this.inOpening || this.active
    if (this.inOpening) {
      this.inOpening = false
      this.opening.leave()
    }
    if (this.active) {
      this.active.leave()
      this.sound.releaseMissionDialogue()
      this.active = undefined
    }
    if (leaving) {
      this.traffic.closeRoad()
      this.course.objects.delete(this.opening.taxi)
      for (const { objects, interiors } of this.sideWalls.values()) {
        for (const body of objects) this.course.objects.delete(body)
        this.course.interiors = this.course.interiors.filter(room => !interiors.includes(room))
      }
      this.storyCrew.collision = this.runner.collision = this.driving.collision = this.collision
    }
    this.career.state.assignment = undefined
    this.award = undefined
    this.scorecard = undefined
    this.target = undefined
    this.route.reset()
    this.tipTime = 0
  }

  private checkVerification() {
    const { notice } = this.campaign
    if (!notice || notice === this.shownNotice || this.busy || this.atlas.visible || this.photo.active || this.view.contextLost) return
    this.shownNotice = notice
    if (!('completed' in notice)) {
      this.notify(this.career.stored ? this.campaign.message : unsavedFinish, 8)
      return
    }
    this.busy = true
    this.controls.reset()
    this.sound.pause(true)
    const finished = this.inOpening ? this.opening.stage === 'done' : !!this.active?.settled
    const reload = this.career.stored ? () => location.reload() : undefined
    this.updateNotice = showInterruption(notice, finished, reload, () => {
      this.updateNotice = undefined
      this.busy = false
      this.last = 0
      this.controls.reset()
      this.sound.pause(false)
      if (reload && notice.kind !== 'replay' && !notice.finished) this.notify('Playing without verification. Reload any time to pick it back up.', 6)
    })
  }

  private restart() {
    if (!this.campaign.needsRestart && this.active?.retryCheckpoint?.()) {
      this.campaign.begin(this.active.job, this.career, this.sound, true)
      return
    }
    const selected = this.career.available.find(job => job.id === this.target?.id)
    return this.travel(this.inOpening ? this.firstJob : this.active?.job ?? selected ?? this.career.next ?? this.firstJob)
  }

  private nextMission() {
    const story = this.inOpening || this.active?.job.type === 'story'
    const funded = this.active?.venture.raised
    const finished = this.finish.visible
    this.roam()
    if (story) this.target = this.career.next
    if (finished) this.notify('Your score is on the Career page   ·   M  map    J  tracker', 8)
    else if (funded) this.notify('Map   /   Career results    ·    Replay to beat your best', 14)
    else if (!this.target) this.notify('Free roam   ·   F  car    M  map    J  tracker    Tab  paid rides', 8)
  }

  private get fastTravelTarget() {
    if (this.viewer) return
    if (this.inOpening) return this.opening.stage === 'done' ? this.career.next : undefined
    if (this.active) {
      if (this.active.status === 'done' && this.active.job.type === 'story') return this.career.next
      return
    }
    // During a ride or a timed run, a trip elsewhere would silently end it.
    if (!this.rides.engaged && !this.hustling) return this.missionTarget
  }

  private get missionTarget() {
    if (this.viewer || this.career.state.assignment) return
    if (this.target?.type === 'story' || this.target?.type === 'gig') return this.target
  }

  private get gamepadFastTravelTarget() {
    const target = this.fastTravelTarget
    if (this.inOpening || this.active) return target
    if (!target || this.driving.active || this.railway.aboard || this.sound.speaking ||
      distance(this.runner.position, target) < 5) return
    const objective = this.objective
    if (objective?.destination === target && !objective.prompt && !this.driving.nearest(this.traffic.parked)) return target
  }

  private async travel(place: Place, waitForCar = false) {
    if (this.busy) return
    const waypoint = waitForCar ? this.target : undefined
    this.busy = true
    this.pressDrone.hide()
    this.view.uniforms.flash.value = 0
    this.hud.clearNeighborhoodBanner()
    this.clearStuntBanner()
    this.shortcut.hidden = true
    this.radioPanel.hidden = true
    this.radio.clear()
    this.handheldRadio = false
    const { collision, runner, sound, transit } = this
    this.controls.reset()
    this.traffic.clear()
    this.railway.reset(place.platform)
    this.pedestrians.clear()
    this.streetFights.clear()
    this.streetRiders.clear()
    this.streetBanter.clear(this.time)
    this.peakCarPitch = undefined
    this.scooterHits.clear()
    this.driving.clear()
    this.drivingEffects.clear()
    const dropped = this.rides.riding
    this.roam()
    this.founderMode.clear()
    sound.play('map', 0.54)
    sound.clear()
    const mission = this.assignments.find(item => item.job.id === place.id)
    transit.textContent = place.name
    transit.hidden = false
    if (place.id === this.firstJob.id) {
      this.virality.reset()
      this.neighborhoodBanner.reset()
      this.inOpening = true
      this.opening.restart()
    } else {
      if (dropped && !mission) this.rides.canceled()
      this.neighborhoodBanner.travel(runner.position)
      const p = mission?.spawn ?? arrival(place, this.city)
      const spot = collision.safePoint(p)
      runner.travel(spot, p.yaw ?? runner.yawView)
      this.wallet.arrive(place.id, spot)
      if (place.pitch !== undefined) runner.pitch = place.pitch
      runner.pose('idle')
    }
    try {
      await Promise.all([
        this.world.prepare(runner.position), mission?.preload(),
        waitForCar && new Promise(resolve => setTimeout(resolve, 640)),
      ])
      if (waypoint && distance(waypoint, runner.position) > 6) this.target = waypoint
      if (mission) {
        this.virality.reset()
        this.active = mission
        this.career.state.assignment = mission.job.id
        this.traffic.closedStreet = mission.closedStreet
        this.beginMission(mission.job)
        mission.start(this.career.missionState(), this.career.startAttempt(mission.job))
      }
      this.populate(0)
      const eyes = runner.camera(this.view.camera, 1)
      this.view.releaseHiddenTextures()
      this.view.render(eyes ? runner.model : undefined)
      if (this.inOpening) this.career.state.assignment = this.firstJob.id
      this.career.checkpoint(runner.position, runner.yawView)
      if (!mission && !this.inOpening && !place.platform) this.notify(place.name + '   ·   F  car    M  map', 4)
    } finally {
      transit.hidden = true
      this.busy = false
      this.last = 0
      this.controls.reset()
    }
  }

  private settle(job: Job, complete: () => void) {
    const verifying = () => job.type === 'gig' ? this.campaign.verifying(job) : job === this.career.next
    if (!this.campaign.online || !verifying()) return complete()
    // An evicted simulation can request a restart even on its final frame.
    // Don't advance Career.next before the verifier has answered.
    this.busy = true
    const save = () => {
      if (!this.campaign.needsRestart && (job.type === 'gig' || job === this.career.next)) complete()
    }
    // A cached page may be discarded without another callback.
    window.addEventListener('pagehide', save)
    void this.campaign.uploaded.then(() => {
      window.removeEventListener('pagehide', save)
      this.busy = false
      this.last = 0
      // The next frame explains the restart, then travels.
      if (this.campaign.needsRestart) this.campaign.recover(this.career)
      else save()
    })
  }

  private updateOpening(dt: number) {
    const { controls, opening, runner } = this
    if (opening.stage === 'ready' && (controls.forward || controls.side || controls.pressed('Space', 'KeyE', 'Enter'))) {
      this.sound.start()
      this.beginMission(this.firstJob)
      if (this.campaign.recording) {
        // Looking around on the title screen isn't part of the run.
        opening.restart()
        dt = tick
      }
      opening.start(this.career.startAttempt(this.firstJob))
      this.started = true
    }
    const before = opening.stage
    this.campaign.input(controls, this.sound)
    opening.step(dt, controls)
    // The dance and pickup cameras stand in the road. Each cut hides the cars leaving it.
    if (opening.stage !== before && (opening.stage === 'dance' || opening.stage === 'take')) this.traffic.closeRoad(opening.road.id)
    this.campaign.flush(this.sound, opening.stage === 'done' ? 'ready' : undefined)
    if (opening.stage === 'done') {
      if (before !== 'done') this.settle(this.firstJob, () => {
        const bonus = this.career.performance.bonus
        const first = this.career.complete(this.firstJob, runner.position, runner.yawView)
        this.scorecard = this.career.scorecard(this.firstJob, opening.attempt, first, bonus)
      })
      if (opening.clock > 4.8) this.nextMission()
    }
  }

  private updateAssignment(dt: number, assignment: Assignment) {
    const { controls, career, runner } = this
    if (assignment.status === 'failed' && controls.pressed('KeyE', 'Enter')) return void this.restart()
    const before = assignment.status
    const wasSettled = assignment.settled
    this.campaign.input(controls, this.sound, assignment instanceof Pitch ? assignment.funding : undefined)
    assignment.step(dt, this.time)
    this.campaign.flush(this.sound, assignment.settled ? 'ready' : assignment.status === 'failed' ? 'failed' : undefined)
    if (before === 'running' && assignment.status === 'failed') career.recordFailure(assignment.job)
    if (!wasSettled && assignment.settled) this.settle(assignment.job, () => {
      const { job } = assignment
      const best = career.state.best ?? 0
      const bonus = career.performance.bonus
      const first = career.complete(job, runner.position, runner.yawView, assignment.alternate, assignment.venture)
      this.scorecard = career.scorecard(job, assignment.attempt, first, bonus)
      const reward = first && job.payout && job.id !== 'exit' ? (job.type === 'gig' ? '   ·   Career earnings +$' : '   +$') + job.payout.toLocaleString('en-US') : ''
      this.award = (job.promotion ? career.role(job) : assignment.result) + reward
      const { raised, receipt } = assignment.venture
      if (job.id === 'returnoffer') {
        this.finish.open(career, first, this.scorecard?.better.at(-1))
        this.sound.score('steiner')
      }
      if (raised) {
        this.award = dollars(raised) + ' raised   ·   ' + (raised > best ? 'New personal best' : 'Best ' + dollars(best))
        this.fundraise.querySelector('span')!.textContent = receipt ? 'Share fundraise' : 'Fundraise results'
      }
      if (job.type === 'gig') {
        const timed = assignment instanceof TimedRun
        const cash = timed ? assignment.collect() : this.wallet.completeJob(job.id)
        if (timed && cash) this.wallet.earn(cash)
        this.award += '   ·   ' + (cash ? 'Garage cash +$' + cash : 'Already paid')
      }
    })
    if (assignment.status === 'done' && assignment.clock > 4.4 && !this.finish.visible) this.nextMission()
  }

  private placePay(place: Place) {
    if (place.type !== 'gig') return ''
    // Timed routes share the side job marker, but the finish time sets their pay.
    if (isTimedRun(place.id)) return 'Faster pays more'
    const cash = this.wallet.owed(place.id)
    return cash ? '$' + cash + ' Garage cash' : 'Already paid'
  }

  private nearJob() {
    if (this.inOpening || this.driving.active || this.railway.aboard || this.active || this.hustling) return
    const target = this.missionTarget
    return this.career.available.find(place => distance(place, this.runner.position) < (isTimedRun(place.id) ? 9 : 5) &&
      // Once it has counted, a timed run starts in place, on the open street.
      !(isTimedRun(place.id) && this.career.sideRun(place)) &&
      (!target || place === target || !this.career.done(place)))
  }

  private get nearEncounter() {
    const point = this.runner.position
    const headshots = this.twinPeaks.headshots(point, this.sound)
    if (headshots) return headshots
    const mission = this.world.missionDistrict
    const local = mission.near(point)
    if (local) return { ...local, interact: () => {
      this.sound.play('bell', 0.42)
      this.sound.say(...mission.interact(local))
    } }
    const neighborhood = this.world.neighborhoodSatire
    const scene = neighborhood.near(point)
    if (scene) return { ...scene, interact: () => {
      this.sound.play('bell', 0.42)
      this.sound.say(...neighborhood.interact(scene))
    } }
    const park = parkEncounter(point)
    if (park) return { ...park, interact: () => this.sound.say(...parkDialogue(park)) }
    const demo = neighborhood.demo.near(point)
    if (demo) return { ...demo, interact: () => {
      this.sound.play('bell', 0.42)
      this.sound.say(...neighborhood.demo.interact(point, this.time))
    } }
    const protocol = this.world.palaceLongevity
    const plunge = protocol.near(point)
    if (plunge) return { ...plunge, interact: () => {
      this.sound.play('bell', 0.42)
      this.sound.say(...protocol.interact(point))
    } }
    if (this.coffee.seconds === undefined) {
      const satire = satireEncounter(point)
      if (satire) return { ...satire, interact: () => this.sound.say(...satireDialogue(satire)) }
      const surf = surfFounderEncounter(point, this.city)
      if (surf) return { ...surf, interact: () => this.sound.say(...surfFounderLines) }
    }
    const { yacht, detox, ...dialogueEncounters } = this.world.optionalEncounters
    const retreat = detox.near(point, this.city)
    if (retreat) return { ...retreat, interact: () => this.sound.say(...detox.interact(point, this.city)) }
    const yachtApproach = yacht.near(point)
    if (yachtApproach) return { ...yachtApproach, interact: () => {
      const outcome = yacht.interact(point)
      if (!outcome) return
      this.sound.play(outcome.kind === 'bell' ? 'ipoBell' : 'bell', outcome.kind === 'bell' ? 0.65 : 0.42)
      this.sound.say(...outcome.lines)
    } }
    for (const encounter of Object.values(dialogueEncounters)) {
      const approach = encounter.near(point)
      if (approach) return { ...approach, interact: () => {
        this.sound.play('bell', 0.42)
        this.sound.say(...encounter.interact(point))
      } }
    }
  }

  private get indoors() {
    return this.viewer === this.obscura || this.runner.collision.indoors(this.runner.position)
  }

  private get heatSuppressed() {
    return !!(this.inOpening || this.active || this.viewer)
  }

  private triggerHeat(kind: HeatTrigger) {
    const stars = this.virality?.trigger(kind, this.heatSuppressed) ?? 0
    if (stars > 0) this.sound.playNewsSting?.(stars)
  }

  private clearStuntBanner() {
    this.stuntBanner = undefined
    this.hud.clearStunt()
  }

  private updateHaptics() {
    const { controls, driving, runner } = this
    const hit = driving.impact
    if (driving.active) {
      if (hit && !hit.scrape) controls.rumble(.3 + .7 * hit.strength, .12 + .25 * hit.strength)
      else if (hit) controls.rumble(.22, .06)
      else if (driving.touchedDown) controls.rumble(.6, .16)
    } else if (runner.landed) {
      controls.rumble(runner.landed * .35, .07)
      runner.landed = 0
    }
  }

  private checkHeatAntics(dt: number) {
    if (this.heatSuppressed) {
      this.peakCarPitch = undefined
      return
    }
    const car = this.driving.active
    if (car) {
      const speed = Math.abs(car.speed)
      const pitch = car.root.rotation.x
      this.peakCarPitch = this.peakCarPitch === undefined ? pitch : Math.max(pitch, this.peakCarPitch - dt * 0.25)
      if (!this.driving.stuntTelemetry && !this.driving.stuntLanding && speed > 15 && this.peakCarPitch - pitch > 0.08) {
        this.triggerHeat('hill-jump')
        this.peakCarPitch = pitch
      }
      const taxi = this.traffic.nearestRobotaxi(car)
      if (taxi) {
        if (this.driving.bumped && taxi.gap < 0.35) this.triggerHeat('robotaxi-bump')
        else if (speed > 9.5 && taxi.gap < 0.85) this.triggerHeat('robotaxi-near-miss')
      }
    } else {
      this.peakCarPitch = undefined
    }
    const actor = car ?? this.runner.position
    const sprinting = !car && this.controls.sprint && (this.controls.forward !== 0 || this.controls.side !== 0)
    const fast = car ? Math.abs(car.speed) > 4.5 : sprinting
    if (fast) {
      const reach = car ? 2.5 : 1.35
      const obstacles = this.world.slalomCourse.obstacles
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i]
        if (obs.kind !== 'scooter') continue
        if (distance(actor, obs) > reach) continue
        const last = this.scooterHits.get(i)
        if (last !== undefined && this.time - last < 4) continue
        this.scooterHits.set(i, this.time)
        this.triggerHeat('scooter-smash')
        break
      }
    }
  }

  // A road start uses the course's own gate. Until the first clear, travel
  // resets its timer and stages the same car and starting line as the replay.
  private startScoredRun(id: string) {
    const job = this.career.jobs.find(job => job.id === id)
    if (!job || this.career.sideRun(job)) return false
    this.started = true
    void this.travel(job)
    return true
  }

  private updateRoam(dt: number) {
    const { runner, controls, driving, career } = this
    this.founderMode.tick(dt)
    const demo = this.world.zeroDisengagement
    const drift = this.world.twinPeaksDrift
    const ferry = this.world.ferryDash
    const driftRunning = drift.seconds !== undefined
    const tickDrift = () => { if (drift.tick(dt)) this.sound.play('fail', 0.42) }
    if (demo.tick(dt)) this.sound.play('fail', 0.42)
    if (ferry.tick(dt)) this.sound.play('fail', 0.42)
    if (!driftRunning) tickDrift()
    if (this.coffee.tick(dt)) this.sound.play('fail', 0.42)
    if (this.deckDrop.tick(dt, text => this.announce(text, 4))) this.sound.play('fail', 0.42)
    if (this.world.lombardTrial.tick(dt, text => this.announce(text, 4))) this.sound.play('fail', 0.42)
    const useViewer = controls.pressed('KeyE') && (this.viewer || this.nearViewer)
    if (useViewer) {
      if (this.viewer) this.leaveViewer()
      else {
        this.viewer = useViewer
        if ('reset' in this.viewer) this.viewer.reset()
      }
      this.tipTime = 0
      this.sound.play(useViewer === this.obscura ? 'door' : 'turn', .56)
    }
    if (this.viewer || useViewer) {
      if (driftRunning) tickDrift()
      runner.freeze(runner.yawView, dt)
      runner.pose('idle')
      return
    }
    if (career.state.assignment && this.target && controls.pressed('KeyE', 'Enter')) {
      if (driftRunning) tickDrift()
      this.started = true
      return void this.travel(this.target)
    }
    if (controls.forward || controls.side) this.started = true
    if (driving.active) {
      const demoFrom = demo.seconds !== undefined ? { x: driving.active.x, z: driving.active.z } : undefined
      const ferryFrom = ferry.seconds !== undefined ? { x: driving.active.x, z: driving.active.z } : undefined
      const driftFrom = driftRunning ? { x: driving.active.x, z: driving.active.z, yaw: driving.active.yaw } : undefined
      const stuntAvailable = !this.sound.speaking && !driftRunning && demo.seconds === undefined && ferry.seconds === undefined &&
        this.world.lombardTrial.seconds === undefined && this.deckDrop.seconds === undefined &&
        this.coffee.seconds === undefined && !this.slalom.running
      driving.update(dt, controls, stuntAvailable ? this.world.stuntCrests : undefined)
      this.hintStuck(dt)
      if (driving.active) {
        if (this.deckDrop.deliver(driving.active)) {
          this.sound.play('bell', 0.58)
          this.triggerHeat('side-hustle-gate')
        }
        const accept = controls.pressed('KeyE') || (controls.touch && driving.honked)
        const ride = this.updateRides(dt, accept)
        if (ride || this.rides.engaged || this.hustling) {
          // A rider or a running hustle has the clock. Don't start another under it.
        } else if (accept && demo.start(driving.active)) {
          if (this.startScoredRun(zeroDisengagementId)) return
          this.coffee.cancel()
          this.deckDrop.cancel()
          this.slalom.cancel()
          this.world.lombardTrial.cancel()
          drift.cancel()
          ferry.cancel()
          if (this.target?.id === zeroDisengagementId) this.target = undefined
          if (!driving.honked) this.sound.play('horn', 0.52)
        } else if (controls.pressed('KeyE') && this.world.lombardTrial.interact(driving.active) === 'start') {
          if (this.startScoredRun(lombardTrialId)) return
          demo.cancel()
          this.coffee.cancel()
          this.deckDrop.cancel()
          this.slalom.cancel()
          drift.cancel()
          ferry.cancel()
          if (this.target?.id === lombardTrialId) this.target = undefined
          this.announce(this.world.lombardTrial.startCallout, 5)
          this.sound.play('take', 0.54)
        } else if (accept && drift.start(driving.active)) {
          if (this.startScoredRun(twinPeaksDriftId)) return
          demo.cancel()
          this.coffee.cancel()
          this.deckDrop.cancel()
          this.slalom.cancel()
          this.world.lombardTrial.cancel()
          ferry.cancel()
          if (this.target?.id === twinPeaksDriftId) this.target = undefined
          this.sound.play('take', 0.54)
        } else if (accept && ferry.start(driving.active)) {
          if (this.startScoredRun(ferryDashId)) return
          demo.cancel()
          drift.cancel()
          this.coffee.cancel()
          this.deckDrop.cancel()
          this.slalom.cancel()
          this.world.lombardTrial.cancel()
          if (this.target?.id === ferryDashId) this.target = undefined
          this.sound.play('take', 0.54)
        }
        const arch = ferryFrom && ferry.advance(ferryFrom, driving.active, driving.bumped)
        if (arch) {
          if (arch.kind === 'finish') this.sound.play('ipoBell', 0.62)
          else this.sound.play('bell', 0.52, 1 + arch.index * 0.08)
          this.triggerHeat('side-hustle-gate')
        }
        const step = this.world.lombardTrial.advance(driving.active)
        if (step?.kind === 'checkpoint') {
          this.announce(step.callout, 3.8)
          this.sound.play('bell', 0.48, 1 + step.index * 0.08)
          this.triggerHeat('side-hustle-gate')
        } else if (step?.kind === 'finish') {
          this.sound.play('ipoBell', 0.62)
          this.triggerHeat('side-hustle-gate')
        }
        const calibration = demoFrom && demo.advance(demoFrom, driving.active, driving.bumped)
        if (calibration?.kind === 'gate') {
          this.sound.play('bell', 0.52, 1 + calibration.index * 0.08)
          this.triggerHeat('side-hustle-gate')
        } else if (calibration?.kind === 'finish') {
          this.sound.play('ipoBell', 0.62)
          this.triggerHeat('side-hustle-gate')
        }
        if (driftFrom && drift.seconds !== undefined) {
          const car = driving.active
          const gate = drift.advance(driftFrom, car, driving.slip, driving.bumped || outsideDriftRoad(this.city, car), dt)
          if (gate) {
            if (gate.kind === 'finish') {
              this.sound.play('ipoBell', 0.62)
              this.sound.play('sting', 0.38)
            } else this.sound.play('bell', 0.52, 1 + gate.index * 0.08)
            this.triggerHeat('side-hustle-gate')
          }
        }
      }
      if (driftRunning && drift.seconds !== undefined) tickDrift()
    } else {
      if (driftRunning) tickDrift()
      const punched = !this.railway.aboard && controls.pressed('KeyE') && this.streetFights.punch(runner)
      const job = punched ? undefined : this.nearJob()
      if (job && controls.pressed('KeyE', 'Enter')) {
        this.started = true
        return void this.travel(job)
      }
      const interact = !punched && controls.pressed('KeyE')
      const busy = this.hustling
      const lombard = interact && !busy && !this.railway.aboard ? this.world.lombardTrial.interact(runner.position) : undefined
      const deck = !lombard && interact && !this.railway.aboard && (!busy || this.deckDrop.seconds !== undefined) ? this.deckDrop.interact(runner.position) : undefined
      if (lombard === 'start') {
        this.coffee.cancel()
        this.deckDrop.cancel()
        this.slalom.cancel()
        if (this.target?.id === lombardTrialId) this.target = undefined
        this.announce(this.world.lombardTrial.startCallout, 5)
        this.sound.play('take', 0.54)
      } else if (deck === 'pickup') {
        this.world.lombardTrial.cancel()
        if (this.target?.id === deckDropId) this.target = undefined
        this.announce(this.deckDrop.pickupCallout, 5)
        this.sound.play('take', 0.54)
      } else if (deck) {
        this.sound.play('bell', 0.58)
        this.triggerHeat('side-hustle-gate')
      } else if (interact && (this.railway.aboard || !busy && this.railway.nearby)) {
        this.started = true
        this.railway.interact()
        this.tipTime = 0
        this.lastSave = this.time
        career.checkpoint(runner.position, runner.yawView)
      } else if (interact && !busy && this.railway.stop) {
        this.started = true
        return void this.travel(this.railway.stop, true)
      } else if (controls.pressed('Space') && this.railway.aboard) this.railway.ring()
      else if (controls.pressed('KeyH') && this.railway.aboard) {
        if (this.railway.clang()) this.triggerHeat('rail-bell')
      }
      else if (controls.pressed('KeyF') && this.railway.aboard) this.railway.changeSeat()
      else if (interact && !this.railway.aboard && !this.sound.speaking) {
        const coffee = !busy || this.coffee.seconds !== undefined ? this.coffee.interact(runner.position) : undefined
        if (coffee === 'pickup') {
          this.world.lombardTrial.cancel()
          this.notify('Shift  /  Sprint to Ferry Plaza', 4)
          this.sound.play('take', 0.54)
        } else if (coffee) {
          this.sound.play('bell', 0.58)
        } else if (busy) {
          // The running hustle owns the prompt.
        } else if (this.slalom.start(runner.position)) {
          this.sound.play('take', 0.54)
        } else if (this.founderMode.order(runner.position)) {
          this.sound.playMatchaChime()
        } else {
          const encounter = this.nearEncounter
          if (encounter) encounter.interact()
          else {
            const target = controls.gamepadAction && this.gamepadFastTravelTarget
            if (target) {
              this.started = true
              return void this.travel(target)
            }
          }
        }
      }
      runner.look(dt, controls)
      if (this.streetFights.downed) runner.freeze(runner.yaw, dt)
      else if (!this.railway.aboard) {
        runner.move(dt, controls, undefined, this.founderMode.sprintMultiplier)
        const step = this.world.lombardTrial.advance(runner.position)
        if (step?.kind === 'checkpoint') {
          this.announce(step.callout, 3.8)
          this.sound.play('bell', 0.48, 1 + step.index * 0.08)
          this.triggerHeat('side-hustle-gate')
        } else if (step?.kind === 'finish') {
          this.sound.play('ipoBell', 0.62)
          this.triggerHeat('side-hustle-gate')
        }
      }
    }
    if (!driving.active) this.updateRides(dt, false)
    this.payHustle()
    if (!driving.active && demo.exitCar()) this.sound.play('fail', 0.42)
    if (!driving.active && ferry.exitCar()) this.sound.play('fail', 0.42)
    if (!driving.active && drift.exitCar()) this.sound.play('fail', 0.42)
    const slalom = this.slalom.tick(dt, !driving.active && !this.railway.aboard ? runner.position : undefined)
    if (slalom === 'gate' || slalom === 'finished') {
      this.sound.play('bell', 0.46, slalom === 'finished' ? 1.25 : 1)
      this.triggerHeat('side-hustle-gate')
    }
    if (slalom === 'failed') this.sound.play('fail', 0.42)
    if (this.target && (this.target.type === 'place' || this.target.type === 'pin')
      && distance(this.target, runner.position) < (driving.active ? 17 : 6)) {
      this.notify(this.target.name)
      this.sound.play('bell', 0.49)
      this.target = undefined
    }
    const place = career.discover(runner.position, runner.yawView)
    const find = this.wallet.explore(career.places, runner.position)
    if (find) {
      this.notify('Exploring pays   ·   You found ' + find.place.name + '   ·   +$' + find.pay + ' Garage cash', 4, true)
      this.sound.play('bell', .4, 1.2)
    } else if (place && this.tipTime <= 0) this.notify(place.name)
    if (this.started && this.time - this.lastSave > 12) {
      career.checkpoint(runner.position, runner.yawView)
      this.lastSave = this.time
    }
  }

  // The second press only counts for the ride the first one warned about.
  private repeated(key: string) {
    const { booking } = this.rides, last = this.dropping
    if (last?.key === key && last.booking === booking && this.time <= last.until) return true
    this.dropping = { key, booking, until: this.time + 5 }
    return false
  }

  private confirmDrop(key: string, state: string, result: string) {
    if (this.repeated(key + state)) return true
    this.notify(state + '   ·   ' + this.controls.label(key) + '  again to ' + result, 5, true)
    return false
  }

  private leaveOrEnterCar() {
    const { riding, engaged, booking } = this.rides
    if (riding && !this.confirmDrop('KeyF', 'Passenger aboard', 'cancel the ride with no fare')) return
    if (!riding && engaged && booking && this.driving.active
      && !this.confirmDrop('KeyF', 'A rider is waiting', 'cancel the pickup')) return
    if (this.inOpening) this.roam()
    this.started = true
    const tip = this.driving.toggle(this.traffic.parked)
    if (tip) this.notify(tip, 3.8)
  }

  // Holding the pedal against a curb, wall or car goes nowhere. Say how to get
  // out. If neither way works, traffic makes room, then the car is towed.
  private hintStuck(dt: number) {
    const car = this.driving.active
    if (!car) return void (this.pinned = undefined)
    if (!this.pinned || distance(car, this.pinned) > 6) this.pinned = { x: car.x, z: car.z, ahead: 0, back: 0, tries: 0 }
    const { forward, gamepad } = this.controls
    // A wedged car can still creep a few meters, so only time it standing still.
    if (!forward || Math.abs(car.speed) > .7) return
    const { pinned } = this
    const way = forward > 0 ? 'ahead' : 'back'
    const before = pinned[way]
    pinned[way] += dt
    const held = pinned.ahead + pinned.back
    if (held >= (pinned.tries ? 3 : 6) || !pinned.tries && pinned.ahead >= 1 && pinned.back >= 1) {
      pinned.ahead = pinned.back = 0
      const room = pinned.tries < 2 && this.traffic.makeWay(car, pinned.tries > 0)
      if (!room && pinned.tries++) return this.tow()
      if (room) pinned.tries++
      const back = gamepad ? 'LT' : this.controls.label('KeyS', 'stick down')
      return this.notify('Boxed in   ·   ' + (room ? 'Traffic is making room. Hold ' + back + ' to back out'
        : 'Keep holding and help will clear the way or tow you'), 5, true)
    }
    if (pinned.tries || before >= 1.6 || pinned[way] < 1.6) return
    const back = forward > 0
    const key = gamepad ? back ? 'LT' : 'RT' : this.controls.label(back ? 'KeyS' : 'KeyW', back ? 'stick down' : 'stick up')
    this.notify('Stuck?   ·   Hold ' + key + (back ? '  to back up, then steer around' : '  to pull forward'), 4, true)
  }

  private tow() {
    this.pinned = undefined
    if (!this.driving.recover(this.traffic.closedStreet, this.streetUser)) return
    // The tow can carry the car past a gate, so a timed run can't continue.
    const timed = this.hustling
    if (timed) this.cancelHustles()
    this.sound.play('unlock', 0.46)
    this.notify('Towed back to the road' + (timed ? '   ·   Timed run ended' : ''), 4, true)
  }

  private updateRides(dt: number, accept: boolean) {
    const { driving, rides, wallet } = this
    const ride = rides.update(dt, driving.active, accept, driving.impactSpeed, this.hustling,
      { tips: wallet.owns('water'), black: wallet.owns('black') })
    if (ride?.kind === 'pickup') {
      this.sound.play('door', .5)
    } else if (ride?.kind === 'bump') {
      this.notify(ride.tip ? 'Bump   ·   Tip down to $' + ride.tip : 'Bump   ·   No tip left', 2.2, true)
    } else if (ride?.kind === 'lost') {
      this.notify(ride.name + ' found another ride   ·   Looking for a new rider', 4, true)
    } else if (ride?.kind === 'finish') {
      wallet.completeRide(ride.pay)
      this.sound.play('door', .5)
      this.sound.play('ipoBell', .5)
    }
    return ride
  }

  private payHustle() {
    for (const { result } of this.timedHustles) {
      if (!result?.pay) continue
      this.wallet.earn(result.pay)
      result.text += '  ·  +$' + result.pay
      result.pay = undefined
    }
  }

  private populate(dt: number) {
    const { runner, inOpening } = this
    this.house.update(runner.position)
    this.gym.update(runner.position, dt)
    const available = this.career.available
    this.pedestrians.reserved.clear()
    for (const assignment of this.assignments) {
      assignment.show(!inOpening && !this.active && available.includes(assignment.job), dt)
      assignment.reserveCast(this.pedestrians.reserved)
    }
    this.railway.update(dt, this.time)
    if (!this.driving.active && !this.active?.ride && !this.railway.aboard) {
      this.pedestrians.reserveCrosswalk(runner, this.time)
    }
    this.traffic.light = this.rides.engaged
    // A scored timed run can't hit traffic or people, so don't draw any on it.
    const emptied = this.campaign.recording && this.active instanceof TimedRun
    if (!emptied && !(this.campaign.recording && this.active?.ride)) this.traffic.update(runner.position, runner.yawView, dt, this.time, inOpening, this.driving.active,
      this.pedestrians.inRoad, !!this.driving.active && this.driving.honked, this.indoors)
    if (!emptied) this.pedestrians.update(runner.position, dt, this.time, inOpening && this.opening.stage === 'dance',
      this.driving.active, this.active)
    if (!inOpening && !this.active && !this.viewer) this.streetRiders.update(runner.position, runner.yawView, dt, this.driving.active)
  }

  private brawl(dt: number) {
    const { runner, controls, sound, streetFights } = this
    const roaming = !this.inOpening && !this.active && !this.driving.active && !this.railway.aboard && !this.viewer &&
      !this.hustling && !this.rides.engaged
    for (const event of streetFights.update(dt, runner, roaming, this.time)) {
      if (event === 'start') this.notify(`${controls.actionLabel}  Fight back   ·   Sprint to get away`, 4)
      else if (event === 'swing') sound.play('whoosh', 0.22, 1.7)
      else if (event === 'whiff') sound.play('whoosh', 0.26, 1.9)
      else if (event === 'landed') {
        sound.play('bump', 0.72, 1.35)
        controls.rumble(0.35, 0.12)
      } else if (event === 'hit') {
        sound.play('bump', 0.85, 0.85)
        controls.rumble(0.8, 0.25)
      } else if (event === 'won') sound.play('foley', 0.6, 0.8)
      else if (event === 'robbed') this.notify('You got jumped. Your AirPods are gone.', 4, true)
      else if (event === 'escaped') this.notify('You got away.', 2.4, true)
    }
    const line = streetFights.line
    if (line && line !== this.fightLine) sound.comment('drifter', line.text, 0.85)
    this.fightLine = line
  }

  private updateStreetBanter(quiet: boolean, voiced = true) {
    const { time, runner, driving, streetBanter, streetRiders, pedestrians, traffic } = this
    streetBanter.update(time, quiet)
    if (quiet) return
    const car = driving.active
    if (!car) {
      if (!streetBanter.ready(time, false)) return
      const speaker = pedestrians.nearbySpeaker(at =>
        Math.abs(at.y - runner.position.y) < 2.8 ? overhearDistance(runner.position, runner.yawView, at) : Infinity)
      if (speaker) streetBanter.show(time, 'pedestrian', speaker.actor.position, false)
      return
    }
    if (!streetBanter.ready(time, true) || (!driving.honked && Math.abs(car.speed) < 6)) return
    const score = (at: typeof car.root.position, across = 0, clearance?: number, length?: number) =>
      Math.abs(at.y - car.root.position.y) < 2 ? reactionDistance(car, at, driving.honked, across, clearance, length) : Infinity
    const driverScore = (other: typeof car) => {
      const angle = other.yaw - car.yaw
      const sin = Math.abs(Math.sin(angle)), cos = Math.abs(Math.cos(angle))
      return score(other.root.position, other.radius * cos + other.halfLength * sin, 0.35,
        other.halfLength * cos + other.radius * sin)
    }
    const walker = pedestrians.nearbySpeaker(at => score(at))
    const rider = streetRiders.nearest(at => score(at, 0.32))
    const driver = traffic.nearbyDriver(driverScore)
    const onFoot = walker ? score(walker.actor.position) : Infinity
    const onWheels = rider ? score(rider.root.position, 0.32) : Infinity
    const atWheel = driver ? driverScore(driver.car) : Infinity
    if (walker && onFoot <= Math.min(onWheels, atWheel)) {
      streetBanter.show(time, 'pedestrian', walker.actor.position, true, voiced)
      walker.flinch = { at: car, until: time + 0.65 }
    } else if (rider && onWheels <= atWheel) {
      rider.reactionAnchor ??= rider.root.position.clone()
      streetBanter.show(time, rider.kind, rider.reactionAnchor, true, voiced)
      rider.flinch = 1
      const pan = Math.sin(bearing(car, rider.root.position) - runner.yawView) * 0.73
      this.sound.play('bell', 0.35, rider.kind === 'scooter' ? 1.46 : 1.18, false, pan)
      if (rider.kind === 'scooter') this.triggerHeat('scooter-smash')
    } else if (driver) {
      streetBanter.show(time, 'driver', driver.car.root.position, true, voiced)
      traffic.warningHorn(driver, car, runner.yawView, time)
      if (driver.scan && Math.abs(car.speed) >= 6) this.triggerHeat('robotaxi-near-miss')
    }
  }

  private simulate(dt: number) {
    const { controls, opening, runner, driving } = this
    if (this.campaign.needsRestart) {
      const job = this.inOpening && opening.stage !== 'ready' ? this.firstJob : this.active?.job
      if (job && (job === this.career.next || this.campaign.restarts(job))) return void this.travel(job)
    }
    this.time += dt
    this.tipTime -= dt
    if (this.flyover.active) {
      // The first key, tap, stick or step only skips the shot; held movement carries on.
      if (!this.inOpening || opening.stage !== 'ready' || controls.anyInput) {
        controls.consume()
        this.flyover.end()
        this.tipTime = 0
      } else this.flyover.update(dt)
    }
    if (controls.pressed('KeyV')) this.view.weather.cycle()
    else if (controls.pressed('KeyL')) this.view.setDusk(!this.view.duskEnabled)
    this.view.updateDusk(dt)
    // Ignore A for a moment so a repeated final press doesn't skip the result card.
    const cardClock = this.inOpening ? opening.clock : this.active?.clock ?? 0
    if ((controls.pressed('Enter', 'NumpadEnter') || controls.gamepadAction && cardClock > 0.6) && this.fastTravelTarget) {
      this.started = true
      return void this.travel(this.fastTravelTarget)
    }
    if (this.career.state.assignment && !this.active && !this.inOpening &&
      (controls.forward || controls.side || controls.pressed('KeyF'))) {
      this.career.state.assignment = undefined
    }
    if (controls.pressed('KeyR')) {
      const { stakes } = this
      if (!stakes || this.confirmDrop('KeyR', this.rides.engaged ? 'On ride duty' : 'Timed run in progress',
        'drop the ' + stakes + ' and start a mission')) return void this.restart()
    }
    if (controls.pressed('KeyB') && !this.viewer) {
      if (!this.locked && (driving.active || this.active?.ride)) this.view.switchCamera()
      runner.firstPerson = !runner.firstPerson
      runner.zoom = 0
      if (driving.active || this.active?.ride || this.railway.aboard) {
        const train = this.railway.aboard
        runner.yawView = train && runner.firstPerson ? this.railway.passengerFacing(train) : runner.yaw
        runner.pitch = runner.firstPerson ? -0.08 : -0.21
        runner.lastLook = 0
      }
    }
    if (controls.pressed('KeyF') && !this.locked && !this.active && !this.railway.aboard && !this.viewer && !this.streetFights.downed) {
      if (this.inOpening && opening.stage !== 'ready' && opening.stage !== 'done') {
        this.notify('Chase on foot   ·   M  for free roam')
      } else this.leaveOrEnterCar()
    }
    controls.driving = !!driving.active
    if (this.inOpening || this.active) {
      const steps = this.campaign.recording ? Math.round(dt / tick) : 1
      for (let i = 0; i < steps; i++) {
        if (i) controls.endFrame()
        if (this.inOpening) this.updateOpening(this.campaign.recording ? tick : dt)
        else if (this.active) this.updateAssignment(this.campaign.recording ? tick : dt, this.active)
        if (!this.campaign.recording) break
      }
    } else this.updateRoam(dt)
    if (this.busy) return
    this.updateHeadlights()
    const screech = this.drivingEffects.update(dt, driving.active, driving.tireSlip, driving.touchedDown,
      driving.impact, driving.active?.speed)
    this.updateHaptics()
    this.sound.tireScreech(screech, driving.tireSpeed)
    const radioAvailable = !!driving.active && !this.active
    if (controls.pressed('KeyT') && radioAvailable) this.toggleRadio()
    this.updatePassenger()
    const radioInterrupted = !!this.active || this.sound.speaking || this.sound.commenting
    this.radio.update(dt, !!driving.active || this.handheldRadio, radioInterrupted)
    this.displayRadio(radioAvailable, radioInterrupted)
    // Resolve the speaker before posing the cast and choosing the camera.
    const roaming = !this.active && !this.inOpening
    this.sound.update(dt, runner.position, this.indoors, runner.yawView,
      roaming ? playaArtCar : undefined, this.view.weather.fog.value, roaming && !driving.active ? teaGarden : undefined,
      roaming && !driving.active && !this.railway.aboard ? splashKayak : undefined,
      roaming && !driving.active && !this.railway.aboard ? oceanBonfire : undefined,
      this.district, this.view.weather.dusk.value)
    this.twinPeaks.updateTourist(runner.position, dt, this.sound)
    this.world.neighborhoodSatire.demo.update(runner.position, this.sound.line)
    if (roaming) this.world.palaceLongevity.update(runner.position, this.sound.line)
    const { playa, coit, yacht, castro, teaGarden: garden, haightSwag, alcatraz, redwood, mccovey, sourdough, detox,
      swimmer, sutroFounder, transitFounder, pier14, bark, hardware, dessert, rooftop,
      mural, moneyball, marine, spatial, govTech, hydrofoil, dimSum, mindfulness,
      verticalFarming, coldPlunge, windToken, beatPoet, artProvenance, copperArchitecture, philanthropy, defenseTech,
      biotechLongevity, courtside } = this.world.optionalEncounters
    playa.update(this.sound.line)
    coit.update(this.sound.line)
    yacht.update(dt, this.sound.line)
    castro.update(this.sound.line)
    garden.update(this.sound.line)
    haightSwag.update(this.sound.line)
    alcatraz.update(this.sound.line)
    redwood.update(this.sound.line)
    mccovey.update(this.sound.line)
    sourdough.update(this.sound.line)
    transitFounder.update(this.sound.line)
    detox.update(this.sound.line)
    swimmer.update(this.sound.line)
    sutroFounder.update(this.sound.line)
    pier14.update(this.sound.line)
    bark.update(this.sound.line)
    hardware.update(this.sound.line)
    dessert.update(this.sound.line)
    rooftop.update(this.sound.line)
    mural.update(this.sound.line)
    moneyball.update(this.sound.line)
    marine.update(this.sound.line)
    spatial.update(this.sound.line)
    govTech.update(this.sound.line)
    hydrofoil.update(this.sound.line)
    dimSum.update(this.sound.line)
    mindfulness.update(this.sound.line)
    verticalFarming.update(this.sound.line)
    coldPlunge.update(this.sound.line)
    windToken.update(this.sound.line)
    beatPoet.update(this.sound.line)
    artProvenance.update(this.sound.line)
    copperArchitecture.update(this.sound.line)
    philanthropy.update(this.sound.line)
    defenseTech.update(this.sound.line)
    biotechLongevity.update(this.sound.line)
    courtside.update(this.sound.line)
    this.populate(dt)
    this.brawl(dt)
    this.virality.update(dt, this.heatSuppressed)
    this.checkHeatAntics(dt)
    this.pressDrone.update(dt, this.virality.stars, this.heatSuppressed, runner.position,
      driving.active?.yaw ?? runner.yawView, driving.active?.speed ?? 0)
    const mission = this.active?.objective
    this.view.uniforms.flash.value = mission?.flash ?? this.pressDrone.flash
    controls.driving = !!driving.active
    controls.onFootMission = !!this.active && !driving.active
    controls.passenger = !!this.active?.ride
    controls.riding = !!this.railway.aboard
    controls.seat = this.railway.aboard?.line.electric === false ? this.railway.seated ? 'RAIL' : 'SEAT' : undefined
    const car = driving.active ?? this.active?.ride
    driving.rider.update(car, dt, !!this.active?.ride && !driving.active)
    if (!car && !this.railway.aboard) runner.animate(dt)
    let cutaway = this.inOpening ? this.opening.camera(this.view.camera) : this.active?.camera(this.view.camera)
    if (this.flyover.active) {
      runner.camera(this.view.camera, dt, false)
      cutaway = this.flyover.camera(this.view.camera, runner.position)
    }
    const previousBubble = this.streetBanter.line
    const voiced = !this.radio.enabled && !this.sound.commenting && this.sound.state === 'on'
    this.updateStreetBanter(!!(cutaway || this.inOpening || this.active || this.viewer || this.sound.speaking || this.passenger ||
      this.railway.aboard || this.career.state.assignment || this.streetFights.line), voiced)
    const bubble = this.streetBanter.line
    if (bubble && bubble !== previousBubble && voiced) {
      this.sound.comment(bubble.kind, bubble.text, bubble.reaction ? .67 : .48,
        bubble.reaction ? finished => this.streetBanter.played(bubble, finished) : undefined)
    }
    if (this.finish.visible) this.finish.frameShot(this.view.camera)
    this.pedestrians.clearShot(cutaway ? this.view.camera : undefined)
    this.view.uniforms.focus.value = cutaway ? this.view.camera.focus : 0
    let eyes = runner.firstPerson && !cutaway && !this.locked && !this.viewer
    if (this.viewer) this.viewer.aim(this.view.camera, controls, dt)
    else if (!cutaway) {
      if (car) driving.camera(this.view.camera, dt, car)
      else if (this.railway.aboard) this.railway.camera(this.view.camera, dt)
      else eyes = runner.camera(this.view.camera, dt, eyes)
    }
    const following = !cutaway && !eyes && !car && !this.viewer && !this.railway.aboard
    follow.value = this.view.camera
    nearFade.value = following ? distance(this.view.camera.position, runner.position) * .85 : 0
    this.view.uniforms.speed.value = Math.max(0, (Math.abs(driving.active?.speed ?? 0) - 9) / 32)
    this.world.update(runner.position, this.time)
    this.marina.update(runner.position, this.time)
    const openingCamera = this.inOpening && !cutaway ? this.view.camera.position : undefined
    this.pedestrians.clearCamera(openingCamera)
    if (this.inOpening) this.opening.clearCamera(openingCamera)
    // The cockpit can also see pedestrians in its rear-view mirror.
    if (!this.inOpening && !(eyes && car)) this.pedestrians.recycleBlocked(runner.position, this.time, this.view.camera)
    if (!this.inOpening && !this.active && !this.viewer && !(eyes && car)) this.streetRiders.recycleBlocked(this.view.camera)
    if (this.viewer === this.obscura) this.obscura.render(this.view)
    else if (this.viewer instanceof SutroOverlook || typeof mission?.viewfinder === 'string') this.view.render(runner.model)
    else if (eyes && car) driving.cockpit.render(this.view, car, this.time)
    else if (eyes) this.view.render(this.railway.aboard ? this.railway.passenger : runner.model)
    else this.view.render()
    if (mission?.snapshot) expose(this.view.gl.domElement, mission.snapshot)
    this.display(dt, eyes, !!cutaway)
  }

  private leaveViewer() {
    this.viewer = undefined
    this.view.camera.fov = 51.5
  }

  private displayRadio(available: boolean, interrupted: boolean) {
    if (this.radioPanel.hidden === available) this.radioPanel.hidden = !available
    if (!available) {
      this.hud.radioBounds = undefined
      return
    }
    const enabled = String(this.radio.enabled)
    if (this.radioButton.getAttribute('aria-pressed') !== enabled) this.radioButton.setAttribute('aria-pressed', enabled)
    const { kind, text } = this.radio.bulletin
    const short = innerHeight <= 320
    // A full bulletin under the star card would reach the speedometer on small portrait phones.
    const small = innerWidth <= 492 && innerHeight >= 430 && innerHeight <= 490
    const brief = !short && innerWidth <= 492 && innerHeight < 760
      && (small && !!this.driving.active || !!this.virality.display(this.heatSuppressed))
    this.radioPanel.toggleAttribute('data-brief', brief)
    const show = this.radio.enabled && !(short && (interrupted || this.passengerLine))
      && !(small && brief && this.hud.bannerMeetsRadio)
    const label = !show ? '' : interrupted ? 'Standby' : kind
    const bulletin = !show ? '' : interrupted ? 'Story audio has priority.' :
      short ? this.radio.caption(Math.max(30, Math.floor((innerWidth - 248) / 4))) :
        brief ? this.radio.caption(small ? 26 : Math.floor((innerWidth - 174) / 7)) : text
    if (this.radioKind.textContent !== label) this.radioKind.textContent = label
    if (this.radioText.textContent !== bulletin) this.radioText.textContent = bulletin
    // The bulletin waits while it would cover a caption or notice. Hidden, it keeps its place to measure.
    const panel = this.radioText.parentElement!
    const bounds = bulletin ? panel.getBoundingClientRect() : undefined
    const covers = !!bounds && this.hud.coversText(bounds)
    if (panel.style.visibility !== (covers ? 'hidden' : '')) panel.style.visibility = covers ? 'hidden' : ''
    this.hud.radioBounds = covers ? undefined : bounds
  }

  private get nearViewer() {
    const p = this.runner.position
    if (this.driving.active || this.railway.aboard || this.career.state.assignment || this.hustling) return
    if (this.twinPeaks.near(p)) return this.twinPeaks
    if (this.obscura.near(p)) return this.obscura
    const { alcatraz, detox } = this.world.optionalEncounters
    if (alcatraz.nearViewer(p)) return alcatraz
    const overlook = detox.overlook
    if (overlook.near(p, this.city)) return overlook
  }

  private get objective(): Objective | undefined {
    if (this.inOpening) return this.opening.objective
    if (this.active) return this.active.objective
    if (this.viewer) return {
      title: '', goal: '', actionOnly: true,
      prompt: this.viewer instanceof SutroOverlook ? 'Leave the view' : undefined,
    }
    if (this.career.state.assignment && this.target) {
      return { title: this.target.name, goal: 'Move to explore instead.', prompt: 'Resume from mission start' }
    }
    const onFoot = !this.driving.active && !this.railway.aboard
    const driveLabel = this.controls.label('KeyF', 'Tap CAR')
    const ferry = !this.railway.aboard
      ? this.world.ferryDash.objective(this.driving.active ?? this.runner.position, !onFoot, this.controls.touch, driveLabel)
      : undefined
    const drift = !this.railway.aboard
      ? this.world.twinPeaksDrift.objective(this.driving.active ?? this.runner.position, !!this.driving.active, this.controls.touch, driveLabel)
      : undefined
    const demo = !this.railway.aboard
      ? this.world.zeroDisengagement.objective(this.driving.active ?? this.runner.position, !!this.driving.active, this.controls.touch, driveLabel)
      : undefined
    const canStartLombard = !this.driving.active || !this.controls.touch
    const lombard = !this.railway.aboard
      ? this.world.lombardTrial.objective(this.driving.active ?? this.runner.position, !!this.driving.active, canStartLombard, driveLabel)
      : undefined
    const deck = this.deckDrop.objective(this.runner.position, onFoot)
    const coffee = this.coffee.objective(this.runner.position, onFoot)
    const slalom = this.slalom.objective(this.runner.position, onFoot, this.sound.speaking)
    if (this.hustling) {
      const running = [ferry, drift, demo, lombard, deck, coffee, slalom].find(task => task?.seconds !== undefined)
      if (running) return running
    }
    const job = this.nearJob()
    if (job) return {
      title: job.name, goal: [job.area, this.placePay(job)].filter(Boolean).join('   ·   '), prompt: (this.career.done(job) ? 'Replay ' : 'Start ') + job.name,
    }
    const viewer = this.nearViewer
    if (viewer === this.obscura) {
      return { title: 'Cliff House', goal: 'Giant Camera', prompt: 'Enter camera obscura' }
    }
    if (viewer === this.twinPeaks) {
      return { title: 'Twin Peaks', goal: 'Christmas Tree Point · Skyline overlook', prompt: 'Look through binoculars' }
    }
    if (viewer instanceof SutroOverlook) {
      const goal = viewer.place === sutroBridgeOverlook ? 'Golden Gate Bridge · Pacific coast' : 'Sutro Baths · Pacific coast'
      return { title: viewer.place.name, goal, prompt: 'Take in the Cliffside View' }
    }
    if (viewer === this.world.optionalEncounters.alcatraz) {
      return { title: viewer.place.name, goal: viewer.place.area, prompt: 'Peer at Alcatraz Island' }
    }
    const ride = !this.railway.aboard && this.rides.objective(this.driving.active, this.controls.touch)
    if (ride && this.rides.engaged && this.driving.active && !this.hustling) return ride
    if (ferry) return ferry
    if (drift) return drift
    if (demo) return demo
    if (lombard && (lombard.prompt || lombard.seconds !== undefined)) return lombard
    if (deck?.prompt) return deck
    const train = this.railway.aboard ?? this.railway.nearby
    if (train && !this.driving.active) {
      const title = train.line.electric ? 'F Streetcar' : train.line.name + ' Cable Car'
      if (this.railway.aboard) {
        if (train.requested) return { title, goal: 'Getting off   ·   ' + train.nextStop, prompt: 'Step off now' }
        const goal = train.currentStop ? 'At   ·   ' + train.currentStop : 'Next stop   ·   ' + train.nextStop
        return { title, goal, prompt: 'Step off' }
      }
      return { title, goal: 'To ' + train.line.towards, prompt: 'Hop on' }
    }
    const stop = this.railway.stop
    if (stop && !this.driving.active) return { title: stop.name, goal: stop.area, prompt: 'Wait for next car' }
    if (coffee) return coffee
    if (deck) return deck
    if (slalom) return slalom
    if (ride) return ride
    const place = this.target
    if (!this.driving.active && !this.railway.aboard) {
      const cart = !this.sound.speaking && this.founderMode.objective(this.runner.position, place)
      if (cart) return cart
      const encounter = this.nearEncounter
      if (encounter) return {
        title: encounter.title, goal: encounter.goal, prompt: this.sound.speaking ? undefined : encounter.prompt,
        destination: place,
      }
    }
    if (place) return {
      title: place.name, goal: this.driving.active && distance(this.runner.position, place) < 20
        ? 'Stop and exit the car with ' + this.controls.label('KeyF') + '.'
        : 'Follow the route to ' + place.area + '.', destination: place,
    }
  }

  private get hint() {
    const { controls } = this
    if (this.viewer) return
    if (this.tipTime > 0) return this.tip
    if (this.inOpening) {
      if (this.opening.stage === 'ready') {
        return controls.label('KeyM') + '  map, free roam & restart    ·    ' + controls.label('KeyF') + '  drive    ·    ' + controls.label('KeyB') + '  view'
      }
      if (this.opening.stage === 'chase' && !this.controls.sprint && distance(this.runner.position, this.opening.taxi) > 10) {
        return 'Hold ' + controls.label('ShiftLeft') + ' to sprint'
      }
    } else if (this.active) {
      if (this.active.status === 'failed') return controls.label('KeyM') + '  map    ·    ' + (controls.gamepad ? controls.actionLabel : 'R') + '  retry'
    } else if (this.railway.aboard) {
      const next = controls.label('Space') + (this.railway.aboard.requested ? '  cancel stop' : '  next stop')
      const seat = controls.label('KeyF') + (this.railway.seated ? '  outside' : '  sit')
      return next + '    ·    ' + controls.label('KeyB') + '  view' +
        (this.railway.aboard.line.electric ? '' : '    ·    ' + seat) + '    ·    ' + controls.label('KeyH') + '  bell'
    } else if (!this.driving.active) {
      const car = this.driving.nearest(this.traffic.parked)
      if (car) return controls.label('KeyF') + '   /   Drive ' + modelNames[car.kind]
      return (controls.gamepad ? controls.label('KeyM') : 'Esc') + '  map & restart game'
    }
  }

  private display(dt: number, eyes: boolean, cutaway = false) {
    const { runner, route, opening, driving } = this
    const objective = this.objective
    this.controls.choosing = !!objective?.choices
    this.controls.tape = objective?.tape
    this.controls.useAct = !!objective?.useAct
    this.controls.dialogue = !!objective?.dialogue
    this.controls.actionOnly = !!(objective?.actionOnly || objective?.timing ||
      (objective?.dialogue && objective.prompt && !objective.choices))
    const target = this.fastTravelTarget
    const complete = this.inOpening || !!this.active
    this.fundraise.hidden = !(this.active?.status === 'done' && this.active.venture.raised)
    this.shortcut.hidden = !target || (!complete && !this.driving.active && distance(runner.position, target) < 5)
    if (target && !this.shortcut.hidden) {
      this.shortcut.classList.toggle('next', complete)
      const label = complete ? 'Fast travel to ' + target.name : 'Fast travel'
      if (this.shortcutLabel.textContent !== label) this.shortcutLabel.textContent = label
      const key = this.shortcut.querySelector('kbd')!
      const binding = this.controls.gamepad && this.gamepadFastTravelTarget ? this.controls.actionLabel : 'Enter'
      if (key.textContent !== binding) key.textContent = binding
    }
    const player = objective?.tracking ?? runner.position
    const storySpeaking = this.active?.job.type === 'story' && this.sound.speaking
    const neighborhoodBanner = this.neighborhoodBanner.update(player, dt,
      this.inOpening || cutaway || !!(objective?.dialogue || objective?.viewfinder || storySpeaking ||
        this.viewer || this.photo.active || this.atlas.visible))
    const stuntSuppressed = this.heatSuppressed || cutaway || !!(this.sound.speaking || objective?.dialogue ||
      objective?.viewfinder || this.photo.active || this.atlas.visible)
    if (stuntSuppressed || (this.stuntBanner && this.time >= this.stuntBanner.until)) this.stuntBanner = undefined
    const jump = driving.stuntLanding
    const flight = stuntSuppressed ? undefined : driving.stuntTelemetry
    driving.stuntLanding = undefined
    if (!stuntSuppressed && jump) {
      this.stuntProgress.record(jump)
      this.stuntBanner = { jump, until: this.time + 4.3 }
      this.sound.play('stuntFanfare', 0.56)
      this.virality.stuntJump(jump.meters)
    }
    const line = this.railway.aboard?.line
    const road = this.city.closestStreet(player, street => {
      if (!line) return !street.name.endsWith(' Tunl')
      return line.electric ? street.name === 'The Embarcadero' : street.reserved
    }, 155)
    const car = driving.active
    this.district = road?.street.area || 'San Francisco'
    const sideHustle = this.rides.result ?? this.world.ferryDash.result ?? this.world.twinPeaksDrift.result ?? this.world.zeroDisengagement.result ?? this.world.lombardTrial.result ??
      this.slalom.result ?? this.deckDrop.result ?? this.coffee.result
    const train = !car && !this.active && !this.inOpening && !this.viewer
      ? this.railway.aboard ?? this.railway.nearby : undefined
    const mission = this.career.mission(this.inOpening ? this.firstJob : this.active ? this.active.job : this.target)
    const missionLabel = mission && (mission.act ? mission.act + ' · ' : 'Mission ') + mission.number + '/' + mission.total
    const actComplete = this.active?.status === 'done' && mission?.endsAct ? mission.act + ' complete' : undefined
    route.update(dt, player, objective?.direct ? undefined : objective?.destination, !!car)
    this.hud.draw({
      telescope: this.viewer === this.twinPeaks ? this.twinPeaks.reading
        : this.viewer === this.world.optionalEncounters.alcatraz ? this.viewer.reading : undefined,
      obscura: this.viewer === this.obscura,
      camera: this.view.camera, person: player, yaw: objective?.tracking?.yaw ?? runner.yawView,
      objective, route: objective?.path ?? (objective?.direct && objective.destination ? [objective.destination] : route.points),
      remaining: objective?.remaining ?? route.remaining, turn: route.turn,
      drive: car ? { speed: car.speed, name: modelNames[car.kind], gear: driving.gear, yaw: car.yaw, cockpit: eyes } : undefined,
      time: this.time, line: this.sound.line ?? this.passengerLine,
      streetLine: this.streetFights.line ?? this.streetBanter.line, ready: this.inOpening && opening.stage === 'ready' && !this.flyover.active, flyover: this.flyover.active,
      title: this.career.rank, street: road?.street.name || '', district: this.district,
      missionLabel, actComplete, scorecard: this.scorecard,
      mood: this.view.weather.mood,
      transit: !train ? undefined : !this.railway.aboard ? 'Boarding'
        : train.requested ? 'Stop requested' : this.railway.bellRecent ? 'Bell rung' : 'On board',
      completion: this.inOpening && opening.stage === 'done' ? opening.objective.goal
        : this.finish.visible ? undefined
        : this.active?.status === 'done' ? this.award
        : sideHustle && !sideHustle.failed ? sideHustle.text : undefined,
      failure: this.active?.status === 'failed' ? this.active.failure : sideHustle?.failed ? sideHustle.text : undefined,
      headline: !this.inOpening && !this.active ? this.rides.result?.headline : undefined,
      heat: this.virality?.display(this.heatSuppressed || !!objective?.dialogue),
      founderMode: !this.heatSuppressed && !car && !this.railway.aboard && this.founderMode.seconds > 0
        ? { seconds: this.founderMode.seconds, toast: this.founderMode.showToast } : undefined,
      neighborhoodBanner,
      stunt: flight ?? this.stuntBanner?.jump,
      stuntCompleted: !flight && !!this.stuntBanner,
      tip: this.hint, alert: this.tipTime > 0 && this.alert, reconnecting: this.hint === reconnectMessage, sound: this.sound.state,
    })
    // A name, caption or notice can arrive on this frame, and a taller mission card moves the bulletin down.
    if (this.hud.radioBounds && this.hud.showsText ||
      this.hud.bannerMeetsRadio && this.radioText.textContent && this.radioPanel.hasAttribute('data-brief')) {
      this.displayRadio(!!driving.active && !this.active, !!this.active || this.sound.speaking || this.sound.commenting)
    }
  }

  frame = (now: number) => {
    let dt = Math.min(0.084, Math.max(0, (now - (this.last || now)) / 1000))
    // Preserve edge-triggered input between ticks on high-refresh displays.
    // Only the mission runs at 60 Hz; render, streaming and audio run once.
    if (this.campaign.recording && !this.busy && !this.atlas.visible && !this.photo.active && !this.view.contextLost) {
      if (!this.last) dt = tick
      const steps = Math.floor(dt / tick + 1e-7)
      if (!steps) {
        requestAnimationFrame(this.frame)
        return
      }
      this.last = now - (dt - steps * tick) * 1000
      dt = steps * tick
    } else this.last = now
    if (this.busy || this.atlas.visible || this.photo.active || this.view.contextLost) {
      if (this.pressDrone.root.visible) {
        this.pressDrone.hide()
        this.view.uniforms.flash.value = 0
      }
    }
    this.controls.pollGamepad(dt, this.busy || this.atlas.visible || this.photo.active || this.phone.open,
      this.atlas.visible || this.finish.visible || !!this.updateNotice)
    this.checkVerification()
    if (this.updateNotice && this.controls.gamepadAtlasInput) dialogInput(this.updateNotice, this.controls.gamepadAtlasInput)
    if (this.photo.active) {
      if (this.controls.pressed('Escape', 'KeyP') || this.controls.gamepadMenu) this.closePhoto()
      else if (!this.view.contextLost) this.photo.frame(this.controls, dt)
    } else if (this.atlas.visible) {
      if (this.controls.gamepadMenu) {
        if (this.atlas.confirmation) this.atlas.confirmation.requestClose()
        else this.menuAction('close', this.firstJob)
      } else if (this.controls.gamepadAtlasInput) this.atlas.gamepadInput(this.controls.gamepadAtlasInput)
    }
    else if (!this.busy && !this.atlas.visible && !this.view.contextLost) {
      // P skips the flyover like any other key instead of opening the camera.
      if (!this.flyover.active && this.controls.pressed('KeyP')) this.openPhoto()
      else if (this.finish.visible) {
        this.finish.frame(this.controls, dt)
        this.controls.endFrame()
        if (!this.atlas.visible) this.simulate(dt)
      } else if (!this.flyover.active && (this.controls.gamepadMenu || this.controls.pressed('Escape', 'KeyM', 'KeyJ'))) {
        const shortcut = this.fundraise.hidden ? 'tracker' : 'career'
        this.pause(this.controls.pressed('KeyJ') ? shortcut : 'map')
      } else this.simulate(dt)
    }
    this.updatePhone()
    this.controls.endFrame()
    requestAnimationFrame(this.frame)
  }
}
