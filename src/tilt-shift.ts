// Tilt-shift miniature as a post pass, used by src/scene.ts: a sharp band across the middle of the
// frame, blur growing toward the top and bottom edges, plus a little extra colour and contrast so
// the set reads as a toy model. The blur curve matches tiltBlurAt in src/lens-fx.ts.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { TILT_BAND, TILT_MAX_BLUR } from './lens-fx';

export interface TiltShift {
  setSize(width: number, height: number): void;
  /** Renders through the blur passes; `amount` 0..1. */
  render(scene: THREE.Scene, camera: THREE.Camera, amount: number): void;
  dispose(): void;
}

/** Extra saturation and contrast at full strength. */
const MINI_SATURATION = 0.3;
const MINI_CONTRAST = 0.1;
const MSAA_SAMPLES = 4;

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

export function createTiltShift(renderer: THREE.WebGLRenderer): TiltShift {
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

  return {
    setSize(width, height) {
      composer.setSize(width, height);
      for (const pass of [across, down]) pass.uniforms.resolution.value.set(width, height);
    },
    render(scene, camera, amount) {
      const a = Math.min(1, Math.max(0, amount));
      renderPass.scene = scene;
      renderPass.camera = camera;
      for (const pass of [across, down]) pass.uniforms.strength.value = a * TILT_MAX_BLUR;
      // The grade runs once, on the second pass.
      down.uniforms.saturation.value = 1 + MINI_SATURATION * a;
      down.uniforms.contrast.value = 1 + MINI_CONTRAST * a;
      composer.render();
    },
    dispose() {
      composer.dispose();
      target.dispose();
      across.dispose();
      down.dispose();
    },
  };
}
