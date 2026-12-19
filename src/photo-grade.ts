const luma = [.2126, .7152, .0722]
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1]
const grayscale = [...luma, ...luma, ...luma]
const sepia = [.393, .769, .189, .349, .686, .168, .272, .534, .131]
const chroma = [-luma[0], -luma[1], 1 - luma[2], .143, .14, -.283, 1 - luma[0], -luma[1], -luma[2]]

export function gradePhotoPixels(pixels: Uint8ClampedArray, filter: string) {
  for (const [, name, value] of filter.matchAll(/([a-z-]+)\(([\d.]+)(?:deg)?\)/g)) {
    const amount = Number(value)
    let bias = 0
    let matrix: number[]
    if (name === 'brightness' || name === 'contrast') {
      matrix = identity.map(component => component * amount)
      if (name === 'contrast') bias = 127.5 * (1 - amount)
    } else if (name === 'hue-rotate') {
      const radians = amount * Math.PI / 180
      const cos = Math.cos(radians), sin = Math.sin(radians)
      matrix = grayscale.map((gray, i) => gray + (identity[i] - gray) * cos + chroma[i] * sin)
    } else {
      const saturation = name === 'saturate'
      const effect = saturation || name === 'grayscale' ? grayscale : sepia
      const mix = saturation ? 1 - amount : amount
      matrix = identity.map((component, i) => component + mix * (effect[i] - component))
    }
    const [rr, rg, rb, gr, gg, gb, br, bg, bb] = matrix
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
      pixels[i] = rr * r + rg * g + rb * b + bias
      pixels[i + 1] = gr * r + gg * g + gb * b + bias
      pixels[i + 2] = br * r + bg * g + bb * b + bias
    }
  }
}
