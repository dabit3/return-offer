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
  saveFrame,
}) {
  const { playerModels } = await import('/src/assets.ts')
  const { camera, gl } = view
  const start = roadPose(city.streets.get('9121000'), 55, 8.66)
  const p = offset(start, start.yaw, -0.15)
  const pos = offset(p, start.yaw, -0.01, -2.49)
  const y = city.ground(p)
  await game.travel({ id: 'gatecheck', type: 'place', name: 'Stride', ...p })
  runner.root.visible = false
  camera.fov = 21.4
  camera.position.set(pos.x, y + 0.18, pos.z)
  camera.lookAt(p.x, y + 0.15, p.z)
  camera.updateProjectionMatrix()
  const c = document.createElement('canvas')
  c.width = gl.domElement.width
  c.height = 120 * 9
  const pen = c.getContext('2d')
  for (const name of playerModels) {
    const actor = new Actor(assets, name)
    if (!actor.actions.has('walk')) continue
    view.scene.add(actor.root)
    const speed = 1.46
    actor.place(city, p, start.yaw)
    actor.pose('walk', 0)
    actor.locomotion(speed)
    const period = actor.current.getClip().duration / actor.current.timeScale
    const toe = actor.model.getObjectByName('LeftToeBase')
    const ankle = actor.model.getObjectByName('LeftFoot')
    const pos = actor.position.clone()
    const anchor = (b) => {
      b.getWorldPosition(pos)
      return [+((pos.project(camera).x * 0.5 + 0.5) * c.width).toFixed(1)]
    }
    let frames = []
    for (let i = -16; i <= 8; i++) {
      const f = 0.22 + i / 16
      const m = offset(p, start.yaw, (f - 0.5) * period * speed)
      actor.position.set(m.x, city.ground(m), m.z)
      if (i === -16) actor.current.time = (1 + f - 1 / 16) * actor.current.getClip().duration
      actor.animate(period / 16)
      if (i < 0) continue
      view.render()
      frames.push([+((1 + f) % 1).toFixed(3), ...anchor(toe), ...anchor(ankle)])
      const py = 120 * i
      pen.drawImage(gl.domElement, 0, gl.domElement.height * 0.5 - 27, c.width, 120, 0, py, c.width, 120)
      pen.fillStyle = '#55ffac80'
      for (let x = 0; x < c.width; x += 50) pen.fillRect(x, py, 1, 120)
      pen.fillStyle = '#ffffff'
      pen.font = 'bold 16px sans-serif'
      pen.fillText(name + ' · ' + i, 10, py + 24)
    }
    log(name, +period.toFixed(3), frames)
    await saveFrame(name, c.toDataURL().split(',')[1])
    actor.root.removeFromParent()
  }
  log('gl', gl.getContext().getError())
}
