// Draw every choice before reshuffling, with a minimum gap across refills.
export class Shuffle {
  private remaining: number[] = []
  private recent: number[] = []

  constructor(private size: number, private random = Math.random, private gap = 1) {}

  // A walk-up pitch needs its introduction before the follow-up jokes.
  static pitch(size: number, first = 0) {
    const order = new Shuffle(size)
    order.refill(first)
    return order
  }

  private refill(first?: number) {
    const choices = Array.from({ length: this.size }, (_, i) => i).filter(i => !this.recent.includes(i))
    if (first !== undefined) this.remaining.push(...choices.splice(first, 1))
    // Each draw unlocks the oldest held-back choice from the last round.
    const available = choices.length
    choices.push(...this.recent)
    while (choices.length) {
      const index = Math.floor(this.random() * Math.min(available, choices.length))
      this.remaining.push(...choices.splice(index, 1))
    }
    this.recent = this.remaining.slice(Math.max(1, this.size - this.gap))
  }

  next() {
    if (!this.remaining.length) this.refill()
    return this.remaining.shift()!
  }

  putBack(choice: number) {
    this.remaining.unshift(choice)
  }
}
