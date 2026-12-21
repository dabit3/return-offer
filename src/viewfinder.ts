// One crop for the lens, HUD brackets and the print, independent of screen shape.
export const printAspect = 1.65

export function inFrame(x: number, y = 0, z = 0) {
  return Math.abs(x) <= 1 && Math.abs(y) <= 1 && Math.abs(z) <= 1
}

export function viewfinderSize(width: number, height: number) {
  const w = Math.min(width * .84, height * .91)
  return { w, h: w / printAspect }
}

export function expose(world: HTMLCanvasElement, print: HTMLCanvasElement) {
  const { width, height } = world
  const { w, h } = viewfinderSize(width, height)
  print.width = 330
  print.height = print.width / printAspect
  print.getContext('2d')!.drawImage(world, (width - w) / 2, (height - h) / 2, w, h, 0, 0, print.width, print.height)
}
