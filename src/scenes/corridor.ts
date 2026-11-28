// An original office corridor: portal frames every 8 m, doors on both sides, ceiling panels and an
// exit at the far end. Thick walls and slabs fill the flat view so its edges never show the void.
import { PartBuilder, type BuiltPart } from '../builder';
import type { ExtraSpot } from '../extras';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { scaleShots } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

const W = 2.7; // half width of the walkable corridor
const H = 3.0; // ceiling height
const LEN = 64;
const OUT = 7; // outer face of the walls
const SLAB = 0.6; // floor-to-floor slab thickness between storeys
const STOREY = 3.0; // clear height of the storeys above and below
const ROOM_DEPTH = 12; // how deep the cut-open neighbour storeys run
const LOW_FLOOR = -SLAB - STOREY;
const HIGH_FLOOR = H + SLAB;
const BELOW = LOW_FLOOR - 1.2;
const ABOVE = HIGH_FLOOR + STOREY + 1.2;
const PORTAL = 8;

function shell(p: PartBuilder): void {
  p.box('floor', [-W, W, -0.3, 0, -LEN, 0], false);
  p.box('slab', [-W, W, -SLAB, -0.3, -LEN, 0]);
  p.box('slab', [-OUT, OUT, BELOW, LOW_FLOOR - 0.3, -LEN, 0]);
  p.box('wall', [-OUT, -W, BELOW, ABOVE, -LEN, 0], false);
  p.box('wall', [W, OUT, BELOW, ABOVE, -LEN, 0], false);
  p.box('ceiling', [-W, W, H, HIGH_FLOOR - 0.3, -LEN, 0], false);
  p.box('ceiling', [-W, W, HIGH_FLOOR + STOREY, ABOVE, -LEN, 0], false);
  p.box('tile', [-OUT, OUT, BELOW, ABOVE, -LEN - 0.4, -LEN], false);
  for (const x of [-W, W]) for (const y of [0, H]) p.line([x, y, 0], [x, y, -LEN]);
  // Front cut of the shell, so the flat view reads as a section drawing.
  p.boxEdges([-W, W, 0, H, 0, 0]);
}

/**
 * The storeys above and below, cut open at the front like an architectural section, so tall frames
 * (9:16, 1:1) show a building instead of a solid slab. Seen only from outside; the main corridor's
 * floor and ceiling hide them from the inside views.
 */
function storey(p: PartBuilder, y: number, seed: number): void {
  const z = -ROOM_DEPTH;
  p.box('floor', [-W, W, y - 0.3, y, z, 0]);
  p.box('slab', [-W, W, y + STOREY, y + STOREY + 0.3, z, 0], false);
  p.box('tile', [-W, W, y, y + STOREY, z - 0.4, z]);
  p.box('tileAlt', [-W, W, y, y + 0.9, z - 0.02, z]);
  for (let fz = 0; fz > z; fz -= 1.2) p.line([-W, y + 0.002, fz], [W, y + 0.002, fz]);
  for (const lz of [-3, -8]) p.box('light', [-0.55, 0.55, y + STOREY - 0.05, y + STOREY, lz, lz - 1.4]);
  const dx = seed > 0 ? -1.3 : 0.35;
  p.box('door', [dx, dx + 0.95, y, y + 2.2, z + 0.1, z]);
  p.box('accent', [-1.6, 1.6, y + 2.45, y + 2.6, z + 0.1, z]);
  p.box('sign', [seed > 0 ? 0.6 : -1.5, seed > 0 ? 1.5 : -0.6, y + 1.3, y + 1.75, z + 0.08, z]);
}

function floorAndTrim(p: PartBuilder): void {
  for (let z = 0; z > -LEN; z -= 1.2) p.line([-W, 0.002, z], [W, 0.002, z]);
  for (const x of [-0.6, 0.6]) p.line([x, 0.002, 0], [x, 0.002, -LEN]);
  for (const s of [-1, 1]) {
    const face = s * W;
    const inner = face - s * 0.02;
    p.box('tileAlt', [face, inner, 0, 0.9, -LEN, 0], false);
    p.box('beam', [face, face - s * 0.05, 0.9, 0.97, -LEN, 0]);
  }
}

function portals(p: PartBuilder): void {
  for (let z = -2; z > -LEN + 1; z -= PORTAL) {
    for (const s of [-1, 1]) p.box('pillar', [s * W, s * (W - 0.28), 0, H, z, z - 0.45]);
    p.box('beam', [-W, W, H - 0.32, H, z, z - 0.45]);
  }
  for (let z = -4; z > -LEN + 1; z -= 4) {
    p.box('light', [-0.55, 0.55, H - 0.05, H, z, z - 1.4]);
  }
}

function doors(p: PartBuilder): void {
  let i = 0;
  for (let z = -4.6; z > -LEN + 4; z -= PORTAL / 2, i++) {
    const s = i % 2 === 0 ? 1 : -1;
    const face = s * W;
    p.box('pillar', [face, face - s * 0.1, 0, 2.3, z + 0.12, z - 1.12]);
    p.box('door', [face - s * 0.1, face - s * 0.12, 0, 2.16, z, z - 1.0]);
    p.box('glass', [face - s * 0.12, face - s * 0.13, 1.3, 1.9, z - 0.3, z - 0.6], false);
    p.box('sign', [face, face - s * 0.04, 1.45, 1.7, z + 0.5, z + 0.22]);
    // Framed pictures on the opposite wall.
    if (hash(i, 3) > 0.35) p.box('poster', [-face, -face + s * 0.04, 1.25, 2.1, z - 0.2, z - 1.4]);
  }
}

function props(p: PartBuilder): void {
  p.box('stairs', [-W, -W + 0.5, 0, 0.45, -13, -15.2]);
  p.box('stairs', [-W, -W + 0.08, 0.45, 0.95, -13, -15.2]);
  p.box('yellow', [W - 0.2, W - 0.04, 0.45, 1.05, -21, -21.18]);
  p.box('yellow', [-W + 0.04, -W + 0.2, 0.45, 1.05, -45, -45.18]);
  p.box('trainBody', [W - 0.5, W - 0.02, 0, 1.3, -29, -29.5]);
  p.box('accent', [W - 0.5, W - 0.02, 1.3, 1.7, -29.05, -29.45]);
  for (const z of [-11, -35]) {
    p.box('sign', [-0.9, 0.9, 2.25, 2.6, z, z - 0.08]);
    p.box('accent', [-0.75, 0.1, 2.33, 2.52, z + 0.01, z], false);
    for (const x of [-0.7, 0.7]) p.line([x, 2.6, z - 0.04], [x, H, z - 0.04]);
  }
}

/** Ceiling services between the light panels: vent grilles and hanging exit signs. */
function ceilingServices(p: PartBuilder): void {
  for (let z = -6; z > -LEN + 2; z -= 8) {
    for (const x of [-1.6, 1.6]) {
      p.box('beam', [x - 0.3, x + 0.3, H - 0.03, H, z, z - 0.6]);
      for (let k = 1; k < 5; k++) p.line([x - 0.3, H - 0.035, z - k * 0.12], [x + 0.3, H - 0.035, z - k * 0.12]);
    }
  }
  for (const z of [-19, -43]) {
    p.box('light', [-0.45, 0.45, 2.45, 2.75, z, z - 0.1]);
    p.box('signal', [-0.4, -0.05, 2.5, 2.7, z + 0.01, z], false);
    p.box('dark', [0.05, 0.38, 2.56, 2.64, z + 0.01, z], false);
    for (const x of [-0.35, 0.35]) p.line([x, 2.75, z - 0.05], [x, H, z - 0.05]);
  }
}

/** Things along the walls: extinguishers, notice boards, benches, a water cooler, door numbers. */
function wallFurniture(p: PartBuilder): void {
  for (let z = -2.6; z > -LEN + 4; z -= PORTAL * 2) {
    p.box('signal', [W - 0.2, W, 0.25, 0.85, z - 0.55, z - 0.73]);
    p.box('dark', [W - 0.16, W - 0.06, 0.85, 0.95, z - 0.6, z - 0.68]);
    p.box('sign', [W - 0.02, W - 0.04, 1.2, 1.5, z - 0.5, z - 0.78], false);
  }
  for (const z of [-6.3, -30.3, -54.3]) {
    const face = -W;
    p.box('beam', [face, face + 0.05, 1.0, 2.1, z, z - 1.8]);
    p.box('sign', [face + 0.05, face + 0.06, 1.1, 2.0, z - 0.1, z - 1.7], false);
    for (const [y, dz, key] of [[1.55, 0.2, 'poster'], [1.25, 0.9, 'yellow'], [1.6, 1.1, 'tileAlt']] as const) {
      p.box(key, [face + 0.06, face + 0.07, y, y + 0.35, z - dz, z - dz - 0.4], false);
    }
  }
  for (const z of [-22.3, -46.3]) {
    const face = -W;
    p.box('stairs', [face, face + 0.45, 0.42, 0.48, z, z - 1.6]);
    p.box('stairs', [face, face + 0.06, 0.48, 0.9, z, z - 1.6]);
    for (const dz of [0.1, 1.4]) p.box('dark', [face + 0.05, face + 0.4, 0, 0.42, z - dz, z - dz - 0.08]);
  }
  p.box('pillar', [W - 0.45, W - 0.05, 0, 1.0, -38.2, -38.6]);
  p.box('glass', [W - 0.4, W - 0.1, 1.0, 1.4, -38.25, -38.55]);
  p.box('accent', [W - 0.46, W - 0.04, 0.85, 0.9, -38.18, -38.62], false);
}

function farEnd(p: PartBuilder): void {
  const z = -LEN;
  p.box('door', [-0.95, 0, 0, 2.3, z + 0.1, z]);
  p.box('door', [0, 0.95, 0, 2.3, z + 0.1, z]);
  for (const x of [-0.7, 0.25]) p.box('glass', [x, x + 0.45, 1.1, 2.0, z + 0.12, z + 0.1], false);
  p.box('signal', [-0.5, 0.5, 2.5, 2.78, z + 0.14, z]);
  p.box('light', [-0.3, 0.3, 2.58, 2.7, z + 0.15, z + 0.14], false);
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'cooler', x: 2.4, z: -16, turn: 3 },
  { kind: 'copier', x: 2.3, z: -23.5, turn: 3 },
];

function buildCorridor(): BuiltPart {
  const p = new PartBuilder();
  shell(p);
  storey(p, LOW_FLOOR, -1);
  storey(p, HIGH_FLOOR, 1);
  floorAndTrim(p);
  portals(p);
  doors(p);
  props(p);
  ceilingServices(p);
  wallFurniture(p);
  farEnd(p);
  placeHeroes(p, HEROES);
  return p.build();
}

/** A small delivery robot that rolls up the corridor. */
function buildRobot(): BuiltPart {
  const p = new PartBuilder();
  p.box('trainBody', [-0.35, 0.35, 0.12, 0.85, -0.8, 0]);
  p.box('trainWindow', [-0.25, 0.25, 0.5, 0.75, 0, 0.02]);
  p.box('light', [-0.17, -0.07, 0.6, 0.66, 0.02, 0.03], false);
  p.box('light', [0.07, 0.17, 0.6, 0.66, 0.02, 0.03], false);
  p.box('trainSkirt', [-0.37, 0.37, 0.12, 0.3, -0.82, 0.02]);
  for (const x of [-0.37, 0.27]) for (const z of [-0.1, -0.6]) p.box('dark', [x, x + 0.1, 0, 0.18, z, z - 0.14]);
  p.line([0.2, 0.85, -0.6], [0.2, 1.35, -0.6]);
  p.box('accent', [0.15, 0.25, 1.35, 1.45, -0.55, -0.65]);
  return p.build();
}

const CORRIDOR_LIGHTS: readonly LightBeam[] = [
  { x: 0, y: H - 0.05, z: -4.7, width: 2.2, height: H },
  { x: 0, y: H - 0.05, z: -12.7, width: 2.2, height: H },
  { x: 0, y: H - 0.05, z: -20.7, width: 2.2, height: H },
  { x: 0, y: H - 0.05, z: -28.7, width: 2.2, height: H },
  { x: 0, y: H - 0.05, z: -36.7, width: 2.2, height: H },
  { x: 0, y: 2.55, z: -19.05, width: 1.6, height: 2.55, signal: true },
  { x: 0, y: 2.55, z: -43.05, width: 1.6, height: 2.55, signal: true },
];

const CORRIDOR_SIGNS: readonly SignSpot[] = [
  { x: -W, y: 2.35, z: -13, w: 1.8, h: 0.42, face: 'left', style: 'board', slot: 0 },
  { x: W, y: 2.3, z: -27, w: 2.2, h: 0.55, face: 'right', style: 'neon', slot: 2, broken: true },
  { x: -W, y: 2.3, z: -45, w: 2.2, h: 0.55, face: 'left', style: 'neon', slot: 3 },
  { x: 0, y: 2.25, z: -LEN, w: 2.2, h: 0.5, face: 'front', style: 'board', slot: 1 },
];

// The loop fills the corridor, so the office crowd keeps to the walls at the front and the far end.
const EXTRAS: readonly ExtraSpot[] = [
  { x: -2.2, z: -3.5, yaw: Math.PI / 2, look: 'office', act: 'wait' },
  { x: 2.2, z: -4.5, yaw: -Math.PI / 2, look: 'office', act: 'wait', seed: 2 },
  { x: -2.1, z: -34, yaw: Math.PI / 2, look: 'gent', act: 'wait' },
  { x: 1.9, z: -33, yaw: Math.PI, look: 'office', act: 'walk', to: [1.9, -45], seed: 4 },
  { x: -2.15, z: -39.6, yaw: Math.PI, look: 'reader', act: 'wait', seed: 1 },
  { x: -2.15, z: -40.5, yaw: 0, look: 'commuter', act: 'wait', seed: 5 },
];

export const corridor: SceneDef = {
  id: 'corridor',
  name: 'Corridor',
  bounds: [-OUT, OUT, BELOW, ABOVE, -LEN - 0.4, 0],
  signs: CORRIDOR_SIGNS,
  build: buildCorridor,
  framings: {
    '16:9': { halfHeight: 1.9, centre: [0, 1.5, 0] },
    '9:16': { halfHeight: 4.0, centre: [0, 1.5, 0] },
    '1:1': { halfHeight: 2.6, centre: [0, 1.5, 0] },
  },
  // The opening is narrower than the frame, so keep the vanishing points inside it.
  shots: scaleShots(0.72, 0.75),
  vertigo: { subject: [1.15, 0, -10] },
  // Loops cleanly down both side lanes clear of the central delivery robot (|x| <= 0.37) and wall props (|x| >= 2.2).
  route: [
    [1.15, -8],
    [1.15, -30],
    [-1.15, -30],
    [-1.15, -8],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.45,
  orbitRadius: 2.2,
  orbitClearance: 1.2,
  lights: CORRIDOR_LIGHTS,
  mover: {
    label: 'A delivery robot rolls past',
    build: buildRobot,
    length: 0.85,
    trip: { tripBeats: 16, farZ: -62, stopZ: -14, goneZ: 12 },
  },
};
