export default async function run({
  game,
  view,
  assets,
  city,
  runner,
  offset,
  roadPose,
  Actor,
  log,
  list,
  level,
  saveFrame,
}) {
  const { playerModels } = await import('/src/assets.ts')
  const lawn = game.assignments.find((m) => m.job.id === 'theft')
  const heights = []
  for (const road of city.streets.values()) {
    if (
      !/Filbert|Lombard|Powell|Jones|California|Hyde/.test(road.name) ||
      road.length < 63 ||
      road.sidewalk < 1.46
    )
      continue
    const side = road.halfWidth + road.sidewalk * 0.52
    const grade = (city.ground(roadPose(road, 20, side)) - city.ground(roadPose(road, 42, side))) / 22
    heights.push([road.id, road.name, grade, side])
  }
  heights.sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]))
  log('steep sidewalks', heights.slice(0, 5))
  const cases = [
    ['flat', '9121000', 0],
    ['up', heights[0][0], 1],
    ['down', heights[0][0], -1],
    ['park', '12125000', 0],
  ]
  const renderer = view.gl
  const { camera } = view
  const capture = async (title, p, yaw, orientation = -1, dist = 3.7, low = false) => {
    const heading = yaw + (orientation * Math.PI) / 2
    const pos = offset(p, heading, dist)
    camera.position.set(pos.x, p.y + (low ? 0.31 : 1.147), pos.z)
    camera.lookAt(p.x, p.y + (low ? 0.266 : 0.915), p.z)
    camera.fov = low ? 30 : 34
    camera.updateProjectionMatrix()
    view.render()
    await saveFrame(title, renderer.domElement.toDataURL().split(',')[1])
  }
  for (const [label, id, orientation] of cases) {
    const road = city.streets.get(id)
    const side = orientation ? heights[0][3] : road.halfWidth + 0.96
    const s = orientation ? 31 : 55
    const heading = orientation * Math.sign(heights[0][2]) > 0 ? Math.PI : 0
    const start = label === 'park' ? { ...lawn.drop, yaw: lawn.approach } : roadPose(road, s, side)
    const angle = start.yaw + heading
    log('street', label, id, start.x, start.z, side, angle)
    if (+level > 0) await game.travel({ id: 'feetcheck', type: 'place', ...start })
    runner.root.visible = false
    for (const name of playerModels.filter((n) => list === 'all' || list.split(',').includes(n))) {
      const actor = new Actor(assets, name)
      view.scene.add(actor.root)
      const body = actor.model.getObjectByName('Mesh_0') ?? actor.model.getObjectByName('char1')
      if (!body?.isSkinnedMesh) {
        log('skip', name)
        actor.root.removeFromParent()
        continue
      }
      const { skinIndex } = body.geometry.attributes
      const feet = ['Left', 'Right'].map((side) => {
        const joints = body.skeleton.bones
          .map((b, i) => ([side + 'Foot', side + 'ToeBase'].includes(b.name) ? i : -1))
          .filter((i) => i >= 0)
        const indices = []
        for (let i = 0; i < skinIndex.count; i++) if (joints.includes(skinIndex.getX(i))) indices.push(i)
        return indices
      })
      const pt = actor.position.clone(),
        hip = actor.model.getObjectByName('Hips')
      const f = (x) => +(x * 100).toFixed(2)
      for (const speed of [0, 1.46, 4.32, 7.92, -1]) {
        const mode =
          speed === -1
            ? 'talk'
            : speed === 0
              ? 'idle'
              : speed === 1.46
                ? 'walk'
                : speed === 4.32
                  ? 'jog'
                  : 'run'
        if (!actor.actions.has(mode)) continue
        actor.place(city, start, angle)
        actor.pose(mode, 0)
        if (speed > 0) actor.locomotion(speed)
        const duration = actor.current.getClip().duration / actor.current.timeScale
        const steps = speed <= 0 ? 105 : Math.ceil(duration * 60)
        const dt = Math.min(1 / 60, duration / steps)
        const frames = []
        let time = 0
        const counters = { air: 0, buried: 0 }
        for (let i = -steps; i < steps; i++) {
          const dist = Math.max(0, speed) * dt * i
          const p = offset(start, angle, dist)
          actor.position.set(p.x, city.ground(p), p.z)
          const t = performance.now()
          actor.animate(dt)
          time += performance.now() - t
          if (i < 0) continue
          actor.root.updateMatrixWorld(true)
          const heights = feet.map((indices) => {
            let lo = 10000
            for (const idx of indices) {
              body.getVertexPosition(idx, pt).applyMatrix4(body.matrixWorld)
              const gap = pt.y - city.ground(pt)
              if (gap < lo) lo = gap
            }
            return lo
          })
          const y = Math.min(...heights)
          if (y < -0.015) counters.buried++
          if (y > 0.015) counters.air++
          const x = hip.getWorldPosition(pt).y - actor.position.y
          frames.push([...heights.map(f), f(y), f(x)])
          if (
            +level > 0 &&
            ['miles', 'kyle', 'casey'].includes(name) &&
            [0, 0.26, 0.52, 0.73].some((r) => Math.floor(steps * r) === i)
          ) {
            const idx = String(i).padStart(3, '0')
            const sign = heading ? 1 : -1
            await capture(name + '-' + label + '-' + mode + '-' + idx, actor.position, angle, sign)
            if (mode === 'walk' || mode === 'idle')
              await capture(
                name + '-' + label + '-' + mode + '-low-' + idx,
                actor.position,
                angle,
                sign,
                1.35,
                true,
              )
          }
        }
        const ys = frames.map((x) => x[2]).sort((a, b) => a - b)
        const vs = frames.slice(1).map((r, i) => r[3] - frames[i][3])
        const accel = vs.slice(1).map((x, i) => Math.abs(x - vs[i]))
        log(
          label,
          name,
          mode,
          'cm',
          ...[0, 0.25, 0.5, 0.75, 1].map((p) => ys[Math.round(p * (ys.length - 1))]),
          'counts',
          steps,
          counters,
          'jitter',
          +Math.max(...accel).toFixed(2),
          'ms',
          +(time / (steps * 2)).toFixed(3),
        )
        if (name === 'miles')
          log(
            'curve',
            mode,
            frames.map((r) => r[2]),
          )
      }
      actor.root.removeFromParent()
    }
  }
  log('gl', renderer.getContext().getError())
}
