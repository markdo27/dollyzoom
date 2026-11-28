// Night sky behind the set: city glow at the horizon, fading to the palette's dark at the top.
// Drawn as a full-screen quad before everything else. The gradient is laid out in screen space from
// the horizon line (where a ray straight down the street lands), so it follows the lens shift and
// the zolly roll, and reads the same in the flat tele shot and the wide one.
import * as THREE from 'three';

/** How much of the floor colour lifts the dark at the horizon. */
export const SKY_GLOW = 0.2;
/** Frame heights above the horizon over which the glow fades out. */
export const SKY_FADE = 0.65;

/** Glow amount (0..1) at a screen distance above the horizon, in frame heights. Below the horizon it stays full. */
export function skyGlowAt(heightAbove: number): number {
  if (!Number.isFinite(heightAbove)) return 0;
  const t = Math.min(1, Math.max(0, heightAbove / SKY_FADE));
  const s = t * t * (3 - 2 * t);
  return 1 - s;
}

const VERT = /* glsl */ `
varying vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec3 zenith;
uniform vec3 glow;
uniform vec2 horizon;
uniform vec2 up;
uniform float aspect;
uniform float fade;
varying vec2 vNdc;
void main() {
  vec2 p = (vNdc - horizon) * vec2(aspect, 1.0);
  float h = dot(p, up) * 0.5;
  float t = clamp(h / fade, 0.0, 1.0);
  float g = 1.0 - t * t * (3.0 - 2.0 * t);
  vec3 c = mix(zenith, glow, g);
  // A whisper of dither so the long gradient never bands on 8-bit screens.
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
  #include <colorspace_fragment>
}`;

export interface Sky {
  readonly mesh: THREE.Mesh;
  setColors(dark: THREE.Color, floor: THREE.Color): void;
  dispose(): void;
}

export function createSky(): Sky {
  const uniforms = {
    zenith: { value: new THREE.Color() },
    glow: { value: new THREE.Color() },
    horizon: { value: new THREE.Vector2(0, 0) },
    up: { value: new THREE.Vector2(0, 1) },
    aspect: { value: 16 / 9 },
    fade: { value: SKY_FADE },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;

  const far = new THREE.Vector3();
  const above = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  mesh.onBeforeRender = (_r, _s, camera) => {
    camera.getWorldPosition(camPos);
    far.set(camPos.x, camPos.y, camPos.z - 1e4).project(camera);
    above.set(camPos.x, camPos.y + 1e3, camPos.z - 1e4).project(camera);
    const pc = camera as THREE.PerspectiveCamera;
    const aspect = pc.isPerspectiveCamera ? pc.aspect : 16 / 9;
    const dx = (above.x - far.x) * aspect;
    const dy = above.y - far.y;
    const len = Math.hypot(dx, dy);
    if (!Number.isFinite(far.x) || !Number.isFinite(far.y) || !(len > 1e-9)) return;
    uniforms.horizon.value.set(far.x, far.y);
    uniforms.up.value.set(dx / len, dy / len);
    uniforms.aspect.value = aspect;
  };

  return {
    mesh,
    setColors(dark, floor) {
      uniforms.zenith.value.copy(dark);
      uniforms.glow.value.copy(dark).lerp(floor, SKY_GLOW);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
