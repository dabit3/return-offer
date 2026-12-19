import { Twilight } from './twilight'

const moods = ['golden-hour', 'karl-fog', 'neon-dusk'] as const
export type Mood = typeof moods[number]
export const moodNames: Record<Mood, string> = {
  'golden-hour': 'Golden Hour',
  'karl-fog': 'Karl the Fog Roll-In',
  'neon-dusk': 'Neon Dusk',
}

const storageKey = 'return-offer-weather'

export class Weather {
  private readonly night = new Twilight()
  private readonly marine = new Twilight()
  private selected: Mood = 'golden-hour'
  readonly dusk = this.night.amount
  readonly fog = this.marine.amount

  constructor() {
    try {
      const saved = localStorage.getItem(storageKey)
      const mood = moods.find(mood => mood === saved)
      if (mood) {
        this.select(mood)
        this.update(3.2)
      }
    } catch { /* Weather is still available without storage. */ }
  }

  get mood() { return this.selected }

  private select(mood: Mood) {
    this.selected = mood
    this.night.enabled = mood === 'neon-dusk'
    this.marine.enabled = mood === 'karl-fog'
  }

  set(mood: Mood) {
    if (mood === this.selected) return
    this.select(mood)
    try { localStorage.setItem(storageKey, mood) } catch { /* Keep the in-game selection. */ }
  }

  cycle() {
    this.set(moods[(moods.indexOf(this.selected) + 1) % moods.length])
  }

  update(dt: number) {
    this.night.update(dt)
    this.marine.update(dt)
  }
}
