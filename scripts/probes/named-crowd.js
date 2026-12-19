export default async function run({ game, view, log }) {
  const { pedestrians } = game
  const visible = () => pedestrians.walkers.filter((w) => w.actor.root.visible).map((w) => w.actor.name)
  const check = (flag, msg) => {
    if (!flag) throw Error(msg)
  }
  const checkCast = (cast, id) => {
    const names = visible()
    for (const name of cast) {
      check(!names.includes(name), 'duplicate ' + id + ' ' + name)
      check(pedestrians.reserved.has(name), 'not reserved ' + name)
    }
  }
  let runs = 0
  for (const m of game.assignments) {
    await game.travel(m.job)
    const id = m.job.id
    const extra = {
      labels: ['blake'],
      driver: ['blake'],
      alignment: ['blake', 'casey'],
      pitch: ['casey'],
      found: ['priya'],
    }
    const cast = [m.contact.name, ...(extra[id] || [])]
    check(game.active === m, id + ' inactive')
    checkCast(cast, id)
    for (let i = 0; i < 12; i++) {
      game.time += 0.56
      game.populate(0.56)
      checkCast(cast, id)
      runs++
    }
    log('cast', id, cast, 'walkers', visible().length)
    game.roam()
    game.populate(0)
    if (id === 'theft') {
      checkCast(['casey'], 'sidewalk')
      const impostor = pedestrians.walkers.find((w) => w.actor.name === 'casey')
      impostor.actor.root.visible = true
      impostor.actor.position.copy(m.contact.position)
      game.populate(0.016)
      checkCast(['casey'], 'approach')
    }
  }
  await game.travel(game.firstJob)
  check(pedestrians.reserved.size === 0, 'leaked')
  check(visible().includes('casey'), 'Casey missing after return')
  log('PASS', runs, view.gl.getContext().getError())
}
