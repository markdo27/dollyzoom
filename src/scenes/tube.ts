// A London Underground deep-level platform: one round tunnel lined in cream tiles with a coloured
// frieze, the platform on the left and the track on the right. Red ring roundels carry the station
// name on the curved track wall between poster frames, "Way out" passages open off the left wall,
// a dot-matrix indicator hangs over the platform and a round-roofed tube train with red doors
// runs in out of the dark running tunnel. Units are metres; the platform runs from z = 0 to -LEN.
import type { ExtraSpot } from '../extras';
import { PartBuilder, type BuiltPart } from '../builder';
import type { PaletteKey } from '../palette';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { scaleShots } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

const LEN = 90;
const L = LEN;
// Tunnel ring: centre and radius of the bore.
const CX = 0.5;
const CY = 1.0;
const R = 3.7;
const FLOOR = 0;
const TRACK = -1.0;
const EDGE = 1.35; // platform edge x
const OUT = 7; // the lining is solid out to here, so the front cut never shows a void
const TOP = CY + R + 3;
const BELOW = -4;
const STEP = 0.2; // size of the steps the round bore is built from
const STATION = 'BAKER STREET';
const PASSAGES: readonly (readonly [number, number])[] = [
  [-15.5, -18.5],
  [-51.5, -54.5],
];
const PASSAGE_H = 2.6;
const ROUNDEL_Z: readonly number[] = [-11, -33, -55, -77];
const ROUNDEL_Y = 1.55;
const ROUNDEL_R = 0.56;
const RING_STEP = 2.4;

/** Half width of the bore at height y (0 outside it). */
const halfWidth = (y: number): number => Math.sqrt(Math.max(0, R * R - (y - CY) * (y - CY)));
/** Height of the bore's crown above x. */
const crownAt = (x: number): number => CY + Math.sqrt(Math.max(0, R * R - (x - CX) * (x - CX)));
/** Tunnel wall x at height y on one side (-1 left, 1 right). */
const wallX = (s: number, y: number): number => CX + s * halfWidth(y);

const inPassage = (z0: number, z1: number): boolean => PASSAGES.some(([a, b]) => z0 > b && z1 < a);

interface Step {
  readonly side: -1 | 0 | 1; // -1 left rows, 0 crown columns, 1 right rows
  readonly a: number; // row: y0..y1, column: x0..x1
  readonly b: number;
  readonly at: number; // row: face x, column: soffit y
}

/** The round bore as steps: rows of slabs down the steep sides, columns across the crown. */
function planBore(): Step[] {
  const steps: Step[] = [];
  const steep = CY + R * Math.SQRT1_2;
  const rows: [number, number, number][] = [];
  for (let y = CY - R * Math.SQRT1_2; y < steep - 1e-6; y += STEP) {
    const y1 = Math.min(steep, y + STEP);
    const near = y <= CY && y1 >= CY ? 0 : Math.min(Math.abs(y - CY), Math.abs(y1 - CY));
    rows.push([y, y1, Math.sqrt(R * R - near * near)]);
  }
  for (const [y, y1, hw] of rows) if (y1 > FLOOR) steps.push({ side: -1, a: Math.max(FLOOR, y), b: y1, at: CX - hw });
  const x1 = CX + R * Math.SQRT1_2;
  for (let x = CX - R * Math.SQRT1_2; x < x1 - 1e-6; x += STEP) {
    const xe = Math.min(x1, x + STEP);
    const near = x <= CX && xe >= CX ? 0 : Math.min(Math.abs(x - CX), Math.abs(xe - CX));
    steps.push({ side: 0, a: x, b: xe, at: CY + Math.sqrt(R * R - near * near) });
  }
  for (const [y, y1, hw] of [...rows].reverse()) if (y1 > TRACK) steps.push({ side: 1, a: Math.max(TRACK, y), b: y1, at: CX + hw });
  return steps;
}

const BORE = planBore();

/** Tile colour of a band of wall at height y: cream, a frieze at head height, darker skirting. */
function liningKey(y: number, k: number): PaletteKey {
  if (y >= 2.2 && y < 2.6) return 'accent';
  if (y < 0.4 && y >= FLOOR) return 'tileAlt';
  return hash(k, Math.round(y * 5)) > 0.86 ? 'wall' : 'tile';
}

/** The z spans a left-wall row runs along: broken where a passage opens below the lintel. */
function rowSpans(mid: number): [number, number][] {
  const spans: [number, number][] = [];
  let z = 0;
  for (const [a, b] of mid < PASSAGE_H ? PASSAGES : []) {
    spans.push([z, a]);
    z = b;
  }
  spans.push([z, -L]);
  return spans;
}

function bore(p: PartBuilder): void {
  BORE.forEach((st, k) => {
    const mid = (st.a + st.b) / 2;
    if (st.side === -1) {
      for (const [a, b] of rowSpans(mid)) p.box(liningKey(mid, k), [-OUT, st.at, st.a, st.b, a, b], false);
    } else if (st.side === 1) {
      const key = liningKey(mid, k);
      p.box(key === 'tileAlt' ? 'tile' : key, [st.at, OUT, st.a, st.b, 0, -L], false);
    } else {
      p.box(hash(k, 7) > 0.88 ? 'wall' : 'tile', [st.a, st.b, st.at, TOP, 0, -L], false);
    }
  });
  // The lining past the 45 degree corners, so nothing behind the steps is ever open.
  const steep = CY + R * Math.SQRT1_2;
  for (const s of [-1, 1]) {
    const a = CX + s * R * Math.SQRT1_2;
    p.box('ceiling', [Math.min(a, s * OUT), Math.max(a, s * OUT), steep, TOP, 0, -L], false);
  }
}

/** The step outline from the left foot over the crown to the right foot, as [x, y] corners. */
function profile(): [number, number][] {
  const pts: [number, number][] = [];
  for (const st of BORE) {
    if (st.side === -1) pts.push([st.at, st.a], [st.at, st.b]);
    else if (st.side === 0) pts.push([st.a, st.at], [st.b, st.at]);
    else pts.push([st.at, st.b], [st.at, st.a]);
  }
  return pts;
}

/** Segment rings every few metres and tile courses running the length of the bore. */
function boreLines(p: PartBuilder): void {
  const pts = profile();
  for (let z = -RING_STEP / 2; z > -L; z -= RING_STEP) {
    for (let k = 0; k + 1 < pts.length; k++) {
      if (pts[k][0] < -2.5 && pts[k][1] < PASSAGE_H && PASSAGES.some(([a, b]) => z < a && z > b)) continue;
      p.line([pts[k][0], pts[k][1], z], [pts[k + 1][0], pts[k + 1][1], z]);
    }
  }
  for (let k = 4; k < pts.length; k += 6) p.line([pts[k][0], pts[k][1], 0], [pts[k][0], pts[k][1], -L]);
}

/** x of a flat panel hung on the side wall that tops out at yTop, just clear of every step. */
const flushX = (s: number, yTop: number): number => wallX(s, yTop + STEP) - s * 0.04;
const RING_X = flushX(1, ROUNDEL_Y + ROUNDEL_R);

function platform(p: PartBuilder): void {
  p.box('floor', [-OUT, EDGE, BELOW, FLOOR, -L, 0], false);
  p.line([EDGE, FLOOR, 0], [EDGE, FLOOR, -L]);
  p.line([EDGE, TRACK, 0], [EDGE, TRACK, -L]);
  const y = FLOOR + 0.002;
  for (let x = -2.6; x < EDGE - 0.4; x += 0.6) p.line([x, y, 0], [x, y, -L]);
  for (let z = 0; z > -L; z -= 0.6) p.line([wallX(-1, 0.1), y, z], [EDGE - 0.4, y, z]);
  // Stone coping at the edge and the yellow line behind it.
  p.box('stairs', [EDGE - 0.38, EDGE, FLOOR, FLOOR + 0.02, -L, 0], false);
  p.box('yellow', [EDGE - 0.62, EDGE - 0.5, FLOOR, FLOOR + 0.018, -L, 0], false);
}

function track(p: PartBuilder): void {
  p.box('track', [EDGE, OUT, BELOW, TRACK, -L, 0]);
  for (let z = -0.3; z > -L; z -= 0.75) p.box('sleeper', [1.7, 3.5, TRACK, TRACK + 0.1, z, z - 0.24]);
  for (const x of [1.95, 3.2]) p.box('rail', [x, x + 0.08, TRACK + 0.1, TRACK + 0.25, -L, 0]);
  // The two conductor rails of the four-rail system: one in the four-foot, one outside.
  p.box('beam', [2.55, 2.65, TRACK + 0.1, TRACK + 0.3, -L, 0]);
  p.box('beam', [3.45, 3.55, TRACK + 0.1, TRACK + 0.32, -L, 0]);
  // Cable runs on brackets along the track wall below the posters.
  for (const y of [0.15, 0.3, 0.45]) p.line([wallX(1, y) - 0.06, y, 0], [wallX(1, y) - 0.06, y, -L]);
}

/** A passage opening off the left wall: side walls, a lintel and a lit back wall. */
function passages(p: PartBuilder): void {
  for (const [a, b] of PASSAGES) {
    const inner = wallX(-1, PASSAGE_H);
    p.box('tile', [-OUT, inner, PASSAGE_H, PASSAGE_H + 0.3, a, b]);
    for (const z of [a, b]) {
      const t = z === a ? -0.2 : 0.2;
      p.box('tile', [-OUT, wallX(-1, 0.5), FLOOR, PASSAGE_H, z, z + t], false);
      p.line([wallX(-1, 0.5), FLOOR, z], [inner, PASSAGE_H, z]);
    }
    p.box('accent', [-OUT, -OUT + 0.1, FLOOR, PASSAGE_H, a, b], false);
    p.box('light', [-OUT + 0.4, -3.8, PASSAGE_H - 0.08, PASSAGE_H, a - 0.6, b + 0.6], false);
    p.box('tileAlt', [-OUT, inner, FLOOR, 0.3, a - 0.2, a - 0.22], false);
  }
}

/** Ring of the roundel on the curved track wall, stepped in the y-z plane. */
function roundel(p: PartBuilder, z: number): void {
  const yc = ROUNDEL_Y;
  const ro = ROUNDEL_R;
  const ri = 0.38;
  const x = RING_X;
  const step = 0.06;
  // Flat backing panel the ring is mounted on, reaching back into the curved wall.
  p.box('wall', [x + 0.03, wallX(1, yc - ro), yc - ro - 0.06, yc + ro + 0.06, z + ro + 0.08, z - ro - 0.08], false);
  for (let dz = -ro; dz < ro - 1e-6; dz += step) {
    const m = Math.abs(dz + step / 2);
    const ho = Math.sqrt(Math.max(0, ro * ro - m * m));
    const hi = m < ri ? Math.sqrt(ri * ri - m * m) : 0;
    const [z0, z1] = [z + dz, z + dz + step];
    if (hi > 0) {
      p.box('signal', [x, x + 0.03, yc + hi, yc + ho, z0, z1], false);
      p.box('signal', [x, x + 0.03, yc - ho, yc - hi, z0, z1], false);
      p.box('pillar', [x + 0.005, x + 0.03, yc - hi, yc + hi, z0, z1], false);
    } else {
      p.box('signal', [x, x + 0.03, yc - ho, yc + ho, z0, z1], false);
    }
  }
}

/** Track wall: roundels, framed posters between them and a light strip along the haunch. */
function trackWall(p: PartBuilder): void {
  for (const z of ROUNDEL_Z) roundel(p, z);
  for (let z = -4; z > -L + 4; z -= 5.5) {
    if (ROUNDEL_Z.some((r) => Math.abs(r - (z - 1.4)) < 2.6)) continue;
    const x = flushX(1, 2.3);
    p.box('poster', [x, wallX(1, 0.9), 0.9, 2.3, z, z - 2.8]);
    p.box(hash(z, 3) > 0.5 ? 'trainBody' : 'glass', [x - 0.005, x, 1.0, 2.2, z - 0.1, z - 2.7], false);
  }
}

function lightsAndServices(p: PartBuilder): void {
  // Two strip-light runs under the crown, and a cable tray over the track.
  for (const x of [-1.4, 0.9]) {
    const y = crownAt(x) - 0.3;
    for (let z = -2; z > -L + 1; z -= 3) p.box('light', [x, x + 0.14, y - 0.07, y, z, z - 2.2]);
    p.box('beam', [x - 0.06, x + 0.2, y, y + 0.08, -1.5, -L + 1]);
  }
  const y = crownAt(3.0) - 0.15;
  p.box('beam', [2.6, 3.1, y - 0.12, y, 0, -L]);
}

function benches(p: PartBuilder): void {
  for (let z = -7; z > -L + 6; z -= 12) {
    if (inPassage(z + 1, z - 3.5)) continue;
    const back = wallX(-1, 0.6) + 0.02;
    p.box('trainSkirt', [back, back + 0.48, 0.42, 0.5, z, z - 2.4]);
    p.box('trainSkirt', [back, back + 0.08, 0.5, 0.95, z, z - 2.4]);
    for (const dz of [0.2, 2.1]) p.box('dark', [back + 0.08, back + 0.42, FLOOR, 0.42, z - dz, z - dz - 0.08]);
    // Bin and a fire point between benches.
    p.box('rail', [back + 0.05, back + 0.4, FLOOR, 0.8, z - 3.4, z - 3.75]);
    p.box('signal', [back, back + 0.06, 1.2, 1.5, z - 4.4, z - 4.6], false);
  }
}

/** Dot-matrix indicator hung from the crown on two rods. */
function indicator(p: PartBuilder, z: number): void {
  p.box('dark', [-1.95, 0.75, 2.85, 3.4, z, z - 0.16]);
  for (const x of [-1.6, 0.4]) p.line([x, 3.4, z - 0.08], [x, crownAt(x) - 0.02, z - 0.08]);
}

/** The far end: the platform wall with its own way-out, and the black running tunnel mouth. */
function farEnd(p: PartBuilder): void {
  p.box('tile', [-OUT, OUT, BELOW, TOP, -L - 0.3, -L]);
  p.box('dark', [EDGE + 0.15, wallX(1, 0.6) - 0.2, TRACK, 2.55, -L + 0.02, -L], false);
  p.box('accent', [-OUT, EDGE, 2.2, 2.6, -L + 0.03, -L], false);
  p.box('beam', [-2.0, -0.2, FLOOR, 2.3, -L + 0.03, -L], false);
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'ticket', x: -2.75, z: -28.5, y: FLOOR, turn: 1 },
];

function buildTube(): BuiltPart {
  const p = new PartBuilder();
  bore(p);
  boreLines(p);
  platform(p);
  track(p);
  passages(p);
  trackWall(p);
  lightsAndServices(p);
  benches(p);
  for (const z of [-8.5, -46]) indicator(p, z);
  farEnd(p);
  placeHeroes(p, HEROES);
  return p.build();
}

// ---------------------------------------------------------------- train

const CAR = 16.4;
const CARS = 4;
const TRAIN_LEN = CAR * CARS;
const BODY: readonly [number, number] = [1.5, 3.5];
const FLOOR_T = -0.75;

/** Tube train facing +z, nose at z = 0: a low round roof, red doors and a red cab front. */
function buildTubeTrain(): BuiltPart {
  const p = new PartBuilder();
  const [x0, x1] = BODY;
  p.box('trainBody', [x0, x1, FLOOR_T, 1.6, -TRAIN_LEN, 0]);
  // Round roof in steps that follow the bore.
  p.box('trainBody', [x0 + 0.06, x1 - 0.06, 1.6, 1.92, -TRAIN_LEN, 0]);
  p.box('trainBody', [x0 + 0.22, x1 - 0.22, 1.92, 2.1, -TRAIN_LEN, 0]);
  p.box('trainBody', [x0 + 0.5, x1 - 0.5, 2.1, 2.2, -TRAIN_LEN, 0]);
  p.box('trainSkirt', [x0 - 0.01, x1 + 0.01, FLOOR_T, -0.25, -TRAIN_LEN, 0]);
  // Cab front: red, a wide windscreen, headlights and the destination blind.
  p.box('signal', [x0, x1, FLOOR_T, 0.75, 0, 0.05]);
  p.box('signal', [x0 + 0.06, x1 - 0.06, 0.75, 1.92, 0, 0.03]);
  p.box('trainWindow', [x0 + 0.3, x1 - 0.3, 0.85, 1.7, 0.03, 0.06]);
  p.box('dark', [x0 + 0.6, x1 - 0.6, 1.76, 1.9, 0.03, 0.06]);
  for (const x of [x0 + 0.25, x1 - 0.55]) p.box('light', [x, x + 0.3, 0.3, 0.45, 0.05, 0.08], false);
  p.box('dark', [2.25, 2.75, FLOOR_T + 0.05, 0.1, 0.05, 0.25]);
  p.line([(x0 + x1) / 2, 0.85, 0.065], [(x0 + x1) / 2, 1.7, 0.065]);
  for (let c = 0; c < CARS; c++) {
    const z0 = -c * CAR;
    // Gap between cars, then the door pairs and windows down the platform side.
    if (c > 0) p.box('dark', [x0 + 0.02, x1 - 0.02, FLOOR_T, 1.9, z0 + 0.12, z0 - 0.12]);
    for (const dz of [2.6, 8.2, 13.8]) {
      const z = z0 - dz;
      p.box('signal', [x0 - 0.02, x0, FLOOR_T + 0.55, 1.75, z, z - 1.6]);
      p.box('trainWindow', [x0 - 0.03, x0 - 0.01, 0.85, 1.5, z - 0.12, z - 0.7], false);
      p.box('trainWindow', [x0 - 0.03, x0 - 0.01, 0.85, 1.5, z - 0.9, z - 1.48], false);
      p.line([x0 - 0.035, FLOOR_T + 0.55, z - 0.8], [x0 - 0.035, 1.75, z - 0.8]);
    }
    for (const dz of [4.4, 6.4, 10.0, 12.0]) {
      const z = z0 - dz;
      p.box('trainWindow', [x0 - 0.02, x0, 0.75, 1.55, z + 0.6, z - 0.9]);
    }
  }
  return p.build();
}

// ---------------------------------------------------------------- lights and signs

function tubeLights(): LightBeam[] {
  const beams: LightBeam[] = [];
  for (let z = -6; z > -48; z -= 9) {
    beams.push({ x: -1.33, y: crownAt(-1.4) - 0.37, z, width: 2.4, height: crownAt(-1.4) - 0.37 });
  }
  beams.push({ x: 0.97, y: crownAt(0.9) - 0.37, z: -22, width: 2.6, height: crownAt(0.9) - 0.37 - TRACK, tilt: -0.08 });
  for (const [a, b] of PASSAGES) beams.push({ x: -4.4, y: PASSAGE_H, z: (a + b) / 2, width: 1.6, height: PASSAGE_H });
  beams.push({ x: -0.6, y: 3.1, z: -8.6, width: 1.8, height: 3.1, signal: true });
  return beams;
}

const ROUNDEL_SIGNS: readonly SignSpot[] = ROUNDEL_Z.map((z, i) => ({
  x: RING_X - 0.01,
  y: ROUNDEL_Y,
  z,
  w: 1.5,
  h: 0.28,
  face: 'right',
  style: 'board',
  slot: i % 4,
  text: STATION,
}));

const TUBE_SIGNS: readonly SignSpot[] = [
  ...ROUNDEL_SIGNS,
  // Way-out boards over the passages and on the far wall.
  ...PASSAGES.map(([a, b]): SignSpot => ({
    x: flushX(-1, 3.13),
    y: 2.85,
    z: (a + b) / 2,
    w: 2.2,
    h: 0.4,
    face: 'left',
    style: 'board',
    slot: 1,
    text: 'WAY OUT',
  })),
  { x: -1.1, y: 2.7, z: -L + 0.04, w: 2.2, h: 0.42, face: 'front', style: 'board', slot: 1, text: 'WAY OUT' },
  // Dot-matrix indicators: the next train, then a line message.
  { x: -0.6, y: 3.12, z: -8.5 + 0.02, w: 2.5, h: 0.4, face: 'front', style: 'marquee', slot: 0, text: 'NEXT TRAIN 1 MIN' },
  { x: -0.6, y: 3.12, z: -46 + 0.02, w: 2.5, h: 0.4, face: 'front', style: 'marquee', slot: 0, text: 'MIND THE GAP' },
  // The editable signs: lit ad panels on the track wall.
  { x: flushX(1, 3.03), y: 2.7, z: -22, w: 3.0, h: 0.5, face: 'right', style: 'board', slot: 0 },
  { x: flushX(1, 3.03), y: 2.7, z: -44, w: 3.0, h: 0.5, face: 'right', style: 'neon', slot: 2 },
  { x: flushX(1, 3.03), y: 2.7, z: -66, w: 3.0, h: 0.5, face: 'right', style: 'neon', slot: 3, broken: true },
  { x: flushX(-1, 3.13), y: 2.85, z: -36, w: 2.4, h: 0.4, face: 'left', style: 'board', slot: 1 },
];

/** Locals on the platform: bench readers, waiting commuters, a busker and a passer-by deep down. */
const EXTRAS: readonly ExtraSpot[] = [
  { x: -2.85, z: -8.2, yaw: Math.PI / 2, look: 'reader', act: 'sit', seat: 0.5 },
  { x: -2.85, z: -20.0, yaw: Math.PI / 2, look: 'commuter', act: 'sit', seat: 0.5, seed: 3 },
  { x: -2.55, z: -14.5, yaw: Math.PI / 2, look: 'commuter', act: 'wait', seed: 1 },
  { x: -2.5, z: -26, yaw: Math.PI / 2, look: 'gent', act: 'wait', seed: 5 },
  { x: -2.6, z: -36, yaw: Math.PI / 2, look: 'busker', act: 'busk' },
  // The deep end stays near the wall: a telephoto shot stacks anything on the axis right
  // behind the lead, so the middle of the platform is kept clear past the busker.
  { x: -2.35, z: -42, yaw: Math.PI, look: 'reader', act: 'walk', to: [-2.35, -58], seed: 4 },
];

export const tube: SceneDef = {
  id: 'tube',
  name: 'London Underground',
  bounds: [-OUT, OUT, BELOW, TOP, -L - 0.3, 0],
  signs: TUBE_SIGNS,
  build: buildTube,
  framings: {
    '16:9': { halfHeight: 2.9, centre: [0.2, 1.55, 0] },
    '9:16': { halfHeight: 4.3, centre: [0.5, 1.55, 0] },
    '1:1': { halfHeight: 3.4, centre: [0.4, 1.55, 0] },
  },
  shots: scaleShots(0.8, 0.8),
  vertigo: { subject: [-1.4, FLOOR, -10] },
  // Up the middle of the platform and back near the edge, clear of the benches (x <= -2.45) and
  // the train (x >= 1.5).
  route: [
    [-1.4, -8],
    [-1.4, -40],
    [0.3, -40],
    [0.3, -8],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.4,
  orbitRadius: 1.6,
  lights: tubeLights(),
  filmKeys: { signal: 0.6, light: 0.8 },
  mover: {
    label: 'A tube train pulls in and passes',
    build: buildTubeTrain,
    length: TRAIN_LEN,
    trip: { tripBeats: 24, farZ: -L - 1, stopZ: -22, goneZ: 72 },
  },
};
