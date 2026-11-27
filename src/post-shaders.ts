// GLSL for the post chain in src/post.ts. Kept free of helper functions called from many sites
// where it matters (the D3D11 compiler behind ANGLE inlines every call); texture-like noise comes
// from the baked tile in noise-tex.ts.
import * as THREE from 'three';
import { TILT_BAND } from './lens-fx';

export const ECHO_ZOOM_MIN = 0.035;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

export const BLUR_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    dir: { value: new THREE.Vector2(1, 0) },
    strength: { value: 0 },
    band: { value: TILT_BAND },
    saturation: { value: 1 },
    contrast: { value: 1 },
  },
  vertexShader: VERTEX,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform vec2 dir;
    uniform float strength;
    uniform float band;
    uniform float saturation;
    uniform float contrast;
    varying vec2 vUv;
    const int TAPS = 7;
    // Linear-light mid grey: contrast pivots here so the overall exposure stays put.
    const float MID = 0.214;
    void main() {
      float y = abs(vUv.y * 2.0 - 1.0);
      float t = clamp((y - band) / (1.0 - band), 0.0, 1.0);
      float radius = strength * t * t * (3.0 - 2.0 * t) * resolution.y;
      vec2 stepUv = dir * (radius / float(TAPS)) / resolution;
      vec4 sum = vec4(0.0);
      float total = 0.0;
      for (int i = -TAPS; i <= TAPS; i++) {
        float x = float(i) / float(TAPS);
        float w = exp(-2.5 * x * x);
        sum += texture2D(tDiffuse, vUv + stepUv * float(i)) * w;
        total += w;
      }
      vec4 c = sum / total;
      float luma = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(luma), c.rgb, saturation);
      c.rgb = max(vec3(0.0), (c.rgb - MID) * contrast + MID);
      gl_FragColor = c;
    }`,
};

/**
 * The film grade. Runs after OutputPass on display values. `mono` turns it black and white
 * (the noir palettes), `amount` blends the whole grade over the untouched frame.
 */
export const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    tNoise: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    amount: { value: 0 },
    mono: { value: 1 },
    echo: { value: 0 },
    echoZoom: { value: ECHO_ZOOM_MIN },
    echoAngle: { value: 0 },
    selective: { value: 0 },
    seed: { value: 0 },
    halation: { value: 1 },
    halationFloor: { value: 0 },
    shoulder: { value: 0.9 },
    curve: { value: 1 },
    exposure: { value: 0 },
    saturation: { value: 1 },
    vignette: { value: 1 },
    flicker: { value: 1 },
    scratches: { value: 1 },
    grain: { value: 1 },
    grainSize: { value: 1.4 },
    paper: { value: 0 },
    aberration: { value: 0 },
    toneAmount: { value: 0 },
    toneShadow: { value: new THREE.Vector3(1, 1, 1) },
    toneHigh: { value: new THREE.Vector3(1, 1, 1) },
  },
  vertexShader: VERTEX,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tNoise;
    uniform vec2 resolution;
    uniform float amount;
    uniform float mono;
    uniform float echo;
    uniform float echoZoom;
    uniform float echoAngle;
    uniform float selective;
    uniform float seed;
    uniform float halation;
    uniform float halationFloor;
    uniform float shoulder;
    uniform float curve;
    uniform float exposure;
    uniform float saturation;
    uniform float vignette;
    uniform float flicker;
    uniform float scratches;
    uniform float grain;
    uniform float grainSize;
    uniform float paper;
    uniform float aberration;
    uniform float toneAmount;
    uniform vec3 toneShadow;
    uniform vec3 toneHigh;
    varying vec2 vUv;
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    float hash(vec2 p) {
      p = fract(p * vec2(443.897, 441.423));
      p += dot(p, p.yx + 19.19);
      return fract((p.x + p.y) * p.x);
    }
    float redness(vec3 c) {
      return smoothstep(0.18, 0.55, c.r - max(c.g, c.b));
    }
    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = src.rgb;
      vec2 aspectFix = vec2(resolution.x / resolution.y, 1.0);
      vec2 d = (vUv - 0.5) * aspectFix;

      // Lens fringing: red and blue land a little apart toward the corners.
      if (aberration > 0.001) {
        vec2 off = (vUv - 0.5) * dot(d, d) * aberration * 0.03;
        c.r = texture2D(tDiffuse, vUv + off).r;
        c.b = texture2D(tDiffuse, vUv - off).b;
      }
      float redMask = selective * redness(c);

      // Dual-radius film halation: tight inner bloom + wide soft mist around lamps and windows.
      vec3 glowInner = vec3(0.0);
      vec3 glowOuter = vec3(0.0);
      float redHalo = 0.0;
      if (halation > 0.001) {
        float pxScale = resolution.y / 720.0;
        vec2 r1 = vec2(5.5 * pxScale) / resolution;
        vec2 r2 = vec2(17.0 * pxScale) / resolution;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.7853982;
          vec2 dir = vec2(cos(a), sin(a));
          vec3 s1 = texture2D(tDiffuse, vUv + r1 * dir).rgb;
          vec3 s2 = texture2D(tDiffuse, vUv + r2 * dir).rgb;
          glowInner += max(vec3(0.0), s1 - (0.68 + halationFloor));
          glowOuter += max(vec3(0.0), s2 - (0.72 + halationFloor));
          if (selective > 0.5) {
            redHalo += redness(s1) * 0.65 + redness(s2) * 0.35;
          }
        }
      }
      c += (glowInner * 0.11 + glowOuter * 0.075) * halation;

      // Trippy beat ghost: enlarged AND slightly rotated copy of the frame laid over as light.
      vec2 centered = (vUv - 0.5) / (1.0 + echoZoom);
      float ca = cos(echoAngle);
      float sa = sin(echoAngle);
      vec2 rot = mat2(ca, -sa, sa, ca) * (centered * aspectFix);
      vec2 ghostUv = clamp(0.5 + rot / aspectFix, 0.001, 0.999);
      vec3 ghostCol = texture2D(tDiffuse, ghostUv).rgb;
      c = 1.0 - (1.0 - c) * (1.0 - ghostCol * echo);
      if (selective > 0.5) {
        redHalo += redness(ghostCol) * echo * 1.4;
      }

      // Exposure, then a highlight shoulder: bloom, halation, beams and the ghost can pile up past
      // white. Instead of a hard clip the brightest channel rolls off exponentially above the knee
      // (hue kept), so halos keep a gradient and lit shapes stay readable inside them.
      c *= exp2(exposure);
      float peak = max(c.r, max(c.g, c.b));
      if (peak > shoulder) {
        float room = 1.0 - shoulder;
        c *= (shoulder + room * (1.0 - exp(-(peak - shoulder) / room))) / peak;
      }

      // Black and white (or the colour saturation for colour palettes).
      float l = dot(c, LUMA);
      c = mix(mix(vec3(l), c, saturation), vec3(l), mono);

      // Silver-gelatin S-curve: deep velvety blacks and crisp luminous highlights.
      c = clamp(c, 0.0, 1.0);
      c = smoothstep(vec3(0.055 * curve), vec3(1.0 - 0.08 * curve), c);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.25 * curve);

      // Split tone: shadows and highlights take their own tint, brightness kept.
      float lt = dot(c, LUMA);
      vec3 tint = mix(toneShadow, toneHigh, smoothstep(0.0, 1.0, lt));
      vec3 toned = c * tint / max(dot(tint, LUMA), 0.001);
      c = mix(c, toned, toneAmount);

      // Subtle projector gate flicker.
      c *= 1.0 + 0.045 * flicker * (hash(vec2(seed, 3.1)) - 0.5);

      // Optical lens vignette: frames the action and deepens corner shadows.
      float vig = mix(1.0, smoothstep(1.18, 0.28, length(d)), clamp(0.58 * vignette, 0.0, 1.0));
      c *= vig;

      // Rare, fleeting vertical 35mm emulsion scratch.
      float scratchX = hash(vec2(floor(seed * 24.0), 9.7));
      float scratchDist = abs(vUv.x - scratchX) * resolution.x;
      float scratchOn = step(0.84, hash(vec2(floor(seed * 24.0), 4.3)));
      c += scratchOn * (1.0 - smoothstep(0.0, 1.2, scratchDist)) * 0.16 * scratches;

      // Paper / emulsion texture: fine tooth plus broad soft mottle, fixed to the frame.
      if (paper > 0.001) {
        vec2 a = vUv * aspectFix;
        float tooth = texture2D(tNoise, a * (resolution.y / 300.0)).a;
        float mottle = texture2D(tNoise, a * 1.7 + vec2(0.31, 0.17)).r;
        float fibre = texture2D(tNoise, a * 2.3).b;
        c *= 1.0 + paper * ((tooth - 0.5) * 0.34 + (mottle - 0.5) * 0.22 + (fibre - 0.5) * 0.1);
      }

      // Organic 35mm film grain: strongest in the mid tones, clean in deep shadows and pure white.
      float lg = dot(c, LUMA);
      float g = hash(floor(vUv * resolution / grainSize) + seed * 17.0) - 0.5;
      float grainAmt = g * 0.2 * grain * (1.0 - 0.72 * abs(lg * 2.0 - 1.0));
      c = clamp(c + grainAmt, 0.0, 1.0);

      if (selective > 0.5) {
        // Sin City selective crimson: scarf, neon and exit signs stay razor-red with a red bloom.
        vec3 crimson = vec3(
          clamp(src.r * 1.15 * vig + grainAmt * 0.5, 0.0, 1.0),
          clamp(src.g * 0.35 * vig, 0.0, 1.0),
          clamp(src.b * 0.35 * vig, 0.0, 1.0)
        );
        c = mix(c, crimson, clamp(redMask, 0.0, 1.0));
        c += vec3(0.24, 0.015, 0.025) * min(1.0, redHalo * 0.14) * vig * halation;
      }

      gl_FragColor = vec4(mix(src.rgb, clamp(c, 0.0, 1.0), amount), src.a);
    }`,
};

/** Ink bleed, pass 1: frame to ink density (a), keeping the frame itself in rgb. */
export const INK_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    tNoise: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    seed: { value: new THREE.Vector2(0, 0) },
    warp: { value: 7 },
    threshold: { value: 0.4 },
    softness: { value: 0.2 },
    granulation: { value: 0.6 },
  },
  vertexShader: VERTEX,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tNoise;
    uniform vec2 resolution;
    uniform vec2 seed;
    uniform float warp;
    uniform float threshold;
    uniform float softness;
    uniform float granulation;
    varying vec2 vUv;
    void main() {
      float k = min(resolution.x, resolution.y) / 1080.0;
      vec2 a = vUv * resolution / min(resolution.x, resolution.y);
      vec2 n = texture2D(tNoise, a * 1.3 + seed).rg - 0.5;
      vec3 c = texture2D(tDiffuse, vUv + n * 2.0 * warp * k / resolution).rgb;
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Two samples at right angles so the tile's grain direction does not streak the pigment.
      float g = texture2D(tNoise, a * 5.0 + seed * 0.5).a + texture2D(tNoise, vec2(a.y, -a.x) * 6.1 + seed.yx * 0.5).a;
      g = clamp((g - 1.0) * 1.4 + 0.5, 0.0, 1.0);
      // Granulation roughens the stroke edge; a big solid (night sky) stays a solid with a faint tooth,
      // instead of breaking into blotches.
      float d = 1.0 - smoothstep(threshold - softness, threshold + softness, lum + (g - 0.5) * granulation * 0.3);
      gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, clamp(d, 0.0, 1.0));
    }`,
};

/**
 * Ink bleed, pass 2: capillary bleed (a feathered dilation whose reach follows the paper fibres,
 * so stains grow fingers), wet-edge pooling and mottle, laid on toned paper, then blended over
 * the film frame by `amount`.
 */
export const BLEED_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    tNoise: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    seed: { value: new THREE.Vector2(0, 0) },
    amount: { value: 0 },
    radius: { value: 30 },
    paperColour: { value: new THREE.Vector3(0.93, 0.9, 0.83) },
    inkColour: { value: new THREE.Vector3(0.07, 0.065, 0.08) },
  },
  vertexShader: VERTEX,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tNoise;
    uniform vec2 resolution;
    uniform vec2 seed;
    uniform float amount;
    uniform float radius;
    uniform vec3 paperColour;
    uniform vec3 inkColour;
    varying vec2 vUv;
    const int TAPS = 24;
    void main() {
      float k = min(resolution.x, resolution.y) / 1080.0;
      vec2 a = vUv * resolution / min(resolution.x, resolution.y);
      vec4 c0 = texture2D(tDiffuse, vUv);
      vec4 nz = texture2D(tNoise, a * 1.7 + seed * 0.37);
      float fib = texture2D(tNoise, a * 2.3).b;
      float reach = radius * k * (0.25 + 1.6 * fib) * (0.6 + 0.8 * nz.r);
      float turn = nz.g * 6.2831853;
      float spread = 0.0;
      float far = 0.0;
      vec2 toInk = vec2(0.0);
      for (int i = 0; i < TAPS; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / float(TAPS));
        float ang = fi * 2.3999632 + turn;
        vec2 dir = vec2(cos(ang), sin(ang));
        float s = texture2D(tDiffuse, vUv + dir * r * reach / resolution).a;
        float v = s * (1.0 - r) * (1.0 - r);
        float isFar = smoothstep(0.2, 0.5, r);
        spread = max(spread, v * (1.0 - isFar));
        far = max(far, v * isFar);
        toInk += dir * r * s;
      }
      // Ink that travels far only lands on paper fibres: hair-thin fingers, not a soft haze.
      vec2 fdir = dot(toInk, toInk) > 1e-8 ? normalize(toInk) : vec2(1.0, 0.0);
      vec2 q = vec2(dot(a, fdir) * 1.2, dot(a, vec2(-fdir.y, fdir.x)) * 26.0);
      float fingers = smoothstep(0.52, 0.72, texture2D(tNoise, q + seed * 0.3).r);
      far *= max(fingers, smoothstep(0.1, 0.45, fib) * 0.7) * 1.3;
      float bled = max(c0.a, max(spread, far) * 0.9);
      float halo = max(bled - c0.a, 0.0);
      // Wet edge: pigment pools where the stroke edge dried first.
      vec2 px = vec2(1.5 * max(k, 0.67)) / resolution;
      float dx = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).a - texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).a;
      float dy = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).a - texture2D(tDiffuse, vUv - vec2(0.0, px.y)).a;
      float dens = bled - halo * 0.45 + length(vec2(dx, dy)) * 0.6 * smoothstep(0.02, 0.3, bled);
      // Mottle: an uneven ink film leaves soft paler patches inside solids.
      float cloud = texture2D(tNoise, a * 3.1 + vec2(0.37, 0.11)).r + texture2D(tNoise, vec2(-a.y, a.x) * 3.7 + vec2(0.71, 0.53)).g;
      cloud = clamp((cloud - 1.0) * 1.3 + 0.5, 0.0, 1.0);
      // Only half-tones mottle: near-solid ink stays solid, since against bright paper even a few
      // percent less density reads as a grey blotch.
      dens = clamp(dens * (1.0 - 0.14 * smoothstep(0.2, 1.0, cloud) * (1.0 - smoothstep(0.6, 0.92, dens))), 0.0, 1.0);
      float tooth = texture2D(tNoise, a * 4.0).a;
      vec3 paper = paperColour * (0.9 + 0.1 * tooth);
      vec3 col = paper * mix(vec3(1.0), inkColour, dens);
      gl_FragColor = vec4(mix(c0.rgb, col, amount), 1.0);
    }`,
};
