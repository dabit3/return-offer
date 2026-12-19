export default async function run({ city, distance, coords, log }) {
  let total = 0
  for (const block of city.blocks.values())
    for (const b of block.buildings) {
      const base = b.code === 4 && Math.hypot(b.x + 251, b.z - 528) < 80
      if (!base && b.code !== 2 && b.code !== 3) continue
      total++
      const c = city.ground(b)
      const angle = b.code === 2 ? 0.798 : b.code === 3 ? 0.15 : 0
      const pt = (x, z) => ({
        x: x * Math.cos(angle) + z * Math.sin(angle) + b.x,
        z: z * Math.cos(angle) - x * Math.sin(angle) + b.z,
      })
      const g = (x, z) => +city.ground(pt(x, z)).toFixed(2)
      const levels = []
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8
        const r = base ? 4 : 25
        levels.push(g(r * Math.cos(a), r * Math.sin(a)))
      }
      const nearby = city
        .nearby(b, 65)
        .flatMap((o) => o.buildings)
        .filter((item) => item !== b && distance(item, b) < (base ? 14 : 36))
        .map((k) => [...coords(k), k.code, k.height])
      log('landmark', coords(b), b.code, b.height, c.toFixed(2), levels, nearby)
      if (base) continue
      const data = []
      for (let v = -30; v <= 30; v += 10) data.push(Array.from({ length: 7 }, (_, i) => g(-30 + 10 * i, v)))
      log('grid', data)
    }
  log('count', total)
}
