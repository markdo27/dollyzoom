// Motivated stage light for the cinematic look, drawn in the scene so it moves with the camera and
// survives every lens (flat, vertigo, the tilt-shift miniature):
// - A soft pool on the ground under every practical lamp beam (def.lights), where its shaft lands.
//   Signal beams (neon, signs) pool in the palette's signal colour.
// - A follow spot at the lead dancer's feet.
// - A backlight halo on a sheet just behind the dancer: it brightens whatever sits behind the
//   figure, so the silhouette separates from the set like a rim light.
// Everything is screen-blended (brightens, never clips a pale palette to white) and fades with
// distance behind the aim plane like the beams in src/atmosphere.ts.
import * as THREE from 'three';
import type { ResolvedColors } from './palette';
import type { SceneDef } from './scenes/types';

export interface StageLightFrame {
  /** Cinematic light strength, 0..1 (0 hides everything). */
  readonly cine: number;
  /** Noir share, 0..1: the dark film floors take stronger pools. */
  readonly noir: number;
  readonly aimZ: number;
  /** Lead dancer ground position, or null when no dancer is on set. */
  readonly lead: { readonly x: number; readonly z: number } | null;
  readonly groundY: number;
}

export interface StageLights {
  readonly group: THREE.Group;
  setColors(c: ResolvedColors): void;
  update(frame: StageLightFrame): void;
  dispose(): void;
}

/** Pool radius as a share of the beam's base width. */
const POOL_RADIUS = 0.85;
/** Lifts the pools off the floor so they never fight it for depth. */
const POOL_LIFT = 0.015;
/** Pool gain on colour palettes and on the noir floors. */
const POOL_GAIN = { colour: 0.28, noir: 0.42 } as const;
const SPOT_RADIUS = 1.25;
const SPOT_GAIN = { colour: 0.16, noir: 0.3 } as const;
/** Backlight sheet: distance behind the dancer, size and centre height, metres. */
const HALO_BEHIND = 0.45;
const HALO_SIZE = { w: 2.4, h: 3.1 } as const;
const HALO_CENTRE = 1.15;
const HALO_GAIN = { colour: 0.2, noir: 0.32 } as const;
/** Warm bias of the dancer's own light. */
const KEY_WARM = new THREE.Color(1.0, 0.9, 0.76);

const VERTEX = /* glsl */ `
  attribute vec2 aLocal;
  attribute float aSignal;
  varying vec2 vLocal;
  varying float vSignal;
  varying float vWorldZ;
  void main() {
    vLocal = aLocal;
    vSignal = aSignal;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldZ = wp.z;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uLight;
  uniform vec3 uSignal;
  uniform float uGain;
  uniform float uAimZ;
  varying vec2 vLocal;
  varying float vSignal;
  varying float vWorldZ;
  void main() {
    float d = length(vLocal);
    // Hot core with a long soft skirt, cut cleanly before the quad edge.
    float a = (0.65 * exp(-5.0 * d * d) + 0.35 * exp(-1.6 * d * d)) * smoothstep(1.0, 0.8, d);
    float depthFade = 1.0 - 0.75 * smoothstep(14.0, 95.0, uAimZ - vWorldZ);
    vec3 col = mix(uLight, uSignal, vSignal) * a * uGain * depthFade;
    if (max(col.r, max(col.g, col.b)) < 0.002) discard;
    gl_FragColor = vec4(col, 1.0);
  }`;

function makeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uLight: { value: new THREE.Color(1, 1, 1) },
      uSignal: { value: new THREE.Color(1, 0.2, 0.3) },
      uGain: { value: 0 },
      uAimZ: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    // Screen blend: dst + src * (1 - dst).
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneMinusDstColorFactor,
    blendDst: THREE.OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    side: THREE.DoubleSide,
  });
}

interface Quad {
  readonly centre: readonly [number, number, number];
  readonly radius: number;
  readonly signal: number;
}

/** Flat quads lying on the ground (XZ), one per pool, merged into one geometry. */
function poolGeometry(quads: readonly Quad[]): THREE.BufferGeometry {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  const pos = new Float32Array(quads.length * 12);
  const local = new Float32Array(quads.length * 8);
  const signal = new Float32Array(quads.length * 4);
  const index: number[] = [];
  quads.forEach((q, i) => {
    corners.forEach(([u, v], k) => {
      const j = i * 4 + k;
      pos.set([q.centre[0] + u * q.radius, q.centre[1], q.centre[2] + v * q.radius], j * 3);
      local.set([u, v], j * 2);
      signal[j] = q.signal;
    });
    const b = i * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aLocal', new THREE.BufferAttribute(local, 2));
  geo.setAttribute('aSignal', new THREE.BufferAttribute(signal, 1));
  geo.setIndex(index);
  return geo;
}

/** An upright sheet facing the camera (XY), centred on the origin. */
function haloGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(HALO_SIZE.w, HALO_SIZE.h);
  const uv = geo.getAttribute('uv');
  const local = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) local.set([uv.getX(i) * 2 - 1, uv.getY(i) * 2 - 1], i * 2);
  geo.setAttribute('aLocal', new THREE.BufferAttribute(local, 2));
  geo.setAttribute('aSignal', new THREE.BufferAttribute(new Float32Array(uv.count), 1));
  return geo;
}

/** Where a beam's shaft ends: its top point swung down by the tilt. */
function beamFoot(l: NonNullable<SceneDef['lights']>[number]): [number, number, number] {
  const tilt = l.tilt ?? 0;
  return [l.x + l.height * Math.sin(tilt), l.y - l.height * Math.cos(tilt) + POOL_LIFT, l.z];
}

export function createStageLights(def: SceneDef): StageLights {
  const group = new THREE.Group();
  const poolMat = makeMaterial();
  const spotMat = makeMaterial();
  const haloMat = makeMaterial();
  const quads: Quad[] = (def.lights ?? []).map((l) => ({
    centre: beamFoot(l),
    radius: l.width * POOL_RADIUS,
    signal: l.signal ? 1 : 0,
  }));
  const pools = quads.length > 0 ? new THREE.Mesh(poolGeometry(quads), poolMat) : null;
  const spot = new THREE.Mesh(poolGeometry([{ centre: [0, 0, 0], radius: SPOT_RADIUS, signal: 0 }]), spotMat);
  const halo = new THREE.Mesh(haloGeometry(), haloMat);
  for (const m of [pools, spot, halo]) {
    if (!m) continue;
    m.frustumCulled = false;
    group.add(m);
  }
  group.visible = false;
  const warm = new THREE.Color();

  return {
    group,
    setColors(c) {
      const light = new THREE.Color().setHex(c.colors.light, THREE.SRGBColorSpace);
      const signal = new THREE.Color().setHex(c.colors.signal, THREE.SRGBColorSpace);
      warm.copy(light).multiply(KEY_WARM);
      for (const mat of [poolMat, spotMat, haloMat]) {
        mat.uniforms.uLight.value.copy(mat === poolMat ? light : warm);
        mat.uniforms.uSignal.value.copy(signal);
      }
    },
    update({ cine, noir, aimZ, lead, groundY }) {
      group.visible = cine > 0.001;
      if (!group.visible) return;
      const mixGain = (g: { colour: number; noir: number }): number => cine * (g.colour + (g.noir - g.colour) * noir);
      poolMat.uniforms.uGain.value = mixGain(POOL_GAIN);
      spotMat.uniforms.uGain.value = mixGain(SPOT_GAIN);
      haloMat.uniforms.uGain.value = mixGain(HALO_GAIN);
      for (const mat of [poolMat, spotMat, haloMat]) mat.uniforms.uAimZ.value = aimZ;
      spot.visible = halo.visible = lead !== null;
      if (!lead) return;
      spot.position.set(lead.x, groundY + POOL_LIFT * 2, lead.z);
      halo.position.set(lead.x, groundY + HALO_CENTRE, lead.z - HALO_BEHIND);
    },
    dispose() {
      for (const m of [pools, spot, halo]) m?.geometry.dispose();
      for (const mat of [poolMat, spotMat, haloMat]) mat.dispose();
    },
  };
}
