// An original, procedurally built underground platform: stairs on the left, pillars, screen doors,
// a track on the right and a train waiting down the tunnel. Units are metres; the station runs
// from z = 0 (nearest the camera) to z = -LENGTH.
import { PartBuilder, type BuiltPart } from '../builder';
import type { ExtraSpot } from '../extras';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { REFERENCE_SHOTS } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

const LENGTH = 96;
const LEFT = -7.2;
const RIGHT = 6.6;
const FLOOR = 0;
const CEIL = 4.2;
const TRACK = -1.2;
const EDGE = 1.9; // platform edge x
const ABOVE = CEIL + 6;
const BELOW = TRACK - 4;
const L = LENGTH;

function shell(p: PartBuilder): void {
  p.box('floor', [LEFT, EDGE, TRACK, FLOOR, -L, 0], false);
  // Slab, pit and ceiling run well past the platform so tall framings never see the void.
  p.box('slab', [LEFT, EDGE, BELOW, FLOOR - 0.12, 0, 0.02]);
  p.box('track', [EDGE, RIGHT, BELOW, TRACK, -L, 0]);
  p.box('wall', [LEFT - 0.2, LEFT, BELOW, ABOVE, -L, 0], false);
  p.box('tile', [RIGHT - 0.2, RIGHT, BELOW, ABOVE, -L, 0], false);
  p.box('ceiling', [LEFT - 0.2, RIGHT, CEIL, ABOVE, -L, 0]);
  p.box('dark', [LEFT - 0.2, RIGHT, BELOW, ABOVE, -L - 0.4, -L]);
  // Outline where the shell meets itself.
  for (const y of [FLOOR, CEIL]) p.line([LEFT, y, 0], [LEFT, y, -L]);
  p.line([EDGE, FLOOR, 0], [EDGE, FLOOR, -L]);
  p.line([EDGE, TRACK, 0], [EDGE, TRACK, -L]);
  p.line([RIGHT - 0.2, TRACK, 0], [RIGHT - 0.2, TRACK, -L]);
  p.line([RIGHT - 0.2, CEIL, 0], [RIGHT - 0.2, CEIL, -L]);
}

function floorTiles(p: PartBuilder): void {
  const y = FLOOR + 0.002;
  for (let x = -4.4; x < EDGE; x += 0.9) p.line([x, y, 0], [x, y, -L]);
  for (let z = 0; z > -L; z -= 0.9) p.line([-4.4, y, z], [EDGE, y, z]);
  p.box('yellow', [0.95, 1.35, FLOOR, FLOOR + 0.02, -L, 0]);
}

function track(p: PartBuilder): void {
  for (let z = -0.3; z > -L; z -= 0.8) p.box('sleeper', [2.6, 5.6, TRACK, TRACK + 0.1, z, z - 0.26]);
  for (const x of [3.3, 4.85]) p.box('rail', [x, x + 0.1, TRACK + 0.1, TRACK + 0.26, -L, 0]);
}

function rightWall(p: PartBuilder): void {
  const face = RIGHT - 0.21;
  for (let y = TRACK; y <= CEIL; y += 0.7) p.line([face, y, 0], [face, y, -L]);
  for (let z = 0; z > -L; z -= 1.4) p.line([face, TRACK, z], [face, CEIL, z]);
  for (let i = 0; i < L / 1.4; i++) {
    for (let j = 0; j < 7; j++) {
      if (hash(i, j) > 0.78) {
        const z = -i * 1.4;
        const y = TRACK + j * 0.7;
        p.box('tileAlt', [face, face + 0.01, y, y + 0.7, z, z - 1.4], false);
      }
    }
  }
  p.box('accent', [face - 0.03, face, 2.3, 2.7, -L, 0]);
}

function stairs(p: PartBuilder): void {
  const x0 = LEFT;
  const x1 = -4.6;
  const steps = 16;
  const rise = (CEIL + 0.4) / steps;
  const run = 0.34;
  const zStart = -2.5;
  for (let i = 0; i < steps; i++) {
    const z = zStart - i * run;
    p.box('stairs', [x0, x1, FLOOR, (i + 1) * rise, z, z - run]);
  }
  const top = zStart - steps * run;
  p.box('wall', [x0, x1, CEIL, CEIL + 0.4, zStart, top], false);
  // Side wall starts halfway up so the lower flight stays visible from the platform.
  const wallStart = zStart - 7 * run;
  p.box('wall', [x1, x1 + 0.2, FLOOR, CEIL, wallStart, -30]);
  p.box('poster', [x1 + 0.2, x1 + 0.22, 1.2, 2.6, -12, -13.6]);
  p.box('poster', [x1 + 0.2, x1 + 0.22, 1.2, 2.6, -22, -23.6]);
  // Handrail following the slope.
  p.line([x1 + 0.25, 0.9, zStart], [x1 + 0.25, 0.9 + CEIL, top]);
}

function pillars(p: PartBuilder): void {
  for (let z = -7; z > -L + 4; z -= 11) {
    const [a, b] = [-2.3, -1.5];
    p.box('pillar', [a, b, FLOOR, CEIL, z, z - 0.8]);
    p.box('accent', [a - 0.05, b + 0.05, FLOOR, FLOOR + 0.14, z + 0.05, z - 0.85]);
    for (let k = 1; k < 5; k++) {
      const x = a + (k * (b - a)) / 5;
      p.line([x, FLOOR, z + 0.002], [x, CEIL, z + 0.002]);
      const zz = z - (k * 0.8) / 5;
      p.line([b + 0.002, FLOOR, zz], [b + 0.002, CEIL, zz]);
    }
    p.box('sign', [b, b + 0.03, 1.6, 2.2, z - 0.15, z - 0.65]);
    p.box('signal', [b + 0.03, b + 0.04, 1.8, 1.92, z - 0.2, z - 0.6], false);
    // Emergency call box mounted low on the platform face.
    p.box('signal', [b, b + 0.05, 1.05, 1.35, z - 0.3, z - 0.5], false);
  }
}

function ceiling(p: PartBuilder): void {
  for (let z = -1; z > -L; z -= 4) p.box('beam', [LEFT, RIGHT - 0.2, CEIL - 0.3, CEIL, z, z - 0.3]);
  for (let z = -2; z > -L; z -= 4) {
    for (const x of [-3.2, -0.4, 2.6, 4.9]) {
      p.box('light', [x, x + 0.16, CEIL - 0.42, CEIL - 0.34, z, z - 1.5]);
    }
  }
}

function hangingSign(p: PartBuilder, z = -4.6): void {
  p.box('sign', [-1.9, 1.3, 3.05, 3.5, z, z - 0.12]);
  p.box('yellow', [-0.1, 1.2, 3.1, 3.45, z + 0.01, z], false);
  p.box('signal', [-1.75, -1.25, 3.14, 3.42, z + 0.01, z], false);
  p.box('dark', [-1.7, 1.1, 2.65, 3.0, z - 0.02, z - 0.1]);
  for (const x of [-1.6, 1.0]) p.line([x, 3.5, z - 0.06], [x, CEIL - 0.3, z - 0.06]);
}

function screenDoors(p: PartBuilder): void {
  const x0 = EDGE - 0.16;
  const x1 = EDGE - 0.06;
  for (let z = -5; z > -L + 2; z -= 2.6) {
    p.box('door', [x0, x1, FLOOR, 1.6, z, z - 0.3]);
    p.box('glass', [x0 + 0.02, x1 - 0.02, 0.35, 1.45, z - 0.3, z - 2.6]);
  }
}

/** Round-ish grey columns nearer the edge, offset from the tiled pillars, as in a real platform. */
function edgeColumns(p: PartBuilder): void {
  for (let z = -12.5; z > -L + 4; z -= 11) {
    p.box('beam', [-0.1, 0.5, FLOOR, CEIL, z, z - 0.6]);
    p.box('beam', [-0.2, 0.6, CEIL - 0.25, CEIL, z + 0.1, z - 0.7]);
    p.box('accent', [-0.15, 0.55, FLOOR, FLOOR + 0.12, z + 0.05, z - 0.65]);
    p.line([0.2, FLOOR, z + 0.002], [0.2, CEIL - 0.25, z + 0.002]);
    p.box('dark', [-0.05, 0.45, FLOOR, 0.7, z + 0.5, z + 0.1]);
  }
}

/** Cable trays and ducts over the track side, hung from the slab, with cross braces. */
function services(p: PartBuilder): void {
  p.box('beam', [2.9, 3.6, CEIL - 0.85, CEIL - 0.7, -L, -1]);
  p.box('pillar', [4.5, 4.8, CEIL - 0.75, CEIL - 0.6, -L, -1]);
  p.box('beam', [-6.6, -5.6, CEIL - 0.75, CEIL - 0.55, -L, -8]);
  for (let z = -2; z > -L; z -= 3) {
    for (const x of [2.95, 3.55, 4.55, 4.75]) p.line([x, CEIL - 0.7, z], [x, CEIL - 0.3, z]);
  }
}

/** Screen-door posts and the header that runs along the platform edge. */
function doorFrames(p: PartBuilder): void {
  const x0 = EDGE - 0.2;
  const x1 = EDGE - 0.02;
  for (let z = -4.85; z > -L + 2; z -= 2.6) {
    p.box('dark', [x0, x1, FLOOR, 2.15, z, z - 0.15]);
    p.box('yellow', [x0 - 0.01, x0, 1.0, 1.08, z - 0.02, z - 0.13], false);
  }
  p.box('slab', [x0, x1, 2.15, 2.35, -L + 2, -4.85]);
  p.box('light', [x0 - 0.01, x0, 2.2, 2.3, -L + 2, -4.85], false);
  // Tactile dots along the yellow strip.
  for (let z = -0.15; z > -L; z -= 0.3) p.line([0.95, FLOOR + 0.025, z], [1.35, FLOOR + 0.025, z]);
}

/** Benches and bins between the pillars, a vending machine and ads beyond the stairs. */
function platformFurniture(p: PartBuilder): void {
  for (let z = -10; z > -L + 6; z -= 11) {
    p.box('stairs', [-3.9, -3.3, 0.42, 0.5, z, z - 2.2]);
    p.box('stairs', [-3.95, -3.85, 0.5, 0.95, z, z - 2.2]);
    for (const dz of [0.15, 2.0]) p.box('dark', [-3.85, -3.35, FLOOR, 0.42, z - dz, z - dz - 0.06]);
  }
  p.box('accent', [LEFT, LEFT + 0.75, FLOOR, 1.9, -33, -34.1]);
  p.box('glass', [LEFT + 0.75, LEFT + 0.77, 0.8, 1.7, -33.1, -33.8], false);
  p.box('light', [LEFT + 0.75, LEFT + 0.77, 1.72, 1.82, -33.1, -34], false);
  for (let z = -38; z > -L + 6; z -= 9) {
    p.box('accent', [LEFT, LEFT + 0.04, 1.0, 2.6, z, z - 3.4]);
    p.box('poster', [LEFT + 0.04, LEFT + 0.05, 1.15, 2.45, z - 0.15, z - 3.25], false);
  }
  for (const z of [-30, -62]) hangingSign(p, z);
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'vending', x: -6.75, z: -25, y: FLOOR, turn: 1 },
];

function buildStation(): BuiltPart {
  const p = new PartBuilder();
  shell(p);
  floorTiles(p);
  track(p);
  rightWall(p);
  stairs(p);
  pillars(p);
  ceiling(p);
  hangingSign(p);
  screenDoors(p);
  edgeColumns(p);
  services(p);
  doorFrames(p);
  platformFurniture(p);
  placeHeroes(p, HEROES);
  return p.build();
}

/** The train is built facing +z with its nose at z = 0; move the group to place it. */
function buildTrain(): BuiltPart {
  const p = new PartBuilder();
  const [x0, x1] = [2.55, 5.65];
  const len = 70;
  p.box('trainBody', [x0, x1, TRACK + 0.3, 2.9, -len, 0]);
  p.box('trainWindow', [x0 + 0.3, x1 - 0.3, 0.95, 2.4, 0, 0.03]);
  p.line([(x0 + x1) / 2, 0.95, 0.035], [(x0 + x1) / 2, 2.4, 0.035]);
  p.box('dark', [x0 + 0.7, x1 - 0.7, 2.47, 2.75, 0, 0.04]);
  p.box('accent', [x0, x1, 0.25, 0.7, 0.04, -len]);
  p.box('light', [x0 + 0.3, x0 + 0.85, -0.15, 0.12, 0, 0.05]);
  p.box('light', [x1 - 0.85, x1 - 0.3, -0.15, 0.12, 0, 0.05]);
  p.box('trainSkirt', [x0 + 0.05, x1 - 0.05, TRACK + 0.25, -0.35, 0, 0.12]);
  p.box('dark', [3.75, 4.45, TRACK + 0.35, -0.6, 0.12, 0.3]);
  // Side windows and doors on the platform side.
  for (let z = -2; z > -len; z -= 4) {
    p.box('trainWindow', [x0 - 0.02, x0, 1.0, 2.3, z, z - 1.6]);
    p.boxEdges([x0 - 0.03, x0 - 0.03, TRACK + 0.4, 2.6, z - 2.2, z - 3.4]);
  }
  return p.build();
}


const STATION_LIGHTS: readonly LightBeam[] = [
  { x: -0.32, y: CEIL - 0.34, z: -6.75, width: 2.6, height: CEIL - 0.34 },
  { x: -0.32, y: CEIL - 0.34, z: -14.75, width: 2.6, height: CEIL - 0.34 },
  { x: -0.32, y: CEIL - 0.34, z: -22.75, width: 2.6, height: CEIL - 0.34 },
  { x: -0.32, y: CEIL - 0.34, z: -30.75, width: 2.6, height: CEIL - 0.34 },
  { x: -3.12, y: CEIL - 0.34, z: -10.75, width: 2.4, height: CEIL - 0.34 },
  { x: -3.12, y: CEIL - 0.34, z: -26.75, width: 2.4, height: CEIL - 0.34 },
  { x: 2.68, y: CEIL - 0.34, z: -18.75, width: 3.0, height: CEIL - TRACK, tilt: -0.1 },
  { x: -1.5, y: 3.25, z: -4.66, width: 1.8, height: 3.25, signal: true },
];

const STATION_SIGNS: readonly SignSpot[] = [
  { x: RIGHT - 0.21, y: 3.2, z: -18, w: 5.5, h: 0.8, face: 'right', style: 'board', slot: 0 },
  { x: RIGHT - 0.21, y: 3.2, z: -40, w: 4.4, h: 0.8, face: 'right', style: 'neon', slot: 2 },
  { x: RIGHT - 0.21, y: 3.2, z: -62, w: 4.4, h: 0.8, face: 'right', style: 'neon', slot: 3, broken: true },
  { x: 0.6, y: 3.35, z: -30.6, w: 2.4, h: 0.5, face: 'front', style: 'marquee', slot: 1 },
  { x: -4.4, y: 1.9, z: -36, w: 2.0, h: 1.4, face: 'right', style: 'board', slot: 3 },
];

// On the platform: two on the benches, a queue and a busker along the back wall, all off the edge side.
const EXTRAS: readonly ExtraSpot[] = [
  { x: -3.55, z: -10.8, yaw: Math.PI / 2, look: 'reader', act: 'sit', seat: 0.5 },
  { x: -3.55, z: -22.3, yaw: Math.PI / 2, look: 'commuter', act: 'sit', seat: 0.5, seed: 3 },
  { x: -2.9, z: -16, yaw: Math.PI / 2, look: 'commuter', act: 'wait', seed: 1 },
  { x: -3.0, z: -27, yaw: Math.PI / 2, look: 'gent', act: 'wait' },
  { x: -5.5, z: -14, yaw: Math.PI / 2, look: 'busker', act: 'busk' },
  { x: -5.0, z: -20, yaw: Math.PI, look: 'shopper', act: 'walk', to: [-5.0, -31], seed: 2 },
  { x: -6.2, z: -9.5, yaw: Math.PI / 2, look: 'tourist', act: 'photo' },
];

export const station: SceneDef = {
  id: 'station',
  name: 'Subway Station',
  bounds: [LEFT - 0.2, RIGHT, BELOW, ABOVE, -L - 0.4, 0],
  signs: STATION_SIGNS,
  build: buildStation,
  framings: {
    '16:9': { halfHeight: 3.3, centre: [-0.7, 1.5, 0] },
    '9:16': { halfHeight: 4.6, centre: [1.4, 1.5, 0] },
    '1:1': { halfHeight: 4.0, centre: [0.2, 1.5, 0] },
  },
  shots: REFERENCE_SHOTS,
  vertigo: { subject: [-0.8, FLOOR, -10] },
  // Loops cleanly down the inner aisle (-0.8) and edge aisle (1.1), crossing between pillar bays at -5.8 and -37.5.
  route: [
    [-0.8, -5.8],
    [-0.8, -37.5],
    [1.1, -37.5],
    [1.1, -5.8],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.25,
  orbitRadius: 3.5,
  lights: STATION_LIGHTS,
  mover: {
    label: 'A train pulls in and passes',
    build: buildTrain,
    length: 70,
    trip: { tripBeats: 24, farZ: -95, stopZ: -24, goneZ: 80 },
  },
};
