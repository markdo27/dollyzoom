// Bến Thành Market, District 1, Saigon, at night: the approach down a wide avenue to the market's
// south gate, its clock tower over the arched entrance and the "CHỢ BẾN THÀNH" name board, long
// wings of arched windows lit along the cornice. Shophouses with shop boards line both sidewalks
// under tamarind trees and lamp posts; motorbikes park in rows, a bánh mì cart and a juice cart
// trade at the kerb, and a cyclo pedals past. Units are metres; the gate stands at z = -LEN.
import type { ExtraSpot } from '../extras';
import { PartBuilder, type BuiltPart } from '../builder';
import type { PaletteKey } from '../palette';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { scaleShots } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

const LEN = 70;
const ROAD = 7; // asphalt inside, raised sidewalk outside
const FRONT = 11; // shophouse fronts
const DEEP = 12;
const WALK_H = 0.15;
const FLOOR_H = 3.3;
const SHOPS_END = -61; // the shophouses stop here and the forecourt opens in front of the gate
const FORECOURT = -63; // kerb of the forecourt
const WING = 26; // half width of the market front
const WING_H = 5.6;
const GATE_FRONT = -LEN + 1.2; // the gate pavilion stands proud of the wings
const PAVILION: readonly [number, number] = [4.6, 6.4]; // half width and height
const TOWER: readonly [number, number] = [2.2, 10.2]; // half width and top
const CLOCK_Y = 8.2;
const CLOCK_R = 0.95;
const POLE_STEP = 16;
const FACADES: readonly PaletteKey[] = ['wall', 'tile', 'glass', 'tileAlt', 'rail', 'pillar'];
// Big areas never take a near-black key (ink blots in noir) or sign/yellow (they bloom in noir).
const BOARDS: readonly PaletteKey[] = ['trainBody', 'pillar', 'glass', 'tile', 'accent'];
const BIKES: readonly PaletteKey[] = ['trainBody', 'glass', 'rail', 'sign', 'yellow', 'tile', 'signal'];
const WARES: readonly PaletteKey[] = ['yellow', 'signal', 'trainBody', 'sign', 'tile', 'tileAlt'];

/** Shop names hang on these stretches of facade: [side, z0, z1]. */
const SIGN_FACES: readonly [number, number, number][] = [
  [-1, -12, -16],
  [1, -20, -24],
  [-1, -33, -37],
  [1, -44, -48],
];

function ground(p: PartBuilder): void {
  p.box('track', [-ROAD, ROAD, -2, 0, FORECOURT, 0]);
  for (const s of [-1, 1]) {
    p.box('floor', [s * ROAD, s * (FRONT + DEEP), -2, WALK_H, -LEN - 8, 0]);
    for (let z = -1.5; z > -LEN; z -= 1.5) p.line([s * ROAD, WALK_H + 0.002, z], [s * FRONT, WALK_H + 0.002, z]);
    p.box('pillar', [s * ROAD, s * (ROAD - 0.15), 0, 0.012, FORECOURT, 0], false);
  }
  // Lane markings: a dashed centre line, then the zebra crossing in front of the forecourt.
  for (let z = -2; z > FORECOURT + 6; z -= 6) p.box('pillar', [-0.07, 0.07, 0, 0.012, z, z - 3], false);
  for (let x = -6.4; x < 6.5; x += 1.1) p.box('pillar', [x, x + 0.55, 0, 0.012, FORECOURT + 4.5, FORECOURT + 1.5], false);
  // Paved forecourt between the road and the gate.
  p.box('stairs', [-ROAD, ROAD, -2, WALK_H, -LEN - 8, FORECOURT]);
  for (let x = -6; x <= 6; x += 2) p.line([x, WALK_H + 0.002, FORECOURT], [x, WALK_H + 0.002, -LEN]);
  for (let z = FORECOURT - 2; z > -LEN; z -= 2) p.line([-ROAD, WALK_H + 0.002, z], [ROAD, WALK_H + 0.002, z]);
  // Puddles catching the lamps.
  for (let z = -8; z > FORECOURT + 8; z -= 11) {
    const x = -5 + hash(z, 5) * 8;
    p.box('glass', [x, x + 1.2 + hash(z, 6), 0, 0.008, z, z - 1.2 - hash(z, 7) * 1.4], false);
  }
}

// ---------------------------------------------------------------- shophouses

const signOn = (s: number, z0: number, z1: number): boolean =>
  SIGN_FACES.some(([ss, a, b]) => ss === s && z0 > b && z1 < a);

function shophouse(p: PartBuilder, s: number, z0: number, z1: number, i: number): void {
  const face = s * FRONT;
  const floors = 3 + Math.floor(hash(i, 1) * 3);
  const top = WALK_H + floors * FLOOR_H;
  const key = FACADES[i % FACADES.length];
  p.box(key, [face, s * (FRONT + DEEP), WALK_H, top, z0, z1]);
  p.box('tile', [face, face - s * 0.3, top - 0.25, top, z0, z1]);
  // Ground floor: an open shop under a strip light, or a roller shutter.
  const [a, b] = [z0 - 0.3, z1 + 0.3];
  if (hash(i, 2) > 0.35) {
    p.box('glass', [face, face - s * 0.02, WALK_H, 2.7, a, b], false);
    p.box('light', [face - s * 0.02, face - s * 0.08, 2.5, 2.58, a - 0.4, b + 0.4], false);
    p.box(WARES[i % WARES.length], [face, face - s * 0.35, WALK_H, 1.2, a - 0.3, a - 1.4]);
    p.box(WARES[(i + 2) % WARES.length], [face, face - s * 0.3, 1.5, 1.8, b + 1.4, b + 0.3]);
  } else {
    p.box('rail', [face, face - s * 0.05, WALK_H, 2.7, a, b]);
    for (let y = 0.45; y < 2.7; y += 0.22) p.line([face - s * 0.06, y, a], [face - s * 0.06, y, b]);
  }
  if (!signOn(s, z0, z1)) p.box(BOARDS[Math.floor(hash(i, 6) * BOARDS.length)], [face, face - s * 0.14, 2.95, 3.3, z0 - 0.15, z1 + 0.15]);
  // Upper floors: tall shuttered windows, a small balcony on some.
  const zm = (z0 + z1) / 2;
  const half = Math.min(1.2, (z0 - z1) / 2 - 0.5);
  for (let f = 1; f < floors; f++) {
    const y = WALK_H + f * FLOOR_H;
    const h = hash(i * 7 + f, 3);
    p.box(h > 0.72 ? 'sign' : h > 0.38 ? 'trainWindow' : 'glass', [face, face - s * 0.05, y + 0.35, y + 2.45, zm + half, zm - half], false);
    p.line([face - s * 0.06, y + 0.35, zm], [face - s * 0.06, y + 2.45, zm]);
    if (hash(i + f, 8) > 0.55 && !signOn(s, z0, z1)) {
      const out = face - s * 0.8;
      p.box('tile', [face, out, y - 0.12, y, zm + half + 0.3, zm - half - 0.3]);
      p.box('rail', [out, out + s * 0.05, y + 0.9, y + 0.96, zm + half + 0.3, zm - half - 0.3]);
      for (let z = zm + half + 0.3; z > zm - half - 0.3; z -= 0.22) p.line([out + s * 0.03, y, z], [out + s * 0.03, y + 0.9, z]);
    }
  }
}

function shophouses(p: PartBuilder): void {
  for (const s of [-1, 1]) {
    let z = -0.5;
    let i = s > 0 ? 300 : 200;
    while (z > SHOPS_END + 3) {
      const z1 = Math.max(SHOPS_END, z - (4 + hash(i, 4) * 2.4));
      shophouse(p, s, z, z1, i);
      z = z1;
      i++;
    }
    // The block's end wall, seen across the forecourt.
    p.box('wall', [s * FRONT, s * (FRONT + DEEP), WALK_H, 13, SHOPS_END, SHOPS_END - 0.3]);
  }
}

// ---------------------------------------------------------------- the sidewalks

function tree(p: PartBuilder, x: number, z: number, k: number): void {
  p.box('door', [x - 0.16, x + 0.16, WALK_H, 3.6, z - 0.16, z + 0.16]);
  p.box('tile', [x - 0.55, x + 0.55, WALK_H, WALK_H + 0.06, z - 0.55, z + 0.55], false);
  // Tamarind canopy as three loose layers.
  const r = 1.5 + hash(k, 2) * 0.6;
  p.box('tileAlt', [x - r, x + r, 3.6, 4.5, z - r, z + r]);
  p.box('tileAlt', [x - r * 0.8, x + r * 0.7, 4.5, 5.3, z - r * 0.7, z + r * 0.8]);
  p.box('tileAlt', [x - r * 0.45, x + r * 0.5, 5.3, 5.9, z - r * 0.5, z + r * 0.4]);
}

function poles(p: PartBuilder): void {
  for (let z = -7, k = 0; z > SHOPS_END + 4; z -= POLE_STEP, k++) {
    const s = k % 2 === 0 ? 1 : -1;
    const pz = z - (s > 0 ? 0 : 8);
    const x = s * (ROAD + 0.35);
    p.box('beam', [x - 0.09, x + 0.09, WALK_H, 7.2, pz - 0.09, pz + 0.09]);
    p.box('beam', [x, x - s * 1.6, 7.05, 7.15, pz - 0.05, pz + 0.05]);
    p.box('light', [x - s * 1.25, x - s * 1.7, 6.88, 7.05, pz - 0.14, pz + 0.14]);
  }
}

function parkedBikes(p: PartBuilder): void {
  for (const s of [-1, 1]) {
    for (let z = s > 0 ? -5 : -9; z > SHOPS_END + 5; z -= s > 0 ? 13 : 15) {
      for (let k = 0; k < 5; k++) {
        const bz = z - k * 0.75;
        const x0 = s * (ROAD + 0.8);
        const x1 = s * (ROAD + 2.4);
        const key = BIKES[Math.floor(hash(bz, s + 4) * BIKES.length)];
        p.box('dark', [Math.min(x0, x1), Math.max(x0, x1), WALK_H, WALK_H + 0.5, bz - 0.05, bz - 0.11]);
        p.box(key, [Math.min(x0, x1) + 0.3, Math.max(x0, x1) - 0.3, WALK_H + 0.35, WALK_H + 0.8, bz - 0.02, bz - 0.14]);
        p.box('rail', [x0 - s * 0.05, x0 + s * 0.05, WALK_H + 0.6, WALK_H + 1.05, bz + 0.15, bz - 0.3], false);
      }
    }
  }
}

/** Near end of the juice press, metres: clear of the parked bike rows at z -31..-34.1 and -44..-47.1. */
const JUICE_Z = -35;

/** A glass-cased bánh mì cart under a lamp, and a sugarcane juice press with its stools. */
function carts(p: PartBuilder): void {
  const [x0, x1] = [-ROAD - 1.9, -ROAD - 0.5];
  const [z0, z1] = [-18, -19.6];
  p.box('pillar', [x0, x1, WALK_H + 0.3, WALK_H + 0.95, z0, z1]);
  p.box('glass', [x0 + 0.05, x1 - 0.05, WALK_H + 0.95, WALK_H + 1.5, z0 - 0.05, z1 + 0.05]);
  p.box('yellow', [x0 + 0.2, x1 - 0.2, WALK_H + 1.0, WALK_H + 1.2, z0 - 0.2, z1 + 0.2], false);
  p.box('tile', [x0 - 0.05, x1 + 0.05, WALK_H + 1.5, WALK_H + 1.58, z0 + 0.05, z1 - 0.05]);
  p.box('light', [x0 + 0.4, x1 - 0.4, WALK_H + 1.42, WALK_H + 1.48, z0 - 0.3, z1 + 0.3], false);
  for (const z of [z0 - 0.15, z1 + 0.15]) p.box('dark', [x0 + 0.1, x0 + 0.2, WALK_H, WALK_H + 0.3, z, z - 0.08]);
  // Juice press on the other kerb, with plastic stools, in the gap between two rows of bikes.
  const jx = ROAD + 0.6;
  const jz = JUICE_Z;
  p.box('trainBody', [jx, jx + 1.0, WALK_H, WALK_H + 1.0, jz, jz - 1.6]);
  p.box('rail', [jx + 0.1, jx + 0.9, WALK_H + 1.0, WALK_H + 1.35, jz - 0.3, jz - 1.1]);
  p.box('tileAlt', [jx + 0.3, jx + 0.4, WALK_H + 1.0, WALK_H + 2.2, jz - 1.3, jz - 1.4], false);
  for (let k = 0; k < 4; k++) {
    const z = jz - 2.2 - k * 0.6;
    const x = jx + 0.2 + (k % 2) * 0.7;
    p.box(k % 2 ? 'signal' : 'trainBody', [x, x + 0.32, WALK_H, WALK_H + 0.42, z, z - 0.32]);
  }
}

// ---------------------------------------------------------------- the market

/** A run of the wing: pilasters, tall arched windows, a cornice lit with bulbs, a hip roof. */
function wing(p: PartBuilder, s: number): void {
  const [inner, outer] = [s * PAVILION[0], s * WING];
  const [xa, xb] = [Math.min(inner, outer), Math.max(inner, outer)];
  const z = -LEN;
  p.box('tileAlt', [xa, xb, WALK_H, WING_H, z, z - 9]);
  p.box('pillar', [xa, xb, WING_H - 0.4, WING_H, z + 0.12, z]);
  p.box('pillar', [xa, xb, 2.55, 2.7, z + 0.08, z]);
  for (let y = WING_H; y < WING_H + 1.6; y += 0.4) {
    const inset = (y - WING_H) * 1.4;
    p.box('ceiling', [xa, xb, y, y + 0.4, z - 0.4 - inset, z - 8.6 + inset]);
  }
  for (let x = PAVILION[0] + 0.9; x < WING - 1.6; x += 2.6) {
    const wx = s * x;
    const [w0, w1] = [Math.min(wx, wx + s * 1.3), Math.max(wx, wx + s * 1.3)];
    for (const [y0, y1] of [[0.7, 2.2], [3.1, 4.8]] as const) {
      p.box('glass', [w0, w1, y0, y1, z + 0.02, z], false);
      p.box('pillar', [w0 + 0.15, w1 - 0.15, y1, y1 + 0.18, z + 0.05, z], false);
      p.box('pillar', [w0 + 0.4, w1 - 0.4, y1 + 0.18, y1 + 0.3, z + 0.05, z], false);
    }
    p.box('pillar', [w1 + 0.25, w1 + 0.55, WALK_H, WING_H - 0.4, z + 0.1, z]);
  }
  // Corner pavilion standing a little taller.
  const [ca, cb] = s > 0 ? [WING - 3.4, WING] : [-WING, -WING + 3.4];
  p.box('tileAlt', [ca, cb, WALK_H, WING_H + 1.4, z + 0.4, z - 9]);
  p.box('pillar', [ca, cb, WING_H + 1.0, WING_H + 1.4, z + 0.5, z + 0.4]);
  p.box('glass', [ca + 0.9, cb - 0.9, 1.0, 4.8, z + 0.42, z + 0.4], false);
  // Strings of bulbs along the cornice.
  for (let x = xa + 0.3; x < xb; x += 0.9) p.box('light', [x, x + 0.08, WING_H + 0.02, WING_H + 0.1, z + 0.16, z + 0.08], false);
}

/** The clock face: a stepped white disc, hour ticks, hands at ten past ten, and its frame. */
function clock(p: PartBuilder, z: number): void {
  const step = 0.1;
  for (let dy = -CLOCK_R; dy < CLOCK_R - 1e-6; dy += step) {
    const m = Math.min(Math.abs(dy), Math.abs(dy + step));
    const hw = Math.sqrt(Math.max(0, CLOCK_R * CLOCK_R - m * m));
    p.box('pillar', [-hw, hw, CLOCK_Y + dy, CLOCK_Y + dy + step, z, z + 0.04], false);
  }
  const ring = 28;
  for (let k = 0; k < ring; k++) {
    const [t0, t1] = [(k / ring) * Math.PI * 2, ((k + 1) / ring) * Math.PI * 2];
    const r = CLOCK_R + 0.02;
    p.line([r * Math.cos(t0), CLOCK_Y + r * Math.sin(t0), z + 0.05], [r * Math.cos(t1), CLOCK_Y + r * Math.sin(t1), z + 0.05]);
  }
  for (let h = 0; h < 12; h++) {
    const t = (h / 12) * Math.PI * 2;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    p.line([c * 0.78, CLOCK_Y + s * 0.78, z + 0.05], [c * 0.9, CLOCK_Y + s * 0.9, z + 0.05]);
  }
  const hand = (t: number, len: number): void => {
    p.line([0, CLOCK_Y, z + 0.06], [Math.cos(t) * len, CLOCK_Y + Math.sin(t) * len, z + 0.06]);
    p.line([0.02, CLOCK_Y, z + 0.06], [Math.cos(t) * len + 0.02, CLOCK_Y + Math.sin(t) * len, z + 0.06]);
  };
  hand(Math.PI / 2 - (Math.PI * 2 * 10.2) / 12, 0.5);
  hand(Math.PI / 2 - (Math.PI * 2 * 2) / 12, 0.75);
  p.box('dark', [-0.06, 0.06, CLOCK_Y - 0.06, CLOCK_Y + 0.06, z + 0.04, z + 0.07], false);
}

/** South gate: the pavilion with its three arches, the clock tower over it and a flag on top. */
function gate(p: PartBuilder): void {
  const [hw, ph] = PAVILION;
  const z = GATE_FRONT;
  const back = -LEN - 9;
  // Piers and lintel around the central arch, small side arches, the hall seen through them.
  p.box('tileAlt', [-hw, -1.7, WALK_H, ph, z, back]);
  p.box('tileAlt', [1.7, hw, WALK_H, ph, z, back]);
  p.box('tileAlt', [-1.7, 1.7, 4.3, ph, z, back]);
  for (let k = 0; k < 4; k++) {
    const w = 1.7 - k * 0.32;
    p.box('tileAlt', [-1.7, -w + 0.0, 3.6 + k * 0.18, 3.78 + k * 0.18, z, z - 1.2], false);
    p.box('tileAlt', [w, 1.7, 3.6 + k * 0.18, 3.78 + k * 0.18, z, z - 1.2], false);
  }
  for (const s of [-1, 1]) {
    const [a, b] = s > 0 ? [2.5, 3.7] : [-3.7, -2.5];
    p.box('glass', [a, b, WALK_H, 2.6, z + 0.02, z], false);
    p.box('pillar', [a - 0.1, b + 0.1, 2.6, 2.8, z + 0.06, z], false);
    p.box('pillar', [s * hw - 0.25, s * hw + 0.25, WALK_H, ph + 0.3, z + 0.15, z - 0.2]);
  }
  p.box('glass', [-1.7, 1.7, WALK_H, 4.3, z - 6, z - 6.1]);
  p.box('stairs', [-1.7, 1.7, -0.5, WALK_H, z, z - 6], false);
  for (let k = 0; k < 4; k++) {
    const x = -1.3 + k * 0.85;
    p.box(WARES[k % WARES.length], [x, x + 0.5, WALK_H, 1.0, z - 3 - k * 0.4, z - 3.6 - k * 0.4]);
  }
  p.box('light', [-1.2, 1.2, 3.9, 4.0, z - 1.5, z - 1.7], false);
  p.box('pillar', [-hw - 0.2, hw + 0.2, ph, ph + 0.3, z + 0.25, back]);
  // The clock tower.
  const [tw, top] = TOWER;
  const tz = z - 0.3;
  p.box('tileAlt', [-tw, tw, ph + 0.3, top, tz, tz - 4.4]);
  for (const s of [-1, 1]) p.box('pillar', [s * tw - 0.18, s * tw + 0.18, ph + 0.3, top, tz + 0.12, tz - 0.1]);
  clock(p, tz);
  p.box('pillar', [-tw - 0.3, tw + 0.3, top, top + 0.3, tz + 0.3, tz - 4.7]);
  for (let k = 0; k < 4; k++) {
    const w = tw - k * 0.5;
    p.box('ceiling', [-w, w, top + 0.3 + k * 0.4, top + 0.7 + k * 0.4, tz - 0.2 - k * 0.5, tz - 4.2 + k * 0.5]);
  }
  const fz = tz - 2.2;
  p.line([0, top + 1.9, fz], [0, top + 4.2, fz]);
  p.box('signal', [0.02, 1.0, top + 3.55, top + 4.15, fz + 0.01, fz - 0.01], false);
  p.box('yellow', [0.36, 0.52, top + 3.77, top + 3.93, fz + 0.015, fz + 0.011], false);
}

/** The hall roof seen over the wings, and a dark backdrop so the long lens never finds the sky's edge. */
function hallBehind(p: PartBuilder): void {
  for (let k = 0; k < 5; k++) {
    const w = WING - 2 - k * 1.5;
    p.box('ceiling', [-w, w, WING_H + 1.2 + k * 0.6, WING_H + 1.8 + k * 0.6, -LEN - 10 - k * 0.5, -LEN - 30]);
  }
  p.box('beam', [-WING - 4, WING + 4, WALK_H, 12, -LEN - 30, -LEN - 30.4]);
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'coconuts', x: -9.2, z: -21.6, y: 0.15, turn: 1 },
];

function buildBenThanh(): BuiltPart {
  const p = new PartBuilder();
  ground(p);
  shophouses(p);
  for (const s of [-1, 1]) {
    for (let z = -6 - (s > 0 ? 4 : 0), k = 0; z > SHOPS_END + 3; z -= 10, k++) tree(p, s * (ROAD + 2.1), z, k + s * 10);
  }
  poles(p);
  parkedBikes(p);
  carts(p);
  for (const s of [-1, 1]) wing(p, s);
  gate(p);
  hallBehind(p);
  placeHeroes(p, HEROES);
  return p.build();
}

/**
 * Cyclo (xích lô), nose at z = 0: the passenger's seat and folded hood in front between two
 * wheels, the driver in a conical hat pedalling the single wheel behind.
 */
function buildCyclo(): BuiltPart {
  const p = new PartBuilder();
  const c = 3.6;
  for (const s of [-1, 1]) {
    const x = c + s * 0.42;
    p.box('dark', [x - 0.03, x + 0.03, 0, 0.62, -0.08, -0.7]);
    p.box('rail', [x - 0.04, x + 0.04, 0.27, 0.35, -0.35, -0.43], false);
  }
  p.box('dark', [c - 0.03, c + 0.03, 0, 0.66, -1.85, -2.5]);
  p.box('trainBody', [c - 0.42, c + 0.42, 0.45, 0.62, -0.3, -0.95]);
  p.box('trainBody', [c - 0.42, c + 0.42, 0.62, 1.15, -0.85, -1.0]);
  p.box('signal', [c - 0.44, c + 0.44, 0.92, 1.22, -0.85, -1.18]);
  p.box('rail', [c - 0.04, c + 0.04, 0.3, 0.45, -1.0, -2.2], false);
  p.box('rail', [c - 0.36, c + 0.36, 0.1, 0.14, -0.05, -0.35], false);
  // Passenger with a shopping bag, and the driver standing on the pedals.
  p.box('tile', [c - 0.22, c + 0.22, 0.62, 1.25, -0.55, -0.85]);
  p.box('yellow', [c - 0.16, c + 0.16, 1.25, 1.5, -0.6, -0.84]);
  p.box('trainBody', [c + 0.2, c + 0.4, 0.62, 0.9, -0.35, -0.55], false);
  p.box('glass', [c - 0.2, c + 0.2, 0.9, 1.55, -1.55, -1.85]);
  p.box('dark', [c - 0.16, c + 0.16, 0.4, 0.95, -1.5, -1.8]);
  for (const s of [-1, 1]) p.box('glass', [c + s * 0.18, c + s * 0.28, 1.15, 1.45, -1.2, -1.6]);
  p.box('tileAlt', [c - 0.12, c + 0.12, 1.55, 1.72, -1.58, -1.82]);
  // Nón lá: a conical hat in three shrinking rings.
  p.box('yellow', [c - 0.3, c + 0.3, 1.74, 1.78, -1.4, -2.0]);
  p.box('yellow', [c - 0.18, c + 0.18, 1.78, 1.86, -1.52, -1.88]);
  p.box('yellow', [c - 0.07, c + 0.07, 1.86, 1.93, -1.63, -1.77]);
  p.line([c - 0.36, 1.18, -1.1], [c + 0.36, 1.18, -1.1]);
  return p.build();
}

function benThanhLights(): LightBeam[] {
  const beams: LightBeam[] = [];
  for (let z = -7, k = 0; z > SHOPS_END + 4; z -= POLE_STEP, k++) {
    const s = k % 2 === 0 ? 1 : -1;
    const pz = z - (s > 0 ? 0 : 8);
    beams.push({ x: s * (ROAD + 0.35 - 1.48), y: 6.88, z: pz, width: 2.8, height: 6.88, tilt: -s * 0.12 });
  }
  beams.push({ x: 0, y: 3.95, z: GATE_FRONT - 1.6, width: 3.0, height: 3.8 });
  beams.push({ x: -ROAD - 1.2, y: WALK_H + 1.45, z: -18.8, width: 1.2, height: 1.3 });
  beams.push({ x: 0, y: CLOCK_Y - 1.2, z: GATE_FRONT + 0.6, width: 4.0, height: CLOCK_Y - 1.2, signal: true });
  return beams;
}

const BEN_THANH_SIGNS: readonly SignSpot[] = [
  { x: 0, y: 5.25, z: GATE_FRONT + 0.01, w: 6.4, h: 0.9, face: 'front', style: 'board', slot: 0, text: 'CHỢ BẾN THÀNH' },
  { x: -ROAD - 1.2, y: WALK_H + 1.85, z: -17.95, w: 1.3, h: 0.36, face: 'front', style: 'board', slot: 1, text: 'BÁNH MÌ' },
  { x: ROAD + 1.1, y: WALK_H + 2.5, z: -32.95, w: 1.2, h: 0.34, face: 'front', style: 'board', slot: 1, text: 'NƯỚC MÍA' },
  // The editable shop names on the shophouses.
  { x: -FRONT, y: 3.15, z: -14, w: 3.6, h: 0.7, face: 'left', style: 'board', slot: 1 },
  { x: FRONT - 0.7, y: 6.6, z: -22, w: 0.9, h: 3.6, face: 'front', style: 'blade', slot: 0 },
  { x: -FRONT, y: 4.9, z: -35, w: 3.4, h: 0.85, face: 'left', style: 'neon', slot: 2 },
  { x: FRONT, y: 4.6, z: -46, w: 3.4, h: 0.85, face: 'right', style: 'neon', slot: 3, broken: true },
];

/** Locals on the sidewalks: the two stall keepers, their customers, tourists, a shopper, a gánh seller. */
const EXTRAS: readonly ExtraSpot[] = [
  { x: -9.6, z: -18.8, y: 0.15, yaw: Math.PI / 2, look: 'banhmi', act: 'vend' },
  { x: 9.2, z: JUICE_Z - 0.8, y: 0.15, yaw: -Math.PI / 2, look: 'juice', act: 'vend', seed: 2 },
  { x: 7.96, z: JUICE_Z - 2.36, y: 0.15, yaw: -Math.PI / 2, look: 'shopper', act: 'sit', seat: 0.57, seed: 1 },
  { x: 8.66, z: JUICE_Z - 2.96, y: 0.15, yaw: -Math.PI / 2, look: 'commuter', act: 'sit', seat: 0.57, seed: 5 },
  { x: -7.4, z: -13.4, y: 0.15, yaw: Math.PI / 2, look: 'tourist', act: 'photo' },
  { x: -7.5, z: -14.3, y: 0.15, yaw: Math.PI / 2, look: 'tourist', act: 'cheer', seed: 3 },
  { x: 10, z: -22.5, y: 0.15, yaw: Math.PI, look: 'shopper', act: 'walk', to: [10, -29.5], seed: 6 },
  { x: -5.6, z: -43, yaw: Math.PI, look: 'ganh', act: 'walk', to: [-5.6, -56], carry: true, seed: 2 },
];

export const benthanh: SceneDef = {
  id: 'benthanh',
  name: 'Ben Thanh Market, Saigon',
  bounds: [-(FRONT + DEEP), FRONT + DEEP, -2, 32, -LEN - 31, 0],
  signs: BEN_THANH_SIGNS,
  build: buildBenThanh,
  framings: {
    '16:9': { halfHeight: 4.3, centre: [0, 3.5, 0] },
    '9:16': { halfHeight: 7.6, centre: [0, 6.0, 0] },
    '1:1': { halfHeight: 5.6, centre: [0, 4.4, 0] },
  },
  shots: scaleShots(0.84, 0.85),
  vertigo: { subject: [-3.2, 0, -10] },
  // The left half of the avenue, clear of the parked bikes (|x| >= 7.8) and the cyclo (x >= 3.1).
  route: [
    [-3.2, -9],
    [-3.2, -38],
    [-1.2, -38],
    [-1.2, -9],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.42,
  orbitRadius: 3,
  openAir: true,
  lights: benThanhLights(),
  filmKeys: { light: 0.7, yellow: 0.74, sign: 0.68, signal: 0.42 },
  highAngle: { lift: 3.2, frame: 1.4, vy: 0.86, spread: 0.75 },
  mover: {
    label: 'A cyclo pedals past',
    build: buildCyclo,
    length: 2.5,
    trip: { tripBeats: 20, farZ: -58, stopZ: -22, goneZ: 24 },
  },
};
