import * as T from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import type { Character } from './assets'
import type { Job, Progress } from './career'
import { bearing, clamp, distance, offset } from './math'
import type { Music } from './sound'
import { spoken } from './voice'

export abstract class FounderStation extends Assignment {
  protected readonly station = new T.Group()
  protected readonly panel: T.Mesh
  protected readonly usePrompt: string = 'Use workstation'
  protected readonly retryPrompt: string = 'Retry at desk'
  private display = document.createElement('canvas')
  private screen = new T.CanvasTexture(this.display)
  protected phase: 'walk' | 'brief' | 'work' | 'outro' = 'walk'
  private company = ''
  protected hint = ''

  constructor(crew: Crew, job: Job, private host: Character, music: Music, private ink: string, private banner: string,
    sounds: string[] = []) {
    super(crew, job, host, [], music, ['click', 'ding', 'decline', ...sounds])
    const target = this.consolePoint
    this.display.width = 768
    this.display.height = 384
    this.screen.colorSpace = T.SRGBColorSpace
    const base = new T.Mesh(new T.BoxGeometry(2.32, 0.15, 0.79), new T.MeshStandardMaterial({ color: 0x203039 }))
    base.position.y = 0.88
    this.station.add(base)
    for (const x of [-0.88, 0.88]) {
      const leg = new T.Mesh(new T.BoxGeometry(0.13, 0.88, 0.61), base.material)
      leg.position.set(x, 0.44, 0)
      this.station.add(leg)
    }
    this.panel = new T.Mesh(new T.PlaneGeometry(2.2, 1.1), new T.MeshBasicMaterial({
      map: this.screen, side: T.DoubleSide, toneMapped: false,
    }))
    this.panel.position.set(0, 1.52, 0.22)
    this.station.add(this.panel)
    this.station.position.set(target.x, crew.city.ground(target), target.z)
    this.station.rotation.y = -(job.yaw ?? 0)
    this.set.add(this.station)
  }

  protected get consolePoint() { return offset(this.job, this.job.yaw ?? 0, 0, -1.3) }
  protected get approach() { return offset(this.consolePoint, this.job.yaw ?? 0, -1.25) }
  protected get stationPose() { return 'idle' }
  protected get working() { return true }
  protected get roaming() { return false }
  protected override get interactive() {
    return this.phase === 'walk' || (this.phase === 'work' && this.working)
  }

  override get spawn() {
    const from = offset(this.approach, this.job.yaw ?? 0, -3.6)
    return { ...from, yaw: bearing(from, this.approach) }
  }

  protected begin(progress: Progress) {
    this.phase = 'walk'
    this.saveStage(this.retryPrompt, () => this.resume(progress))
    this.company = progress.company ?? 'Your startup'
    this.hint = ''
    this.reset(progress)
    this.updateScreen('READY')
    this.block(this.consolePoint, 0.36, 1.1, (this.job.yaw ?? 0) + Math.PI / 2)
    this.block(this.job, 0.36)
    this.talk(this.intro)
  }

  // Failing at the workstation keeps Miles there instead of repeating the walk.
  protected resume(progress: Progress) {
    this.phase = 'work'
    this.hint = ''
    this.reset(progress)
    this.open()
  }

  private get near() { return distance(this.crew.runner.position, this.approach) < 0.84 }

  private get briefing() {
    return this.crew.sound.speaking && (this.phase === 'brief' || (this.phase === 'walk' && !this.near))
  }

  protected get task(): Objective {
    const title = this.job.name
    const prompt = this.briefing ? this.introPrompt : undefined
    if (this.phase === 'walk') return {
      title, goal: this.job.brief, destination: this.approach, direct: true, lift: 1,
      prompt: this.near ? this.usePrompt : prompt,
    }
    if (this.phase === 'outro' || this.crew.sound.speaking) return { title, goal: '', dialogue: true, prompt }
    return { title, ...this.work }
  }

  // Miles stands with his back to the follow camera, right in front of the
  // screen. Frame it from the side away from the host so all three stay clear.
  override camera(cam: T.PerspectiveCamera) {
    if (this.phase === 'walk' || this.status !== 'running') return false
    const yaw = this.job.yaw ?? 0, screen = this.consolePoint
    const host = (this.job.x - screen.x) * Math.cos(yaw) + (this.job.z - screen.z) * Math.sin(yaw)
    const side = host < 0 ? 1 : -1
    const floor = this.station.position.y
    return frameShot(cam, offset(screen, yaw, -2.9, 2.75 * side), floor + 1.78, offset(screen, yaw, -.3, -.05 * side), floor + 1.27,
      clamp(360 / Math.PI * Math.atan(.47 / cam.aspect), 38, 78))
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    if (this.briefing && this.skipIntro()) {
      this.clock = 0
      return
    }
    if (this.phase === 'walk') {
      this.walk(dt, this.approach)
      if (this.near && this.use) {
        this.phase = sound.speaking ? 'brief' : 'work'
        runner.travel(this.approach, bearing(this.approach, this.consolePoint))
        sound.play('click')
        this.clock = 0
        this.open()
      }
      return
    }
    if (this.phase !== 'work' || !this.roaming) this.face(dt, this.consolePoint, this.stationPose)
    if (!sound.speaking) {
      if (this.phase === 'brief') this.phase = 'work'
      if (this.phase === 'outro') this.finish()
      else this.interact(dt)
    }
  }

  protected paintScreen(draw: (ctx: CanvasRenderingContext2D) => void) {
    draw(this.display.getContext('2d')!)
    this.screen.needsUpdate = true
  }

  protected updateScreen(status: string) {
    this.paintScreen(ctx => this.drawScreen(ctx, status))
  }

  protected drawScreen(ctx: CanvasRenderingContext2D, status: string) {
    ctx.fillStyle = '#111b24'
    ctx.fillRect(0, 0, 768, 384)
    ctx.fillStyle = this.ink
    ctx.fillRect(0, 0, 768, 12)
    ctx.font = 'bold 30px monospace'
    ctx.fillText(this.company.toUpperCase(), 43, 75, 676)
    ctx.fillStyle = '#f5f5f2'
    ctx.font = 'bold 68px sans-serif'
    ctx.fillText(this.banner, 39, 181, 685)
    ctx.fillStyle = this.ink
    ctx.fillRect(43, 222, 682, 2)
    ctx.font = 'bold 37px monospace'
    ctx.fillText(status, 43, 298, 682)
  }

  protected talk(line: string) {
    const speaker = this.host[0].toUpperCase() + this.host.slice(1)
    this.crew.sound.say(spoken(speaker, line))
  }

  protected reject(hint: string) {
    this.mistake()
    this.hint = hint
    this.crew.sound.play('decline', 0.68)
  }

  protected rejectMove(hint: string, repeating: boolean) {
    const { controls } = this.crew
    if (hint !== this.hint || controls.swipe) return this.reject(hint)
    const tap = controls.pressed('KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight')
    if (!repeating || tap) this.mistake()
  }

  protected succeed(status: string, line: string) {
    this.phase = 'outro'
    this.updateScreen(status)
    this.crew.sound.play('ding')
    this.talk(line)
  }

  protected abstract get intro(): string
  protected abstract get work(): Omit<Objective, 'title'>
  protected abstract reset(progress: Progress): void
  protected abstract open(): void
  protected abstract interact(dt: number): void
}
