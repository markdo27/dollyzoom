// An original night street: two-lane road, sidewalks, shophouses with lit windows and sign boards,
// street lamps strung with overhead wires, a crosswalk, and a bus that pulls up to the stop.
import { PartBuilder, type BuiltPart } from '../builder';
import type { PaletteKey } from '../palette';
import type { SceneDef } from './types';
import { hash } from './hash';

type Vec3 = [number, number, number];

const ROAD = 4.5;
const WALK = 8; // building fronts
const DEEP = 14; // building depth behind the front
const LEN = 160;
const CURB = 0.15;
const FLOOR_H = 3.2;
const FACADES: readonly PaletteKey[] = ['wall', 'tile', 'pillar', 'tileAlt', 'stairs'];
const SIGNS: readonly PaletteKey[] = ['sign', 'yellow', 'poster'];

function ground(p: PartBuilder): void {
  p.box('track', [-ROAD, ROAD, -2, 0, -LEN, 0]);
  for (const s of [-1, 1]) {
    p.box('floor', [s * ROAD, s * (WALK + DEEP), -2, CURB, -LEN, 0]);
    p.box('sign', [s * (ROAD - 0.35), s * (ROAD - 0.25), 0, 0.01, -LEN, 0], false);
    for (let z = 0; z > -LEN; z -= 1.5) p.line([s * ROAD, CURB + 0.002, z], [s * WALK, CURB + 0.002, z]);
  }
  for (let z = -1; z > -LEN; z -= 6) p.box('yellow', [-0.08, 0.08, 0, 0.012, z, z - 3], false);
  for (let x = -4; x < 4; x += 1) p.box('sign', [x + 0.1, x + 0.6, 0, 0.013, -24, -28.5], false);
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
  p.box('accent', [tx - 0.12, tx + 0.12, 4.4, 4.64, -23.28, -23.3], false);
  p.box('light', [tx - 0.12, tx + 0.12, 3.76, 4.0, -23.28, -23.3], false);
}

function buildStreet(): BuiltPart {
  const p = new PartBuilder();
  ground(p);
  buildings(p);
  lamps(p);
  busStopAndLights(p);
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

export const street: SceneDef = {
  id: 'street',
  name: 'Phố đêm',
  bounds: [-(WALK + DEEP), WALK + DEEP, -2, 24, -LEN - 8, 0],
  build: buildStreet,
  framings: {
    '16:9': { halfHeight: 5, centre: [0, 3.2, -6] },
    '9:16': { halfHeight: 9, centre: [0, 6.5, -6] },
    '1:1': { halfHeight: 6.5, centre: [0, 4.5, -6] },
  },
  shots: [
    { x: 0, y: -1.2, yaw: 0, pitch: 3 },
    { x: -2, y: -0.6, yaw: 12, pitch: 6 },
    { x: 2, y: -1.4, yaw: -10, pitch: 4 },
    { x: 0, y: 1.5, yaw: 0, pitch: -12 },
  ],
  mover: {
    label: 'Xe buýt chạy qua',
    build: buildBus,
    length: 12,
    trip: { tripBeats: 24, farZ: -150, stopZ: -30, goneZ: 40 },
  },
};
