export default async function run({
  game,
  view,
  assets,
  city,
  career,
  controls,
  log,
  list,
  level,
  saveFrame,
}) {
  const gl = view.gl.getContext(),
    pixel = new Uint8Array(4)
  const flush = (n = 1) => {
    for (let j = 0; j < n; j++) game.simulate(1 / 60)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  }
  const bytes = (n) => +(n / 1048576).toFixed(1)
  const network = () => {
    const list = performance.getEntriesByType('resource')
    const sizes = {},
      names = {}
    for (const e of list) {
      const p = new URL(e.name).pathname
      const group = p.split('/')[1]
      sizes[group] = (sizes[group] || 0) + e.encodedBodySize
      names[p] = (names[p] || 0) + 1
    }
    log(
      'downloads',
      bytes(list.reduce((a, b) => a + b.encodedBodySize, 0)),
      Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, bytes(v)])),
    )
    for (const name of ['postcard', 'ficus', 'victoria', 'victorb', 'victorc', 'victord', 'baywindow']) {
      const n = names['/models/' + name + '.glb'] || names['/mobile/models/' + name + '.glb'] || 0
      if (n > 1 || (name.startsWith('vict') && n) || (name === 'baywindow' && n))
        throw Error(name + ' count ' + n)
      if (n > 0) log('models', name, n)
    }
  }
  const cpu = () => {
    const sizes = {},
      images = new Set()
    function record(source, group) {
      if (!source || images.has(source)) return
      images.add(source)
      sizes[group] = (sizes[group] || 0) + source.width * source.height * 4
    }
    record(assets.map, 'map')
    record(assets.region.image, 'maps')
    record(assets.peninsula.image, 'maps')
    for (const tex of Object.values(assets.textures)) record(tex.image, 'art')
    for (const model of Object.values(assets.models))
      model.scene.traverse((node) => {
        if (node.material)
          for (const tex of Object.values(node.material)) {
            if (tex?.isTexture)
              record(
                tex.image,
                /Face|Skin/.test(node.material.name) ? 'portrait' : node.isSkinnedMesh ? 'body' : 'models',
              )
          }
      })
    log(
      'decoded images',
      images.size,
      bytes(Object.values(sizes).reduce((a, b) => a + b, 0)),
      Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, bytes(v)])),
    )
  }
  log(
    'environment',
    view.scale,
    innerWidth,
    innerHeight,
    controls.touch,
    gl.drawingBufferWidth,
    gl.drawingBufferHeight,
    gl.getSupportedExtensions().filter((x) => /texture_comp|compressed_texture/.test(x)),
  )
  log('load', performance.now())
  cpu()
  network()
  for (const id of list.split(',')) {
    let place = career.places.find((p) => p.id === id)
    if (id === 'cliff') place = { x: -5611, z: -2044, yaw: -1.962, id, name: id, type: 'place' }
    if (id === 'surf') place = { x: -5557.62, z: -1114, yaw: -0.55, id, name: id, type: 'place' }
    if (id === 'terrace') place = { x: -5636.6215, z: -2080.27563, yaw: -2.73, id, name: id, type: 'place' }
    if (id === 'street')
      place = { ...roadPose(city.streets.get('9121000'), 50.2, 1.4), id, name: id, type: 'place' }
    if (id !== 'initial') await game.travel(place || game.assignments.find((a) => a.job.id === id).job)
    flush(30)
    await new Promise((r) => setTimeout(r, 35))
    flush(15)
    log('resident', id, { ...window.allocationReport(), gl: gl.getError() })
    if (level === 'capture') await saveFrame(id, gl.canvas.toDataURL().split(',')[1])
  }
  cpu()
  network()
}
