// Comic Print: one fullscreen pass that turns the frame into an animated comic panel.
// - Colour plates printed slightly out of register (red, green and blue read from offset spots, so
//   edges get coloured fringes like a cheap offset print). Off in the noir palettes, which print
//   in black ink but keep a strongly chromatic spot colour (Noir Red) in its hue.
// - Cel bands: luminance snapped to a few flat tones with short soft steps.
// - Halftone: every tone is printed as a lighter flat fill plus darker ink dots whose coverage
//   brings the average back to the original tone. Lights stay clean paper, mid tones get open
//   dots, darks get dots that merge and leave holes. Each colour plate has its own screen angle,
//   so colour palettes get a rosette of coloured dots; noir uses one black screen.
// - Diagonal hatching takes over from the dots in the deepest shadows, cross-hatched at the bottom.
// - Bold ink outlines from colour and luminance edges of the untouched frame.
// - Warm paper tint with a fine tooth from the baked noise tile.
import * as THREE from 'three';

/** Paper and ink at the defaults (display values). */
export const COMIC_PAPER = new THREE.Vector3(0.97, 0.94, 0.86);
export const COMIC_INK = new THREE.Vector3(0.06, 0.05, 0.08);

export const COMIC_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    tNoise: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    amount: { value: 0 },
    /** 1 for the noir palettes: one black screen and no plate offset. */
    mono: { value: 0 },
    /** Halftone cell in pixels at 1080p. */
    dotSize: { value: 7 },
    paper: { value: COMIC_PAPER.clone() },
    ink: { value: COMIC_INK.clone() },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tNoise;
    uniform vec2 resolution;
    uniform float amount;
    uniform float mono;
    uniform float dotSize;
    uniform vec3 paper;
    uniform vec3 ink;
    varying vec2 vUv;
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    const float BANDS = 4.0;
    const float TAU = 6.2831853;

    // Amplitude screen, 0 = paper, 1 = ink: dots grow, join into a checker, then leave holes.
    float screen(vec2 px, float angle, float cell, float cover) {
      float s = sin(angle);
      float c = cos(angle);
      vec2 q = mat2(c, -s, s, c) * px / cell;
      float f = 0.5 + 0.25 * (cos(TAU * q.x) + cos(TAU * q.y));
      float w = 1.1 / cell;
      float v = smoothstep(1.0 - cover - w, 1.0 - cover + w, f);
      return v * smoothstep(0.02, 0.06, cover);
    }

    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      float k = max(resolution.y / 1080.0, 0.5);
      vec2 px = vUv * resolution;
      float cell = max(dotSize * k, 2.5);

      // Plates out of register: a fixed small shift per plate, scaled with the dot.
      vec2 shift = vec2(0.32 * cell) / resolution;
      vec3 c = src.rgb;
      vec3 plates = vec3(
        texture2D(tDiffuse, vUv + shift * vec2(0.9, 0.45)).r,
        c.g,
        texture2D(tDiffuse, vUv - shift * vec2(0.6, -0.7)).b
      );
      c = clamp(mix(plates, c, mono), 0.0, 1.0);

      // Cel bands: snap luminance to band centres with a short soft step between bands.
      float l = dot(c, LUMA);
      float lb = clamp(l, 0.0, 0.999) * BANDS;
      float band = floor(lb);
      float lq = (band + 0.5 + smoothstep(0.88, 1.0, lb - band)) / BANDS;
      // Real lights stay white instead of dropping to the top band.
      lq = mix(lq, l, smoothstep(0.9, 0.97, l));
      vec3 hue = c / max(l, 0.002);
      // Noir keeps its one spot colour: only strongly chromatic pixels hold their hue.
      float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
      float grey = mono * (1.0 - smoothstep(0.22, 0.4, chroma));
      vec3 cel = mix(vec3(lq), clamp(hue * lq, 0.0, 1.0), 1.0 - grey);
      cel = clamp(mix(vec3(lq), cel, 1.0 + 0.3 * (1.0 - grey)), 0.0, 1.0);

      // Halftone: a lifted fill plus dark dots, averaging back to the cel tone.
      float lift = 0.34 * smoothstep(0.85, 0.28, lq);
      float fillL = min(lq + lift, 1.0);
      float dotL = lq * 0.22;
      float cover = clamp((fillL - lq) / max(fillL - dotL, 0.001), 0.0, 1.0);
      vec3 fill = clamp(cel * (fillL / max(lq, 0.002)), 0.0, 1.0);
      fill = mix(fill, vec3(fillL), grey);
      vec3 dotInk = mix(cel * 0.22, ink, 0.45 + 0.55 * grey);
      vec3 hit = vec3(
        screen(px, mix(0.2618, 0.7854, mono), cell, cover),
        screen(px, mix(1.309, 0.7854, mono), cell, cover),
        screen(px, mix(0.0, 0.7854, mono), cell, cover)
      );

      // Hatching in the deepest shadows: diagonal lines, crossed at the very bottom.
      float deep = smoothstep(0.2, 0.07, lq);
      float pitch = cell * 0.62;
      float d1 = abs(fract((px.x + px.y) * 0.7071 / pitch) - 0.5) * 2.0;
      float d2 = abs(fract((px.x - px.y) * 0.7071 / pitch) - 0.5) * 2.0;
      float lineW = 1.0 / pitch;
      float hatch = 1.0 - smoothstep(0.5 - lineW, 0.5 + lineW, d1);
      hatch = max(hatch, (1.0 - smoothstep(0.42 - lineW, 0.42 + lineW, d2)) * smoothstep(0.1, 0.04, lq));
      hit = mix(hit, vec3(hatch), deep);
      vec3 col = mix(fill, mix(dotInk, ink, deep), hit);

      // Bold ink outlines from the untouched frame: colour and luminance edges.
      vec2 o = vec2(max(1.6 * k, 1.0)) / resolution;
      vec3 tl = texture2D(tDiffuse, vUv + vec2(-o.x, o.y)).rgb;
      vec3 tc = texture2D(tDiffuse, vUv + vec2(0.0, o.y)).rgb;
      vec3 tr = texture2D(tDiffuse, vUv + vec2(o.x, o.y)).rgb;
      vec3 ml = texture2D(tDiffuse, vUv + vec2(-o.x, 0.0)).rgb;
      vec3 mr = texture2D(tDiffuse, vUv + vec2(o.x, 0.0)).rgb;
      vec3 bl = texture2D(tDiffuse, vUv + vec2(-o.x, -o.y)).rgb;
      vec3 bc = texture2D(tDiffuse, vUv + vec2(0.0, -o.y)).rgb;
      vec3 br = texture2D(tDiffuse, vUv + vec2(o.x, -o.y)).rgb;
      vec3 gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
      vec3 gy = (tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br);
      float grad = length(gx) + length(gy);
      float edge = smoothstep(0.35, 0.8, grad);
      col = mix(col, ink, edge * 0.92);

      // Paper: warm tint and a fine tooth fixed to the frame.
      vec2 a = vUv * vec2(resolution.x / resolution.y, 1.0);
      float tooth = texture2D(tNoise, a * (resolution.y / 260.0)).a;
      float mottle = texture2D(tNoise, a * 1.9 + vec2(0.29, 0.13)).r;
      col *= paper * (1.0 + (tooth - 0.5) * 0.12 + (mottle - 0.5) * 0.06);

      gl_FragColor = vec4(mix(src.rgb, clamp(col, 0.0, 1.0), amount), src.a);
    }`,
};
