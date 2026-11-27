// Atmospheric layer: volumetric light shafts from lamps/skylights/billboards and slanted falling
// rain streaks for open-air sets. Full strength in the noir film look; the cinematic light setting
// also brings faint shafts to the colour palettes, while rain stays a noir-only effect.
import * as THREE from 'three';
import type { SceneDef } from './scenes/types';
import { hash } from './scenes/hash';
import { fogResponse } from './post-curves';
import { hazeUniforms } from './haze';

export interface Atmosphere {
  readonly group: THREE.Group;
  update(opts: {
    readonly noir: number;
    /** Cinematic light, 0..1: faint shafts on the colour palettes too. */
    readonly cine?: number;
    readonly selectiveColor: boolean;
    readonly beats: number;
    readonly aimZ: number;
    /** Post Process fog slider, 0..2: eased into the shafts, rain and haze shape (post-curves.ts). */
    readonly fog?: number;
  }): void;
  dispose(): void;
}

/** Share of a beat the shaft pulse takes to swell. */
const PULSE_ATTACK = 0.06;
/** Shaft strength the cinematic light gives the colour palettes, against 1 in noir. */
const CINE_SHAFTS = 0.45;
const RAIN_COUNT = 520;
const RAIN_SPAN_X = 24;
const RAIN_SPAN_Y = 20;
const RAIN_SPAN_Z = 56;
const RAIN_STREAK = 0.72;
const RAIN_SLANT_X = 0.11;

const BEAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying float vWorldZ;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldZ = wp.z;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uAimZ;
  varying vec2 vUv;
  varying float vWorldZ;
  void main() {
    // vUv.y = 1 at the lamp head, 0 at the floor; widen and soften downward.
    float down = clamp(vUv.y, 0.0, 1.0);
    float spread = mix(0.95, 0.22, down);
    float edge = abs(vUv.x * 2.0 - 1.0) / spread;
    float cone = smoothstep(1.0, 0.05, edge);
    float vertical = pow(down, 0.75) * smoothstep(0.0, 0.22, down);
    float depthFade = 1.0 - 0.72 * smoothstep(14.0, 95.0, uAimZ - vWorldZ);
    float a = cone * vertical * depthFade * uOpacity;
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor, a);
  }`;

const RAIN_VERTEX = /* glsl */ `
  attribute float aPhase;
  attribute float aTip;
  uniform float uFall;
  uniform float uSpanY;
  uniform float uBaseY;
  uniform float uAimZ;
  varying float vAlpha;
  void main() {
    vec3 pos = position;
    float y = mod(pos.y - uFall - aPhase * uSpanY, uSpanY) + uBaseY;
    pos.y = y + aTip * ${RAIN_STREAK.toFixed(2)};
    pos.x += aTip * ${RAIN_SLANT_X.toFixed(2)};
    // Keep rain wrapped cleanly in front of and behind the aim plane.
    float relZ = mod(pos.z - uAimZ + ${RAIN_SPAN_Z.toFixed(1)}, ${RAIN_SPAN_Z.toFixed(1)}) - ${(RAIN_SPAN_Z - 6).toFixed(1)};
    pos.z = uAimZ + relZ;
    float fadeTop = smoothstep(uBaseY + uSpanY, uBaseY + uSpanY - 2.5, pos.y);
    float fadeBot = smoothstep(uBaseY, uBaseY + 1.5, pos.y);
    float fadeDepth = 1.0 - 0.75 * smoothstep(10.0, 48.0, uAimZ - pos.z);
    vAlpha = (0.35 + 0.65 * (1.0 - aTip)) * fadeTop * fadeBot * fadeDepth;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }`;

const RAIN_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(vec3(0.92), vAlpha * uOpacity);
  }`;

function buildBeams(def: SceneDef): {
  group: THREE.Group;
  plainMat: THREE.ShaderMaterial | null;
  signalMat: THREE.ShaderMaterial | null;
} {
  const group = new THREE.Group();
  const lights = def.lights ?? [];
  if (lights.length === 0) return { group, plainMat: null, signalMat: null };

  const makeMat = (color: number): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      vertexShader: BEAM_VERTEX,
      fragmentShader: BEAM_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: 0 },
        uAimZ: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

  const plainMat = makeMat(0xe8eef6);
  const signalMat = makeMat(0xe8eef6);

  for (const l of lights) {
    const mat = l.signal ? signalMat : plainMat;
    const plane = new THREE.PlaneGeometry(l.width, l.height);
    // Anchor top edge at (0, 0, 0) so the beam hangs downward from the lamp.
    plane.translate(0, -l.height / 2, 0);
    const holder = new THREE.Group();
    holder.position.set(l.x, l.y, l.z);
    if (l.tilt) holder.rotation.z = l.tilt;
    // Two crossed planes read as a soft volumetric shaft from both flat and wide views.
    const a = new THREE.Mesh(plane, mat);
    const b = new THREE.Mesh(plane, mat);
    b.rotation.y = Math.PI / 2;
    holder.add(a, b);
    group.add(holder);
  }
  return { group, plainMat, signalMat };
}

function buildRain(baseY: number): { lines: THREE.LineSegments; mat: THREE.ShaderMaterial } {
  const positions = new Float32Array(RAIN_COUNT * 2 * 3);
  const phases = new Float32Array(RAIN_COUNT * 2);
  const tips = new Float32Array(RAIN_COUNT * 2);
  for (let i = 0; i < RAIN_COUNT; i++) {
    const x = (hash(i, 41) - 0.5) * RAIN_SPAN_X;
    const y = hash(i, 43) * RAIN_SPAN_Y;
    const z = -hash(i, 47) * RAIN_SPAN_Z;
    const phase = hash(i, 53);
    for (let k = 0; k < 2; k++) {
      const idx = i * 2 + k;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      phases[idx] = phase;
      tips[idx] = k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aTip', new THREE.BufferAttribute(tips, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: RAIN_VERTEX,
    fragmentShader: RAIN_FRAGMENT,
    uniforms: {
      uFall: { value: 0 },
      uSpanY: { value: RAIN_SPAN_Y },
      uBaseY: { value: baseY },
      uAimZ: { value: 0 },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  return { lines, mat };
}

export function createAtmosphere(def: SceneDef): Atmosphere {
  const group = new THREE.Group();
  const beams = buildBeams(def);
  group.add(beams.group);
  const rain = def.openAir ? buildRain(def.vertigo.subject[1]) : null;
  if (rain) group.add(rain.lines);
  group.visible = false;

  return {
    group,
    update({ noir, cine = 0, selectiveColor, beats, aimZ, fog = 1 }) {
      const mist = fogResponse(fog);
      // The haze itself is driven from scene.ts; the fog curve only bends its ramp so the stretch
      // just behind the aim plane stays clearer as the slider climbs past 1.
      hazeUniforms.hazeClear.value = mist.hazeClear;
      const presence = Math.max(noir, cine * CINE_SHAFTS);
      const on = presence > 0.001 && fog > 0.001;
      group.visible = on;
      if (!on) return;
      // Subtle breathing pulse locked to the beat so light shafts feel alive. A short attack
      // ramps it up instead of jumping on the beat, which read as a flicker.
      const phase = beats - Math.floor(beats);
      const swell = phase < PULSE_ATTACK ? phase / PULSE_ATTACK : Math.exp(-5 * (phase - PULSE_ATTACK));
      const pulse = 1 + 0.14 * swell;
      const shafts = presence * mist.shafts;
      if (beams.plainMat) {
        beams.plainMat.uniforms.uOpacity.value = 0.13 * shafts * pulse;
        beams.plainMat.uniforms.uAimZ.value = aimZ;
      }
      if (beams.signalMat) {
        beams.signalMat.uniforms.uColor.value.setHex(selectiveColor ? 0xff1e2d : 0xe8eef6);
        beams.signalMat.uniforms.uOpacity.value = (selectiveColor ? 0.2 : 0.13) * shafts * pulse;
        beams.signalMat.uniforms.uAimZ.value = aimZ;
      }
      if (rain) {
        rain.mat.uniforms.uFall.value = beats * 5.8;
        rain.mat.uniforms.uAimZ.value = aimZ;
        rain.mat.uniforms.uOpacity.value = 0.34 * noir * mist.rain;
      }
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
      });
      beams.plainMat?.dispose();
      beams.signalMat?.dispose();
      rain?.mat.dispose();
    },
  };
}
