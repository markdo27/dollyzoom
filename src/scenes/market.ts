// Saigon night market lane (Chợ đêm Sài Gòn): a narrow lane between old tube shophouses with roller
// shutters, balconies of potted plants and AC units; striped tarp stalls on both sidewalks cooking
// phở, grilling and selling fruit and clothes; plastic stools and low tables spilling into the lane;
// parked motorbikes; concrete poles with tangled power lines; festoon bulbs zig-zagging overhead; a
// phở cart; a lantern gate; and a rider in a yellow raincoat threading through on a motorbike.
import { PartBuilder, type BuiltPart } from '../builder';
import type { PaletteKey } from '../palette';
import type { ExtraSpot } from '../extras';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { scaleShots } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

type Vec3 = readonly [number, number, number];
type StallKind = 'pho' | 'grill' | 'fruit' | 'clothes' | 'drinks';

const KERB = 3.2; // lane asphalt inside, raised sidewalk outside
const FRONT = 6.2; // shophouse fronts
const DEEP = 10;
const LEN = 96;
const FLOOR_H = 3.4;
const WALK_H = 0.12;
const EDGE = 2.85; // front edge of the stall tarps, hanging out over the lane
const TARP_LOW = 2.3; // tarp height at the front edge
const TARP_RISE = 0.2; // each slat steps up this much toward the shophouse
const COUNTER: readonly [number, number] = [3.4, 4.0];
const GATE_Z = -LEN + 10;
const CART_Z: readonly [number, number] = [-14.2, -15.8];
const POLE_Z0 = -6; // first pole; any nearer and its lamp floods the frame
const POLE_STEP = 15;
const FACADES: readonly PaletteKey[] = ['wall', 'tile', 'glass', 'tileAlt', 'rail', 'wall'];
// Nothing big in a near-black key (ink blots in noir) or in sign/yellow (they bloom in noir).
// Red (signal) stays rare: it is the one live colour in Noir Red.
const BOARDS: readonly PaletteKey[] = ['yellow', 'pillar', 'trainBody', 'glass', 'tile'];
const TARPS: readonly (readonly [PaletteKey, PaletteKey])[] = [
  ['signal', 'pillar'],
  ['trainBody', 'tileAlt'],
  ['pillar', 'glass'],
  ['tile', 'rail'],
  ['glass', 'pillar'],
];
const STOOLS: readonly PaletteKey[] = ['signal', 'trainBody', 'yellow', 'pillar'];
const WARES: readonly PaletteKey[] = ['yellow', 'signal', 'trainBody', 'sign', 'tile', 'tileAlt'];
const BIKES: readonly PaletteKey[] = ['trainBody', 'glass', 'rail', 'sign', 'yellow', 'tile'];
const KINDS: readonly StallKind[] = ['pho', 'grill', 'fruit', 'clothes', 'drinks', 'grill', 'fruit'];
const FOOD: ReadonlySet<StallKind> = new Set(['pho', 'grill', 'drinks']);

interface Stall {
  readonly s: number;
  readonly z0: number;
  readonly z1: number;
  readonly kind: StallKind;
  readonly i: number;
}

/** The stalls down both sidewalks, plus the gaps where motorbikes park. Pure, so beams can use it. */
function planStalls(): { stalls: Stall[]; gaps: [number, number, number][] } {
  const stalls: Stall[] = [];
  const gaps: [number, number, number][] = [];
  for (const s of [-1, 1]) {
    let z = s > 0 ? -6 : -5.4;
    let i = s > 0 ? 700 : 600;
    gaps.push([s, -0.6, z + 0.2]);
    while (z > GATE_Z + 5) {
      const len = 3.0 + hash(i, 1) * 1.4;
      const z1 = Math.max(GATE_Z + 3, z - len);
      // The first stall on the right cooks phở: slot 1's board hangs on it.
      const kind = s > 0 && stalls.every((st) => st.s < 0) ? 'pho' : KINDS[Math.floor(hash(i, 2) * KINDS.length)];
      stalls.push({ s, z0: z, z1, kind, i });
      const gap = 0.5 + hash(i, 3) * 2.2;
      if (gap > 1.5) gaps.push([s, z1 - 0.2, z1 - gap + 0.2]);
      z = z1 - gap;
      i++;
    }
  }
  return { stalls, gaps };
}

const PLAN = planStalls();

/** Sagging cable from a to b as a few straight pieces. */
function sag(p: PartBuilder, a: Vec3, b: Vec3, drop: number, pieces = 6): Vec3[] {
  const pts: Vec3[] = [];
  for (let k = 0; k <= pieces; k++) {
    const u = k / pieces;
    pts.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - drop * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u]);
  }
  for (let k = 0; k < pieces; k++) p.line(pts[k], pts[k + 1]);
  return pts;
}

function ground(p: PartBuilder): void {
  p.box('track', [-KERB, KERB, -2, 0, -LEN, 0]);
  for (const s of [-1, 1]) {
    p.box('floor', [s * KERB, s * (FRONT + DEEP), -2, WALK_H, -LEN, 0]);
    for (let z = -1.2; z > -LEN; z -= 1.2) p.line([s * KERB, WALK_H + 0.002, z], [s * FRONT, WALK_H + 0.002, z]);
    p.line([s * (KERB + 0.3), WALK_H + 0.002, 0], [s * (KERB + 0.3), WALK_H + 0.002, -LEN]);
  }
  // Wet concrete patches catching the bulbs, and a drain line down the middle.
  p.line([0.2, 0.004, 0], [0.2, 0.004, -LEN]);
  for (let z = -7; z > -LEN + 12; z -= 9) {
    const x = -1.6 + hash(z, 5) * 1.8;
    p.box('glass', [x, x + 1.1 + hash(z, 6), 0, 0.008, z, z - 1.4 - hash(z, 7) * 1.5], false);
  }
  for (let z = -11; z > -LEN + 8; z -= 21) p.box('beam', [1.6, 2.2, 0, 0.012, z, z - 0.6], false);
}

// ---------------------------------------------------------------- shophouses

/** Text signs hang on these stretches of facade, so the balconies there are left off. */
const SIGN_FACES: readonly [s: number, z0: number, z1: number][] = [
  [-1, -17, -21.4],
  [1, -25, -29],
  [-1, -38, -42],
  [1, -48, -52],
];

const signOn = (s: number, z0: number, z1: number): boolean =>
  SIGN_FACES.some(([ss, a, b]) => ss === s && z0 > b && z1 < a);

function shutter(p: PartBuilder, s: number, z0: number, z1: number, i: number): void {
  const face = s * FRONT;
  const [a, b] = [z0 - 0.3, z1 + 0.3];
  p.box('tile', [face, face - s * 0.24, 2.62, 2.9, a, b]);
  if (hash(i, 5) > 0.45) {
    // Shutter rolled up: a shop with shelves of stock under one strip light.
    p.box('glass', [face, face - s * 0.02, WALK_H, 2.62, a, b], false);
    p.box('light', [face - s * 0.02, face - s * 0.08, 2.42, 2.5, a - 0.4, b + 0.4], false);
    for (const y of [0.8, 1.45, 2.1]) p.line([face - s * 0.03, y, a], [face - s * 0.03, y, b]);
    p.box(WARES[i % WARES.length], [face, face - s * 0.3, 1.45, 1.75, a - 0.3, a - 1.2]);
  } else {
    p.box('rail', [face, face - s * 0.05, WALK_H, 2.62, a, b]);
    for (let y = 0.4; y < 2.6; y += 0.22) p.line([face - s * 0.06, y, a], [face - s * 0.06, y, b]);
  }
  // Shop name board over the shutter.
  p.box(BOARDS[Math.floor(hash(i, 6) * BOARDS.length)], [face, face - s * 0.14, 2.95, 3.32, z0 - 0.15, z1 + 0.15]);
}

function balcony(p: PartBuilder, s: number, y: number, a: number, b: number, seed: number): void {
  const face = s * FRONT;
  const out = face - s * 0.9;
  p.box('tile', [face, out, y - 0.14, y, a, b]);
  p.box('rail', [out, out + s * 0.06, y + 0.92, y + 0.98, a, b]);
  for (let z = a; z > b; z -= 0.2) p.line([out + s * 0.03, y, z], [out + s * 0.03, y + 0.92, z]);
  p.line([face, y + 0.95, a], [out, y + 0.95, a]);
  p.line([face, y + 0.95, b], [out, y + 0.95, b]);
  // Potted plants along the rail; now and then bougainvillea spilling over it.
  for (let z = a - 0.35, k = 0; z - 0.4 > b; z -= 1.7, k++) {
    if (hash(seed, k) < 0.4) continue;
    p.box('door', [out + s * 0.1, out + s * 0.45, y, y + 0.32, z, z - 0.35]);
    p.box('tileAlt', [out + s * 0.05, out + s * 0.5, y + 0.32, y + 0.75, z + 0.06, z - 0.42]);
  }
  if (hash(seed, 9) > 0.8) {
    // Bougainvillea spilling over the rail in a few small clumps.
    const z = a - 0.3;
    p.box('tileAlt', [out - s * 0.02, out - s * 0.18, y + 0.35, y + 1.05, z, z - 0.8], false);
    p.box('tileAlt', [out - s * 0.04, out - s * 0.14, y - 0.3, y + 0.35, z - 0.15, z - 0.4], false);
    p.box('signal', [out - s * 0.18, out - s * 0.22, y + 0.6, y + 0.85, z - 0.1, z - 0.35], false);
    p.box('signal', [out - s * 0.14, out - s * 0.18, y - 0.1, y + 0.1, z - 0.2, z - 0.35], false);
  }
  // Laundry on a line under the balcony ceiling.
  if (hash(seed, 11) > 0.72) {
    p.line([out + s * 0.2, y + 2.1, a], [out + s * 0.2, y + 2.1, b]);
    for (let z = a - 0.3, k = 0; z - 0.4 > b; z -= 0.7, k++) {
      p.box(WARES[(seed + k) % WARES.length], [out + s * 0.18, out + s * 0.22, y + 1.45, y + 2.1, z, z - 0.42], false);
    }
  }
}

function upperFloor(p: PartBuilder, s: number, z0: number, z1: number, f: number, i: number, plain: boolean): void {
  const face = s * FRONT;
  const y = f * FLOOR_H;
  const zm = (z0 + z1) / 2;
  const half = Math.min(1.1, (z0 - z1) / 2 - 0.5);
  // Folding glass doors or a window behind a grille. Lit rooms take 'sign', the twin of 'light'
  // in every colour palette, so these big panes never bloom into a smear in the film palettes.
  const h = hash(i * 7 + f, 3);
  p.box(h > 0.75 ? 'sign' : h > 0.4 ? 'trainWindow' : 'glass', [face, face - s * 0.05, y + 0.25, y + 2.45, zm + half, zm - half], false);
  p.line([face - s * 0.06, y + 0.25, zm], [face - s * 0.06, y + 2.45, zm]);
  // Balconies on the lower floors; the top floors are plain windows under a hood.
  if (!plain && f <= 3 && hash(i + f, 8) > 0.3) {
    balcony(p, s, y, z0 - 0.3, z1 + 0.3, i * 5 + f);
  } else {
    for (let z = zm + half - 0.15; z > zm - half; z -= 0.3) p.line([face - s * 0.1, y + 0.25, z], [face - s * 0.1, y + 2.45, z]);
    p.box('tile', [face, face - s * 0.55, y + 2.55, y + 2.65, zm + half + 0.15, zm - half - 0.15]);
  }
  // AC unit beside the doors.
  if (hash(i + f, 13) > 0.45 && z0 - z1 > 4.2) {
    const az = z0 - 0.25;
    p.box('pillar', [face, face - s * 0.42, y + 2.55, y + 3.05, az, az - 0.8]);
    p.line([face - s * 0.43, y + 2.65, az - 0.1], [face - s * 0.43, y + 2.95, az - 0.1]);
    p.line([face - s * 0.43, y + 2.65, az - 0.7], [face - s * 0.43, y + 2.95, az - 0.7]);
  }
}

function rooftop(p: PartBuilder, s: number, z0: number, z1: number, top: number, key: PaletteKey, i: number): void {
  const zm = (z0 + z1) / 2;
  if (hash(i, 3) > 0.35) p.box(key, [s * (FRONT + 2.2), s * (FRONT + 6), top, top + 2.5, z1 + 0.5, z0 - 0.5]);
  if (hash(i, 4) > 0.4) {
    // Stainless water tank on legs.
    p.box('rail', [s * (FRONT + 0.8), s * (FRONT + 1.8), top + 0.7, top + 1.6, zm + 0.5, zm - 0.5]);
    p.line([s * (FRONT + 0.9), top, zm + 0.4], [s * (FRONT + 0.9), top + 0.7, zm + 0.4]);
    p.line([s * (FRONT + 0.9), top, zm - 0.4], [s * (FRONT + 0.9), top + 0.7, zm - 0.4]);
  }
  if (hash(i, 7) > 0.6) p.line([s * (FRONT + 3), top, zm], [s * (FRONT + 3), top + 4.5, zm]);
}

function shophouse(p: PartBuilder, s: number, z0: number, z1: number, i: number): void {
  const floors = 3 + Math.floor(hash(i, 2) * 3);
  const top = floors * FLOOR_H + 0.6;
  const key = FACADES[Math.floor(hash(i, 1) * FACADES.length)];
  const face = s * FRONT;
  const plain = signOn(s, z0, z1);
  p.box(key, [face, s * (FRONT + DEEP), WALK_H, top, z1, z0]);
  p.box('beam', [face, face - s * 0.3, top - 0.4, top, z1, z0]);
  // Party wall between tube houses, standing proud of the fronts.
  p.box('tile', [face, face - s * 0.16, WALK_H, top + 0.35, z0, z0 - 0.2]);
  for (let f = 1; f < floors; f++) p.line([face - s * 0.003, f * FLOOR_H, z0], [face - s * 0.003, f * FLOOR_H, z1]);
  shutter(p, s, z0, z1, i);
  for (let f = 1; f < floors; f++) upperFloor(p, s, z0, z1, f, i, plain);
  rooftop(p, s, z0, z1, top, key, i);
  // A plain vertical shop sign now and then (the text ones are SignSpots).
  if (!plain && floors > 3 && hash(i, 17) > 0.55) {
    const vz = z1 + 0.35;
    p.box(BOARDS[Math.floor(hash(i, 19) * BOARDS.length)], [face - s * 0.1, face - s * 0.85, 3.6, 3.6 + 3.2, vz + 0.07, vz - 0.07]);
  }
}

function shophouses(p: PartBuilder): void {
  for (const s of [-1, 1]) {
    let z = 0;
    let i = s > 0 ? 400 : 300;
    while (z > -LEN + 0.5) {
      const z1 = Math.max(-LEN, z - (3.8 + hash(i, 9) * 2.2));
      shophouse(p, s, z, z1, i);
      z = z1;
      i++;
    }
  }
}

// ---------------------------------------------------------------- stalls

function tarp(p: PartBuilder, st: Stall): void {
  const { s, z0, z1 } = st;
  const [a, b] = TARPS[Math.floor(hash(st.i, 4) * TARPS.length)];
  const slats = 3;
  const w = (FRONT - EDGE) / slats;
  for (let k = 0; k < slats; k++) {
    const y = TARP_LOW + k * TARP_RISE;
    p.box(k % 2 === 0 ? a : b, [s * (EDGE + k * w), s * (EDGE + (k + 1) * w + 0.02), y, y + 0.05, z0, z1]);
  }
  p.box(a, [s * EDGE, s * (EDGE + 0.04), TARP_LOW - 0.32, TARP_LOW + 0.05, z0, z1]);
  // Poles and a fluorescent tube along the back.
  for (const z of [z0 - 0.1, z1 + 0.1]) p.box('rail', [s * (EDGE + 0.08), s * (EDGE + 0.14), 0, TARP_LOW, z, z - 0.06]);
  p.box('light', [s * (FRONT - 0.5), s * (FRONT - 0.6), TARP_LOW + 0.3, TARP_LOW + 0.38, z0 - 0.4, z1 + 0.4], false);
  // Bare bulbs on drop wires under the tarp.
  for (let z = z0 - 0.7; z > z1 + 0.4; z -= 1.8) {
    const x = s * 3.75;
    p.line([x, TARP_LOW + 0.16, z], [x, 2.02, z]);
    p.box('light', [x - 0.07, x + 0.07, 1.88, 2.02, z + 0.07, z - 0.07], false);
  }
}

function counter(p: PartBuilder, st: Stall): void {
  const { s, z0, z1 } = st;
  const [x0, x1] = [s * COUNTER[0], s * COUNTER[1]];
  p.box('pillar', [x0, x1, WALK_H, 0.92, z0 - 0.3, z1 + 0.3]);
  p.box('rail', [x0 - s * 0.05, x1, 0.92, 0.97, z0 - 0.25, z1 + 0.25]);
  p.box(TARPS[Math.floor(hash(st.i, 4) * TARPS.length)][0], [x0 - s * 0.01, x0 + s * 0.02, 0.35, 0.7, z0 - 0.4, z1 + 0.4], false);
}

function phoStall(p: PartBuilder, st: Stall): void {
  const { s, z0, z1 } = st;
  // Broth pot on a burner, smaller pots and stacks of bowls, a glass case of noodles and herbs.
  p.box('rail', [s * 4.25, s * 4.95, WALK_H, 0.55, z0 - 0.5, z0 - 1.2]);
  p.box('rail', [s * 4.2, s * 5.0, 0.55, 1.35, z0 - 0.45, z0 - 1.25]);
  p.box('beam', [s * 4.15, s * 5.05, 1.35, 1.42, z0 - 0.4, z0 - 1.3]);
  p.box('rail', [s * 3.5, s * 3.9, 0.97, 1.3, z0 - 1.5, z0 - 1.9]);
  p.box('glass', [s * 3.45, s * 3.95, 0.97, 1.55, z1 + 1.6, z1 + 0.5]);
  p.box('tileAlt', [s * 3.55, s * 3.85, 0.97, 1.12, z1 + 1.5, z1 + 0.6], false);
  for (const z of [z0 - 2.2, z0 - 2.5]) p.box('sign', [s * 3.55, s * 3.85, 0.97, 1.25, z, z - 0.22]);
}

function grillStall(p: PartBuilder, st: Stall): void {
  const { s, z0, z1 } = st;
  // Charcoal grill glowing along the counter front, trays of shellfish and skewers behind.
  p.box('beam', [s * 3.3, s * 3.75, 0.97, 1.08, z0 - 0.5, z1 + 0.5]);
  p.box('signal', [s * 3.33, s * 3.72, 1.08, 1.12, z0 - 0.6, z1 + 0.6], false);
  for (let z = z0 - 0.7; z > z1 + 0.6; z -= 0.45) p.line([s * 3.3, 1.14, z], [s * 3.75, 1.14, z]);
  for (let z = z0 - 0.5, k = 0; z - 0.6 > z1; z -= 0.9, k++) {
    p.box(WARES[(st.i + k) % WARES.length], [s * 4.4, s * 5.2, 0.8, 0.9, z, z - 0.7]);
  }
  p.box('rail', [s * 4.4, s * 5.2, WALK_H, 0.8, z0 - 0.4, z1 + 0.4]);
}

function fruitStall(p: PartBuilder, st: Stall): void {
  const { s, z0, z1 } = st;
  // Tiers of crates stepping up toward the shophouse, each heaped with a colour of fruit.
  for (let t = 0; t < 3; t++) {
    const x0 = 4.0 + t * 0.55;
    const y = 0.92 + t * 0.32;
    p.box('tileAlt', [s * x0, s * (x0 + 0.55), WALK_H, y, z0 - 0.3, z1 + 0.3]);
    for (let z = z0 - 0.4, k = 0; z - 0.5 > z1; z -= 0.75, k++) {
      p.box(WARES[Math.floor(hash(st.i * 3 + t, k) * WARES.length)], [s * (x0 + 0.05), s * (x0 + 0.5), y, y + 0.16, z, z - 0.6], false);
    }
  }
  // Bunches of bananas hanging from the tarp.
  for (let z = z0 - 0.6; z > z1 + 0.5; z -= 1.6) p.box('yellow', [s * 3.55, s * 3.75, 1.55, 2.05, z, z - 0.3]);
}

function clothesStall(p: PartBuilder, st: Stall): void {
  const { s, z0, z1 } = st;
  // Rails of shirts and dresses facing the lane.
  for (const x of [3.45, 4.6]) {
    p.line([s * x, 2.05, z0 - 0.2], [s * x, 2.05, z1 + 0.2]);
    for (let z = z0 - 0.35, k = 0; z - 0.3 > z1; z -= 0.5, k++) {
      const key = WARES[Math.floor(hash(st.i + x, k) * WARES.length)];
      p.box(key, [s * (x - 0.05), s * (x + 0.05), 1.15 + hash(k, x) * 0.3, 2.0, z, z - 0.4], false);
    }
  }
  p.box('glass', [s * (FRONT - 0.08), s * (FRONT - 0.12), 0.6, 2.0, z0 - 0.5, z0 - 1.1]);
}

function drinksStall(p: PartBuilder, st: Stall): void {
  const { s, z0, z1 } = st;
  // Sugarcane press, an ice box, and rows of bottles and cups.
  p.box('rail', [s * 4.2, s * 4.8, WALK_H, 1.25, z0 - 0.5, z0 - 1.2]);
  p.box('trainBody', [s * 4.3, s * 4.7, 1.25, 1.55, z0 - 0.6, z0 - 1.1]);
  p.box('pillar', [s * 4.2, s * 5.0, WALK_H, 0.7, z1 + 1.4, z1 + 0.5]);
  p.box('signal', [s * 4.2, s * 5.0, 0.7, 0.78, z1 + 1.4, z1 + 0.5]);
  for (let z = z0 - 1.6; z > z1 + 1.6; z -= 0.25) p.box('yellow', [s * 3.6, s * 3.75, 0.97, 1.25, z, z - 0.12], false);
  p.box('tileAlt', [s * 5.2, s * 5.4, WALK_H, 2.2, z0 - 0.4, z0 - 1.4]);
}

/** Low tables and plastic stools out in the lane in front of the food stalls. */
function seating(p: PartBuilder, st: Stall): void {
  const { s, z0, z1 } = st;
  if (!FOOD.has(st.kind)) return;
  if (s > 0 && z0 > CART_Z[1] - 0.6 && z1 < CART_Z[0] + 0.6) return;
  for (let z = z0 - 0.9, k = 0; z - 0.5 > z1; z -= 1.7, k++) {
    p.box('pillar', [s * 2.22, s * 2.78, 0.42, 0.47, z + 0.3, z - 0.3]);
    for (const dz of [0.22, -0.22]) for (const dx of [2.3, 2.7]) p.line([s * dx, 0, z + dz], [s * dx, 0.42, z + dz]);
    for (const dz of [0.62, -0.62]) {
      const key = STOOLS[Math.floor(hash(st.i * 9 + k, dz) * STOOLS.length)];
      p.box(key, [s * 2.35, s * 2.65, 0, 0.3, z + dz + 0.15, z + dz - 0.15]);
    }
  }
  // A tall stack of spare stools by the front pole.
  const key = st.i % 2 === 0 ? 'trainBody' : 'yellow';
  for (let k = 0; k < 4; k++) p.box(key, [s * 3.0, s * 3.32, k * 0.12, k * 0.12 + 0.3, z1 + 0.62, z1 + 0.3], k === 3);
}

function stalls(p: PartBuilder): void {
  const fill: Readonly<Record<StallKind, (p: PartBuilder, st: Stall) => void>> = {
    pho: phoStall,
    grill: grillStall,
    fruit: fruitStall,
    clothes: clothesStall,
    drinks: drinksStall,
  };
  for (const st of PLAN.stalls) {
    tarp(p, st);
    if (st.kind !== 'clothes') counter(p, st);
    fill[st.kind](p, st);
    seating(p, st);
  }
}

// ---------------------------------------------------------------- street furniture

/** A scooter parked nose to the lane, the way they line Saigon sidewalks. */
function motorbike(p: PartBuilder, s: number, z: number, key: PaletteKey): void {
  const y = WALK_H;
  for (const [x0, x1] of [[3.45, 3.95], [4.85, 5.35]] as const) {
    p.box('beam', [s * x0, s * x1, y, y + 0.5, z + 0.04, z - 0.04]);
  }
  p.box(key, [s * 3.8, s * 5.05, y + 0.3, y + 0.66, z + 0.13, z - 0.13]);
  p.box(key, [s * 3.78, s * 3.92, y + 0.3, y + 1.0, z + 0.16, z - 0.16]);
  p.box('tileAlt', [s * 4.25, s * 5.1, y + 0.66, y + 0.76, z + 0.12, z - 0.12]);
  p.box('light', [s * 3.7, s * 3.78, y + 0.9, y + 1.0, z + 0.06, z - 0.06], false);
  p.line([s * 3.86, y + 1.0, z], [s * 3.95, y + 1.12, z]);
  p.line([s * 3.95, y + 1.12, z + 0.34], [s * 3.95, y + 1.12, z - 0.34]);
}

function parkedBikes(p: PartBuilder): void {
  let n = 0;
  for (const [s, a, b] of PLAN.gaps) {
    for (let z = a - 0.3; z > b; z -= 0.8, n++) {
      if (hash(n, 31) < 0.25) continue;
      motorbike(p, s, z, BIKES[Math.floor(hash(n, 33) * BIKES.length)]);
    }
  }
}

/** Concrete poles with lamps, transformers and the famous tangle of cables strung between them. */
function polesAndWires(p: PartBuilder): void {
  const poles: Vec3[] = [];
  let k = 0;
  for (let z = POLE_Z0; z > GATE_Z; z -= POLE_STEP, k++) {
    const s = k % 2 === 0 ? 1 : -1;
    const x = s * (KERB + 0.12);
    const pz = z - (s > 0 ? 0 : 7);
    p.box('pillar', [x - 0.14, x + 0.14, 0, 9.6, pz + 0.14, pz - 0.14]);
    p.box('beam', [x - 0.9, x + 0.9, 8.7, 8.82, pz + 0.06, pz - 0.06]);
    // Lamp arm out over the lane.
    p.box('rail', [x, x - s * 1.4, 6.6, 6.68, pz + 0.04, pz - 0.04]);
    p.box('light', [x - s * 1.15, x - s * 1.55, 6.42, 6.6, pz + 0.12, pz - 0.12], false);
    if (k % 2 === 1) p.box('rail', [x + s * 0.14, x + s * 0.7, 7.2, 8.2, pz + 0.3, pz - 0.3]);
    // A coil of spare cable hanging on the pole.
    p.line([x - 0.2, 5.2, pz + 0.16], [x + 0.2, 4.6, pz + 0.16]);
    p.line([x + 0.2, 4.6, pz + 0.16], [x - 0.2, 4.4, pz + 0.16]);
    p.line([x - 0.2, 4.4, pz + 0.16], [x + 0.2, 5.0, pz + 0.16]);
    poles.push([x, 8.6, pz]);
  }
  for (let i = 0; i + 1 < poles.length; i++) {
    const [a, b] = [poles[i], poles[i + 1]];
    for (let w = 0; w < 6; w++) {
      const dy = -w * 0.32;
      const dx = (hash(i, w) - 0.5) * 1.4;
      sag(p, [a[0] + dx * 0.5, a[1] + dy, a[2]], [b[0] - dx * 0.5, b[1] + dy + 0.2, b[2]], 0.7 + hash(w, i) * 1.4);
    }
    // Service drops from the pole into the houses on both sides.
    for (const s of [-1, 1]) {
      for (let w = 0; w < 3; w++) {
        const z = a[2] - 1 - hash(i * 3 + w, s) * 9;
        sag(p, [a[0], 7.6 - w * 0.4, a[2]], [s * FRONT, 5.4 + hash(w, i) * 3, z], 0.5 + w * 0.3, 4);
      }
    }
  }
}

/** Festoon bulbs zig-zagging from side to side over the lane. */
function festoons(p: PartBuilder): void {
  const xEdge = EDGE + 0.2;
  let side = -1;
  let n = 0;
  for (let z = -4; z > GATE_Z + 2; z -= 5) {
    const a: Vec3 = [side * xEdge, 4.7, z];
    const b: Vec3 = [-side * xEdge, 4.7, z - 5];
    const pts = sag(p, a, b, 0.75, 8);
    for (let k = 1; k < pts.length - 1; k++, n++) {
      const [x, y, bz] = pts[k];
      p.line([x, y, bz], [x, y - 0.1, bz]);
      p.box(n % 3 === 0 ? 'yellow' : 'light', [x - 0.1, x + 0.1, y - 0.32, y - 0.1, bz + 0.1, bz - 0.1], false);
    }
    // Tie-off wires up to the shophouse balconies.
    p.line(a, [side * FRONT, 6.4, z]);
    side = -side;
  }
}

/** Phở cart parked at the lane edge: glass case, a steaming pot, a little roof on posts. */
function phoCart(p: PartBuilder): void {
  const [z0, z1] = CART_Z;
  const [x0, x1] = [2.05, 2.85];
  p.box('beam', [x0 + 0.05, x0 + 0.1, 0, 0.55, z0 - 0.25, z0 - 0.8]);
  p.box('beam', [x1 - 0.1, x1 - 0.05, 0, 0.55, z0 - 0.25, z0 - 0.8]);
  p.box('pillar', [x0, x1, 0.4, 1.0, z0, z1]);
  p.box('glass', [x0 + 0.05, x1 - 0.05, 1.0, 1.55, z0 - 0.05, z1 + 0.6]);
  p.box('light', [x0 + 0.1, x1 - 0.1, 1.48, 1.53, z0 - 0.1, z1 + 0.65], false);
  p.box('rail', [x0 + 0.08, x1 - 0.08, 1.0, 1.5, z1 + 0.55, z1 + 0.02]);
  for (const [x, z] of [[x0 + 0.03, z0 - 0.03], [x1 - 0.03, z0 - 0.03], [x0 + 0.03, z1 + 0.03], [x1 - 0.03, z1 + 0.03]] as const) {
    p.line([x, 1.55, z], [x, 2.2, z]);
  }
  p.box('yellow', [x0 - 0.1, x1 + 0.1, 2.2, 2.28, z0 + 0.1, z1 - 0.1]);
  p.line([x0 + 0.2, 0.9, z0], [x0 + 0.2, 1.05, z0 + 0.5]);
  p.line([x1 - 0.2, 0.9, z0], [x1 - 0.2, 1.05, z0 + 0.5]);
}

/** Lantern gate at the far end of the market, and the old hotel block across the street beyond. */
function gateAndFarEnd(p: PartBuilder): void {
  const z = GATE_Z;
  for (const s of [-1, 1]) {
    p.box('pillar', [s * 2.8, s * 3.3, 0, 7.0, z + 0.25, z - 0.25]);
    p.box('signal', [s * 3.0, s * 4.3, 7.35, 7.55, z + 0.4, z - 0.4]);
  }
  p.box('signal', [-3.4, 3.4, 6.2, 7.0, z + 0.3, z - 0.3]);
  p.box('signal', [-3.9, 3.9, 7.0, 7.35, z + 0.45, z - 0.45]);
  for (let x = -2.4; x <= 2.41; x += 0.8) {
    p.line([x, 6.2, z], [x, 5.9, z]);
    p.box('signal', [x - 0.18, x + 0.18, 5.4, 5.9, z + 0.18, z - 0.18]);
    p.box('yellow', [x - 0.04, x + 0.04, 5.15, 5.4, z + 0.04, z - 0.04], false);
  }
  // Hotel block closing the view.
  p.box('wall', [-16, 16, WALK_H, 26, -LEN - 8, -LEN]);
  for (let y = 3.6; y < 25; y += FLOOR_H) {
    for (let x = -7.5; x < 7.5; x += 2.2) {
      // Lit rooms in a key that never blooms: at the long lens these windows fill the frame.
      const lit = hash(x + 20, y) > 0.7;
      p.box(lit ? 'pillar' : hash(x, y + 3) > 0.5 ? 'glass' : 'trainWindow', [x, x + 1.3, y, y + 1.7, -LEN, -LEN + 0.06], false);
    }
  }
  p.box('beam', [-3, 3, WALK_H, 2.9, -LEN, -LEN + 0.1]);
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'canecart', x: 5.2, z: -38.5, y: WALK_H, turn: 3 },
];

function buildMarket(): BuiltPart {
  const p = new PartBuilder();
  ground(p);
  shophouses(p);
  stalls(p);
  parkedBikes(p);
  polesAndWires(p);
  festoons(p);
  phoCart(p);
  gateAndFarEnd(p);
  placeHeroes(p, HEROES);
  return p.build();
}

/** Rider in a yellow raincoat on a scooter, threading down the right of the lane, nose at z = 0. */
function buildScooter(): BuiltPart {
  const p = new PartBuilder();
  const c = 0.9;
  for (const [z0, z1] of [[-0.05, -0.6], [-1.3, -1.85]] as const) p.box('pillar', [c - 0.05, c + 0.05, 0, 0.55, z0, z1]);
  p.box('trainBody', [c - 0.2, c + 0.2, 0.32, 0.72, -0.5, -1.75]);
  p.box('rail', [c - 0.18, c + 0.18, 0.35, 1.05, -0.32, -0.52]);
  p.box('tileAlt', [c - 0.17, c + 0.17, 0.72, 0.82, -0.95, -1.7]);
  p.box('light', [c - 0.08, c + 0.08, 0.92, 1.06, -0.3, -0.27], false);
  p.box('signal', [c - 0.1, c + 0.1, 0.62, 0.74, -1.77, -1.74], false);
  p.line([c - 0.36, 1.16, -0.45], [c + 0.36, 1.16, -0.45]);
  // Rider: raincoat, legs, arms to the bars, helmet.
  p.box('tileAlt', [c - 0.21, c + 0.21, 0.55, 0.85, -0.7, -1.2]);
  p.box('yellow', [c - 0.25, c + 0.25, 0.82, 1.55, -0.95, -1.55]);
  p.box('yellow', [c - 0.27, c + 0.27, 0.7, 0.9, -0.9, -1.75], false);
  for (const s of [-1, 1]) p.box('yellow', [c + s * 0.2, c + s * 0.3, 1.18, 1.36, -0.5, -1.1]);
  p.box('sign', [c - 0.13, c + 0.13, 1.55, 1.85, -1.05, -1.35]);
  return p.build();
}

/** Beams: a few stall bulbs, the pole lamps, the gate lanterns and the neon spill. */
function marketLights(): LightBeam[] {
  const beams: LightBeam[] = [];
  // Only stalls well down the lane get a beam: near the camera the bulbs would flood the frame.
  const deep = PLAN.stalls.filter((st) => st.z0 < -14 && st.z0 > -56);
  for (const st of deep.filter((_, k) => k % 4 === 0)) {
    beams.push({ x: st.s * 3.75, y: 2.0, z: (st.z0 + st.z1) / 2, width: 1.0, height: 1.7 });
  }
  for (let z = POLE_Z0, k = 0; z > -60; z -= POLE_STEP, k++) {
    const s = k % 2 === 0 ? 1 : -1;
    const pz = z - (s > 0 ? 0 : 7);
    beams.push({ x: s * (KERB + 0.12 - 1.35), y: 6.42, z: pz, width: 2.6, height: 6.42, tilt: -s * 0.14 });
  }
  beams.push({ x: 0, y: 5.4, z: GATE_Z, width: 5.4, height: 5.4, signal: true });
  beams.push({ x: FRONT - 0.6, y: 4.8, z: -27, width: 2.8, height: 4.7, tilt: 0.24, signal: true });
  beams.push({ x: -(FRONT - 0.6), y: 4.2, z: -40, width: 2.6, height: 4.1, tilt: -0.24, signal: true });
  return beams;
}

const firstPho = PLAN.stalls.find((st) => st.kind === 'pho' && st.s > 0);

const MARKET_SIGNS: readonly SignSpot[] = [
  // PHỞ 24H on the phở stall's tarp, and again on the cart.
  { x: 4.45, y: 3.2, z: firstPho ? firstPho.z0 - 0.05 : -6, w: 2.4, h: 0.75, face: 'front', style: 'board', slot: 1 },
  { x: 2.45, y: 2.55, z: CART_Z[0] - 0.2, w: 0.9, h: 0.38, face: 'front', style: 'board', slot: 1 },
  { x: -(FRONT - 0.72), y: 7.4, z: -19.2, w: 0.9, h: 3.8, face: 'front', style: 'blade', slot: 0 },
  { x: FRONT, y: 5.15, z: -27, w: 3.4, h: 0.85, face: 'right', style: 'neon', slot: 2 },
  { x: -FRONT, y: 4.45, z: -40, w: 3.2, h: 0.85, face: 'left', style: 'neon', slot: 3, broken: true },
  { x: FRONT - 0.72, y: 7.0, z: -50, w: 0.9, h: 3.6, face: 'front', style: 'blade', slot: 2 },
  { x: 0, y: 11.2, z: -LEN, w: 8.4, h: 2.2, face: 'front', style: 'marquee', slot: 0 },
];

// Cooks behind the counters, regulars on the low stools at the phở tables, a shopper and a tourist.
const EXTRAS: readonly ExtraSpot[] = [
  { x: 4.6, z: -8.1, y: WALK_H, yaw: -Math.PI / 2, look: 'banhmi', act: 'vend' },
  { x: -4.6, z: -24.3, y: WALK_H, yaw: Math.PI / 2, look: 'juice', act: 'vend', seed: 2 },
  { x: 4.7, z: -30.4, y: WALK_H, yaw: -Math.PI / 2, look: 'ganh', act: 'wait', seed: 1 },
  { x: -2.5, z: -7.38, yaw: Math.PI, look: 'commuter', act: 'sit', seat: 0.3, seed: 3 },
  { x: -2.5, z: -23.91, yaw: 0, look: 'shopper', act: 'sit', seat: 0.3, seed: 4 },
  { x: 2.5, z: -28.58, yaw: Math.PI, look: 'tourist', act: 'sit', seat: 0.3, seed: 6 },
  { x: -3.0, z: -15.5, yaw: Math.PI / 2, look: 'gent', act: 'wait' },
  { x: 3.0, z: -16.4, yaw: -Math.PI / 2, look: 'tourist', act: 'photo', seed: 2 },
  { x: 1.75, z: -12, yaw: Math.PI, look: 'shopper', act: 'walk', to: [1.75, -21], seed: 5 },
];

export const market: SceneDef = {
  id: 'market',
  name: 'Saigon Night Market',
  bounds: [-(FRONT + DEEP), FRONT + DEEP, -2, 30, -LEN - 8, 0],
  signs: MARKET_SIGNS,
  build: buildMarket,
  framings: {
    '16:9': { halfHeight: 4.3, centre: [0, 3.3, 0] },
    '9:16': { halfHeight: 7.6, centre: [0, 5.8, 0] },
    '1:1': { halfHeight: 5.6, centre: [0, 4.2, 0] },
  },
  shots: scaleShots(0.84, 0.85),
  vertigo: { subject: [-1.3, 0, -10] },
  // Left half of the lane: clear of the left stools (x <= -2.22) and the scooter (x >= 0.63).
  route: [
    [-1.3, -9],
    [-1.3, -36],
    [-0.1, -36],
    [-0.1, -9],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.42,
  orbitRadius: 3,
  openAir: true,
  lights: marketLights(),
  // Film palettes: the lane is packed with bare bulbs, lit windows and a wide red gate, all close
  // to the long lens. At full value they bloom into one white smear (and a flat crimson band in
  // Noir Red), so they burn a little lower here. White lights still clear the bloom threshold;
  // the yellow and sign keys (wares, boards, stools) drop just under it.
  filmKeys: { light: 0.7, yellow: 0.74, sign: 0.68, signal: 0.42 },
  highAngle: { lift: 2.8, frame: 1.34, vy: 0.86, spread: 0.75 },
  mover: {
    label: 'A motorbike rides past',
    build: buildScooter,
    length: 2,
    trip: { tripBeats: 16, farZ: -80, stopZ: -22, goneZ: 24 },
  },
};
