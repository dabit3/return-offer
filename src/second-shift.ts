import type { PerspectiveCamera } from 'three'
import { Assignment, frameShot, stageClock, type Crew, type Objective } from './assignment'
import { clamp, distance, mix, offset, smoothstep, type Point } from './math'
import { buildPagerDeck, circuits, gate, rail, nextPosts } from './pager-deck'
import { retakes } from './retakes'
import type { Line } from './sound'
import { spoken } from './voice'

const wharf = { x: -1801.76, z: -5417.05, yaw: 0.481 }
const center = offset(wharf, wharf.yaw, 6, -1)
const across = wharf.yaw - Math.PI / 2
const point = (x: number, z: number) => offset(center, across, -z, x)
const overheadAt = 4.6
const deckView = {
  fixedYaw: across,
  // Slide along the faces of both rows, not into the gaps behind the terminals.
  constrain(x: number, z: number) {
    const dx = x - center.x, dz = z - center.z
    const c = Math.cos(across), s = Math.sin(across)
    const halfWidth = gate - 0.65, halfDepth = rail - 0.8
    return point(clamp(dx * c + dz * s, -halfWidth, halfWidth), clamp(dz * c - dx * s, -halfDepth, halfDepth))
  },
}
const posts = circuits.map(line => point(line.post, -rail))
const boxes = circuits.map(line => point(line.box, rail))

// Aim for the walkable face of a terminal, not the cable crossing or the back of the row.
function direction(from: Point, to: Point) {
  const dx = to.x - from.x, dz = to.z - from.z
  const right = dx * Math.cos(across) + dz * Math.sin(across)
  const down = dz * Math.cos(across) - dx * Math.sin(across)
  const vertical = Math.abs(down) > 1.3 ? down > 0 ? 'DOWN' : 'UP' : ''
  const horizontal = Math.abs(right) > 0.7 ? right > 0 ? 'RIGHT' : 'LEFT' : ''
  return [vertical, horizontal].filter(Boolean).join(' + ')
}

const windowSeconds = 45
const lines = [
  spoken('Priya', 'Dev’s been on call since March. He’s started naming the alerts. Unplug a pager, follow the red pulse to its box, and run that cable to someone else’s post. You’ve got forty-five seconds for all three.'),
  spoken('Priya', 'Now somebody always picks up when the server calls. My own mother gets voicemail. Next, a customer wants proof that we delete their data.'),
]

// Sentence breaks in the three recordings, in playback seconds. Retakes share the same cue ID.
const [second, third] = retakes[lines[0].audio] ?? []
const briefingPauses = new Map([
  [lines[0].text, [2.12, 4.2, 10.14]],
  [second, [2.16, 7.1, 10.16]],
  [third, [3.56, 5.2, 11.36]],
])

function briefingCaption(line: Line, time: number, heading: string) {
  const full = line.speaker + ': ' + line.text
  const pauses = briefingPauses.get(line.text)
  const sentences = full.split(/(?<=\.) /)
  if (!pauses || sentences.length !== pauses.length + 1) return { heading, text: full, progress: time / line.duration }
  const index = pauses.filter(at => time >= at).length
  const start = pauses[index - 1] ?? 0
  const end = pauses[index] ?? line.duration
  return { heading, text: sentences[index], progress: clamp((time - start) / (end - start), 0, 1) }
}

export class SecondShift extends Assignment {
  private phase: 'brief' | 'test' | 'trace' | 'carry' | 'outro' = 'brief'
  private deck?: ReturnType<typeof buildPagerDeck>
  private backups = circuits.map(() => -1)
  private lost = -1
  private left = windowSeconds

  constructor(crew: Crew) {
    super(crew, {
      id: 'secondshift', name: 'The Second Shift', area: 'Torpedo Wharf', type: 'story',
      ...wharf, payout: 0, result: 'On-call handoff accepted',
      brief: 'Unplug the pagers on Torpedo Wharf. Trace each lost alert and wire a backup.',
    }, 'priya', lines, 'incident', ['breaker', 'click', 'ding', 'decline'])
  }

  override get spawn() { return { ...point(circuits[0].post, 0), yaw: across } }

  protected begin() {
    this.phase = 'brief'
    this.backups.fill(-1)
    this.left = windowSeconds
    this.lost = -1
    if (!this.deck) {
      this.deck = buildPagerDeck()
      this.deck.root.position.set(center.x, this.crew.city.ground(center), center.z)
      this.deck.root.rotation.y = -across
      this.set.add(this.deck.root)
    }
    this.deck.refresh(this.backups, this.lost, false)
    this.closedDriveway = { ...center, yaw: across, radius: gate, halfLength: 3 }
    for (const post of posts) this.block(post, 0.36, 0.76, wharf.yaw)
    for (const box of boxes) this.block(box, 0.38, 0.85, wharf.yaw)
    for (const x of [-gate, gate]) this.block(point(x, 0), 0.09, 3, across)
    this.say(1)
  }

  private startAlert() {
    const { runner } = this.crew
    const { x, z } = runner.position
    const backups = [...this.backups]
    const left = stageClock(this.left, windowSeconds, 1 - this.covered / circuits.length)
    this.phase = 'test'
    this.saveStage('Retry alert ' + (this.covered + 1), () => {
      this.backups = [...backups]
      this.left = left
      this.lost = -1
      this.phase = 'test'
      runner.travel({ x, z }, across)
      this.deck!.refresh(this.backups, this.lost, false)
    })
  }

  private get nearby() {
    const targets = this.phase === 'trace' ? boxes : posts
    return targets.findIndex(p => distance(this.crew.runner.position, p) < 1.56)
  }

  private get covered() { return this.backups.filter(post => post >= 0).length }

  protected override get interactive() {
    return this.phase === 'test' || this.phase === 'trace' || this.phase === 'carry'
  }

  protected get task(): Objective {
    const title = this.job.name
    if (this.phase === 'brief') return {
      title, goal: 'Priya’s briefing', detail: 'Follow the red pulse to a lost alert.',
      prompt: this.introPrompt, actionOnly: true,
    }
    if (this.phase === 'outro') return { title, goal: '', dialogue: true }
    const near = this.nearby
    const target = circuits[near]
    const source = circuits[this.lost]
    const { controls, sound, runner } = this.crew
    let goal: string
    let cue: string
    let prompt: string | undefined
    if (this.phase === 'trace') {
      const column = source.box < 0 ? 'left' : source.box > 0 ? 'right' : 'center'
      goal = 'Take the ' + source.alert + ' cable · bottom ' + column
      if (near === this.lost) {
        prompt = 'Take ' + source.alert + ' cable'
        cue = source.owner + ' lost ' + source.alert + ' · take cable'
      } else {
        const move = direction(runner.position, boxes[this.lost])
        cue = target ? 'Not ' + target.alert + ' / ' + move + ' to ' + source.alert : move + ' / take ' + source.alert
      }
    } else {
      const { options, swap } = nextPosts(this.backups, this.lost)
      const names = options.map(i => circuits[i].owner).join(' or ')
      const closest = options.reduce((a, b) =>
        distance(runner.position, posts[a]) <= distance(runner.position, posts[b]) ? a : b)
      const move = direction(runner.position, posts[closest]) + ' to ' + circuits[closest].owner
      if (this.phase === 'test') {
        goal = this.covered ? this.covered + '/3 live · Unplug ' + names : 'Unplug an amber post.'
        if (target && this.backups[near] < 0) prompt = 'Unplug ' + target.owner
        cue = prompt ? 'Now ' + prompt : target ? target.owner + ' covered / ' + move :
          this.covered ? move + ' / unplug' : move +
            (controls.touch ? ' / drag left stick' : controls.gamepad ? ' / left stick' : ' / WASD or arrows')
      } else {
        goal = (swap ? 'Swap ' + source.alert + ' at ' : 'Run ' + source.alert + ' to ') + names
        cue = (swap ? 'Swap' : 'Patch') + ' / ' + move
        if (near === this.lost) cue = source.owner + ' offline / ' + move
        else if (target) {
          const occupied = this.backups.indexOf(near)
          if (occupied >= 0 && !swap) {
            cue = target.owner + ' full / ' + move
          } else if (occupied >= 0) {
            cue = target.owner + ' full / take ' + circuits[occupied].alert
            prompt = 'Swap ' + circuits[occupied].alert + ' for ' + source.alert
          } else {
            prompt = 'Patch ' + source.alert + ' to ' + target.owner
            cue = prompt
          }
        }
      }
    }
    const footer = (controls.touch || controls.gamepad) && controls.lowScreen
    const heading = this.phase === 'test' ? 'UNPLUG' : this.phase === 'trace' ? 'TRACE' : 'PATCH'
    return {
      title, goal, prompt, actionOnly: true, seconds: this.left, progress: this.covered / circuits.length,
      cue: {
        text: cue.toUpperCase(),
        warning: this.phase === 'trace' || (!!target && !prompt),
        footer,
        caption: footer && sound.line ? briefingCaption(sound.line, sound.lineTime, heading) : undefined,
      },
    }
  }

  protected play(dt: number) {
    const { runner, sound, controls } = this.crew
    this.deck!.animate(this.elapsed)
    if (this.phase === 'brief') {
      this.face(dt, this.job, 'idle')
      if (!sound.speaking || this.skipIntro() || this.clock >= overheadAt) {
        this.startAlert()
        this.contact.pose('idle')
      }
      return
    }
    if (this.phase === 'outro') {
      this.face(dt, this.job, 'idle')
      if (!sound.speaking) this.finish()
      return
    }

    runner.move(dt, controls, deckView)
    if (this.lost >= 0 || this.covered) this.left -= dt
    if (this.left <= 0) return this.fail('Shift ended. ' + this.covered + ' of 3 alerts had a backup.')
    if (!this.use) return
    const at = this.nearby
    if (at < 0) return
    this.clock = 0
    if (this.phase === 'trace' ? at !== this.lost : !nextPosts(this.backups, this.lost).options.includes(at)) {
      this.mistake()
      sound.play('decline', 0.65)
      return
    }
    if (this.phase === 'test') {
      this.lost = at
      this.phase = 'trace'
      sound.play('breaker', 0.7)
      sound.play('pager', 0.58)
    } else if (this.phase === 'trace') {
      this.phase = 'carry'
      sound.play('click')
    } else {
      // A reciprocal pair can leave only the failed post free. Give Miles the
      // displaced cable so even that wiring can be repaired without a restart.
      const displaced = this.backups.indexOf(at)
      this.backups[this.lost] = at
      this.lost = displaced
      if (displaced >= 0) {
        this.backups[displaced] = -1
        sound.play('pager', 0.58)
      } else {
        sound.play('ding')
        if (this.covered < circuits.length) this.startAlert()
        else {
          this.phase = 'outro'
          this.contact.pose('talk')
          this.say(2)
        }
      }
    }
    this.deck!.refresh(this.backups, this.lost, this.phase === 'carry')
  }

  override camera(cam: PerspectiveCamera) {
    if (!this.deck || this.status === 'ready') return false
    if (this.phase === 'carry') this.deck.hold(this.crew.runner.model.getObjectByName('RightHand')!)
    const y = this.deck.root.position.y
    const wide = this.phase === 'brief' ? smoothstep(1.5, overheadAt, this.clock) : 1
    const eye = point(mix(-4.5, 0, wide), mix(4.1, 8.3, wide))
    const focus = point(mix(-5.05, 0, wide), mix(0.6, 0, wide))
    const fov = Math.max(43, Math.atan(0.64 / cam.aspect) * 360 / Math.PI)
    return frameShot(cam, eye, y + mix(1.7, 7.9, wide), focus, y + mix(1.35, 0.65, wide), fov)
  }
}
