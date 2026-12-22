import { clamp } from './math'

export interface HeatLevel {
  readonly stars: 1 | 2 | 3 | 4 | 5
  readonly threshold: number
  readonly label: string
  readonly headline: string
}

export const heatLevels: readonly HeatLevel[] = [
  {
    stars: 1,
    threshold: 15,
    label: 'Subtweeted',
    headline: 'An anonymous founder posted a 14-tweet thread about your driving.',
  },
  {
    stars: 2,
    threshold: 35,
    label: 'HN Front Page',
    headline: 'Show HN: Reckless intern spotted near The Embarcadero (412 comments).',
  },
  {
    stars: 3,
    threshold: 55,
    label: 'TechCrunch Leak',
    headline: "Exclusive: Stealth founder's demo car nearly clips three robotaxis.",
  },
  {
    stars: 4,
    threshold: 75,
    label: 'All-In Segment',
    headline: "Besties debate whether your Marina sprint is 'founder mode' or a felony.",
  },
  {
    stars: 5,
    threshold: 92,
    label: 'Main Character of SF',
    headline: 'Every VC in Pacific Heights just subtweeted you. SEC has entered the chat.',
  },
] as const

export type HeatTrigger =
  | 'robotaxi-near-miss'
  | 'robotaxi-bump'
  | 'hill-jump'
  | 'stunt-jump'
  | 'rail-bell'
  | 'scooter-smash'
  | 'side-hustle-gate'

const triggerConfig: Record<HeatTrigger, { gain: number, cooldown: number }> = {
  'robotaxi-near-miss': { gain: 18, cooldown: 1.5 },
  'robotaxi-bump': { gain: 24, cooldown: 1.3 },
  'hill-jump': { gain: 20, cooldown: 2.2 },
  'stunt-jump': { gain: 22, cooldown: 0 },
  'rail-bell': { gain: 16, cooldown: 0.25 },
  'scooter-smash': { gain: 20, cooldown: 1.1 },
  'side-hustle-gate': { gain: 17, cooldown: 0.7 },
}

export const heatMax = 100
export const heatCalmDelay = 3.2
export const heatDecayPerSecond = 6.25
export const heatToastDuration = 5.6
export const heatGuideDuration = 12
export const heatGuide = 'Stars show press buzz from stunts and close calls. Lie low and they fade. They don’t change your pay or score.'
export const heatGuideShort = 'Stars are press buzz. Lie low and they fade.'

export interface HeatToast {
  readonly stars: 1 | 2 | 3 | 4 | 5
  readonly label: string
  readonly headline: string
  readonly alpha: number
}

export interface HeatDisplay {
  readonly stars: number
  readonly maxStars: 5
  readonly heat: number
  readonly label: string
  readonly pulse: number
  readonly cooling: boolean
  readonly toast?: HeatToast
  readonly guide?: string
}

export function starsForHeat(heat: number): number {
  let stars = 0
  for (const level of heatLevels) {
    if (heat >= level.threshold) stars = level.stars
  }
  return stars
}

export function heatLevelForStars(stars: number): HeatLevel | undefined {
  return heatLevels[stars - 1]
}

export class ViralityHeat {
  heat = 0
  stars = 0
  private clock = 0
  private calmFor = 0
  private pulse = 0
  private lastTrigger = new Map<HeatTrigger, number>()
  private toastLevel?: HeatLevel
  private toastRemaining = 0
  private guideRemaining = heatGuideDuration

  reset() {
    this.heat = 0
    this.stars = 0
    this.calmFor = 0
    this.pulse = 0
    this.toastLevel = undefined
    this.toastRemaining = 0
    this.lastTrigger.clear()
  }

  /**
   * Award heat for a free-roam chaotic action.
   * Returns the new star level (1..5) if stars escalated on this trigger, else 0.
   */
  stuntJump(meters: number) {
    this.trigger('stunt-jump', false, clamp((meters - 10) * 1.8, 0, 78))
  }

  trigger(kind: HeatTrigger, suppressed = false, bonus = 0): number {
    if (suppressed) return 0
    const { gain, cooldown } = triggerConfig[kind]
    const last = this.lastTrigger.get(kind)
    if (last !== undefined && this.clock - last < cooldown) return 0
    this.lastTrigger.set(kind, this.clock)
    const before = this.stars
    this.heat = clamp(this.heat + gain + bonus, 0, heatMax)
    this.calmFor = 0
    this.stars = starsForHeat(this.heat)
    if (this.stars > before) {
      const level = heatLevelForStars(this.stars)
      if (level) {
        this.toastLevel = level
        this.toastRemaining = heatToastDuration
        this.pulse = 1
      }
      return this.stars
    }
    if (this.stars > 0) this.pulse = Math.max(this.pulse, 0.45)
    return 0
  }

  update(dt: number, suppressed: boolean) {
    if (dt <= 0) return
    if (suppressed) return
    this.clock += dt
    this.pulse = Math.max(0, this.pulse - dt * 2.2)
    if (this.toastRemaining > 0) {
      this.toastRemaining = Math.max(0, this.toastRemaining - dt)
      if (this.toastRemaining === 0) this.toastLevel = undefined
    }
    if (this.stars > 0) this.guideRemaining = Math.max(0, this.guideRemaining - dt)
    if (this.heat <= 0) return
    this.calmFor += dt
    if (this.calmFor < heatCalmDelay) return
    this.heat = Math.max(0, this.heat - heatDecayPerSecond * dt)
    this.stars = starsForHeat(this.heat)
    if (this.stars === 0) {
      this.toastLevel = undefined
      this.toastRemaining = 0
    }
  }

  display(suppressed: boolean): HeatDisplay | undefined {
    if (suppressed || this.stars === 0) return undefined
    const level = heatLevelForStars(this.stars)
    if (!level) return undefined
    let toast: HeatToast | undefined
    if (this.toastLevel && this.toastRemaining > 0) {
      const fadeIn = clamp((heatToastDuration - this.toastRemaining) / 0.22, 0, 1)
      const fadeOut = clamp(this.toastRemaining / 0.55, 0, 1)
      toast = {
        stars: this.toastLevel.stars,
        label: this.toastLevel.label,
        headline: this.toastLevel.headline,
        alpha: Math.min(fadeIn, fadeOut),
      }
    }
    return {
      stars: this.stars,
      maxStars: 5,
      heat: this.heat,
      label: level.label,
      pulse: this.pulse,
      cooling: this.calmFor >= heatCalmDelay,
      toast,
      guide: this.guideRemaining > 0 ? heatGuide : undefined,
    }
  }
}
