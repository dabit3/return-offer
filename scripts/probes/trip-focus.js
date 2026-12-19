export default async function run({
  game,
  view,
  assets,
  city,
  collision,
  runner,
  traffic,
  sound,
  career,
  controls,
  distance,
  offset,
  Actor,
  coords,
  log,
  list,
}) {
  const { Robotaxi } = await import('/src/robotaxi.ts')
  const { touches } = await import('/src/collision.ts')
  const { signalColor } = await import('/src/city.ts')
  const { randomSource } = await import('/src/math.ts')
  const taxi = new Robotaxi({ city, assets, sound, collision, runner, controls }, traffic)
  const car = taxi.car
  const pedestrians = game.pedestrians
  Actor.prototype.animate = function () {}
  await game.travel(career.places.find((p) => p.id === 'meridian'))
  view.scene.add(car.root)
  let wins = 0
  const trials = Number(list) || 1
  const refs = game.house
  let pc = 0
  const seedfn = pedestrians.seed
  pedestrians.seed = () => {
    pc++
    return seedfn()
  }
  for (const trial of list.split(',')) {
    const [i, offsets] = trial.split(':').map(Number)
    pedestrians.seed = seedfn
    for (let n = pc; n < offsets; n++) seedfn()
    pc = offsets
    pedestrians.seed = () => {
      pc++
      return seedfn()
    }
    log('walker-iteration', i, pc)
    await new Promise((ok) => setTimeout(ok, 0))
    const seed = i * 37 + 406
    const dt = 1 / [30, 60, 17, 12][i % 4]
    let t = Number(((i * 5.531) % 93).toFixed(3))
    pedestrians.clear()
    traffic.clear()
    traffic.seed = randomSource(seed)
    taxi.reserve()
    runner.travel(refs.point(0, -2), refs.yaw)
    function tick(delta) {
      traffic.update(runner.position, runner.yawView, delta, t, false, undefined, pedestrians.inRoad)
      pedestrians.update(runner.position, delta, t, false)
    }
    tick(0)
    for (let j = 0; j < 6 / dt; j++) {
      tick(dt)
      t += dt
    }
    taxi.board()
    let time = 0,
      wait = 0,
      passed = false,
      max = 0,
      prev = -1,
      bumps = 0,
      people = 0
    const trip = taxi.trip
    let block = trip.street.id,
      changes = [],
      red = 0
    for (; time < 180; time += dt) {
      t += dt
      const d = trip.street,
        k = trip.sign > 0 ? 1 : 0
      const before = trip.s,
        cleared = trip.cleared
      const p = { x: car.x, z: car.z }
      const arrived = taxi.advance(dt, t, false)
      if (
        ((i === 481 && time > 65 && time < 87) || (time > 139 && time < 142)) &&
        Math.floor(time * 2) !== Math.floor((time - dt) * 2)
      ) {
        const close = Array.from(collision.objects)
          .filter((o) => o !== car && distance(o, car) < 19)
          .map((o) => [
            o.kind,
            coords(o),
            +o.speed?.toFixed(2),
            traffic.parked.includes(o) ? 'parked' : traffic.traversing.has(o) ? 'turn' : 'moving',
          ])
        const control = d.controls[k]
        for (const a of traffic.moving.filter(
          (a) => a.car.root.visible && distance(car, a.car) < 33 && a.wait > 5,
        )) {
          const v = a.car
          const p = offset(v, v.yaw, v.halfLength - v.radius)
          const bodies = Array.from(collision.objects)
            .filter((o) => o !== v && distance(o, v) < 16)
            .map((o) => [
              o.kind,
              coords(o),
              +o.yaw.toFixed(2),
              o.radius,
              o.halfLength,
              traffic.parked.includes(o),
            ])
          log(
            'jam',
            i,
            a.street.id,
            a.sign,
            a.s,
            a.next?.street.id,
            coords(v),
            v.yaw,
            traffic.avoid(a, runner.position, 10),
            coords(p),
            collision.scenery(p, v.radius * 0.95, 0),
            !!collision.building(p, v.radius * 0.95),
            bodies,
          )
        }
        log(
          'trace',
          i,
          time.toFixed(1),
          block,
          trip.s.toFixed(2),
          car.speed.toFixed(2),
          trip.wait.toFixed(1),
          control?.phase >= 0 ? signalColor(control.phase, t) : 'stop',
          traffic.traversing.has(car),
          close,
          pedestrians.inRoad
            .map((w) => w.position)
            .filter((p) => distance(p, car) < 14)
            .map(coords),
        )
      }
      if (
        d.controls[k]?.phase >= 0 &&
        !cleared &&
        trip.cleared &&
        signalColor(d.controls[k].phase, t) === 'red'
      )
        red++
      tick(dt)
      if (taxi.progress < prev - 0.0001) log('bad progress', prev, taxi.progress)
      prev = taxi.progress
      if (block !== trip.street.id) {
        block = trip.street.id
        changes.push(block + '@' + time.toFixed(1))
      }
      const speed = distance(p, car) / dt
      if (speed > 12 && speed > max + 0.5)
        log(
          'speed spike',
          i,
          block,
          before.toFixed(2),
          trip.s.toFixed(2),
          speed.toFixed(2),
          car.speed.toFixed(2),
        )
      max = Math.max(max, speed)
      wait = Math.max(wait, trip.wait)
      if (car.speed < 0.01 && trip.wait > 18 && trip.wait < 18 + dt) {
        const close = Array.from(collision.objects)
          .filter((o) => o !== car && distance(o, car) < 17)
          .map((o) => [o.kind, coords(o), +o.yaw.toFixed(3), +o.speed?.toFixed(2)])
        log(
          'waiting',
          i,
          block,
          before,
          coords(car),
          car.yaw,
          close,
          pedestrians.inRoad
            .map((w) => w.position)
            .filter((p) => distance(p, car) < 14)
            .map(coords),
        )
      }
      if (car.speed && !collision.fits(car, car, car.yaw)) bumps++
      for (const w of pedestrians.walkers)
        if (w.actor.root.visible && touches(w.actor.position, car, 0.193)) people++
      if (arrived) {
        passed = true
        wins++
        break
      }
    }
    taxi.exit(game.gym.yaw)
    log(
      'result',
      i,
      passed,
      changes,
      time.toFixed(1),
      wait.toFixed(2),
      max.toFixed(1),
      bumps,
      people,
      red,
      coords(runner.position),
      taxi.progress.toFixed(2),
    )
    taxi.clear()
    if (traffic.traversing.has(car) || collision.objects.has(car) || car.root.visible || traffic.dropoff)
      throw Error('cleanup failure ' + i)
  }
  log('success', wins, trials)
}
