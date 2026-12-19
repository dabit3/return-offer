export default async function run({ game, view, city, roadPose, offset, bearing, saveFrame, log }) {
  const road = city.streets.get('5691000')
  const start = roadPose(road, 48, road.halfWidth + 0.85)
  await game.travel({ id: 'street-life-check', type: 'place', name: road.name, ...start })
  const { runner, streetRiders, streetBanter, pedestrians, driving, collision } = game
  const step = (count = 1) => {
    for (let i = 0; i < count; i++) game.simulate(1 / 30)
  }
  const shot = async name => {
    const world = view.gl.domElement
    const canvas = document.createElement('canvas')
    canvas.width = world.width
    canvas.height = world.height
    const c = canvas.getContext('2d')
    c.drawImage(world, 0, 0)
    c.drawImage(game.hud.canvas, 0, 0, canvas.width, canvas.height)
    await saveFrame(name, canvas.toDataURL().split(',')[1])
  }
  const look = (from, at) => {
    runner.yaw = runner.yawView = bearing(from, at)
    runner.lastLook = 0
  }
  const walker = pedestrians.nearbySpeaker(() => 0)
  if (!walker) throw Error('No ambient pedestrian to overhear')
  const walkerAt = walker.actor.position
  const byWalker = offset(walkerAt, walker.actor.yaw, 4.8)
  runner.travel(byWalker, bearing(byWalker, walkerAt))
  game.time += 1.3
  step(2)
  if (!streetBanter.line || streetBanter.line.reaction) throw Error('No pedestrian chatter in range')
  await shot('overheard')
  log('heard', streetBanter.line.text)

  for (const kind of ['scooter', 'cyclist']) {
    await game.travel({ id: 'street-life-check', type: 'place', name: road.name, ...start })
    const rider = streetRiders.riders.find(rider => rider.kind === kind && rider.root.visible)
    if (!rider) throw Error('No active ' + kind)
    if (collision.objects.has(rider)) throw Error(kind + ' must not be a collision obstacle')
    const p = rider.root.position.clone()
    const yaw = -rider.root.rotation.y
    const at = offset(p, yaw, -3.7, -2.15)
    runner.travel(at, yaw)
    look(at, p)
    streetBanter.clear(game.time)
    step()
    await shot(kind)

    const car = driving.personal
    car.place(city, at, yaw)
    car.root.visible = true
    driving.enter(car)
    car.speed = 10.4
    step(2)
    if (streetBanter.line?.kind !== kind || !streetBanter.line.reaction || rider.flinch <= 0)
      throw Error('Close pass did not trigger the ' + kind + ' reaction: ' + streetBanter.line?.kind)
    await shot(kind + '-reaction')
    log('reacted', streetBanter.line.text)
    driving.clear()
  }
}
