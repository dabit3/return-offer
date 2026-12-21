import type * as T from 'three'
import type { City } from './city'
import type { Point } from './math'
import { paintedSurface, SignBatch, type Scenery, type XYZ } from './scenery'

// Painted lettering needs to survive on phones without a CJK font.
const lettering: Record<string, string> = {
  市: 'M43 8L52 18 M9 26H91 M50 28V93 M20 78V44H80V75Q80 83 68 78',
  場: 'M18 12V69 M5 34H32 M5 76L32 64 M42 39V11H83V39Z M42 25H83 M32 49H94 M50 49Q46 61 32 70 M45 61H89L86 84Q85 94 76 89 M58 63Q54 76 36 84 M73 63Q67 81 53 91',
  茶: 'M8 20H92 M31 7V30 M69 7V30 M51 28Q37 47 8 56 M49 29Q66 47 92 52 M23 62H77 M50 48V94 M35 72L15 88 M65 72L85 87',
  室: 'M45 7L54 15 M12 32L15 20H86L85 32 M27 35H73 M43 36L27 54L72 50 M59 41L77 58 M50 56V87 M23 69H77 M10 88H90',
  金: 'M51 6Q33 30 6 40 M50 8Q64 26 94 37 M30 39H70 M16 56H84 M50 39V88 M23 65L33 80 M77 65L66 80 M9 89H91',
  山: 'M14 33V88 M14 83H86 M86 33V88 M50 10V82',
  美: 'M32 7L39 17 M69 7L62 17 M16 23H84 M50 23V51 M22 37H78 M9 51H91 M13 65H87 M51 52Q47 84 10 92 M50 64Q64 86 90 91',
  食: 'M51 7Q31 28 7 37 M51 7Q71 27 93 35 M46 25L51 32 M26 89V37H73V62H26 M26 49H73 M26 89L49 81 M49 64Q62 84 89 90 M78 65L65 75',
}

const designs = [
  ['MARKET', '#185446', '市場'], ['TEA', '#942a1e', '茶室'], ['BAZAAR', '#87232b', '金山'], ['NOODLES', '#164846', '美食'],
  ['CAFE', '#1e5354'], ['TACOS', '#a13125'], ['LIQUOR', '#1d475e'], ['VINYL', '#673548'],
  ['BIKES', '#865320'], ['VINTAGE', '#6b3865'], ['BAKERY', '#4e492f'], ['BURRITOS', '#a84a29'],
  ['SUPPLY', '#213944'], ['WASH', '#247b82'], ['NOODLES', '#932727'],
]
const shopDesign: Record<number, number> = {
  29: 4, 31: 5, 32: 4, 33: 12, 34: 6, 48: 7, 49: 13, 51: 4, 52: 10, 56: 14, 59: 11, 60: 8,
}
const grantDesign: Record<number, number> = { 28: 0, 32: 1, 53: 2, 56: 3 }

function enamel() {
  const material = paintedSurface(1024, 2048, c => {
    for (const [i, [name, paint, script]] of designs.entries()) {
      c.save()
      c.translate(i % 4 * 256, Math.floor(i / 4) * 512)
      c.fillStyle = paint
      c.fillRect(0, 0, 256, 512)
      c.strokeStyle = c.fillStyle = script ? '#ffcc69' : '#fff2cb'
      c.lineWidth = 5
      c.strokeRect(16, 13, 224, 486)
      c.lineWidth = 2
      c.strokeRect(24, 19, 208, 474)
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      if (script) {
        for (const [j, glyph] of [...script].entries()) {
          c.save()
          c.translate(25, 25 + 192 * j)
          c.scale(2.05, 1.93)
          c.lineWidth = 5.6
          c.lineCap = 'square'
          c.stroke(new Path2D(lettering[glyph]))
          c.restore()
        }
        c.font = 'bold 51px "Barlow Condensed", sans-serif'
        c.fillText(name, 128, 448, 186)
      } else {
        const pitch = 442 / name.length
        c.font = 'bold ' + pitch * 1.29 + 'px "Barlow Condensed", sans-serif'
        c.translate(128, 258)
        c.scale(1.52, 1)
        for (const [j, letter] of [...name].entries()) c.fillText(letter, 0, pitch * (j + .5) - 221, 112)
      }
      c.restore()
    }
    // The final tile is the square, enamel dial above 1500 Haight.
    c.translate(896, 1792)
    c.scale(1, 2)
    c.fillStyle = '#fbeccc'
    c.fillRect(-128, -128, 256, 256)
    c.fillStyle = '#22221c'
    c.font = 'bold 27px "Barlow Condensed", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (let i = 1; i <= 12; i++) {
      const angle = i * Math.PI / 6
      c.fillText(String(i), Math.sin(angle) * 101, -Math.cos(angle) * 101)
      c.save()
      c.rotate(angle)
      c.fillRect(-2, -81, 4, i % 3 ? 8 : 15)
      c.restore()
    }
  })
  material.emissiveMap = material.map
  material.emissive.setScalar(.32)
  return material
}

const corridors = ['6391000', '6392000', '6393000', '3790000', '3791000',
  '9120000', '9121000', '6617000', '6618000', '6619000']

// Keep the blades off side streets and away from oblique party walls.
export function shopStreet(city: City, p: Point, yaw: number) {
  for (const id of corridors) {
    const road = city.streets.get(id)
    if (!road || Math.abs(p.x - road.points[0].x) + Math.abs(p.z - road.points[0].z) > road.length * 1.5 + 20) continue
    const { s, distance } = road.closest(p)
    if (s < 4 || s > road.length - 4 || distance > road.halfWidth + 6.3) continue
    const center = road.sample(s)
    if ((center.x - p.x) * Math.sin(yaw) + (center.z - p.z) * Math.cos(yaw) > .94 * distance) return road.name
  }
}

let finish: T.MeshStandardMaterial | undefined

// Letter both sides separately, then draw all the faces in one block batch.
export class ShopSigns {
  private faces = new SignBatch(4, 4)

  dial(face: (x: number, y: number, depth: number) => XYZ) {
    this.faces.face(15, (x, y) => face((x - .5) * 1.52, (y - .5) * 1.52, .175))
  }

  add(parts: Scenery, street: string, a: T.Vector2, b: T.Vector2, yaw: number, tile: number,
    base: number, top: number, gallery: boolean) {
    const grant = street === 'Grant Ave'
    const design = street === 'Haight St' && tile === 37 ? 9 : (grant ? grantDesign[tile] : undefined) ?? shopDesign[tile]
    if (design === undefined || top < base + 1.82) return
    const width = grant && !gallery ? 1.03 : .79
    const height = Math.min(top - base - .29, grant && !gallery ? 3.55 : 2.52)
    const start = a.clone().lerp(b, .13)
    const dx = Math.cos(yaw), dz = -Math.sin(yaw)
    const at = (u: number, h: number, d: number): XYZ => [start.x + u * dx - d * dz, base + h, start.y + u * dz + d * dx]
    const inset = gallery ? 1.29 : grant ? .67 : .29
    const edge = inset + width
    for (const h of [.19, height - .19]) {
      parts.box(at(0, h, inset / 2), [.095, .093, inset + .17], 0x343635, yaw)
      parts.box(at(0, h, .06), [.22, .32, .17], 0x43423f, yaw)
    }
    parts.box(at(0, height / 2, inset + width / 2), [.158, height + .085, width + .08], 0x383637, yaw)
    for (const side of [-1, 1]) {
      this.faces.face(design, (x, y) => {
        const depth = side > 0 ? edge - width * x : inset + width * x
        return at(side * .082, y * height, depth)
      })
      parts.box(at(side * .062, height / 2, edge + .048), [.026, height, .022], 0xe5b468, yaw)
    }
  }

  build(group: T.Group) {
    this.faces.build(group, () => finish ??= enamel())
  }
}
