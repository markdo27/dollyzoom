// An original night street: two-lane road, sidewalks, shophouses with lit windows and sign boards,
// street lamps strung with overhead wires, a crosswalk, and a bus that pulls up to the stop.
import { PartBuilder, type BuiltPart } from '../builder';
import type { PaletteKey } from '../palette';
import type { ExtraSpot } from '../extras';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { REFERENCE_SHOTS } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

type Vec3 = [number, number, number];

const ROAD = 4.5;
const WALK = 8; // building fronts
const DEEP = 14; // building depth behind the front
const LEN = 160;
const CURB = 0.15;
const FLOOR_H = 3.2;
const FACADES: readonly PaletteKey[] = ['wall', 'tile', 'pillar', 'tileAlt', 'stairs'];
const SIGNS: readonly PaletteKey[] = ['sign', 'yellow', 'poster', 'signal'];

function ground(p: PartBuilder): void {
  p.box('track', [-ROAD, ROAD, -2, 0, -LEN, 0]);
  for (const s of [-1, 1]) {
    p.box('floor', [s * ROAD, s * (WALK + DEEP), -2, CURB, -LEN, 0]);
    p.box('sign', [s * (ROAD - 0.35), s * (ROAD - 0.25), 0, 0.01, -LEN, 0], false);
    for (let z = 0; z > -LEN; z -= 1.5) p.line([s * ROAD, CURB + 0.002, z], [s * WALK, CURB + 0.002, z]);
  }
  for (let z = -1; z > -LEN; z -= 6) p.box('yellow', [-0.08, 0.08, 0, 0.012, z, z - 3], false);
  for (let x = -4; x < 4; x += 1) p.box('sign', [x + 0.1, x + 0.6, 0, 0.013, -24, -28.5], false);
  // Wet road puddle sheen patches under the streetlamps.
  for (let z = -15; z > -LEN + 10; z -= 24) {
    p.box('glass', [-2.2, -0.4, 0, 0.009, z, z - 2.6], false);
    p.box('glass', [1.1, 2.8, 0, 0.009, z - 8, z - 10.4], false);
  }
}

function windows(p: PartBuilder, s: number, z0: number, z1: number, floors: number, seed: number): void {
  const face = s * WALK;
  for (let f = 1; f < floors; f++) {
    const y = f * FLOOR_H + 0.7;
    let k = 0;
    for (let z = z0 - 0.8; z - 1.3 > z1; z -= 2.3, k++) {
      const key: PaletteKey = hash(seed + f, k) > 0.55 ? 'light' : 'trainWindow';
      p.box(key, [face, face - s * 0.05, y, y + 1.5, z, z - 1.3], false);
    }
  }
}

function shopFront(p: PartBuilder, s: number, z0: number, z1: number, seed: number): void {
  const face = s * WALK;
  p.box('glass', [face, face - s * 0.04, CURB + 0.3, 2.6, z0 - 0.6, z1 + 0.6], false);
  p.box('accent', [face, face - s * 1.3, 2.8, 3.0, z0 - 0.3, z1 + 0.3]);
  // Sign boards stick out over the sidewalk, the way shophouse signs do.
  const signKey = SIGNS[Math.floor(hash(seed, 9) * SIGNS.length)];
  const zs = (z0 + z1) / 2;
  p.box(signKey, [face - s * 0.1, face - s * 1.7, 3.4, 4.5, zs + 0.06, zs - 0.06]);
}

/** Balconies with rails, AC units and a vertical banner sign: the clutter of a shophouse face. */
function facadeClutter(p: PartBuilder, s: number, z: number, z1: number, floors: number, i: number): void {
  const face = s * WALK;
  const balconies = hash(i, 11) > 0.45;
  for (let f = 1; f < floors; f++) {
    const y = f * FLOOR_H;
    if (balconies) {
      p.box('beam', [face, face - s * 0.9, y - 0.12, y, z - 0.4, z1 + 0.4]);
      p.line([face - s * 0.9, y + 1.0, z - 0.4], [face - s * 0.9, y + 1.0, z1 + 0.4]);
      for (let rz = z - 0.4; rz > z1 + 0.4; rz -= 0.6) p.line([face - s * 0.9, y, rz], [face - s * 0.9, y + 1.0, rz]);
    }
    if (hash(i + f, 13) > 0.4) {
      const az = z - 0.3 - hash(i, f) * Math.max(0.5, z - z1 - 1.6);
      p.box('pillar', [face, face - s * 0.45, y + 2.2, y + 2.75, az, az - 0.8]);
      p.line([face - s * 0.46, y + 2.3, az - 0.1], [face - s * 0.46, y + 2.65, az - 0.7]);
    }
  }
  if (floors > 2 && hash(i, 17) > 0.35) {
    const key = SIGNS[Math.floor(hash(i, 19) * SIGNS.length)];
    const vz = z1 + 0.8;
    p.box(key, [face - s * 0.1, face - s * 0.9, 3.4, Math.min(floors * FLOOR_H - 0.4, 10), vz + 0.06, vz - 0.06]);
  }
}

/** Rows of parked scooters along the sidewalk edge. */
function scooters(p: PartBuilder): void {
  const bodies: readonly PaletteKey[] = ['accent', 'trainBody', 'yellow', 'sign', 'poster'];
  for (const s of [-1, 1]) {
    for (let z = -2; z > -LEN + 4; z -= 0.75) {
      const n = Math.floor((-z) / 0.75);
      if (hash(n, s > 0 ? 21 : 23) < 0.45) continue;
      if (s > 0 && z < -30 && z > -39) continue; // bus stop
      if (s < 0 && z > -13.5) continue; // keep the vertigo subject's line of sight clear
      const x0 = s * (ROAD + 0.9);
      const x1 = s * (ROAD + 2.6);
      const key = bodies[Math.floor(hash(n, 29) * bodies.length)];
      p.box('dark', [x0 + s * 0.05, x0 + s * 0.4, CURB, CURB + 0.34, z - 0.03, z - 0.09]);
      p.box('dark', [x1 - s * 0.4, x1 - s * 0.05, CURB, CURB + 0.34, z - 0.03, z - 0.09]);
      p.box(key, [x0 + s * 0.3, x1 - s * 0.35, CURB + 0.3, CURB + 0.7, z + 0.03, z - 0.15]);
      p.box('slab', [x0 + s * 0.8, x1 - s * 0.35, CURB + 0.75, CURB + 0.85, z + 0.02, z - 0.14], false);
      p.line([x0 + s * 0.3, CURB + 0.7, z - 0.06], [x0 + s * 0.15, CURB + 1.15, z - 0.06]);
      p.line([x0 + s * 0.15, CURB + 1.15, z + 0.2], [x0 + s * 0.15, CURB + 1.15, z - 0.3]);
    }
  }
}

/** Cars parked along the left curb, and manhole covers in the road. */
function parkedCars(p: PartBuilder): void {
  const bodies: readonly PaletteKey[] = ['wall', 'tile', 'poster', 'pillar'];
  let k = 0;
  for (let z = -14; z > -LEN + 10; z -= 17 + hash(k, 31) * 10, k++) {
    const [x0, x1] = [-ROAD + 0.25, -ROAD + 2.05];
    const key = bodies[k % bodies.length];
    p.box(key, [x0, x1, 0.3, 1.0, z, z - 4.3]);
    p.box(key, [x0 + 0.1, x1 - 0.1, 1.0, 1.5, z - 1.0, z - 3.2]);
    p.box('trainWindow', [x0 + 0.15, x1 - 0.15, 1.05, 1.42, z - 0.98, z - 1.0], false);
    p.box('light', [x0 + 0.1, x0 + 0.4, 0.65, 0.85, z + 0.01, z], false);
    p.box('light', [x1 - 0.4, x1 - 0.1, 0.65, 0.85, z + 0.01, z], false);
    for (const wz of [-0.7, -3.4]) for (const wx of [x0 - 0.02, x1 - 0.2]) p.box('dark', [wx, wx + 0.22, 0, 0.55, z + wz, z + wz - 0.6]);
  }
  for (let z = -9; z > -LEN; z -= 23) p.box('dark', [1.6, 2.3, 0, 0.012, z, z - 0.7], false);
}

function block(p: PartBuilder, s: number, z: number, z1: number, i: number): void {
  const floors = 2 + Math.floor(hash(i, 2) * 6);
  const top = floors * FLOOR_H;
  const key = FACADES[Math.floor(hash(i, 4) * FACADES.length)];
  p.box(key, [s * WALK, s * (WALK + DEEP), CURB, top, z1, z]);
  p.box('beam', [s * WALK, s * (WALK - 0.25), top - 0.3, top, z1, z]);
  for (let f = 1; f < floors; f++) {
    p.line([s * (WALK - 0.002), f * FLOOR_H, z], [s * (WALK - 0.002), f * FLOOR_H, z1]);
  }
  shopFront(p, s, z, z1, i);
  windows(p, s, z, z1, floors, i * 7);
  facadeClutter(p, s, z, z1, floors, i);
}

function buildings(p: PartBuilder): void {
  for (const s of [-1, 1]) {
    let z = 0;
    let i = s > 0 ? 100 : 0;
    while (z > -LEN + 6) {
      const z1 = Math.max(-LEN, z - (8 + Math.floor(hash(i, 1) * 12)));
      block(p, s, z, z1, i);
      // Some blocks leave a narrow alley before the next one.
      z = z1 - (hash(i, 5) > 0.7 ? 2.5 : 0);
      i++;
    }
  }
  // A tall building closes the far end of the street.
  p.box('wall', [-(WALK + DEEP), WALK + DEEP, CURB, 24, -LEN - 8, -LEN]);
  for (let y = 4; y < 23; y += FLOOR_H) {
    for (let x = -6; x < 6; x += 2.4) {
      p.box(hash(x, y) > 0.5 ? 'light' : 'trainWindow', [x, x + 1.3, y, y + 1.5, -LEN, -LEN + 0.05], false);
    }
  }
}

function lamps(p: PartBuilder): void {
  for (const s of [-1, 1]) {
    const x = s * (ROAD + 0.6);
    let last: Vec3 | null = null;
    for (let z = -3; z > -LEN + 2; z -= 12) {
      p.box('rail', [x - 0.08, x + 0.08, CURB, 6.5, z, z - 0.16]);
      p.box('rail', [x, x - s * 1.4, 6.3, 6.42, z, z - 0.16]);
      p.box('light', [x - s * 1.0, x - s * 1.5, 6.1, 6.3, z + 0.05, z - 0.21]);
      const top: Vec3 = [x, 7.2, z - 0.08];
      p.line([x, 6.5, top[2]], top);
      // Sagging bundle of overhead wires between poles.
      if (last) {
        for (const dy of [0, -0.25, -0.5]) {
          const mid: Vec3 = [x, top[1] - 0.9 + dy, (top[2] + last[2]) / 2];
          p.line([x, last[1] + dy, last[2]], mid);
          p.line(mid, [x, top[1] + dy, top[2]]);
        }
      }
      last = top;
    }
  }
}

function busStopAndLights(p: PartBuilder): void {
  const x = ROAD + 0.9;
  const [z0, z1] = [-32, -38];
  p.box('glass', [x + 1.5, x + 1.55, CURB, 2.5, z0, z1]);
  p.box('beam', [x, x + 1.6, 2.5, 2.62, z0, z1]);
  p.box('poster', [x + 1.45, x + 1.5, 0.6, 2.2, z0 - 0.3, z0 - 1.5]);
  p.box('stairs', [x + 0.9, x + 1.4, CURB, 0.6, z0 - 2, z1 + 0.4]);
  p.box('yellow', [x - 0.1, x + 0.1, CURB, 3.0, z0 + 0.6, z0 + 0.4]);
  p.box('sign', [x - 0.1, x + 0.1, 2.6, 3.2, z0 + 0.62, z0 + 0.38]);
  const tx = -(ROAD + 0.4);
  p.box('rail', [tx - 0.07, tx + 0.07, CURB, 4.8, -23.4, -23.54]);
  p.box('dark', [tx - 0.2, tx + 0.2, 3.6, 4.8, -23.3, -23.4]);
  p.box('signal', [tx - 0.13, tx + 0.13, 4.38, 4.66, -23.27, -23.3], false);
  p.box('light', [tx - 0.12, tx + 0.12, 3.76, 4.0, -23.28, -23.3], false);
  // Second crossing lamp on the opposite sidewalk + glowing red neon sign on the corner shop.
  p.box('signal', [WALK - 0.12, WALK - 1.9, 5.2, 5.9, -22.2, -22.34]);
  p.box('signal', [-(WALK - 0.12), -(WALK - 1.9), 4.6, 5.3, -34.2, -34.34]);
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'teastall', x: -6.2, z: -11, y: 0.15, turn: 1 },
];

function buildStreet(): BuiltPart {
  const p = new PartBuilder();
  ground(p);
  buildings(p);
  lamps(p);
  busStopAndLights(p);
  scooters(p);
  parkedCars(p);
  placeHeroes(p, HEROES);
  return p.build();
}

/** City bus in the right lane, nose at z = 0. */
function buildBus(): BuiltPart {
  const p = new PartBuilder();
  const [x0, x1] = [0.75, 3.35];
  const len = 12;
  p.box('trainBody', [x0, x1, 0.45, 3.3, -len, 0]);
  p.box('trainWindow', [x0 + 0.15, x1 - 0.15, 1.3, 2.8, 0, 0.03]);
  p.box('dark', [x0 + 0.5, x1 - 0.5, 2.9, 3.15, 0, 0.04]);
  p.box('accent', [x0, x1, 0.9, 1.15, 0.04, -len]);
  p.box('light', [x0 + 0.15, x0 + 0.6, 0.6, 0.85, 0, 0.05]);
  p.box('light', [x1 - 0.6, x1 - 0.15, 0.6, 0.85, 0, 0.05]);
  p.box('trainSkirt', [x0 + 0.05, x1 - 0.05, 0.35, 0.6, -len, 0.08]);
  for (const z of [-1.4, -9.6]) {
    for (const x of [x0 - 0.02, x1 - 0.28]) p.box('dark', [x, x + 0.3, 0, 0.95, z, z - 1.0]);
  }
  for (let z = -2.6; z > -len + 1; z -= 1.9) {
    for (const x of [x0 - 0.02, x1]) p.box('trainWindow', [x, x + 0.02, 1.5, 2.6, z, z - 1.5]);
  }
  p.box('door', [x0 - 0.03, x0, 0.45, 2.8, -1.1, -2.3]);
  return p.build();
}

const STREET_LIGHTS: readonly LightBeam[] = [
  { x: -(ROAD - 0.65), y: 6.1, z: -3.08, width: 3.4, height: 6.1, tilt: 0.14 },
  { x: ROAD - 0.65, y: 6.1, z: -3.08, width: 3.4, height: 6.1, tilt: -0.14 },
  { x: -(ROAD - 0.65), y: 6.1, z: -15.08, width: 3.6, height: 6.1, tilt: 0.14 },
  { x: ROAD - 0.65, y: 6.1, z: -15.08, width: 3.6, height: 6.1, tilt: -0.14 },
  { x: -(ROAD - 0.65), y: 6.1, z: -27.08, width: 3.6, height: 6.1, tilt: 0.14 },
  { x: ROAD - 0.65, y: 6.1, z: -27.08, width: 3.6, height: 6.1, tilt: -0.14 },
  { x: -(ROAD - 0.65), y: 6.1, z: -39.08, width: 3.8, height: 6.1, tilt: 0.14 },
  { x: ROAD - 0.65, y: 6.1, z: -39.08, width: 3.8, height: 6.1, tilt: -0.14 },
  { x: -(ROAD - 0.65), y: 6.1, z: -51.08, width: 3.8, height: 6.1, tilt: 0.14 },
  { x: ROAD - 0.65, y: 6.1, z: -51.08, width: 3.8, height: 6.1, tilt: -0.14 },
  // Crimson neon spill from the corner signs onto the wet sidewalks.
  { x: WALK - 1.2, y: 5.2, z: -22.27, width: 3.2, height: 5.1, tilt: 0.2, signal: true },
  { x: -(WALK - 1.2), y: 4.6, z: -34.27, width: 3.2, height: 4.5, tilt: -0.2, signal: true },
];

const STREET_SIGNS: readonly SignSpot[] = [
  { x: -(WALK - 0.75), y: 6.2, z: -17.5, w: 0.95, h: 3.4, face: 'front', style: 'blade', slot: 1 },
  { x: WALK - 0.75, y: 6.6, z: -27.5, w: 0.95, h: 3.8, face: 'front', style: 'blade', slot: 0 },
  { x: WALK, y: 6.0, z: -12.5, w: 3.6, h: 1.0, face: 'right', style: 'neon', slot: 2 },
  { x: -WALK, y: 5.7, z: -44, w: 4.2, h: 1.15, face: 'left', style: 'neon', slot: 3, broken: true },
  { x: WALK, y: 5.6, z: -52, w: 4.6, h: 1.3, face: 'right', style: 'board', slot: 1 },
  { x: -(WALK - 0.75), y: 6.4, z: -64.5, w: 0.95, h: 3.6, face: 'front', style: 'blade', slot: 2 },
  { x: 0, y: 9.4, z: -LEN, w: 10, h: 2.6, face: 'front', style: 'marquee', slot: 0 },
];

// Sidewalk life: a queue at the bus stop, a reader on the shelter bench, a bánh mì cart in a gap between the parked bikes, a busker.
const EXTRAS: readonly ExtraSpot[] = [
  { x: 4.95, z: -30.8, y: 0.15, yaw: -Math.PI / 2, look: 'commuter', act: 'wait' },
  { x: 5.2, z: -29.6, y: 0.15, yaw: -Math.PI / 2, look: 'gent', act: 'wait', seed: 2 },
  { x: 6.45, z: -35.2, y: 0.15, yaw: -Math.PI / 2, look: 'reader', act: 'sit', seat: 0.6, seed: 1 },
  { x: 5.0, z: -14, y: 0.15, yaw: -Math.PI / 2, look: 'tourist', act: 'photo' },
  { x: -6.2, z: -33.85, y: 0.15, yaw: Math.PI / 2, look: 'banhmi', act: 'vend' },
  { x: -5.4, z: -33.3, y: 0.15, yaw: -Math.PI / 2, look: 'shopper', act: 'wait', seed: 3 },
  { x: 7.45, z: -24.5, y: 0.15, yaw: -Math.PI / 2, look: 'busker', act: 'busk' },
];

export const street: SceneDef = {
  id: 'street',
  name: 'Night Street',
  bounds: [-(WALK + DEEP), WALK + DEEP, -2, 24, -LEN - 8, 0],
  signs: STREET_SIGNS,
  build: buildStreet,
  framings: {
    '16:9': { halfHeight: 5, centre: [0, 3.2, 0] },
    '9:16': { halfHeight: 9, centre: [0, 6.5, 0] },
    '1:1': { halfHeight: 6.5, centre: [0, 4.5, 0] },
  },
  shots: REFERENCE_SHOTS,
  vertigo: { subject: [-1.5, 0, -10] },
  // Open left road lane clear of parked cars (x <= -2.45) and the right-lane bus (x >= 0.75).
  route: [
    [-1.5, -10],
    [-1.5, -36],
    [-0.2, -36],
    [-0.2, -10],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.55,
  orbitRadius: 3.5,
  orbitClearance: 2.2,
  openAir: true,
  lights: STREET_LIGHTS,
  // Eye about 12 m up at the wide end (16:9), looking diagonally down the road: the angle the
  // tilt-shift miniature reads best from.
  highAngle: { lift: 2.3, frame: 1.4, vy: 0.9, spread: 0.8 },
  mover: {
    label: 'A bus drives past',
    build: buildBus,
    length: 12,
    trip: { tripBeats: 24, farZ: -150, stopZ: -30, goneZ: 40 },
  },
};
