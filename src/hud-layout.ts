// Canvas maxWidth can distort the glyphs. Measure before drawing so switching
// choices never changes either the type size or the position of a row.
export function wrap(text: string, width: number, measure: (line: string) => number) {
  if (!text) return []
  if (measure(text) <= width) return [text]
  const lines = ['']
  const append = (part: string) => {
    const last = lines.at(-1)!
    if (last && measure((last + part).trimEnd()) > width) lines.push(part.trimStart())
    else lines[lines.length - 1] += part
  }
  for (const word of text.split(/(?<=[ -])/)) {
    if (measure(word.trimEnd()) <= width) append(word)
    else for (const letter of word) append(letter)
  }
  return lines.map(line => line.trimEnd()).filter(Boolean)
}

export function thumbSize(width: number, height: number) {
  return width < 380 && height < 235 ? Math.min(40, width / 8) : 0
}

export function hudLayout(width: number, height: number, scale: number) {
  const short = height <= 320
  const narrow = width <= 550
  const compact = height < 480 || narrow
  const tiny = height < 235
  const thumb = thumbSize(width, height)
  const edge = compact ? (thumb ? 4 : short ? 7 : 12) / scale : 32
  const unit = Math.max(thumb ? .94 : 1, (thumb ? Math.min(.65, width / 440) : short ? .67 : .78) / scale)
  return { short, tiny, narrow, compact, edge, unit, thumb }
}

// Keep the four rows of the wire board usable in landscape by changing the
// cell aspect ratio instead of scaling the entire panel to the shorter side.
export function wireLayout(width: number, height: number, scale: number) {
  const rail = height < 480
  const portrait = !rail && width < height
  const zoom = rail || portrait ? 1 : Math.max(.86, scale)
  const edge = rail ? 4 : portrait ? 10 : width * .056
  const right = rail ? (thumbSize(width, height) || 52) + 10 : edge
  const w = Math.min(476, (width - edge - right) / zoom)
  const h = Math.min(496, w * 1.14, (height - (rail ? 8 : 80)) / zoom)
  const x = portrait ? (width - w * zoom) / 2 : width - right - w * zoom
  const y = portrait ? height - h * zoom - 20 : (height - h * zoom) / 2 + (rail ? 0 : 21)
  const pad = Math.min(12, w * .025)
  const top = Math.max(31, h * .185)
  const step = Math.min(54, Math.max(25, h * .145))
  const bottom = h - step - pad
  const guide = Math.max(14, h * .085)
  return { x, y, zoom, w, h, pad, top, step, bottom, guide }
}
