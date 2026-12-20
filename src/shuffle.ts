// Draw every choice before reshuffling. On a refill, the previous choice
// can't be first, even when the random source always returns the same value.
export class Shuffle {
  private remaining: number[] = []
  private last = -1

  constructor(private size: number, private random = Math.random) {}

  // A walk-up pitch needs its introduction before the follow-up jokes.
  static pitch(size: number, first = 0) {
    const order = new Shuffle(size)
    order.refill(first)
    return order
  }

  private refill(first?: number) {
    const choices = Array.from({ length: this.size }, (_, i) => i)
    if (first !== undefined) this.remaining.push(...choices.splice(first, 1))
    if (this.last >= 0) choices.push(...choices.splice(this.last, 1))
    let available = choices.length
    if (this.last >= 0 && available > 1) available--
    while (available) {
      const index = Math.floor(this.random() * available)
      this.remaining.push(...choices.splice(index, 1))
      available = choices.length
    }
  }

  next() {
    if (!this.remaining.length) this.refill()
    this.last = this.remaining.shift()!
    return this.last
  }

  putBack(choice: number) {
    this.remaining.unshift(choice)
  }
}
