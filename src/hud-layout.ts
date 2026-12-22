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
