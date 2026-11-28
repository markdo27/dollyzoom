// Santa's workshop at the North Pole: a long timber hall under king-post trusses and a pitched
// ceiling. Workbenches with pegboards and vises run down the left wall under shelves of toys, a
// conveyor of wrapped presents runs down the right, and a toy train track loops along the floor
// beside it, in and out of a tunnel in the far wall. At the far end a stone fireplace with
// stockings on the mantel and the "NORTH POLE" board above it, a decorated tree in the corner and
// presents piled everywhere. Snow sits on the window sills. Units are metres; the hall ends at z = -LEN.
import type { ExtraSpot } from '../extras';
import { PartBuilder, type BuiltPart } from '../builder';
import type { PaletteKey } from '../palette';
import type { LightBeam, SceneDef, SignSpot } from './types';
import { hash } from './hash';
import { scaleShots } from './shots';
import { placeHeroes, type HeroSpot } from './hero-props';

const LEN = 40;
const W = 6.5; // inner face of the side walls
const OUT = 9; // walls and roof are filled out to here so wide framings never find the void
const H = 6.2; // eaves
const RIDGE = 8.8;
const BELOW = -2;
const TIE_Y = 5.5;
const BAY = 4;
const BAYS = 9; // posts at z = -2, -6, ... -38
const TRACK: readonly [number, number] = [3.0, 3.8];
const BELT: readonly [number, number] = [W - 1.1, W - 0.15];
const BELT_Y = 0.85;
const TREE: readonly [number, number] = [-4.1, -35.5];
const STEP = 0.3;
const WARES: readonly PaletteKey[] = ['signal', 'yellow', 'trainBody', 'accent', 'sign', 'tileAlt', 'glass'];

/** Bays carrying a sign on the wall: [side, bay index]. They get no window. */
const SIGN_BAYS: readonly [number, number][] = [
  [-1, 4],
  [-1, 6],
  [1, 2],
  [1, 6],
];
const bayZ = (i: number): readonly [number, number] => [-2 - i * BAY, -2 - (i + 1) * BAY];
const signBay = (s: number, i: number): boolean => SIGN_BAYS.some(([ss, b]) => ss === s && b === i);

// ---------------------------------------------------------------- the hall

function floor(p: PartBuilder): void {
  p.box('floor', [-OUT, OUT, BELOW, 0, -LEN - 0.3, 0]);
  for (let x = -W + 0.5; x < W; x += 0.5) p.line([x, 0.002, 0], [x, 0.002, -LEN]);
  for (let z = -1.7; z > -LEN; z -= 1.7) {
    const x = -W + hash(z, 3) * 2 * W;
    p.line([x, 0.002, z], [x + 0.5, 0.002, z]);
  }
  // A braided rug down the middle of the hall.
  p.box('accent', [-1.9, 1.5, 0, 0.012, -4, -32], false);
  p.box('tile', [-1.7, 1.3, 0.012, 0.016, -4.2, -31.8], false);
}

function walls(p: PartBuilder): void {
  for (const s of [-1, 1]) {
    const [a, b] = [s * W, s * OUT];
    p.box('wall', [Math.min(a, b), Math.max(a, b), BELOW, H + 0.4, -LEN - 0.3, 0]);
    // Wood wainscot with a rail, and log-wall courses above it.
    p.box('door', [a, a - s * 0.04, 0, 1.1, -LEN, 0]);
    p.box('beam', [a - s * 0.04, a - s * 0.08, 1.1, 1.18, -LEN, 0]);
    for (let y = 1.6; y < H; y += 0.45) p.line([a - s * 0.005, y, 0], [a - s * 0.005, y, -LEN]);
    for (let i = 0; i <= BAYS; i++) {
      const z = -2 - i * BAY;
      p.box('beam', [a, a - s * 0.28, 0, H, z + 0.14, z - 0.14]);
    }
    for (let i = 0; i < BAYS; i++) if (!signBay(s, i)) window(p, s, i);
  }
  // Far wall in boards, the tunnel mouth for the toy train in its right side.
  p.box('wall', [-OUT, OUT, BELOW, RIDGE + 1, -LEN - 0.3, -LEN]);
  p.box('door', [-W, W, 0, 1.1, -LEN, -LEN + 0.04]);
  for (let x = -W + 0.3; x < W; x += 0.3) p.line([x, 1.1, -LEN + 0.005], [x, H, -LEN + 0.005]);
  const [ta, tb] = TRACK;
  p.box('dark', [ta - 0.25, tb + 0.25, 0, 1.25, -LEN + 0.02, -LEN], false);
  p.box('stairs', [ta - 0.45, ta - 0.25, 0, 1.45, -LEN + 0.16, -LEN]);
  p.box('stairs', [tb + 0.25, tb + 0.45, 0, 1.45, -LEN + 0.16, -LEN]);
  p.box('stairs', [ta - 0.45, tb + 0.45, 1.25, 1.45, -LEN + 0.16, -LEN]);
}

/** A small-paned window with snow piled on the sill, high in a bay. */
function window(p: PartBuilder, s: number, i: number): void {
  const [z0, z1] = bayZ(i);
  const x = s * W;
  const [a, b] = [z0 - 0.9, z1 + 0.9];
  p.box('glass', [x, x - s * 0.02, 3.2, 4.7, a, b], false);
  p.box('beam', [x, x - s * 0.12, 3.05, 3.2, a + 0.1, b - 0.1]);
  p.box('light', [x - s * 0.02, x - s * 0.1, 3.2, 3.32, a - 0.05, b + 0.05]);
  p.box('light', [x - s * 0.005, x - s * 0.02, 3.2, 3.55, a - 0.1, a - 0.6], false);
  p.line([x - s * 0.025, 3.95, a], [x - s * 0.025, 3.95, b]);
  for (const z of [a - (a - b) / 3, a - ((a - b) * 2) / 3]) p.line([x - s * 0.025, 3.2, z], [x - s * 0.025, 4.7, z]);
}

/** King-post trusses on the posts and a stepped pitched ceiling between them. */
function roof(p: PartBuilder): void {
  const n = Math.ceil((RIDGE - H) / STEP);
  for (let k = 0; k < n; k++) {
    const y = H + k * STEP;
    const w = W - (k * W) / n;
    p.box('ceiling', [-OUT, -w, y, y + STEP, -LEN - 0.3, 0], false);
    p.box('ceiling', [w, OUT, y, y + STEP, -LEN - 0.3, 0], false);
  }
  p.box('ceiling', [-OUT, OUT, RIDGE, RIDGE + 1, -LEN - 0.3, 0]);
  p.box('beam', [-0.15, 0.15, RIDGE - 0.3, RIDGE, -LEN, 0]);
  for (let i = 0; i <= BAYS; i++) {
    const z = -2 - i * BAY;
    p.box('beam', [-W, W, TIE_Y, TIE_Y + 0.3, z + 0.13, z - 0.13]);
    p.box('beam', [-0.13, 0.13, TIE_Y + 0.3, RIDGE - 0.3, z + 0.11, z - 0.11]);
    for (const s of [-1, 1]) {
      p.line([s * W, H, z + 0.14], [0, RIDGE, z + 0.14]);
      p.line([s * W, H - 0.25, z + 0.14], [0, RIDGE - 0.25, z + 0.14]);
      p.line([s * 0.13, TIE_Y + 1.0, z + 0.12], [s * 2.6, TIE_Y + 0.3, z + 0.12]);
    }
    // A lantern hanging from every other tie beam.
    if (i % 2 === 1 && i < BAYS) {
      p.line([0, TIE_Y, z], [0, 4.95, z]);
      p.box('beam', [-0.2, 0.2, 4.88, 4.95, z - 0.2, z + 0.2]);
      p.box('light', [-0.16, 0.16, 4.5, 4.88, z - 0.16, z + 0.16]);
      p.box('beam', [-0.2, 0.2, 4.44, 4.5, z - 0.2, z + 0.2]);
    }
  }
  // Garland swags between the trusses.
  for (let i = 0; i < BAYS; i++) {
    const [z0, z1] = bayZ(i);
    for (const s of [-1, 1]) {
      const x = s * (W - 0.4);
      p.line([x, TIE_Y, z0], [x, TIE_Y - 0.5, (z0 + z1) / 2]);
      p.line([x, TIE_Y - 0.5, (z0 + z1) / 2], [x, TIE_Y, z1]);
      p.box(WARES[(i + (s > 0 ? 3 : 0)) % WARES.length], [x - 0.07, x + 0.07, TIE_Y - 0.6, TIE_Y - 0.46, (z0 + z1) / 2 - 0.07, (z0 + z1) / 2 + 0.07]);
    }
  }
}

// ---------------------------------------------------------------- the left wall: workbenches

function toy(p: PartBuilder, x: number, y: number, z: number, k: number): void {
  const kind = Math.floor(hash(k, 9) * 4);
  const key = WARES[k % WARES.length];
  if (kind === 0) {
    // Teddy bear: body, head, ears.
    p.box('door', [x - 0.12, x + 0.12, y, y + 0.22, z - 0.1, z + 0.1]);
    p.box('door', [x - 0.09, x + 0.09, y + 0.22, y + 0.38, z - 0.08, z + 0.08]);
    for (const s of [-1, 1]) p.box('door', [x + s * 0.06, x + s * 0.11, y + 0.36, y + 0.42, z - 0.03, z + 0.03]);
  } else if (kind === 1) {
    // Toy drum with its rims.
    p.box(key, [x - 0.14, x + 0.14, y, y + 0.22, z - 0.14, z + 0.14]);
    p.box('yellow', [x - 0.15, x + 0.15, y + 0.2, y + 0.24, z - 0.15, z + 0.15], false);
  } else if (kind === 2) {
    // Wooden soldier: legs, coat, hat.
    p.box('dark', [x - 0.05, x + 0.05, y, y + 0.16, z - 0.04, z + 0.04]);
    p.box('signal', [x - 0.07, x + 0.07, y + 0.16, y + 0.34, z - 0.05, z + 0.05]);
    p.box('tileAlt', [x - 0.05, x + 0.05, y + 0.34, y + 0.42, z - 0.05, z + 0.05]);
    p.box('dark', [x - 0.055, x + 0.055, y + 0.42, y + 0.54, z - 0.055, z + 0.055]);
  } else {
    // Stacking blocks.
    p.box(key, [x - 0.12, x + 0.12, y, y + 0.12, z - 0.12, z + 0.12]);
    p.box(WARES[(k + 2) % WARES.length], [x - 0.09, x + 0.09, y + 0.12, y + 0.24, z - 0.09, z + 0.09]);
    p.box(WARES[(k + 4) % WARES.length], [x - 0.06, x + 0.06, y + 0.24, y + 0.33, z - 0.06, z + 0.06]);
  }
}

function shelf(p: PartBuilder, s: number, y: number, z0: number, z1: number, seed: number): void {
  const x = s * W;
  const inner = x - s * 0.42;
  p.box('door', [x, inner, y - 0.05, y, z0, z1]);
  for (const z of [z0 - 0.1, z1 + 0.1]) p.line([inner + s * 0.05, y - 0.05, z], [x, y - 0.4, z]);
  let k = 0;
  for (let z = z0 - 0.35; z > z1 + 0.3; z -= 0.42 + hash(seed + k, 2) * 0.2, k++) toy(p, x - s * 0.22, y, z, seed + k);
}

function workbenches(p: PartBuilder): void {
  const x0 = -W + 0.05;
  const x1 = -W + 1.2;
  for (let i = 0; i < BAYS - 1; i++) {
    const [z0, z1] = bayZ(i);
    const [a, b] = [z0 - 0.45, z1 + 0.45];
    if (i % 2 === 0) {
      p.box('door', [x0, x1, 0.86, 0.96, a, b]);
      p.box('door', [x0, x1, 0.25, 0.3, a - 0.1, b + 0.1]);
      for (const z of [a - 0.08, b + 0.08]) for (const x of [x0 + 0.08, x1 - 0.08]) p.box('beam', [x - 0.05, x + 0.05, 0, 0.86, z - 0.05, z + 0.05]);
      p.box('rail', [x1 - 0.2, x1 + 0.05, 0.96, 1.1, a - 0.3, a - 0.55]);
      p.line([x1 + 0.05, 1.03, a - 0.42], [x1 + 0.2, 1.03, a - 0.42]);
      // Pegboard with tool outlines, a lamp on an arm.
      p.box('tile', [-W, -W + 0.03, 1.3, 2.25, a - 0.2, b + 0.2]);
      for (let z = a - 0.45; z > b + 0.3; z -= 0.4) {
        const t = Math.floor(hash(z, i) * 3);
        const zz = z;
        if (t === 0) p.line([-W + 0.04, 1.5, zz], [-W + 0.04, 2.05, zz]);
        else if (t === 1) {
          p.line([-W + 0.04, 1.6, zz], [-W + 0.04, 2.05, zz]);
          p.line([-W + 0.04, 2.05, zz - 0.1], [-W + 0.04, 2.05, zz + 0.1]);
        } else p.box('rail', [-W + 0.03, -W + 0.06, 1.55, 1.95, zz - 0.04, zz + 0.04], false);
      }
      p.line([-W + 0.05, 2.3, (a + b) / 2], [x1 - 0.2, 1.75, (a + b) / 2]);
      p.box('yellow', [x1 - 0.32, x1 - 0.08, 1.6, 1.75, (a + b) / 2 - 0.12, (a + b) / 2 + 0.12]);
      for (let k = 0; k < 3; k++) toy(p, x0 + 0.5 + (k % 2) * 0.3, 0.96, a - 0.8 - k * 0.7, i * 10 + k);
    } else {
      // Present-wrapping corner: a roll stand and stacks of finished parcels.
      for (let k = 0; k < 3; k++) {
        const y = 0.3 + k * 0.32;
        p.box(WARES[(i + k) % WARES.length], [x0 + 0.1, x0 + 0.24, y, y + 0.14, a - 0.3, b + 0.3]);
      }
      p.box('beam', [x0, x0 + 0.06, 0, 1.3, a - 0.2, a - 0.26]);
      p.box('beam', [x0, x0 + 0.06, 0, 1.3, b + 0.2, b + 0.26]);
      presents(p, x0 + 0.9, (a + b) / 2, 1.1, i * 7);
    }
    shelf(p, -1, 2.45, z0 - 0.3, z1 + 0.3, 100 + i * 20);
  }
}

/** A loose pile of wrapped presents with ribbons, centred on x, z. */
function presents(p: PartBuilder, x: number, z: number, spread: number, seed: number): void {
  for (let k = 0; k < 6; k++) {
    const px = x + (hash(seed + k, 1) - 0.5) * spread;
    const pz = z + (hash(seed + k, 2) - 0.5) * spread;
    const w = 0.18 + hash(seed + k, 3) * 0.2;
    const h = 0.16 + hash(seed + k, 4) * 0.24;
    const y = k >= 4 ? 0.3 : 0;
    p.box(WARES[(seed + k) % WARES.length], [px - w, px + w, y, y + h, pz - w * 0.9, pz + w * 0.9]);
    p.box(k % 2 ? 'yellow' : 'pillar', [px - 0.025, px + 0.025, y, y + h + 0.01, pz - w * 0.9 - 0.005, pz + w * 0.9 + 0.005], false);
    p.box(k % 2 ? 'yellow' : 'pillar', [px - w - 0.005, px + w + 0.005, y, y + h + 0.01, pz - 0.025, pz + 0.025], false);
  }
}

// ---------------------------------------------------------------- the right side: conveyor and track

function conveyor(p: PartBuilder): void {
  const [a, b] = BELT;
  const [z0, z1] = [-3.5, -LEN + 0.2];
  p.box('rail', [a, b, BELT_Y - 0.14, BELT_Y, z0, z1]);
  p.box('beam', [a + 0.05, b - 0.05, BELT_Y, BELT_Y + 0.02, z0, z1], false);
  p.box('rail', [a - 0.04, a, BELT_Y - 0.14, BELT_Y + 0.08, z0, z1], false);
  for (let z = z0 - 0.3; z > z1; z -= 0.5) p.line([a, BELT_Y + 0.025, z], [b, BELT_Y + 0.025, z]);
  for (let z = z0 - 0.5; z > z1; z -= 3) for (const x of [a + 0.08, b - 0.08]) p.box('beam', [x - 0.04, x + 0.04, 0, BELT_Y - 0.14, z - 0.04, z + 0.04]);
  for (let z = z0 - 1, k = 0; z > z1 + 1; z -= 1.3 + hash(k, 5) * 0.6, k++) {
    const w = 0.22 + hash(k, 6) * 0.14;
    const h = 0.18 + hash(k, 7) * 0.26;
    const cx = (a + b) / 2;
    const y = BELT_Y + 0.02;
    p.box(WARES[k % WARES.length], [cx - w, cx + w, y, y + h, z - w, z + w]);
    p.box(k % 2 ? 'yellow' : 'pillar', [cx - w - 0.005, cx + w + 0.005, y, y + h + 0.01, z - 0.025, z + 0.025], false);
  }
  // Right wall shelves above the belt, a parcel chute coming down from the loft at the near end.
  for (let i = 0; i < BAYS - 1; i++) {
    const [z0b, z1b] = bayZ(i);
    shelf(p, 1, 2.45, z0b - 0.3, z1b + 0.3, 700 + i * 20);
  }
  p.box('door', [a, b, BELT_Y + 0.5, TIE_Y, -3.5, -4.3]);
  p.box('tile', [a + 0.08, b - 0.08, BELT_Y + 0.5, TIE_Y, -3.45, -3.5], false);
}

function track(p: PartBuilder): void {
  const [a, b] = TRACK;
  for (let z = -0.2; z > -LEN; z -= 0.38) p.box('door', [a - 0.1, b + 0.1, 0, 0.04, z, z - 0.14]);
  for (const x of [a + 0.08, b - 0.08]) p.box('rail', [x - 0.025, x + 0.025, 0.04, 0.09, 0, -LEN]);
  // A little station halt with its lamp, half way down.
  const z = -22;
  p.box('stairs', [b + 0.15, b + 0.95, 0, 0.3, z, z - 2.6]);
  p.box('beam', [b + 0.75, b + 0.85, 0.3, 2.1, z - 1.25, z - 1.35]);
  p.box('light', [b + 0.6, b + 0.95, 2.1, 2.3, z - 1.18, z - 1.42]);
}

// ---------------------------------------------------------------- the far end

function fireplace(p: PartBuilder): void {
  const z = -LEN;
  p.box('stairs', [-2.0, 2.0, 0, 2.4, z, z + 0.6]);
  p.box('wall', [-1.6, 1.6, 2.4, RIDGE, z, z + 0.45]);
  for (let y = 0.35; y < 2.4; y += 0.35) p.line([-2.0, y, z + 0.605], [2.0, y, z + 0.605]);
  p.box('dark', [-1.1, 1.1, 0, 1.25, z + 0.61, z + 0.6], false);
  p.box('stairs', [-2.3, 2.3, 0, 0.12, z, z + 1.1]);
  // Logs and flames.
  p.box('door', [-0.7, 0.7, 0.12, 0.28, z + 0.75, z + 0.95]);
  p.box('door', [-0.5, 0.6, 0.28, 0.42, z + 0.7, z + 0.88]);
  p.box('signal', [-0.55, 0.55, 0.42, 0.72, z + 0.68, z + 0.8], false);
  p.box('yellow', [-0.32, 0.3, 0.42, 0.95, z + 0.7, z + 0.76], false);
  p.box('yellow', [-0.08, 0.12, 0.95, 1.12, z + 0.71, z + 0.75], false);
  // Mantel with stockings and candles.
  p.box('door', [-2.35, 2.35, 2.4, 2.58, z, z + 0.85]);
  for (let k = 0; k < 4; k++) {
    const x = -1.5 + k * 1.0;
    p.box(k % 2 ? 'trainBody' : 'signal', [x - 0.12, x + 0.12, 1.75, 2.38, z + 0.82, z + 0.9]);
    p.box(k % 2 ? 'trainBody' : 'signal', [x - 0.12, x + 0.22, 1.62, 1.82, z + 0.82, z + 0.9]);
    p.box('pillar', [x - 0.14, x + 0.14, 2.24, 2.4, z + 0.8, z + 0.92]);
  }
  for (const x of [-2.05, 2.05]) {
    p.box('pillar', [x - 0.05, x + 0.05, 2.58, 2.9, z + 0.4, z + 0.5]);
    p.box('yellow', [x - 0.02, x + 0.02, 2.9, 2.98, z + 0.43, z + 0.47], false);
  }
  // A wreath on the chimney breast above the board.
  const wy = 4.9;
  const wz = z + 0.46;
  for (let k = 0; k < 12; k++) {
    const t = (k / 12) * Math.PI * 2;
    const [x, y] = [Math.cos(t) * 0.5, wy + Math.sin(t) * 0.5];
    p.box('tileAlt', [x - 0.12, x + 0.12, y - 0.12, y + 0.12, wz, wz + 0.1]);
  }
  p.box('signal', [-0.14, 0.14, wy - 0.62, wy - 0.42, wz + 0.1, wz + 0.14], false);
  presents(p, -2.9, z + 1.2, 1.2, 50);
  presents(p, 1.8, z + 1.6, 0.9, 60);
}

function tree(p: PartBuilder): void {
  const [x, z] = TREE;
  p.box('door', [x - 0.14, x + 0.14, 0, 0.6, z - 0.14, z + 0.14]);
  p.box('signal', [x - 0.4, x + 0.4, 0, 0.35, z - 0.4, z + 0.4]);
  const tiers = 6;
  for (let k = 0; k < tiers; k++) {
    const r = 1.25 - k * 0.19;
    const y = 0.55 + k * 0.6;
    p.box('tileAlt', [x - r, x + r, y, y + 0.55, z - r, z + r]);
    p.box('tileAlt', [x - r * 0.72, x + r * 0.72, y + 0.55, y + 0.7, z - r * 0.72, z + r * 0.72]);
    // Baubles on the tier rim, alternating sides.
    for (let j = 0; j < 4; j++) {
      const t = (j / 4) * Math.PI * 2 + k * 0.7;
      const [bx, bz] = [x + Math.cos(t) * (r + 0.02), z + Math.sin(t) * (r + 0.02)];
      p.box(WARES[(k + j) % WARES.length], [bx - 0.07, bx + 0.07, y + 0.05, y + 0.19, bz - 0.07, bz + 0.07], false);
    }
    p.line([x - r, y + 0.42, z + r + 0.01], [x + r, y + 0.3, z + r + 0.01]);
  }
  const top = 0.55 + tiers * 0.6 + 0.15;
  p.box('yellow', [x - 0.16, x + 0.16, top, top + 0.32, z - 0.05, z + 0.05], false);
  p.box('yellow', [x - 0.05, x + 0.05, top - 0.06, top + 0.42, z - 0.16, z + 0.16], false);
  presents(p, x + 0.9, z + 1.4, 1.3, 80);
}

/** The scene's hero props (hero-props.ts), clear of the route and the camera lines. */
const HEROES: readonly HeroSpot[] = [
  { kind: 'horse', x: 4.95, z: -15, turn: 3 },
];

function buildWorkshop(): BuiltPart {
  const p = new PartBuilder();
  floor(p);
  walls(p);
  roof(p);
  workbenches(p);
  conveyor(p);
  track(p);
  fireplace(p);
  tree(p);
  placeHeroes(p, HEROES);
  return p.build();
}

// ---------------------------------------------------------------- the toy train

const ENGINE = 1.7;
const WAGON = 1.15;
const WAGONS = 3;
const GAP = 0.2;
const TOY_LEN = ENGINE + WAGONS * (WAGON + GAP);

/** A ride-on toy steam train, nose at z = 0: red engine with a gold cowcatcher, three wagons of presents. */
function buildToyTrain(): BuiltPart {
  const p = new PartBuilder();
  const c = (TRACK[0] + TRACK[1]) / 2;
  const wheel = (z: number, r: number): void => {
    for (const s of [-1, 1]) {
      const x = c + s * 0.36;
      p.box('dark', [x - 0.03, x + 0.03, 0.05, 0.05 + r * 2, z - r, z + r]);
      p.box('yellow', [x + s * 0.03, x + s * 0.04, 0.05 + r - 0.03, 0.05 + r + 0.03, z - 0.03, z + 0.03], false);
    }
  };
  // Engine: cowcatcher, boiler, smokestack, dome, cab with a roof.
  p.box('yellow', [c - 0.3, c + 0.3, 0.06, 0.22, -0.02, -0.22]);
  p.box('signal', [c - 0.28, c + 0.28, 0.3, 0.82, -0.2, -1.05]);
  p.box('yellow', [c - 0.29, c + 0.29, 0.55, 0.6, -0.2, -1.05], false);
  p.box('pillar', [c - 0.2, c + 0.2, 0.36, 0.76, -0.18, -0.21], false);
  p.box('dark', [c - 0.09, c + 0.09, 0.82, 1.2, -0.32, -0.5]);
  p.box('dark', [c - 0.14, c + 0.14, 1.2, 1.28, -0.28, -0.54]);
  p.box('yellow', [c - 0.1, c + 0.1, 0.82, 0.98, -0.66, -0.84]);
  p.box('trainBody', [c - 0.34, c + 0.34, 0.25, 1.25, -1.05, -ENGINE]);
  p.box('glass', [c - 0.35, c + 0.35, 0.85, 1.12, -1.15, -1.55], false);
  p.box('signal', [c - 0.4, c + 0.4, 1.25, 1.34, -1.0, -ENGINE - 0.05]);
  p.box('dark', [c - 0.32, c + 0.32, 0.12, 0.3, -0.15, -ENGINE]);
  wheel(-0.45, 0.13);
  wheel(-0.95, 0.13);
  wheel(-1.45, 0.11);
  p.box('light', [c - 0.07, c + 0.07, 0.62, 0.74, -0.18, -0.2], false);
  // Wagons heaped with parcels.
  for (let k = 0; k < WAGONS; k++) {
    const z0 = -ENGINE - GAP - k * (WAGON + GAP);
    const z1 = z0 - WAGON;
    p.line([c, 0.22, z0 + GAP], [c, 0.22, z0]);
    p.box(k % 2 ? 'accent' : 'tile', [c - 0.34, c + 0.34, 0.14, 0.52, z0, z1]);
    p.box('yellow', [c - 0.35, c + 0.35, 0.48, 0.52, z0 + 0.01, z1 - 0.01], false);
    wheel(z0 - 0.28, 0.1);
    wheel(z1 + 0.28, 0.1);
    for (let j = 0; j < 3; j++) {
      const w = 0.13 + hash(k * 3 + j, 2) * 0.08;
      const h = 0.16 + hash(k * 3 + j, 3) * 0.18;
      const x = c - 0.17 + (j % 2) * 0.32;
      const z = z0 - 0.25 - j * 0.33;
      p.box(WARES[(k * 3 + j + 1) % WARES.length], [x - w, x + w, 0.52, 0.52 + h, z - w, z + w]);
    }
  }
  return p.build();
}

function workshopLights(): LightBeam[] {
  const beams: LightBeam[] = [];
  for (let i = 1; i < BAYS; i += 2) beams.push({ x: 0, y: 4.45, z: -2 - i * BAY, width: 3.2, height: 4.45 });
  for (let i = 0; i < BAYS - 1; i += 2) {
    const [z0, z1] = bayZ(i);
    beams.push({ x: -W + 1.0, y: 1.6, z: (z0 + z1) / 2, width: 0.9, height: 0.7 });
  }
  beams.push({ x: 0, y: 1.1, z: -LEN + 0.8, width: 2.4, height: 1.1, signal: true });
  beams.push({ x: TRACK[1] + 0.78, y: 2.1, z: -23.3, width: 1.0, height: 2.1 });
  return beams;
}

const WORKSHOP_SIGNS: readonly SignSpot[] = [
  { x: 0, y: 3.55, z: -LEN + 0.45, w: 2.6, h: 0.5, face: 'front', style: 'board', slot: 0, text: 'NORTH POLE' },
  { x: 0, y: 6.05, z: -10.13, w: 4.4, h: 0.5, face: 'front', style: 'marquee', slot: 1, text: "SANTA'S WORKSHOP" },
  { x: TRACK[1] + 0.9, y: 1.4, z: -20.1, w: 0.9, h: 0.24, face: 'front', style: 'board', slot: 2, text: 'TOYTOWN' },
  // Editable boards in the sign bays.
  { x: -W, y: 3.6, z: -20, w: 2.6, h: 0.55, face: 'left', style: 'board', slot: 1 },
  { x: -W, y: 3.7, z: -28, w: 2.6, h: 0.6, face: 'left', style: 'neon', slot: 2 },
  { x: W, y: 3.6, z: -12, w: 2.6, h: 0.55, face: 'right', style: 'board', slot: 0 },
  { x: W, y: 3.7, z: -28, w: 2.6, h: 0.6, face: 'right', style: 'neon', slot: 3, broken: true },
];

/** Santa's helpers: elves on crates at the workbenches, one loading the belt, one trimming the tree,
 * two dancing by the fire. */
const ELF_CRATE = 0.38;
const EXTRAS: readonly ExtraSpot[] = [
  ...[-4, -12, -20, -28].map(
    (z, i): ExtraSpot => ({ x: -5.05, z, y: ELF_CRATE, crate: ELF_CRATE, yaw: -Math.PI / 2, look: 'elfGreen', act: 'work', seed: i * 1.5 }),
  ),
  { x: 4.9, z: -10, y: 0.25, crate: 0.25, yaw: Math.PI / 2, look: 'elfRed', act: 'vend', seed: 1 },
  { x: -2.4, z: -37.2, yaw: -Math.PI / 4, look: 'elfRed', act: 'vend', seed: 3 },
  { x: 1.2, z: -36.6, yaw: 0, look: 'elfGreen', act: 'groove', style: 'upbeat', seed: 2 },
  { x: -0.6, z: -36.9, yaw: 0, look: 'elfRed', act: 'groove', style: 'chill', seed: 5 },
];

export const workshop: SceneDef = {
  id: 'workshop',
  name: "Santa's Workshop",
  bounds: [-OUT, OUT, BELOW, RIDGE + 1, -LEN - 0.3, 0],
  signs: WORKSHOP_SIGNS,
  build: buildWorkshop,
  framings: {
    '16:9': { halfHeight: 2.8, centre: [0, 1.6, 0] },
    '9:16': { halfHeight: 4.6, centre: [0, 2.4, 0] },
    '1:1': { halfHeight: 3.4, centre: [0, 1.9, 0] },
  },
  shots: scaleShots(0.85, 0.85),
  vertigo: { subject: [-1.2, 0, -10] },
  // Down the rug, clear of the benches (x <= -5.3) and the toy train (x >= 2.9).
  route: [
    [-1.2, -7],
    [-1.2, -30],
    [0.9, -30],
    [0.9, -7],
  ],
  extras: EXTRAS,
  heroes: HEROES,
  followerLane: -0.4,
  orbitRadius: 1.6,
  lights: workshopLights(),
  filmKeys: { light: 0.8, yellow: 0.72, signal: 0.6 },
  mover: {
    label: 'The toy train chugs out of its tunnel',
    build: buildToyTrain,
    length: TOY_LEN,
    trip: { tripBeats: 24, farZ: -LEN - 0.6, stopZ: -18, goneZ: 30 },
  },
};
