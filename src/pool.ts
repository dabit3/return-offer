export async function runPool<Item>(
  items: readonly Item[],
  concurrency: number,
  worker: (item: Item) => Promise<void>,
) {
  let cursor = 0
  const runners = Math.max(1, Math.min(concurrency, items.length))
  await Promise.all(Array.from({ length: runners }, async () => {
    while (cursor < items.length) {
      const next = items[cursor++]
      await worker(next)
    }
  }))
}
