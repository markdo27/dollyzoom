// Post passes used by src/scene.ts when a lens look is on; the plain path skips all of this.
// - Tilt-shift miniature: a sharp band across the middle, blur growing toward the top and bottom,
//   plus a little extra colour and contrast so the set reads as a toy model. The blur curve
//   matches tiltBlurAt in src/lens-fx.ts.
// - Noir: black and white film with grain, gate flicker, vignette, a glow around highlights,
//   motion trails and a ghost copy of the frame that flares on the beat (noirEchoAt).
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
const NOIR_TRAIL = 0.8;
/** The beat ghost starts this much larger than the frame and grows as it fades. */
const ECHO_ZOOM_MIN = 0.03;
const ECHO_ZOOM_GROW = 0.09;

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

// Runs after OutputPass, so it works on display (sRGB) values: grain and contrast read as on film.
const NOIR_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    amount: { value: 0 },
    echo: { value: 0 },
    echoZoom: { value: ECHO_ZOOM_MIN },
    seed: { value: 0 },
  },
  vertexShader: BLUR_SHADER.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform float amount;
    uniform float echo;
    uniform float echoZoom;
    uniform float seed;
    varying vec2 vUv;
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    float hash(vec2 p) {
      p = fract(p * vec2(443.897, 441.423));
      p += dot(p, p.yx + 19.19);
      return fract((p.x + p.y) * p.x);
    }
    float lumaAt(vec2 uv) { return dot(texture2D(tDiffuse, uv).rgb, LUMA); }
    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      float l = dot(src.rgb, LUMA);
      // Glow: highlights bleed into their surroundings, like light spreading in old film.
      float glow = 0.0;
      vec2 r = vec2(6.0 * resolution.y / 720.0) / resolution;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7853982;
        glow += max(0.0, lumaAt(vUv + r * vec2(cos(a), sin(a))) - 0.72);
      }
      l += glow * 0.12;
      // Beat ghost: an enlarged copy laid over the frame as light.
      vec2 ghostUv = 0.5 + (vUv - 0.5) / (1.0 + echoZoom);
      l = 1.0 - (1.0 - l) * (1.0 - lumaAt(ghostUv) * echo);
      // Hard film curve, then gate flicker and a vignette.
      l = smoothstep(0.06, 0.94, l);
      l *= 1.0 + 0.06 * (hash(vec2(seed, 3.1)) - 0.5);
      vec2 d = (vUv - 0.5) * vec2(resolution.x / resolution.y, 1.0);
      l *= mix(1.0, smoothstep(1.15, 0.3, length(d)), 0.55);
      // Grain: coarser than a pixel, new every frame, strongest in the mid tones.
      float g = hash(floor(vUv * resolution / 1.5) + seed * 17.0) - 0.5;
      l += g * 0.22 * (1.0 - 0.7 * abs(l * 2.0 - 1.0));
      l = clamp(l, 0.0, 1.0);
      gl_FragColor = vec4(mix(src.rgb, vec3(l), amount), src.a);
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
      noir.uniforms.amount.value = n;
      noir.uniforms.echo.value = echo;
      noir.uniforms.echoZoom.value = ECHO_ZOOM_MIN + ECHO_ZOOM_GROW * (1 - Math.min(1, echo / NOIR_MAX_ECHO));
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
