import * as T from 'three'
import type { Character } from './assets'
import { clamp, damp, smoothstep } from './math'
import { fadeNear } from './near-fade'
import type { Sound } from './sound'

// Jaw opening and lip rounding. Negative rounding widens the corners.
const mouth: Record<string, [number, number]> = {
  X: [0, 0], A: [0, 0.06], B: [0.19, -0.17], C: [0.61, -0.12],
  D: [0.94, 0], E: [0.52, 0.41], F: [0.34, 0.92], G: [0.14, -0.08], H: [0.68, 0.05],
}

export class Face {
  private speaker: string
  private eyes = new T.Vector3()
  private lips = new T.Vector2()
  private brow = new T.Vector2()
  private reaction = new T.Vector2()
  concern = 0
  private gaze = new T.Vector2()
  private glance = Math.random()
  private blink = 0.8 + Math.random() * 3.1
  private glasses: boolean

  constructor(model: T.Object3D, name: Character, concernMap: T.Texture, role?: string) {
    this.reaction.y = name === 'casey' ? 0.25 : name === 'miles' ? 0.75 : 0
    this.speaker = role ?? (name === 'earl' ? 'Conductor' : name === 'juno' ? 'Vendor' : name[0].toUpperCase() + name.slice(1))
    this.glasses = ['blake', 'kyle', 'max', 'asha', 'otto', 'nik'].includes(name)
    model.traverse(node => {
      if (!(node instanceof T.SkinnedMesh) || node.material.name !== 'Face') return
      // Clones share the atlas, but two people in a crowd blink independently.
      node.material = node.material.clone()
      skin(node.material, name, this.eyes, this.lips, this.brow, this.reaction, concernMap)
    })
  }

  startle() {
    this.blink = 0
    this.concern = 1
  }

  relax() {
    this.reaction.x = this.concern = 0
  }

  animate(dt: number, sound: Pick<Sound, 'line' | 'mouthShape'> | undefined, look: number, down: number) {
    if (this.reaction.y) {
      const rate = this.concern > this.reaction.x ? 11 : 3.6
      this.reaction.x = damp(this.reaction.x, this.concern, rate, dt)
    }
    const speaking = sound?.line?.speaker === this.speaker
    const shape = speaking ? sound.mouthShape : 'X'
    const [open, round] = mouth[shape]
    this.lips.x = damp(this.lips.x, open, shape === 'A' ? 46 : 29, dt)
    this.lips.y = damp(this.lips.y, round, 23, dt)
    const question = speaking && sound.line?.text.endsWith('?')
    this.brow.x = damp(this.brow.x, (question ? 0.039 : 0) + open * 0.042, 8, dt)
    this.brow.y = damp(this.brow.y, speaking ? 0.026 : 0, 5, dt)
    if (this.glasses) {
      this.eyes.z = -1
      return
    }

    this.blink -= dt
    if (this.blink < -0.192) this.blink = 2.2 + Math.random() * 4.4
    this.eyes.z = smoothstep(0, 0.061, -this.blink) * smoothstep(0.19, 0.088, -this.blink)
    this.glance -= dt
    if (this.glance <= 0) {
      this.glance = 0.33 + Math.random() * 1.44
      this.gaze.set((Math.random() - 0.5) * 0.029, (Math.random() - 0.5) * 0.014)
    }
    this.eyes.x = damp(this.eyes.x, clamp(look * 0.15 + this.gaze.x, -0.049, 0.049), 44, dt)
    this.eyes.y = damp(this.eyes.y, clamp(down * 0.13 + this.gaze.y, -0.024, 0.032), 44, dt)
  }
}

// The atlas holds the head wrap, a portrait, and a narrow strip of eyelids
// and teeth. UV1 is aligned to the eyes and lip line in pupil-distance units.
function skin(material: T.MeshStandardMaterial, name: Character, eyes: T.Vector3, lips: T.Vector2, brow: T.Vector2,
  reaction: T.Vector2, concernMap: T.Texture) {
  if (name === 'kyle') material.customProgramCacheKey = () => 'kyle'
  material.onBeforeCompile = shader => {
    fadeNear(shader, name === 'miles')
    shader.uniforms.eyes = { value: eyes }
    shader.uniforms.lips = { value: lips }
    shader.uniforms.brow = { value: brow }
    shader.uniforms.reaction = { value: reaction }
    shader.uniforms.concernMap = { value: concernMap }
    shader.vertexShader = `
      #ifndef USE_UV1
        attribute vec2 uv1;
      #endif
      uniform vec2 lips;
      varying vec2 portrait;
      ${name === 'kyle' ? 'varying vec3 head;' : ''}
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      ${name === 'kyle' ? 'head = position;' : ''}
      portrait = uv1 * 2.5 - vec2(1.25, 0.823);
      transformed.yz -= color.b * lips.x * vec2(0.0104, 0.0021);
    `)
    shader.fragmentShader = `
      uniform vec3 eyes;
      uniform vec2 lips;
      uniform vec2 brow;
      uniform vec2 reaction;
      uniform sampler2D concernMap;
      varying vec2 portrait;
      ${name === 'kyle' ? 'varying vec3 head;' : ''}
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', `
        float coverage = vColor.r;
        vec2 p = portrait;
        float eyeX = abs(p.x) - 0.5;
        float eyeBand = 1.0 - smoothstep(0.14,0.25,abs(eyeX));
        float socket = eyeBand * (1.0 - smoothstep(0.04,0.085,abs(p.y)));
        p -= eyes.xy * socket;
        vec2 pupil = vec2(p.x - sign(p.x)*0.5, p.y);
        float eyeMoisture = coverage * socket * (eyes.z < 0.0 ? 0.0 : 1.0 - eyes.z);
        if (eyes.z >= 0.) {
          float browBand = (1.0 - smoothstep(0.08,0.24,abs(p.y+0.312))) *
            (1.0 - smoothstep(0.21,0.42,abs(eyeX)));
          p.y += browBand * (brow.x + sign(p.x)*brow.y*0.38);
          p.y += browBand * reaction.x * (0.008 - 0.081*eyeX);
          p.x += sign(p.x)*browBand * reaction.x * 0.026;
        }
        float corner = 1.0-smoothstep(0.04,0.29,length(vec2(abs(p.x)-0.396,p.y-1.02)));
        p.y -= corner*(brow.y+0.037*lips.y+0.085*reaction.x);
        float rounding = lips.y * (1.0-smoothstep(0.12,0.38,abs(p.y-1.04)));
        p.x *= 1.0 + 0.34*rounding*(1.0-smoothstep(0.29,0.62,abs(p.x)));
        float arch = 1.048 - min(0.041,0.273*p.x*p.x);
        float span = 0.367 - rounding*0.063;
        float bulge = max(0.0,1.0 - (p.x*p.x)/(span*span));
        float aperture = lips.x * bulge;
        float upper = arch - 0.054*aperture;
        float lower = arch + 0.153*aperture;
        float gap = max(lower - upper,0.002);
        float v = clamp((p.y-upper)/gap,0.0,1.0);
        float interior = smoothstep(-0.002,0.009,min(p.y-upper,lower-p.y)) * smoothstep(0.,0.045,aperture);
        // Stretch the cheeks a little while keeping the lips full.
        p.y += aperture * (0.054 - v*0.207) * (1.0-smoothstep(0.0,0.29,max(upper-p.y,p.y-lower)));
        vec3 detail = texture2D(map,vec2(0.75 + p.x*0.2,(p.y + 0.823)/3.0)).rgb;
        // Both portraits use the same lip line and pupil positions, so the
        // performance can change mid-syllable without a second mouth.
        if (reaction.x > 0.001) {
          vec2 uv = vec2(reaction.y + p.x*0.2, 1.0 - (p.y+0.823)*0.4);
          detail = mix(detail,texture2D(concernMap,uv).rgb,reaction.x);
        }
        if (eyes.z > 0.001 && abs(p.y)<0.19) {
          float lash = 0.047 - 0.55*eyeX*eyeX;
          float sweep = smoothstep(-0.14,0.01,lash - p.y - 0.21*(1.0-eyes.z));
          float closing = max(sweep,smoothstep(0.55,0.92,eyes.z));
          vec2 uv = vec2(0.25+portrait.x*0.2,(2.75+portrait.y+0.085*(1.0-eyes.z))/3.0);
          detail = mix(detail,texture2D(map,uv).rgb,closing*smoothstep(0.0,0.35,eyes.z));
        }
        if (interior > 0.0) {
          // Upper teeth stay fixed as the jaw opens. Reveal the tongue on
          // wider vowels, with a softer shadow at the corners of the mouth.
          float throat = v * mix(0.16,0.93,lips.x) * mix(0.54,1.0,v);
          vec2 uv = vec2(0.75+p.x/span*0.119,(5.009+throat)/6.0);
          vec3 teeth = texture2D(map,uv,-0.6).rgb;
          detail = mix(detail,teeth * (0.53+0.69*bulge) * (1.0-0.63*rounding),interior);
        }
        ${name === 'kyle' ? `// The sides of his head were scanned grey. Match them to his face.
        float shade = dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        float ashen = smoothstep(.012,.05,shade) * (1.-smoothstep(1.4,2.4,diffuseColor.r/max(diffuseColor.g,.001)));
        float frames = (1.-smoothstep(.009,.014,abs(head.y-.88-.2*head.z))) * smoothstep(.17,.23,shade);
        ashen *= (1.-frames) * (1.-smoothstep(.3,.42,shade));
        diffuseColor.rgb = mix(diffuseColor.rgb,shade*vec3(1.95,.78,.42),.8*ashen);` : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb,detail,coverage);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        // The oily centre of the face and the lower lip catch tighter
        // reflections than the temples, beard and dry cheek skin.
        float nose = (1.-smoothstep(0.12,0.37,abs(p.x))) *
          (1.-smoothstep(0.24,0.46,abs(p.y-0.32)));
        float lip = (1.-smoothstep(0.02,0.08,abs(p.y-1.135))) *
          (1.-smoothstep(0.21,0.37,abs(p.x)));
        roughnessFactor += coverage * (0.092 - 0.16*nose - 0.19*lip) - 0.22*eyeMoisture;
      `)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        float edge = 1.0 - clamp(dot(geometryViewDir,normal),0.0,1.0);
        float flesh = vColor.g;
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.16,0.14,0.125) * flesh;
        // Small sky reflections move over the iris as the view changes.
        vec2 glint = pupil + vec2(0.028,0.034) + normal.xy*vec2(0.03,-0.018);
        float spot = 1.0 - smoothstep(0.003,0.014+fwidth(pupil.x),length(glint));
        float shine = 1.0 - smoothstep(0.008,0.07,length(glint));
        reflectedLight.indirectSpecular += eyeMoisture * vec3(0.8,0.92,1.0) *
          (spot*0.51 + shine*0.046) * (1.0-smoothstep(0.012,0.046,fwidth(pupil.x)));
        #if NUM_SUN_LIGHTS == 1 && NUM_DIR_LIGHTS == 0
          // The portrait includes broad studio light. Retain the original
          // skin tones as the face turns into the late-afternoon sun.
          reflectedLight.directDiffuse *= mix(vec3(1.),vec3(0.61,0.66,0.75),flesh);
          reflectedLight.directSpecular *= 1.0-0.34*flesh;
          // Loose strands modelled into the hair catch a low sun behind the
          // head at a grazing angle, and each one glints as a bright speck.
          float behind = smoothstep(-0.3,0.4,-dot(geometryViewDir,directLight.direction)) * (1.0-coverage);
          float stray = smoothstep(0.04,0.4,length(fwidth(normal)));
          reflectedLight.directSpecular *= 1.0-0.97*behind;
          reflectedLight.directDiffuse *= 1.0-0.75*stray*behind;
          float angle = dot(normal,directLight.direction);
          float wrap = max(0.0,1.0 - abs(angle)*2.1);
          vec3 softness = vec3(0.042,0.021,0.015) * wrap * flesh;
          reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * softness;
          reflectedLight.directSpecular += edge*edge*edge * directLight.color * smoothstep(-0.1,0.35,angle)
            * 0.013*flesh * (1.0-0.6*behind);
        #endif
      `)
  }
}
