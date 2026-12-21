import type * as T from 'three'
import { theatreBlock } from './castro-block'
import type { City, StreetSection } from './city'
import { paintedSurface, SignBatch } from './scenery'

// The self-guided tour goes south on the west sidewalk, back north on
// the east. Keep that order and block, not exact plaque coordinates.
// https://rainbowhonorwalk.org/self-guided-tour/
function plaques(street: string, start: number, direction: number, names: string[]) {
  return names.map((name, j) => ({ name, street, direction, s: start + direction * j * 32 }))
}
const honorees = [
  ...plaques(theatreBlock, 60, 1, ['Jane Addams', 'James Baldwin', 'George Choy', 'Federico García Lorca']),
  ...plaques('3791000', 25, 1, ['Bob Ross', 'Allen Ginsberg', 'Keith Haring', 'Harry Hay', 'Christine Jorgensen']),
  ...plaques('3791000', 153, -1, ['Randy Shilts', 'Gertrude Stein', 'Sylvester', 'Alan Turing', 'Roger Casement']),
  ...plaques(theatreBlock, 156, -1, ['Tom Waddell', 'Oscar Wilde', 'Tennessee Williams', 'Virginia Woolf']),
]

function bronze() {
  const surface = paintedSurface(1536, 768, c => {
    for (const [i, { name }] of honorees.entries()) {
      c.save()
      c.translate(256 * (i % 6), 256 * Math.floor(i / 6))
      c.fillStyle = '#25231d'
      c.fillRect(0, 0, 256, 256)
      c.fillStyle = '#554434'
      c.fillRect(12, 12, 232, 232)
      c.strokeStyle = c.fillStyle = '#e4c895'
      c.lineWidth = 4
      c.strokeRect(10, 10, 236, 236)
      c.lineWidth = 1.5
      c.strokeRect(19, 19, 218, 218)
      c.textAlign = 'center'
      c.font = 'bold 15px monospace'
      c.fillText('RAINBOW HONOR WALK', 128, 51)
      c.font = 'bold 36px "Barlow Condensed", sans-serif'
      c.fillText(name.toUpperCase(), 128, 106, 195)
      c.font = 'bold 13px monospace'
      c.fillText('SAN FRANCISCO', 128, 222)
      for (let j = 0; j < 6; j++) {
        c.beginPath()
        c.arc(128, 194, 65 - j * 8, Math.PI, 2 * Math.PI)
        c.lineWidth = 5
        c.stroke()
      }
      c.restore()
    }
  })
  surface.metalness = .38
  surface.roughness = .58
  return surface
}

let material: T.MeshStandardMaterial | undefined

export function honorWalk(city: City, { road, start, end }: StreetSection, area: T.Group) {
  const faces = new SignBatch(6, 3)
  for (const [tile, { street, direction, s }] of honorees.entries()) {
    if (street !== road.id || s < start || s >= end) continue
    faces.face(tile, (x, y) => {
      const p = road.sample(s + direction * (y - .5), direction * (road.halfWidth + 2.14 + x - .5))
      return [p.x, city.ground(p) + .013, p.z]
    })
  }
  faces.build(area, () => material ??= bronze())
}
