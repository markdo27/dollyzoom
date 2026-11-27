// Cinematic light pass. Runs on the linear frame (before bloom and OutputPass):
// - Bright practicals (lamps, neon, signs: the only things at or above white) are pulled out at
//   a quarter of the width and half the height, then smeared sideways in three passes of growing
//   stride into a thin anamorphic streak, slightly blue like a coated anamorphic lens.
// - A soft flare glow sampled from the same bright buffer on two rings around each pixel.
// - A filmic tone curve in display terms: a gentle S, a slight cool black lift, a highlight
//   shoulder so neon keeps its hue instead of clipping to flat white, and a light vignette.
// `tone` scales only the curve: the noir and colour grades already carry their own.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** Linear level where practicals start to streak (white lights sit at 1, pale walls below 0.93). */
const BRIGHT_THRESHOLD = 0.95;
const BRIGHT_KNEE = 0.12;
/** Stride of each streak pass, in low-res texels. */
const STREAK_STRIDES = [1, 3.2, 9] as const;
/** Low-res buffer: share of the frame width and height. */
const LOW_W = 4;
const LOW_H = 2;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const BRIGHT_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 texel;
  uniform float threshold;
  uniform float knee;
  varying vec2 vUv;
  void main() {
    vec3 c = vec3(0.0);
    c += texture2D(tDiffuse, vUv + texel * vec2(-1.0, -0.5)).rgb;
    c += texture2D(tDiffuse, vUv + texel * vec2(1.0, -0.5)).rgb;
    c += texture2D(tDiffuse, vUv + texel * vec2(-1.0, 0.5)).rgb;
    c += texture2D(tDiffuse, vUv + texel * vec2(1.0, 0.5)).rgb;
    c *= 0.25;
    float peak = max(c.r, max(c.g, c.b));
    float w = smoothstep(threshold, threshold + knee, peak);
    gl_FragColor = vec4(min(c * w, vec3(4.0)), 1.0);
  }`;

const STREAK_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 texel;
  uniform float stride;
  varying vec2 vUv;
  const int TAPS = 7;
  void main() {
    vec3 sum = texture2D(tDiffuse, vUv).rgb;
    float total = 1.0;
    for (int i = 1; i <= TAPS; i++) {
      float w = pow(0.8, float(i));
      vec2 d = vec2(texel.x * stride * float(i), 0.0);
      sum += (texture2D(tDiffuse, vUv + d).rgb + texture2D(tDiffuse, vUv - d).rgb) * w;
      total += 2.0 * w;
    }
    gl_FragColor = vec4(sum / total, 1.0);
  }`;

const COMPOSITE_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tBright;
  uniform sampler2D tStreak;
  uniform vec2 resolution;
  uniform float streak;
  uniform float glow;
  uniform float tone;
  varying vec2 vUv;
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  const vec3 STREAK_TINT = vec3(0.62, 0.8, 1.0);
  const vec3 LIFT = vec3(0.016, 0.022, 0.034);
  void main() {
    vec4 src = texture2D(tDiffuse, vUv);
    vec3 c = src.rgb;
    float pxScale = resolution.y / 1080.0;

    // Soft flare: two rings of bright samples.
    vec3 g = vec3(0.0);
    vec2 r1 = vec2(14.0 * pxScale) / resolution;
    vec2 r2 = vec2(38.0 * pxScale) / resolution;
    for (int i = 0; i < 6; i++) {
      float a = float(i) * 1.0471976 + 0.35;
      vec2 dir = vec2(cos(a), sin(a));
      g += texture2D(tBright, vUv + r1 * dir).rgb * 0.6 + texture2D(tBright, vUv + r2 * dir).rgb * 0.4;
    }
    c += g / 6.0 * glow;

    // Anamorphic streak: keep some of the lamp colour, lean the rest toward the blue tint.
    vec3 s = texture2D(tStreak, vUv).rgb;
    c += mix(s, STREAK_TINT * dot(s, LUMA) * 1.4, 0.55) * streak;

    if (tone > 0.001) {
      vec3 d = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
      // Highlight shoulder: the brightest channel rolls off above the knee, hue kept.
      float peak = max(d.r, max(d.g, d.b));
      const float KNEE = 0.82;
      if (peak > KNEE) {
        float room = 1.0 - KNEE;
        float rolled = KNEE + room * (1.0 - exp(-(peak - KNEE) / room));
        d *= mix(1.0, rolled / peak, tone);
      }
      d = clamp(d, 0.0, 1.0);
      // Gentle S, then a slight cool lift in the blacks.
      d = mix(d, d * d * (3.0 - 2.0 * d), 0.16 * tone);
      d = d + LIFT * tone * (1.0 - d);
      // Light falls off toward the edges of the frame.
      vec2 q = (vUv - 0.5) * vec2(resolution.x / resolution.y, 1.0);
      d *= mix(1.0, smoothstep(1.3, 0.35, length(q)), 0.26 * tone);
      c = pow(d, vec3(2.2));
    }
    gl_FragColor = vec4(c, src.a);
  }`;

export interface CineLevels {
  /** Streak gain, 0..1. */
  readonly streak: number;
  /** Flare glow gain, 0..1. */
  readonly glow: number;
  /** Tone curve share, 0..1. */
  readonly tone: number;
}

const makeTarget = (): THREE.WebGLRenderTarget =>
  new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

export class CinePass extends Pass {
  private readonly bright = makeTarget();
  private readonly ping = makeTarget();
  private readonly pong = makeTarget();
  private readonly brightMat: THREE.ShaderMaterial;
  private readonly streakMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();

  constructor() {
    super();
    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: BRIGHT_FRAGMENT,
      uniforms: {
        tDiffuse: { value: null },
        texel: { value: new THREE.Vector2(1, 1) },
        threshold: { value: BRIGHT_THRESHOLD },
        knee: { value: BRIGHT_KNEE },
      },
    });
    this.streakMat = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: STREAK_FRAGMENT,
      uniforms: { tDiffuse: { value: null }, texel: { value: new THREE.Vector2(1, 1) }, stride: { value: 1 } },
    });
    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      uniforms: {
        tDiffuse: { value: null },
        tBright: { value: this.bright.texture },
        tStreak: { value: null },
        resolution: { value: new THREE.Vector2(1, 1) },
        streak: { value: 0 },
        glow: { value: 0 },
        tone: { value: 0 },
      },
    });
  }

  setLevels(levels: CineLevels): void {
    const u = this.compositeMat.uniforms;
    u.streak.value = levels.streak;
    u.glow.value = levels.glow;
    u.tone.value = levels.tone;
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width / LOW_W));
    const h = Math.max(1, Math.floor(height / LOW_H));
    for (const t of [this.bright, this.ping, this.pong]) t.setSize(w, h);
    this.brightMat.uniforms.texel.value.set(1 / width, 1 / height);
    this.streakMat.uniforms.texel.value.set(1 / w, 1 / h);
    this.compositeMat.uniforms.resolution.value.set(width, height);
  }

  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    this.brightMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.draw(renderer, this.brightMat, this.bright);
    let from = this.bright;
    let to = this.ping;
    for (const stride of STREAK_STRIDES) {
      this.streakMat.uniforms.tDiffuse.value = from.texture;
      this.streakMat.uniforms.stride.value = stride;
      this.draw(renderer, this.streakMat, to);
      from = to;
      to = to === this.ping ? this.pong : this.ping;
    }
    this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compositeMat.uniforms.tStreak.value = from.texture;
    this.draw(renderer, this.compositeMat, this.renderToScreen ? null : writeBuffer);
  }

  private draw(renderer: THREE.WebGLRenderer, mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    renderer.setRenderTarget(target);
    if (target && this.clear) renderer.clear();
    this.quad.render(renderer);
  }

  dispose(): void {
    for (const t of [this.bright, this.ping, this.pong]) t.dispose();
    for (const m of [this.brightMat, this.streakMat, this.compositeMat]) m.dispose();
    this.quad.dispose();
  }
}
