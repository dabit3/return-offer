import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import sharp from 'sharp'

// Long edges, in pixels. Preserve more texels for signs, eyes and materials
// seen at arm's length. Keep the survey data and the lawn coverage masks 1:1.
const limits: Record<string, number> = {
  shops: 2560, blocks: 2048, foundations: 1536, offices: 1152, utilities: 1152,
  interiors: 1536, foyers: 1024, apartments: 1024, branches: 1536, grove: 1536,
  patina: 1536, textiles: 1152, groundgrain: 1024, saltmarsh: 1024, seatads: 1536,
  walk: 1024, street: 1024, strands: 1024, pacific: 2048, peninsula: 1280, map: 2048,
}

async function resize(input: Buffer, limit: number, name = '') {
  const image = sharp(input)
  const { width, height, format } = await image.metadata()
  if (Math.max(width, height) <= limit) return input
  const scale = limit / Math.max(width, height)
  const w = Math.round(width * scale), h = Math.round(height * scale)
  let result = image.resize(w, h, { fit: 'fill', fastShrinkOnLoad: false })
  if (['shops', 'blocks', 'foundations', 'offices'].includes(name)) {
    // A façade's alpha encodes glass coverage, not opacity. Premultiplying
    // during filtering would bleed the windows into the surrounding paint.
    const rgb = await sharp(input).removeAlpha().raw().toBuffer()
    const mask = await sharp(input).extractChannel('alpha').resize(w, h, { fastShrinkOnLoad: false }).raw().toBuffer()
    result = sharp(rgb, { raw: { width, height, channels: 3 } }).resize(w, h)
      .joinChannel(mask, { raw: { width: w, height: h, channels: 1 } })
  }
  if (format === 'png') return result.png().toBuffer()
  return result.webp({ quality: 90, effort: 3 }).toBuffer()
}

interface Slice {
  buffer: number
  byteOffset?: number
  byteLength: number
}

interface Model {
  buffers: { byteLength: number }[]
  bufferViews: (Slice & { extensions?: { EXT_meshopt_compression?: Slice } })[]
  images: { bufferView: number, name?: string }[]
  skins?: unknown[]
}

function modelLimit(name: string, label: string, human: boolean) {
  if (/^ORM|^Image_1$/.test(label)) return 224
  if (/^normal|-n$/i.test(label)) return 320
  if (label.startsWith('Photographic')) return name === 'miles' ? 1280 : 896
  if (name === 'miles' || label === 'rooms' || label === 'exhibits') return 1024
  if (human || ['postcard', 'cliffhouse', 'warminghut', 'fortpoint', 'cable', 'bus', 'pcc', 'steering'].includes(name)) return 640
  return 448
}

const aligned = (size: number) => Math.ceil(size / 4) * 4

// Our GLBs have embedded WebP views and one binary chunk. Splice only those
// views so the compressed vertex streams, animations and bind poses stay exact.
async function mobileModel(file: Buffer, name: string) {
  const jsonEnd = 20 + file.readUInt32LE(12)
  const model: Model = JSON.parse(file.toString('utf8', 20, jsonEnd))
  const data = file.subarray(jsonEnd + 8)
  const images = model.images.map(image => ({
    view: model.bufferViews[image.bufferView],
    limit: modelLimit(name, image.name ?? '', !!model.skins),
  })).sort((a, b) => (a.view.byteOffset ?? 0) - (b.view.byteOffset ?? 0))
  const chunks: Buffer[] = []
  const shifts: { end: number, delta: number }[] = []
  let cursor = 0
  let delta = 0
  for (const { view, limit } of images) {
    const start = view.byteOffset ?? 0
    const end = start + view.byteLength
    if (view.buffer !== 0 || start < cursor || end > data.length) throw Error('Invalid image in ' + name)
    const bytes = await resize(data.subarray(start, end), limit)
    const padding = aligned(bytes.length) - bytes.length
    chunks.push(data.subarray(cursor, start), bytes, Buffer.alloc(padding))
    cursor = aligned(end)
    delta += bytes.length + padding - (cursor - start)
    shifts.push({ end: cursor, delta })
    view.byteLength = bytes.length
  }
  chunks.push(data.subarray(cursor))
  for (const view of model.bufferViews) {
    // Meshopt offsets address the encoded bytes. The matching fallback view
    // can reference a different buffer that exists only after decoding.
    for (const part of [view, view.extensions?.EXT_meshopt_compression]) {
      if (part?.buffer !== 0 || !part.byteOffset) continue
      const start = part.byteOffset
      part.byteOffset += shifts.findLast(shift => start >= shift.end)?.delta ?? 0
    }
  }
  const bin = Buffer.concat(chunks)
  model.buffers[0].byteLength = bin.length
  const json = Buffer.from(JSON.stringify(model))
  const header = Buffer.from(file.subarray(0, 20))
  const length = aligned(json.length)
  header.writeUInt32LE(28 + length + bin.length, 8)
  header.writeUInt32LE(length, 12)
  const binaryHeader = Buffer.from(file.subarray(jsonEnd, jsonEnd + 8))
  binaryHeader.writeUInt32LE(bin.length)
  return Buffer.concat([header, json, Buffer.alloc(length - json.length, 32), binaryHeader, bin])
}

export async function mobileAssets() {
  const modified = (await stat('tools/mobile.ts')).mtimeMs
  const pending: string[] = ['city/map.png', 'city/peninsula.webp']
  for (const dir of ['models', 'art', 'city']) {
    await mkdir('public/mobile/' + dir, { recursive: true })
    if (dir === 'city') continue
    for (const file of await readdir('public/' + dir)) {
      if (file !== 'cover.webp' && /\.(glb|webp)$/.test(file)) pending.push(dir + '/' + file)
    }
  }
  async function worker() {
    while (pending.length) {
      const file = pending.pop()!
      const source = 'public/' + file
      const target = 'public/mobile/' + file
      const cached = await stat(target).catch(() => null)
      if (cached && cached.mtimeMs >= Math.max(modified, (await stat(source)).mtimeMs)) continue
      const name = basename(file).split('.')[0]
      const input = await readFile(source)
      const output = file.endsWith('.glb')
        ? await mobileModel(input, name)
        : await resize(input, limits[name] ?? 640, name)
      const temporary = target + '.' + process.pid + '.tmp'
      await writeFile(temporary, output)
      await rename(temporary, target)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
}
