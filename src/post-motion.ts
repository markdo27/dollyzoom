// Camera-move smear for the eye-candy moves (src/cam-fx.ts): a sideways streak for the whip pan
// and a radial zoom streak for the crash zoom, both in linear light before bloom and grade.
import * as THREE from 'three';

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const MOTION_BLUR_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    /** Sideways smear length, share of the frame width. */
    along: { value: 0 },
    /** Radial smear length, share of the distance to the centre. */
    radial: { value: 0 },
    centre: { value: new THREE.Vector2(0.5, 0.5) },
  },
  vertexShader: VERTEX,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float along;
    uniform float radial;
    uniform vec2 centre;
    varying vec2 vUv;
    const int TAPS = 12;
    void main() {
      // One streak: sideways plus toward the centre, sampled evenly so a fast whip reads as a smear.
      vec2 streak = vec2(along, 0.0) + (centre - vUv) * radial;
      vec4 sum = vec4(0.0);
      float total = 0.0;
      for (int i = 0; i <= TAPS; i++) {
        float x = float(i) / float(TAPS) - 0.5;
        float w = 1.0 - abs(x);
        sum += texture2D(tDiffuse, clamp(vUv + streak * x, 0.0, 1.0)) * w;
        total += w;
      }
      gl_FragColor = sum / total;
    }
  `,
};

/** Below this the pass is switched off. */
export const MOTION_BLUR_FLOOR = 0.0005;
