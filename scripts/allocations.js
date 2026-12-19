// Account for allocated vertex/index buffers and immutable texture storage.
// No per-frame GPU readbacks while measuring. Run separately to timing runs.
const proto = WebGL2RenderingContext.prototype
const original = (name, hook) => {
  const impl = proto[name]
  proto[name] = function (...args) {
    const out = impl.apply(this, args)
    hook(this, ...args)
    return out
  }
}
const sizes = new Map(),
  storage = new Map(),
  bound = new Map()
const formats = new Map(
  [
    ['R8', 1],
    ['RG8', 2],
    ['RGB8', 3],
    ['SRGB8', 3],
    ['RGBA8', 4],
    ['SRGB8_ALPHA8', 4],
    ['RGBA16F', 8],
    ['RGBA32F', 16],
    ['R16F', 2],
    ['RG16F', 4],
    ['RGB16F', 6],
    ['R32F', 4],
    ['RG32F', 8],
    ['DEPTH_COMPONENT16', 2],
    ['DEPTH_COMPONENT24', 4],
    ['DEPTH_COMPONENT32F', 4],
    ['DEPTH24_STENCIL8', 4],
    ['R11F_G11F_B10F', 4],
  ].map(([key, n]) => [proto[key], n]),
)
const unknown = new Set()
let active = proto.TEXTURE0
original('activeTexture', (_, unit) => {
  active = unit
})
original('bindBuffer', (_, target, object) => {
  bound.set(target, object)
})
original('bindTexture', (_, target, object) => {
  bound.set(target + active * 1e6, object)
})
original('deleteBuffer', (_, object) => sizes.delete(object))
original('deleteTexture', (_, object) => storage.delete(object))
original('bufferData', (gl, target, source, usage, start, len) => {
  if (target === gl.ARRAY_BUFFER || target === gl.ELEMENT_ARRAY_BUFFER)
    sizes.set(
      bound.get(target),
      len ? len * source.BYTES_PER_ELEMENT : typeof source === 'number' ? source : source.byteLength,
    )
})
for (const suffix of ['2D', '3D'])
  original('texStorage' + suffix, (gl, target, levels, format, w, h, d = 1) => {
    const n = formats.get(format) || 4
    if (!formats.has(format)) unknown.add(format)
    let total = 0
    for (let i = 0; i < levels; i++) {
      total += w * h * d * n * (target === gl.TEXTURE_CUBE_MAP ? 6 : 1)
      w = Math.max(1, w >> 1)
      h = Math.max(1, h >> 1)
      if (target === gl.TEXTURE_3D) d = Math.max(1, d >> 1)
    }
    storage.set(bound.get(target + active * 1e6), total)
  })
const sum = (m) => +([...m.values()].reduce((a, b) => a + b, 0) / 1048576).toFixed(1)
window.allocationReport = () => ({
  buffers: sizes.size,
  storage: storage.size,
  bufferMiB: sum(sizes),
  textureMiB: sum(storage),
  unknownFormats: Array.from(unknown),
})
