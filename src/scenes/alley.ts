// New York brick back alley at night: narrow tenement canyon with zig-zagging wrought-iron fire
// escapes on both walls, metal dumpsters, crates, glowing crimson jazz-club neon signs, goose-neck
// alley lamps, steam grates, overhead cables, an elevated steel subway trestle closing the far end,
// and a classic yellow cab cruising down the wet asphalt.
import { PartBuilder, type BuiltPart } from '../builder';
import type { PaletteKey } from '../palette';
import type { ExtraSpot } from '../extras';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { scaleShots } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

const W = 4.4; // half width of the alley floor
const DEEP = 12; // tenement depth behind each brick wall
const LEN = 112;
const FLOOR_H = 3.3;
const CURB_W = 0.75;
const CURB_H = 0.14;
const BRICKS: readonly PaletteKey[] = ['stairs', 'tileAlt', 'beam', 'wall', 'ceiling'];

function ground(p: PartBuilder): void {
  // Wet asphalt alley road + narrow side ledges + drainage grate lines.
  p.box('track', [-W, W, -2, 0, -LEN, 0]);
  for (const s of [-1, 1]) {
    p.box('floor', [s * (W - CURB_W), s * (W + DEEP), -2, CURB_H, -LEN, 0]);
  }
  // Centre asphalt drainage gutter + wet rainwater puddles + steam grates.
  p.line([0, 0.004, 0], [0, 0.004, -LEN]);
  for (let z = -3; z > -LEN; z -= 4) p.line([-W + CURB_W, 0.003, z], [W - CURB_W, 0.003, z]);
  for (let z = -12; z > -LEN + 8; z -= 16) {
    p.box('glass', [-1.8, 0.3, 0, 0.009, z, z - 2.8], false);
    // Cast-iron steam vent grate.
    p.box('dark', [-0.45, 0.45, 0, 0.015, z - 6, z - 7.1], false);
    for (let gx = -0.35; gx <= 0.35; gx += 0.14) p.line([gx, 0.02, z - 6], [gx, 0.02, z - 7.1]);
  }
}

/** Wrought-iron New York fire escape bay: balcony landings, railings, diagonal stairs & drop ladder. */
function fireEscape(p: PartBuilder, s: number, z0: number, z1: number, floors: number): void {
  const face = s * W;
  const out = face - s * 1.05;
  const midZ = (z0 + z1) / 2;
  for (let f = 1; f < floors; f++) {
    const y = f * FLOOR_H + 0.15;
    // Steel landing deck + front rail + vertical balusters.
    p.box('dark', [face, out, y - 0.08, y, z0, z1]);
    p.line([out, y + 0.95, z0], [out, y + 0.95, z1]);
    p.line([face, y + 0.95, z0], [out, y + 0.95, z0]);
    p.line([face, y + 0.95, z1], [out, y + 0.95, z1]);
    for (let rz = z0; rz >= z1; rz -= 0.55) p.line([out, y, rz], [out, y + 0.95, rz]);
    // Diagonal staircase climbing to the floor above.
    if (f < floors - 1) {
      const yNext = (f + 1) * FLOOR_H + 0.15;
      const fromZ = f % 2 === 0 ? z0 - 0.3 : z1 + 0.3;
      const toZ = f % 2 === 0 ? z1 + 0.3 : z0 - 0.3;
      const sx = face - s * 0.55;
      p.line([sx, y, fromZ], [sx, yNext, toZ]);
      p.line([sx - s * 0.25, y, fromZ], [sx - s * 0.25, yNext, toZ]);
      // Stair treads.
      for (let k = 1; k < 7; k++) {
        const u = k / 7;
        const ty = y + (yNext - y) * u;
        const tz = fromZ + (toZ - fromZ) * u;
        p.line([sx, ty, tz], [sx - s * 0.25, ty, tz]);
      }
    }
  }
  // Vertical drop ladder hanging from the 2nd floor balcony toward the alley.
  const ladderY = FLOOR_H + 0.15;
  for (const dz of [-0.2, 0.2]) p.line([out, 1.5, midZ + dz], [out, ladderY + 0.95, midZ + dz]);
  for (let ly = 1.7; ly < ladderY + 0.8; ly += 0.38) p.line([out, ly, midZ - 0.2], [out, ly, midZ + 0.2]);
}

function tenements(p: PartBuilder): void {
  for (const s of [-1, 1]) {
    let z = 0;
    let i = s > 0 ? 150 : 50;
    while (z > -LEN + 10) {
      const span = 10 + Math.floor(hash(i, 1) * 6);
      const z1 = Math.max(-LEN + 8, z - span);
      const floors = 5 + Math.floor(hash(i, 2) * 3);
      const top = floors * FLOOR_H;
      const key = BRICKS[Math.floor(hash(i, 3) * BRICKS.length)];
      const face = s * W;

      // Brick tenement mass + cornice molding at the roofline.
      p.box(key, [face, s * (W + DEEP), CURB_H, top, z1, z]);
      p.box('slab', [face, face - s * 0.35, top - 0.45, top + 0.15, z1, z]);
      // Brick course horizontal bands.
      for (let f = 1; f < floors; f++) p.line([face - s * 0.005, f * FLOOR_H, z], [face - s * 0.005, f * FLOOR_H, z1]);

      // Ground-floor recessed steel service doors & cellar windows.
      const doorZ = (z + z1) / 2;
      p.box('door', [face, face - s * 0.08, CURB_H, 2.35, doorZ + 0.55, doorZ - 0.55]);
      p.box('light', [face, face - s * 0.16, 2.55, 2.75, doorZ + 0.18, doorZ - 0.18], false);

      // Upper apartment windows with stone sills & lintels.
      for (let f = 1; f < floors; f++) {
        const wy = f * FLOOR_H + 0.75;
        let k = 0;
        for (let wz = z - 1.4; wz - 1.2 > z1 + 0.8; wz -= 2.6, k++) {
          const lit = hash(i * 11 + f, k) > 0.64;
          p.box(lit ? 'light' : 'trainWindow', [face, face - s * 0.06, wy, wy + 1.65, wz, wz - 1.15], false);
          p.box('slab', [face, face - s * 0.12, wy - 0.12, wy, wz + 0.08, wz - 1.23], false);
          p.box('slab', [face, face - s * 0.12, wy + 1.65, wy + 1.8, wz + 0.08, wz - 1.23], false);
        }
      }

      // Wrought-iron fire escape spanning most tenement faces.
      if (span >= 10 && hash(i, 6) > 0.22) {
        fireEscape(p, s, z - 1.4, z1 + 1.4, Math.min(floors, 6));
      }
      z = z1;
      i++;
    }
  }
}

/** Alley props: dumpsters, crates, goose-neck lamps, crimson neon club signs, overhead cables. */
function alleyProps(p: PartBuilder): void {
  // Metal dumpsters & trash cans tucked tightly against the left wall (x = -4.4..-2.95).
  for (const dz of [-14, -36, -58, -80]) {
    p.box('slab', [-W + 0.1, -W + 1.42, CURB_H, 1.45, dz, dz - 2.3]);
    p.box('dark', [-W + 0.08, -W + 1.46, 1.45, 1.62, dz + 0.04, dz - 2.34]);
    // Stacked wooden crates beside the dumpster.
    p.box('stairs', [-W + 0.15, -W + 1.05, CURB_H, 0.85, dz - 2.6, dz - 3.4]);
    p.box('stairs', [-W + 0.25, -W + 0.95, 0.85, 1.45, dz - 2.7, dz - 3.3]);
  }
  // Stacked metal trash cans on the right curb (x = 3.5..4.3).
  for (const tz of [-9, -27, -47, -69]) {
    p.box('beam', [W - 0.85, W - 0.25, CURB_H, 0.95, tz, tz - 0.6]);
    p.box('beam', [W - 0.82, W - 0.28, CURB_H, 0.9, tz - 0.72, tz - 1.26]);
  }

  // Iconic vertical crimson neon bar/club signs projecting out into the alley!
  const signs: readonly [number, number, number, number][] = [
    [-1, -18, 3.8, 7.6],
    [1, -28, 4.2, 8.8],
    [-1, -48, 4.0, 8.2],
    [1, -66, 3.6, 7.4],
  ];
  for (const [s, sz, y0, y1] of signs) {
    const face = s * W;
    p.box('dark', [face - s * 0.2, face - s * 1.35, y0, y1, sz + 0.12, sz - 0.12]);
    p.box('signal', [face - s * 0.26, face - s * 1.28, y0 + 0.15, y1 - 0.15, sz + 0.15, sz - 0.15], false);
    // Horizontal white neon bars cutting across the crimson sign.
    for (let ny = y0 + 0.7; ny < y1 - 0.5; ny += 0.9) {
      p.box('light', [face - s * 0.42, face - s * 1.12, ny, ny + 0.22, sz + 0.17, sz - 0.17], false);
    }
    p.line([face, y1 - 0.3, sz], [face - s * 1.35, y1 - 0.3, sz]);
    p.line([face, y0 + 0.3, sz], [face - s * 1.35, y0 + 0.3, sz]);
  }

  // Wall-mounted goose-neck lamps + sagging overhead utility/laundry cables crisscrossing the alley.
  for (let z = -6; z > -LEN + 10; z -= 14) {
    for (const s of [-1, 1]) {
      const face = s * W;
      p.box('dark', [face, face - s * 0.9, 5.1, 5.22, z, z - 0.12]);
      p.box('light', [face - s * 0.72, face - s * 1.05, 4.92, 5.1, z + 0.06, z - 0.18], false);
    }
    // Sagging cables across the sky gap at two heights.
    for (const cy of [7.8, 12.6]) {
      p.line([-W, cy, z], [0, cy - 0.85, z - 1.5]);
      p.line([0, cy - 0.85, z - 1.5], [W, cy, z - 3]);
    }
  }
}

/** Elevated steel subway trestle spanning the far mouth of the alley + distant Manhattan tower. */
function elevatedTrestle(p: PartBuilder): void {
  const z = -LEN + 10;
  // Steel trestle girders & cross-braced support columns.
  p.box('slab', [-W - 4, W + 4, 6.2, 7.6, z - 2.6, z]);
  p.box('dark', [-W - 4, W + 4, 7.6, 8.2, z - 2.6, z]);
  for (const x of [-3.4, 3.4]) p.box('beam', [x - 0.3, x + 0.3, 0, 6.2, z - 0.4, z - 1.0]);
  for (let x = -4; x <= 4; x += 1.6) p.line([x, 6.2, z + 0.02], [x + 1.6, 7.6, z + 0.02]);

  // Distant lit skyscraper closing the alley behind the trestle.
  p.box('stairs', [-12, 12, 0, 32, -LEN - 6, -LEN]);
  for (let wy = 3; wy < 30; wy += 3.0) {
    for (let wx = -5; wx < 5; wx += 2.2) {
      p.box(hash(wx + 9, wy) > 0.56 ? 'light' : 'trainWindow', [wx, wx + 1.2, wy, wy + 1.4, -LEN, -LEN + 0.08], false);
    }
  }
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'hydrant', x: 3.95, z: -22.5, y: CURB_H, turn: 3 },
  { kind: 'newsbox', x: -3.95, z: -18.5, y: CURB_H, turn: 1 },
];

function buildAlley(): BuiltPart {
  const p = new PartBuilder();
  ground(p);
  tenements(p);
  alleyProps(p);
  elevatedTrestle(p);
  placeHeroes(p, HEROES);
  return p.build();
}

/** Classic New York yellow cab cruising down the right half of the alley, nose at z = 0. */
function buildTaxi(): BuiltPart {
  const p = new PartBuilder();
  const [x0, x1] = [0.45, 2.35];
  const len = 4.7;
  // Lower body + greenhouse cabin.
  p.box('yellow', [x0, x1, 0.32, 1.02, -len, 0]);
  p.box('yellow', [x0 + 0.12, x1 - 0.12, 1.02, 1.56, -3.55, -1.15]);
  // Checkered side stripe (dark accents).
  p.box('dark', [x0 - 0.02, x1 + 0.02, 0.62, 0.74, -len + 0.1, -0.1], false);
  // Illuminated roof TAXI medallion light.
  p.box('light', [(x0 + x1) / 2 - 0.34, (x0 + x1) / 2 + 0.34, 1.56, 1.78, -2.5, -2.1], false);
  // Windshield, side windows, twin headlights, radiator grille, crimson taillights.
  p.box('trainWindow', [x0 + 0.18, x1 - 0.18, 1.08, 1.48, -1.15, -1.12], false);
  for (const x of [x0 + 0.1, x1 - 0.12]) p.box('trainWindow', [x, x + 0.02, 1.08, 1.46, -3.4, -1.3], false);
  p.box('dark', [x0 + 0.45, x1 - 0.45, 0.48, 0.82, 0, 0.04]);
  p.box('light', [x0 + 0.1, x0 + 0.42, 0.58, 0.84, 0, 0.05], false);
  p.box('light', [x1 - 0.42, x1 - 0.1, 0.58, 0.84, 0, 0.05], false);
  p.box('signal', [x0 + 0.1, x0 + 0.44, 0.6, 0.84, -len - 0.04, -len], false);
  p.box('signal', [x1 - 0.44, x1 - 0.1, 0.6, 0.84, -len - 0.04, -len], false);
  // Four wheels.
  for (const wz of [-0.85, -3.65]) {
    for (const wx of [x0 - 0.04, x1 - 0.2]) p.box('dark', [wx, wx + 0.24, 0, 0.6, wz + 0.32, wz - 0.32]);
  }
  return p.build();
}

const ALLEY_LIGHTS: readonly LightBeam[] = [
  { x: -(W - 0.9), y: 4.92, z: -6.06, width: 2.8, height: 4.9, tilt: 0.16 },
  { x: W - 0.9, y: 4.92, z: -20.06, width: 2.8, height: 4.9, tilt: -0.16 },
  { x: -(W - 0.9), y: 4.92, z: -34.06, width: 2.8, height: 4.9, tilt: 0.16 },
  { x: W - 0.9, y: 4.92, z: -48.06, width: 2.8, height: 4.9, tilt: -0.16 },
  { x: -(W - 0.9), y: 4.92, z: -62.06, width: 2.8, height: 4.9, tilt: 0.16 },
  // Crimson neon spill from the alley bar signs.
  { x: -(W - 0.85), y: 6.2, z: -18, width: 3.4, height: 6.2, tilt: 0.26, signal: true },
  { x: W - 0.85, y: 6.8, z: -28, width: 3.6, height: 6.8, tilt: -0.26, signal: true },
  { x: -(W - 0.85), y: 6.2, z: -48, width: 3.4, height: 6.2, tilt: 0.26, signal: true },
];

const ALLEY_SIGNS: readonly SignSpot[] = [
  { x: -W, y: 3.1, z: -9, w: 2.8, h: 0.75, face: 'left', style: 'neon', slot: 2 },
  { x: -(W - 0.8), y: 6.0, z: -38, w: 0.9, h: 3.2, face: 'front', style: 'blade', slot: 0, broken: true },
  { x: W, y: 3.2, z: -40, w: 3.2, h: 0.9, face: 'right', style: 'board', slot: 1 },
  { x: W - 0.8, y: 5.8, z: -57, w: 0.9, h: 3.0, face: 'front', style: 'blade', slot: 3 },
  { x: -W, y: 3.3, z: -74, w: 3.4, h: 0.9, face: 'left', style: 'neon', slot: 1 },
  { x: 0, y: 8.6, z: -LEN + 2, w: 7.6, h: 2.0, face: 'front', style: 'marquee', slot: 2 },
];

// Locals on the kerbs: a busker, a cook on a break, a couple dancing to the music, one walking home.
const EXTRAS: readonly ExtraSpot[] = [
  { x: -3.95, z: -20, y: 0.14, yaw: Math.PI / 2, look: 'busker', act: 'busk' },
  { x: 3.95, z: -14, y: 0.14, yaw: -Math.PI / 2, look: 'gent', act: 'wait' },
  { x: 3.95, z: -31, y: 0.14, yaw: -Math.PI / 2, look: 'banhmi', act: 'wait', seed: 4 },
  { x: -3.95, z: -26.6, y: 0.14, yaw: Math.PI, look: 'raver', act: 'groove' },
  { x: -3.95, z: -27.6, y: 0.14, yaw: 0, look: 'tourist', act: 'groove', seed: 2 },
  { x: 3.95, z: -33.5, y: 0.14, yaw: Math.PI, look: 'commuter', act: 'walk', to: [3.95, -45], seed: 1 },
];

export const alley: SceneDef = {
  id: 'alley',
  name: 'New York Alley',
  bounds: [-(W + DEEP), W + DEEP, -2, 34, -LEN - 6, 0],
  signs: ALLEY_SIGNS,
  build: buildAlley,
  framings: {
    '16:9': { halfHeight: 4.2, centre: [0, 3.2, 0] },
    '9:16': { halfHeight: 7.4, centre: [0, 5.6, 0] },
    '1:1': { halfHeight: 5.4, centre: [0, 4.1, 0] },
  },
  shots: scaleShots(0.84, 0.85),
  vertigo: { subject: [-1.75, 0, -10] },
  // Left asphalt aisle clear of dumpsters (x <= -2.95) and the yellow cab (x >= 0.45).
  route: [
    [-1.8, -9],
    [-1.8, -36],
    [-0.55, -36],
    [-0.55, -9],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.42,
  orbitRadius: 2.0,
  openAir: true,
  lights: ALLEY_LIGHTS,
  highAngle: { lift: 2.8, frame: 1.32, vy: 0.86, spread: 0.75 },
  mover: {
    label: 'A taxi drives past',
    build: buildTaxi,
    length: 5,
    trip: { tripBeats: 20, farZ: -102, stopZ: -26, goneZ: 28 },
  },
};
