// Use the same start and inputs even across builds with different map stops.
export default async function run({
  game, view, city, runner, controls, collision, offset, roadPose, distance, level, list, saveFrame, log,
}) {
  const hill = (s, d) => offset({ x: 2750, z: -4675.125 }, 1.414, s, d)
  const grant = (s, d) => offset({ x: 3881.75, z: -3603.75 }, -.159, s, d)
  const road = (id, s, d) => roadPose(city.streets.get(id), s, d)
  // Position, travel heading, camera offset, pitch, stick, pan, third person.
  const routes = {
    garden: [hill(-60, -10.22), 1.414, .46, -.36, .78, -.21, true],
    vista: [hill(-57, -1.4), 1.414, .03, -.21, .63, -.04],
    climb: [hill(65, -10.3), 1.414 - Math.PI, -.42, .17, .72, -.13],
    pagoda: [grant(-29, 4.77), -.159, -.26, .24, .73, -.25],
    sing: [grant(20, 5.4), 2.983, .48, .26, .75, .22],
    castrowalk: [road('3790000', 51, -7.34), 3.068, -.16, .22, .91, -.13],
    doors: [road('3790000', 75, 9.2), 1.497, .05, .31, .2, .04],
    pride: [road('891000', 87.85, 6.5), 3.067, .38, -.26, .7, .15],
    honor: [road('3790000', 89.5, 8.24), 3.068, 0, -.87, .15, 0],
    clock: [road('6618000', 134, 8.46), undefined, .015, .23, .78, .23],
    landmark: [road('6618000', 136, -4.72), -.986, .15, .233, .59, -.01],
    blades: [road('2513000', 5, 1.2), -.92, .04, .345, .81, .055],
    mission: [road('9121000', 119, -9.7), undefined, -.26, .03, .73, -.14, true],
  }
  const [cases, mode] = list.split(':')
  view.resize(+level)
  for (const name of cases === 'all' ? Object.keys(routes) : cases.split(',')) {
    const [start, heading, look, pitch, speed, pan, third] = routes[name]
    const yaw = heading ?? start.yaw
    await game.travel({ ...start, yaw: yaw + look, pitch, id: 'walk', type: 'place', name })
    runner.firstPerson = !third
    const origin = runner.position.clone()
    let blocked = 0
    for (let i = 0; i < 72; i++) {
      const f = i / 71
      const angle = look + pan * f * f * (3 - 2 * f)
      controls.lookX = yaw + angle - runner.yawView
      controls.padForward = speed * Math.cos(angle)
      controls.padSide = -speed * Math.sin(angle)
      // Three seconds at 24 fps on a 60 Hz simulation clock.
      game.simulate((i === 0 ? 1 : i % 2 ? 2 : 3) / 60)
      controls.endFrame()
      if (collision.blocked(runner.position, .3)) blocked++
      if (mode === 'frames' || i === 0 || i === 36 || i === 71) {
        await saveFrame(name + '-' + String(i).padStart(3, '0'), view.gl.domElement.toDataURL().split(',')[1])
      }
    }
    log(name, 'start offset', distance(start, origin).toFixed(2), 'walked', distance(origin, runner.position).toFixed(2),
      'blocked frames', blocked, 'gl', view.gl.getContext().getError())
  }
}
