// Post passes used by src/scene.ts when a lens look is on; the plain path skips all of this.
// - Tilt-shift miniature: a sharp band across the middle, blur growing toward the top and bottom,
//   plus a little extra colour and contrast so the set reads as a toy model. The blur curve
//   matches tiltBlurAt in src/lens-fx.ts.
// - Noir: high-contrast 35mm monochrome with dual-radius film halation, organic grain, rare
//   emulsion scratches, gate flicker, vignette, motion trails, a twisted psychedelic beat ghost
//   (noirEchoAt), and optional selective crimson preservation for Noir Red.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AfterimagePass } from 'three/examples/jsm/postprocessing/AfterimagePass.js';
import { NOIR_MAX_ECHO, TILT_BAND, TILT_MAX_BLUR } from './lens-fx';

export interface PostLook {
  /** Tilt-shift miniature, 0..1. */
  readonly tiltShift: number;
  /** Noir film look, 0..1. */
  readonly noir: number;
  /** Brightness of the noir beat ghost, from noirEchoAt. */
  readonly echo: number;
  /** When true (Noir Red), vivid crimson signal accents survive the monochrome conversion. */
  readonly selectiveColor?: boolean;
}

export interface PostChain {
  setSize(width: number, height: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera, look: PostLook): void;
  dispose(): void;
}

/** Extra saturation and contrast at full strength. */
const MINI_SATURATION = 0.3;
const MINI_CONTRAST = 0.1;
const MSAA_SAMPLES = 4;
/** How long noir motion trails hang on: share of the old frame kept each frame. */
const NOIR_TRAIL = 0.78;
/** The beat ghost starts this much larger than the frame and grows as it fades. */
const ECHO_ZOOM_MIN = 0.035;
const ECHO_ZOOM_GROW = 0.11;

const BLUR_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    dir: { value: new THREE.Vector2(1, 0) },
    strength: { value: 0 },
    band: { value: TILT_BAND },
    saturation: { value: 1 },
    contrast: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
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

// Runs after OutputPass, so it works on display (sRGB) values: grain, halation and contrast read as on film.
const NOIR_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    amount: { value: 0 },
    echo: { value: 0 },
    echoZoom: { value: ECHO_ZOOM_MIN },
    echoAngle: { value: 0 },
    selective: { value: 0 },
    seed: { value: 0 },
  },
  vertexShader: BLUR_SHADER.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform float amount;
    uniform float echo;
    uniform float echoZoom;
    uniform float echoAngle;
    uniform float selective;
    uniform float seed;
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
      float l = dot(src.rgb, LUMA);
      float redMask = selective * redness(src.rgb);

      // Dual-radius film halation: tight inner bloom + wide soft mist around lamps, windows and moon.
      float glowInner = 0.0;
      float glowOuter = 0.0;
      float redHalo = 0.0;
      float pxScale = resolution.y / 720.0;
      vec2 r1 = vec2(5.5 * pxScale) / resolution;
      vec2 r2 = vec2(17.0 * pxScale) / resolution;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7853982;
        vec2 dir = vec2(cos(a), sin(a));
        vec3 s1 = texture2D(tDiffuse, vUv + r1 * dir).rgb;
        vec3 s2 = texture2D(tDiffuse, vUv + r2 * dir).rgb;
        glowInner += max(0.0, dot(s1, LUMA) - 0.68);
        glowOuter += max(0.0, dot(s2, LUMA) - 0.72);
        if (selective > 0.5) {
          redHalo += redness(s1) * 0.65 + redness(s2) * 0.35;
        }
      }
      l += glowInner * 0.11 + glowOuter * 0.075;

      // Trippy beat ghost: enlarged AND slightly rotated copy of the frame laid over as light.
      vec2 centered = (vUv - 0.5) / (1.0 + echoZoom);
      float ca = cos(echoAngle);
      float sa = sin(echoAngle);
      vec2 aspectFix = vec2(resolution.x / resolution.y, 1.0);
      vec2 rot = mat2(ca, -sa, sa, ca) * (centered * aspectFix);
      vec2 ghostUv = clamp(0.5 + rot / aspectFix, 0.001, 0.999);
      vec3 ghostCol = texture2D(tDiffuse, ghostUv).rgb;
      float ghostL = dot(ghostCol, LUMA);
      l = 1.0 - (1.0 - l) * (1.0 - ghostL * echo);
      if (selective > 0.5) {
        redHalo += redness(ghostCol) * echo * 1.4;
      }

      // Silver-gelatin S-curve: deep velvety blacks and crisp luminous highlights.
      l = smoothstep(0.055, 0.92, l);
      l = mix(l, l * l * (3.0 - 2.0 * l), 0.25);

      // Subtle projector gate flicker.
      l *= 1.0 + 0.045 * (hash(vec2(seed, 3.1)) - 0.5);

      // Optical lens vignette: frames the action and deepens corner shadows.
      vec2 d = (vUv - 0.5) * vec2(resolution.x / resolution.y, 1.0);
      float vig = mix(1.0, smoothstep(1.18, 0.28, length(d)), 0.58);
      l *= vig;

      // Rare, fleeting vertical 35mm emulsion scratch.
      float scratchX = hash(vec2(floor(seed * 24.0), 9.7));
      float scratchDist = abs(vUv.x - scratchX) * resolution.x;
      float scratchOn = step(0.84, hash(vec2(floor(seed * 24.0), 4.3)));
      float scratch = scratchOn * (1.0 - smoothstep(0.0, 1.2, scratchDist)) * 0.16;
      l += scratch;

      // Organic 35mm film grain: strongest in the mid tones, clean in deep shadows and pure white.
      float g = hash(floor(vUv * resolution / 1.4) + seed * 17.0) - 0.5;
      float grain = g * 0.2 * (1.0 - 0.72 * abs(l * 2.0 - 1.0));
      l = clamp(l + grain, 0.0, 1.0);

      vec3 outCol = vec3(l);
      if (selective > 0.5) {
        // Sin City selective crimson: scarf, neon and exit signs stay razor-red with a subtle red bloom.
        vec3 crimson = vec3(
          clamp(src.r * 1.15 * vig + grain * 0.5, 0.0, 1.0),
          clamp(src.g * 0.35 * vig, 0.0, 1.0),
          clamp(src.b * 0.35 * vig, 0.0, 1.0)
        );
        outCol = mix(outCol, crimson, clamp(redMask, 0.0, 1.0));
        outCol += vec3(0.24, 0.015, 0.025) * min(1.0, redHalo * 0.14) * vig;
      }

      gl_FragColor = vec4(mix(src.rgb, clamp(outCol, 0.0, 1.0), amount), src.a);
    }`,
};

export function createPostChain(renderer: THREE.WebGLRenderer): PostChain {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: MSAA_SAMPLES });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(1);
  const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const across = new ShaderPass(BLUR_SHADER);
  const down = new ShaderPass(BLUR_SHADER);
  down.uniforms.dir.value.set(0, 1);
  composer.addPass(renderPass);
  composer.addPass(across);
  composer.addPass(down);
  composer.addPass(new OutputPass());
  const trails = new AfterimagePass(NOIR_TRAIL);
  const noir = new ShaderPass(NOIR_SHADER);
  composer.addPass(trails);
  composer.addPass(noir);
  let frame = 0;

  return {
    setSize(width, height) {
      composer.setSize(width, height);
      for (const pass of [across, down, noir]) pass.uniforms.resolution.value.set(width, height);
    },
    render(scene, camera, look) {
      const unit = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
      const a = unit(look.tiltShift);
      const n = unit(look.noir);
      renderPass.scene = scene;
      renderPass.camera = camera;
      // Passes that would do nothing are switched off; the composer sends the last live one to screen.
      across.enabled = down.enabled = a > 0;
      for (const pass of [across, down]) pass.uniforms.strength.value = a * TILT_MAX_BLUR;
      // The grade runs once, on the second pass.
      down.uniforms.saturation.value = 1 + MINI_SATURATION * a;
      down.uniforms.contrast.value = 1 + MINI_CONTRAST * a;
      trails.enabled = noir.enabled = n > 0;
      const echo = Number.isFinite(look.echo) ? Math.max(0, look.echo) : 0;
      const echoNorm = Math.min(1, echo / NOIR_MAX_ECHO);
      noir.uniforms.amount.value = n;
      noir.uniforms.echo.value = echo;
      noir.uniforms.echoZoom.value = ECHO_ZOOM_MIN + ECHO_ZOOM_GROW * (1 - echoNorm);
      // Slight alternating twist on each beat echo so the ghost feels dreamlike and disorienting.
      noir.uniforms.echoAngle.value = echoNorm > 0.01 ? 0.045 * (1 - echoNorm) * (frame % 2 === 0 ? 1 : -1) : 0;
      noir.uniforms.selective.value = look.selectiveColor ? 1 : 0;
      frame = (frame + 1) % 9973;
      noir.uniforms.seed.value = (frame * 0.6180339) % 1;
      composer.render();
    },
    dispose() {
      composer.dispose();
      target.dispose();
      across.dispose();
      down.dispose();
      trails.dispose();
      noir.dispose();
    },
  };
}
