export function installTwinDriftPilot() {
  window.makeTwinDriftPilot = (game) => {
    const roadIds = ['12768000', '12767000', '12765000', '12764000', '12763000']
    const course = [{ x: 327, z: 508.08, s: 0 }]
    const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
    for (const id of roadIds) {
      const road = game.city.streets.get(id)
      const first = id === roadIds[0] ? road.closest(course[0]).s : road.length
      for (let s = first - 1; s > 0; s -= 1) {
        const p = road.sample(s)
        course.push({ x: p.x, z: p.z, s: 0 })
      }
      course.push({ ...road.sample(0), s: 0 })
    }
    for (let i = 1; i < course.length; i++) {
      const a = course[i - 1], b = course[i]
      b.s = a.s + Math.hypot(b.x - a.x, b.z - a.z)
    }
    let index = 0
    let axis = 0
    let throttle = 0
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => {
      pad.axes[0] = axis ? Math.sign(axis) * (0.16 + 0.84 * Math.abs(axis)) : 0
      buttons[7].value = throttle > 0 ? 0.05 + 0.95 * throttle : 0
      buttons[6].value = throttle < 0 ? 0.05 - 0.95 * throttle : 0
      return [pad]
    } })
    return (finished) => {
      const car = game.driving.active
      if (!car || finished) {
        axis = throttle = 0
        return
      }
      const speed = Math.max(0, car.speed)
      let nearest = Infinity
      const end = Math.min(course.length - 1, index + 24)
      for (let i = Math.max(0, index - 6); i <= end; i++) {
        const { x, z } = course[i]
        const dist = Math.hypot(x - car.x, z - car.z)
        if (dist < nearest) {
          nearest = dist
          index = i
        }
      }
      const here = course[index].s
      let goal = index
      while (goal < course.length - 2 && course[goal].s < here + Math.max(6, speed * 0.58)) goal++
      const a = course[goal], b = course[goal + 1]
      const tangent = Math.atan2(b.x - a.x, a.z - b.z)
      const aim = Math.atan2(a.x + Math.cos(tangent) * 1.15 - car.x, car.z - a.z + Math.sin(tangent) * 1.15)
      const error = Math.atan2(Math.sin(aim - car.yaw), Math.cos(aim - car.yaw))
      axis = clamp(error * 3.6, -1, 1)

      let target = 30
      for (const [first, last, slow] of [[88, 146, 12.5], [174, 202, 18], [222, 249, 18], [345, 371, 18], [417, 442, 19]]) {
        if (here > last) continue
        target = Math.min(target, Math.sqrt(slow * slow + 15 * Math.max(0, first - here)))
      }
      throttle = speed > target + 0.8 ? -0.8 : clamp((target - speed) / 5 + 0.50, 0.27, 1)
    }
  }
}
