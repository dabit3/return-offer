import * as T from 'three'

// Column and row extents in thousandths of each elevation, measured from
// the top left. Use the same measurements for the sills and the glass.
type Span = [number, number]
export const openings: Partial<Record<number, [columns: Span[], rows: Span[]]>> = {
  0: [[[104, 262], [283, 428], [570, 723], [741, 883]], [[77, 393], [564, 880]]],
  1: [[[85, 166], [342, 427], [586, 665], [837, 917]], [[119, 352], [629, 853]]],
  2: [[[144, 273], [437, 562], [727, 851]], [[152, 422], [575, 854]]],
  3: [[[225, 333], [360, 459], [543, 650], [680, 778]], [[153, 393], [634, 872]]],
  4: [[[69, 166], [311, 413], [595, 692], [844, 939]], [[119, 393], [636, 916]]],
  5: [[[126, 264], [433, 571], [732, 865]], [[108, 394], [570, 853]]],
  7: [[[146, 330], [668, 854]], [[104, 260], [424, 584], [735, 895]]],
  12: [[[88, 439], [559, 909]], [[118, 397], [548, 855]]],
  13: [[[158, 318], [675, 838]], [[110, 376], [595, 867]]],
  14: [[[154, 264], [448, 551], [735, 848]], [[123, 373], [630, 881]]],
  15: [[[164, 303], [693, 834]], [[148, 364], [631, 846]]],
  16: [[[67, 92], [137, 297], [335, 382], [631, 676], [704, 862], [901, 936]], [[206, 429], [573, 790]]],
  17: [[[79, 123], [166, 301], [355, 404], [605, 651], [694, 827], [875, 918]], [[145, 303], [441, 599]]],
  18: [[[31, 89], [143, 293], [711, 844], [891, 937]], [[155, 343], [540, 733]]],
  19: [[[113, 256], [413, 560], [730, 855]], [[172, 322], [432, 575]]],
  20: [[[82, 128], [170, 281], [346, 382], [610, 648], [701, 821], [871, 911]], [[161, 301], [474, 605]]],
  21: [[[131, 219], [333, 450], [578, 645]], [[84, 177], [444, 551]]],
  22: [[[55, 287], [320, 670], [697, 930]], [[95, 263], [400, 562]]],
  23: [[[270, 335], [387, 609], [680, 725]], [[130, 246], [359, 465], [580, 693]]],
  24: [[[110, 228], [435, 553], [773, 882]], [[179, 330]]],
  25: [[[124, 268], [419, 560], [732, 860]], [[176, 371]]],
  26: [[[103, 294], [317, 528], [555, 778], [802, 968]], [[110, 357], [493, 645]]],
  27: [[[117, 295], [402, 582], [714, 893]], [[194, 361], [486, 647]]],
  83: [[[103, 233], [279, 405], [589, 718], [761, 891]], [[122, 370], [627, 884]]],
  84: [[[158, 340], [663, 839]], [[124, 395], [614, 890]]],
  85: [[[100, 412], [598, 914]], [[47, 382], [535, 876]]],
  86: [[[177, 320], [675, 816]], [[62, 322], [593, 850]]],
  87: [[[136, 446], [560, 861]], [[151, 348], [656, 843]]],
  88: [[[172, 321], [670, 821]], [[163, 414], [643, 903]]],
}

// Each axis can be looked up independently. This keeps the two exact edges
// of a sash without allocating a full-resolution position map per building.
export function sashMap() {
  const data = new Float32Array(1000 * 40 * 4)
  for (const [key, layout] of Object.entries(openings)) {
    const tile = Number(key)
    const row = tile < 28 ? tile : tile - 83 + 34
    layout!.forEach((axis, index) => {
      for (const [a, b] of axis) {
        const start = index ? 1000 - b : a
        const end = index ? 1000 - a : b
        for (let i = start; i < end; i++) {
          const p = (row * 1000 + i) * 4 + index * 2
          data[p] = start / 1000
          data[p + 1] = end / 1000
        }
      }
    })
  }
  const map = new T.DataTexture(data, 1000, 40, T.RGBAFormat, T.FloatType)
  map.needsUpdate = true
  return map
}

export const apartmentGlass = `
  uniform sampler2D sashes, apartments;
  flat varying vec3 anchor;

  // Recess the sash behind the masonry. Looking sideways across a window
  // first reveals the jamb, then the side wall of the room behind it.
  vec4 upstairs(float index, vec2 st, vec3 ray, float distanceToPane, vec3 paint) {
    vec2 uv = fract(st);
    vec2 col = texelFetch(sashes, ivec2(uv.x * 1000., index), 0).rg;
    vec2 row = texelFetch(sashes, ivec2(uv.y * 1000., index), 0).ba;
    vec2 size = vec2(col.y-col.x, row.y-row.x) * room.xy;
    if (min(size.x, size.y) < .17) return vec4(0.);
    vec2 center = .5 * vec2(col.x+col.y, row.x+row.y);
    vec2 pane = (uv - center) * room.xy;
    vec2 tangent = vec2(facadeNormal.y, -facadeNormal.x);
    vec2 dir = vec2(dot(ray.xz,tangent),ray.y) / max(.04, -dot(ray.xz,facadeNormal));
    vec2 sash = pane + .115 * dir;
    vec2 margin = size * .5 - abs(sash);
    float edge = min(margin.x, margin.y);
    float fade = 1. - smoothstep(39., 94., distanceToPane);
    float feather = max(.004, distanceToPane * .0013);
    if (edge < -feather) return vec4(vec3(.011, .013, .016) + paint * .14, fade);

    // Seed each window from the building and its position in the repeat.
    // Reconstructing the seed per pixel from rounded world coordinates
    // would make the blinds flicker when the camera moves.
    vec2 id = (floor(st) + center) * room.xy;
    vec3 seed = fract((anchor + vec3(id.x * tangent.x,id.y,id.x * tangent.y)) * vec3(.1213,.1779,.1871));
    seed += dot(seed, seed.yzx + 31.32);
    vec3 variation = fract((seed.xxy + seed.yzz) * seed.zyx);
    bool studio = index == 0. || index == 12. || index == 36.;
    float apartment = floor(variation.x * (studio ? 4. : 8.)) + (studio ? 8. : 0.);
    vec2 span = max(vec2(3.7,3.16),size+vec2(.58,.62));
    vec2 bounds = (.5 * span - sign(dir) * sash) / max(abs(dir),vec2(.0001));
    float depth = min(min(bounds.x,bounds.y),4.3);
    vec2 inside = .5 + (sash + dir * depth) / (span * (1. + depth / 4.3));
    vec2 tile = vec2(mod(apartment,4.),2.-floor(apartment/4.));
    vec2 coord = (tile + .014 + clamp(inside,0.,1.) * .972) / vec2(4.,3.);
    float lod = max(0., log2(distanceToPane * .2));
    vec3 furniture = textureLod(apartments,coord,lod).rgb;
    vec3 color = furniture * (.11 + .52 * variation.z * variation.z);

    // A second plane holds half-lowered slatted blinds, slightly in front
    // of the furniture. Average out individual slats at long range.
    float slatY = sash.y + .075 * dir.y;
    float shade = mix(-.09,1.14,variation.y * variation.y);
    float blind = smoothstep(-feather,feather,slatY - (.5 - shade)*size.y);
    float slats = smoothstep(.04,.4,fract(slatY*24.)) * (1.-smoothstep(.77,.98,fract(slatY*24.)));
    vec3 cloth = mix(vec3(.114,.084,.06),vec3(.28,.265,.23),variation.z);
    float band = mix(slats, .67, smoothstep(7.,22.,distanceToPane));
    color = mix(color,cloth * (.48+.76*band),blind*.93);
    // Backlight the actual furniture and slats, not a solid rectangle
    // in front of the glass. Keep the circuit tied to the sash.
    float lamp = dusk * smoothstep(.28,.87,variation.x);
    vec3 glow = mix(vec3(1.,.34,.085),vec3(1.,.69,.35),variation.z);
    color = color * (1.-.74*dusk) + glow * lamp *
      mix(.067 + 2.6*furniture,cloth * (.36+1.64*band),blind*.89);
    color *= .35 + .65*smoothstep(0.,.14,edge);
    return vec4(color, fade * .9);
  }
`
