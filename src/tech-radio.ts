import type { Sound } from './sound'
import { Shuffle } from './shuffle'

export const bulletins = [
  { kind: 'Tech flash', audio: 'radio-news-demo', text: 'Breaking from North Beach: a startup raised forty million dollars to make meetings shorter. Its launch demo is running twenty minutes over.' },
  { kind: 'Paid hype', audio: 'radio-ad-fog', text: 'Meet Fog Plus, the first AI that summarizes Karl the Fog. Upgrade to Pro to see across the street.' },
  { kind: 'Robotaxi traffic', audio: 'radio-traffic-lombard', text: 'Robotaxi traffic: Lombard is backed up after three cars agreed to let each other go first. Human drivers are advised to enjoy the flowers.' },
  { kind: 'Tech flash', audio: 'radio-news-coffee', text: 'A North Beach cafe replaced its loyalty card with a token. Your tenth espresso is now subject to market conditions.' },
  { kind: 'Paid hype', audio: 'radio-ad-deck', text: 'This hour is brought to you by Deck Forever. Turn one bullet point into sixty slides before your investors can ask a follow-up question.' },
  { kind: 'Robotaxi traffic', audio: 'radio-traffic-pier', text: 'Waterfront update: a robotaxi at Pier thirty-nine yielded to a sea lion. The sea lion has accepted the ride and declined to tip.' },
  { kind: 'Tech flash', audio: 'radio-news-singularity', text: 'Flew to San Francisco to witness the singularity? It’s happening in Slack. As a guest, you can only see the lunch channel.' },
  { kind: 'Paid hype', audio: 'radio-ad-tip', text: 'Still broke on $400,000 a year at OpenAI? With TipSplit, pay your landlord’s $8,000 tip in four easy installments.' },
  { kind: 'Tech flash', audio: 'radio-news-arr', text: 'Remember the startup that multiplied one $10,000 sale by 365? It’s day two. The customer has asked them to stop calling.' },
] as const

type RadioAudio = Pick<Sound, 'load' | 'playRadio' | 'stopRadio'>

export class TechRadio {
  enabled = false
  private order = new Shuffle(bulletins.length)
  private index = this.order.next()
  private elapsed = 0
  private duration?: number

  constructor(private audio: RadioAudio) {}

  get bulletin() {
    return bulletins[this.index]
  }

  caption(limit: number) {
    const { text } = this.bulletin
    const position = text.length * this.elapsed / (this.duration ?? 10)
    let start = 0
    while (start + limit < text.length) {
      const end = text.lastIndexOf(' ', start + limit)
      if (end <= start) break
      if (position <= end) return text.slice(start, end)
      start = end + 1
    }
    return text.slice(start)
  }

  toggle(available: boolean) {
    if (!available) return
    if (this.enabled) this.clear()
    else {
      this.enabled = true
      void this.audio.load(bulletins.map(bulletin => bulletin.audio))
    }
  }

  clear() {
    if (this.enabled) this.index = this.order.next()
    this.enabled = false
    this.interrupt()
  }

  private interrupt() {
    this.audio.stopRadio()
    this.elapsed = 0
    this.duration = undefined
  }

  update(dt: number, available: boolean, interrupted: boolean) {
    if (!this.enabled) return
    if (!available) return this.clear()
    if (interrupted) {
      if (this.duration !== undefined) this.index = this.order.next()
      return this.interrupt()
    }
    if (this.duration === undefined) {
      this.duration = this.audio.playRadio(this.bulletin.audio)
      if (this.duration !== undefined) this.elapsed = 0
    }
    this.elapsed += dt
    if (this.elapsed < (this.duration ?? 10) + 1) return
    this.interrupt()
    this.index = this.order.next()
  }
}
