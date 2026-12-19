export default async function run({ game, city, runner, coords, log }) {
  const T = await import('three')
  const spot = { x: -5554, z: -1123, yaw: Math.PI }
  await game.travel({ id: 'sole', ...spot, name: 'Ocean Beach', type: 'place' })
  const f = 60
  let walk = true,
    sprint = false
  const control = {
    forward: 1,
    side: 0,
    get sprint() {
      return sprint
    },
    down: () => walk,
    pressed: () => false,
  }
  const bone = (name) => runner.model.getObjectByName(name)
  const foot = ['Left', 'Right'].map((k) => [bone(k + 'Foot'), bone(k + 'ToeBase')])
  for (let i = 0; i < 6 * f; i++) {
    if (i === f * 2) walk = false
    if (i === f * 4) sprint = true
    let before = runner.footPhase
    runner.move(1 / f, control)
    runner.animate(1 / f)
    let phase = runner.footPhase
    if (phase < before) {
      log(
        runner.action,
        'at',
        i,
        't',
        (runner.current.time / runner.current.getClip().duration).toFixed(3),
        'phase',
        before.toFixed(3),
        phase.toFixed(3),
        'speed',
        runner.speed.toFixed(2),
        'x,z',
        coords(runner.position),
        'ankle,toe:',
        foot.map((pair) =>
          pair.map((node) => {
            const point = node.getWorldPosition(new T.Vector3())
            return [
              +(point.x - runner.position.x).toFixed(3),
              +(point.y - city.ground(point)).toFixed(3),
              +(point.z - runner.position.z).toFixed(3),
            ]
          }),
        ),
      )
    }
  }
}
