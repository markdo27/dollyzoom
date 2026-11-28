// Hero props: one or two detailed set pieces per scene, built from many small boxes so the eye has
// something to hold on to among the repeating facades. Each prop is drawn in its own frame (front
// toward +z, origin on the floor at its centre) and placed with a quarter turn, so the boxes stay
// axis-aligned like the rest of the set. All original designs: a fire hydrant and a newspaper box
// for the alley, a coconut stand, a sugarcane press cart, a water cooler and a copier, drinks and
// ticket machines, a neon kiosk, a satellite dish, AC condensers, a sidewalk iced-tea stall and a
// rocking horse.
import type { Box, PartBuilder } from '../builder';
import type { PaletteKey } from '../palette';

/** Quarter turns about the vertical: 0 faces +z (the camera), 1 faces +x, 2 faces -z, 3 faces -x. */
export type Turn = 0 | 1 | 2 | 3;

export type HeroKind =
  | 'hydrant'
  | 'newsbox'
  | 'coconuts'
  | 'canecart'
  | 'cooler'
  | 'copier'
  | 'vending'
  | 'kiosk'
  | 'ticket'
  | 'dish'
  | 'condensers'
  | 'teastall'
  | 'horse';

export interface HeroSpot {
  readonly kind: HeroKind;
  readonly x: number;
  readonly z: number;
  /** Floor height under the prop (a sidewalk, a platform). */
  readonly y?: number;
  readonly turn: Turn;
}

type Vec3 = readonly [number, number, number];

/** Draws in a prop's own frame and hands world boxes and lines to the scene builder. */
class Frame {
  constructor(
    private readonly p: PartBuilder,
    private readonly at: HeroSpot,
  ) {}

  private xz(x: number, z: number): [number, number] {
    const { turn } = this.at;
    const [u, v] = turn === 0 ? [x, z] : turn === 1 ? [z, -x] : turn === 2 ? [-x, -z] : [-z, x];
    return [this.at.x + u, this.at.z + v];
  }

  box(key: PaletteKey, b: Box, outline = true): void {
    const y = this.at.y ?? 0;
    const [ax, az] = this.xz(b[0], b[4]);
    const [bx, bz] = this.xz(b[1], b[5]);
    this.p.box(key, [ax, bx, b[2] + y, b[3] + y, az, bz], outline);
  }

  line(a: Vec3, b: Vec3): void {
    const y = this.at.y ?? 0;
    const [ax, az] = this.xz(a[0], a[2]);
    const [bx, bz] = this.xz(b[0], b[2]);
    this.p.line([ax, a[1] + y, az], [bx, b[1] + y, bz]);
  }
}

/** A post of four legs under a top at height `h`, legs inset `inset` from the corners. */
function legs(f: Frame, key: PaletteKey, hx: number, hz: number, h: number, t = 0.025): void {
  for (const x of [-hx, hx]) for (const z of [-hz, hz]) f.box(key, [x - t, x + t, 0, h, z - t, z + t], false);
}

/** A wheel standing in the y-z plane at x, drawn as a cross of boxes with a rim of lines. */
function wheel(f: Frame, key: PaletteKey, x: number, cy: number, cz: number, r: number, w = 0.04): void {
  const k = r * 0.38;
  f.box(key, [x - w, x + w, cy - k, cy + k, cz - r, cz + r]);
  f.box(key, [x - w, x + w, cy - r, cy + r, cz - k, cz + k]);
  f.box('rail', [x - w - 0.01, x + w + 0.01, cy - 0.03, cy + 0.03, cz - 0.03, cz + 0.03], false);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2;
    const a1 = ((i + 1) / 8) * Math.PI * 2;
    f.line([x + w + 0.005, cy + Math.sin(a0) * r, cz + Math.cos(a0) * r], [x + w + 0.005, cy + Math.sin(a1) * r, cz + Math.cos(a1) * r]);
  }
}

/** A low plastic stool, the kind on every Saigon sidewalk. */
function stool(f: Frame, key: PaletteKey, x: number, z: number, h = 0.28): void {
  f.box(key, [x - 0.14, x + 0.14, h - 0.035, h, z - 0.14, z + 0.14]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    f.box(key, [x + sx * 0.1 - 0.02, x + sx * 0.1 + 0.02, 0, h - 0.035, z + sz * 0.1 - 0.02, z + sz * 0.1 + 0.02], false);
  }
}

function hydrant(f: Frame): void {
  const body: PaletteKey = 'signal';
  f.box(body, [-0.17, 0.17, 0, 0.05, -0.17, 0.17]);
  f.box(body, [-0.13, 0.13, 0.05, 0.5, -0.13, 0.13]);
  f.box(body, [-0.15, 0.15, 0.5, 0.56, -0.15, 0.15]);
  f.box(body, [-0.115, 0.115, 0.56, 0.68, -0.115, 0.115]);
  f.box(body, [-0.07, 0.07, 0.68, 0.74, -0.07, 0.07]);
  f.box('rail', [-0.025, 0.025, 0.74, 0.79, -0.025, 0.025]);
  for (const s of [-1, 1]) {
    f.box(body, [Math.min(s * 0.13, s * 0.21), Math.max(s * 0.13, s * 0.21), 0.32, 0.42, -0.05, 0.05]);
    f.box('rail', [Math.min(s * 0.21, s * 0.235), Math.max(s * 0.21, s * 0.235), 0.31, 0.43, -0.06, 0.06]);
    f.line([s * 0.23, 0.31, 0.02], [s * 0.15, 0.22, 0.1]);
    f.line([s * 0.15, 0.22, 0.1], [s * 0.1, 0.3, 0.135]);
  }
  // The big pumper outlet faces the street.
  f.box(body, [-0.07, 0.07, 0.28, 0.44, 0.13, 0.2]);
  f.box('rail', [-0.08, 0.08, 0.27, 0.45, 0.2, 0.225]);
  f.box('rail', [-0.02, 0.02, 0.33, 0.39, 0.225, 0.24], false);
}

function newsbox(f: Frame): void {
  const body: PaletteKey = 'accent';
  for (const x of [-0.18, 0.18]) for (const z of [-0.15, 0.15]) f.box('rail', [x - 0.02, x + 0.02, 0, 0.3, z - 0.02, z + 0.02], false);
  f.box(body, [-0.24, 0.24, 0.3, 1.05, -0.2, 0.2]);
  f.box(body, [-0.25, 0.25, 1.05, 1.1, -0.21, 0.21]);
  f.box('glass', [-0.17, 0.17, 0.6, 0.95, 0.2, 0.208], false);
  // Today's paper behind the window, a headline and columns.
  f.box('wall', [-0.14, 0.14, 0.63, 0.9, 0.208, 0.214], false);
  f.box('dark', [-0.12, 0.12, 0.84, 0.87, 0.214, 0.216], false);
  for (const y of [0.68, 0.72, 0.76, 0.8]) f.line([-0.12, y, 0.217], [0.12, y, 0.217]);
  f.box('rail', [-0.08, 0.08, 0.54, 0.57, 0.2, 0.24]);
  f.box('rail', [0.06, 0.2, 0.96, 1.04, 0.2, 0.26]);
  f.box('dark', [0.11, 0.15, 1.01, 1.02, 0.26, 0.262], false);
  f.box('light', [-0.22, 0.03, 0.98, 1.03, 0.2, 0.206], false);
}

function coconuts(f: Frame): void {
  f.box('beam', [-0.62, 0.62, 0.55, 0.6, -0.36, 0.36]);
  legs(f, 'rail', 0.56, 0.31, 0.55);
  // A pyramid of green coconuts, husk tops trimmed to a point.
  for (const z of [-0.13, 0.13]) {
    for (let i = 0; i < 4; i++) {
      const x = -0.36 + i * 0.24;
      f.box('tile', [x - 0.1, x + 0.1, 0.6, 0.79, z - 0.1, z + 0.1]);
      f.box('tile', [x - 0.04, x + 0.04, 0.79, 0.82, z - 0.04, z + 0.04], false);
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = -0.24 + i * 0.24;
    f.box('tile', [x - 0.1, x + 0.1, 0.79, 0.98, -0.1, 0.1]);
  }
  // One opened for a customer, with a straw.
  f.box('tile', [0.38, 0.54, 0.6, 0.77, 0.12, 0.28]);
  f.box('light', [0.4, 0.52, 0.77, 0.79, 0.14, 0.26], false);
  f.line([0.46, 0.79, 0.2], [0.5, 0.98, 0.17]);
  // The machete on the block and a basket of more underneath.
  f.box('beam', [-0.58, -0.38, 0.6, 0.66, 0.12, 0.3]);
  f.box('rail', [-0.56, -0.42, 0.66, 0.68, 0.2, 0.24], false);
  f.box('beam', [-0.4, 0.4, 0, 0.26, -0.26, 0.26]);
  for (const x of [-0.24, 0, 0.24]) f.box('tile', [x - 0.1, x + 0.1, 0.26, 0.36, -0.1, 0.1], false);
  // Hand-painted price board on a stick.
  f.box('rail', [0.68, 0.71, 0, 1.15, -0.02, 0.01], false);
  f.box('wall', [0.55, 0.84, 0.86, 1.15, 0.01, 0.03]);
  for (const y of [0.94, 1.0, 1.07]) f.line([0.59, y, 0.032], [0.8, y, 0.032]);
  stool(f, 'accent', -0.35, 0.65);
  stool(f, 'signal', 0.25, 0.7);
}

function canecart(f: Frame): void {
  wheel(f, 'dark', -0.8, 0.28, 0.05, 0.27);
  wheel(f, 'dark', 0.8, 0.28, 0.05, 0.27);
  f.box('beam', [-0.76, 0.76, 0.24, 0.3, -0.35, 0.35]);
  f.box('tile', [-0.75, 0.75, 0.3, 0.88, -0.34, 0.34]);
  f.box('light', [-0.7, 0.7, 0.42, 0.76, 0.34, 0.35], false);
  for (const y of [0.5, 0.58, 0.66]) f.line([-0.6, y, 0.352], [0.2, y, 0.352]);
  f.box('signal', [0.3, 0.6, 0.48, 0.7, 0.35, 0.356], false);
  f.box('rail', [-0.78, 0.78, 0.88, 0.92, -0.37, 0.37]);
  // Glass case for the peeled sticks, the press on the right with its big hand wheel.
  f.box('glass', [-0.74, -0.04, 0.92, 1.3, -0.3, 0.3]);
  f.box('rail', [-0.75, -0.03, 1.3, 1.33, -0.31, 0.31]);
  for (let i = 0; i < 5; i++) f.box('yellow', [-0.68, -0.12, 0.95 + i * 0.05, 0.98 + i * 0.05, 0.28, 0.31], false);
  f.box('rail', [0.08, 0.5, 0.92, 1.3, -0.16, 0.16]);
  f.box('pillar', [0.12, 0.46, 1.08, 1.16, 0.16, 0.22]);
  f.box('pillar', [0.12, 0.46, 1.17, 1.25, 0.16, 0.22]);
  f.box('rail', [0.22, 0.3, 0.98, 1.06, 0.16, 0.26]);
  wheel(f, 'signal', 0.55, 1.12, 0, 0.3, 0.025);
  f.line([0.58, 1.12, 0], [0.58, 1.38, 0.18]);
  // A bundle of whole canes standing at the back, and two glasses ready on the counter.
  for (let i = 0; i < 6; i++) {
    const x = 0.6 + (i % 3) * 0.045;
    const z = -0.3 + Math.floor(i / 3) * 0.05;
    f.box('beam', [x, x + 0.035, 0.92, 1.95 - i * 0.04, z, z + 0.035], false);
    for (const y of [1.2, 1.45, 1.7]) f.line([x, y, z + 0.036], [x + 0.035, y, z + 0.036]);
  }
  for (const x of [-0.02, 0.06]) {
    f.box('glass', [x - 0.03, x + 0.03, 0.92, 1.04, 0.22, 0.28], false);
    f.box('yellow', [x - 0.026, x + 0.026, 0.93, 1.0, 0.224, 0.284], false);
  }
  f.line([-0.78, 0.9, -0.37], [-1.05, 0.95, -0.37]);
  f.line([-0.78, 0.9, 0.37], [-1.05, 0.95, 0.37]);
  f.box('rail', [-1.08, -1.03, 0.92, 0.98, -0.4, 0.4], false);
}

function cooler(f: Frame): void {
  f.box('wall', [-0.16, 0.16, 0, 0.95, -0.16, 0.16]);
  f.box('dark', [-0.1, 0.1, 0.56, 0.78, 0.16, 0.166], false);
  f.box('rail', [-0.1, 0.1, 0.56, 0.59, 0.16, 0.21]);
  f.box('signal', [-0.07, -0.03, 0.7, 0.76, 0.16, 0.2]);
  f.box('accent', [0.03, 0.07, 0.7, 0.76, 0.16, 0.2]);
  f.box('rail', [-0.12, 0.12, 0.95, 1.0, -0.12, 0.12]);
  f.box('glass', [-0.04, 0.04, 1.0, 1.06, -0.04, 0.04], false);
  f.box('glass', [-0.13, 0.13, 1.06, 1.42, -0.13, 0.13]);
  f.box('glass', [-0.09, 0.09, 1.42, 1.46, -0.09, 0.09]);
  f.line([-0.13, 1.3, 0.131], [0.13, 1.3, 0.131]);
  // A sleeve of paper cups on the side.
  f.box('light', [0.16, 0.21, 0.5, 0.86, -0.03, 0.03]);
}

function copier(f: Frame): void {
  f.box('wall', [-0.45, 0.45, 0.05, 0.75, -0.32, 0.32]);
  for (const x of [-0.38, 0.38]) for (const z of [-0.26, 0.26]) f.box('dark', [x - 0.03, x + 0.03, 0, 0.05, z - 0.03, z + 0.03], false);
  for (const y of [0.3, 0.52]) {
    f.line([-0.45, y, 0.322], [0.45, y, 0.322]);
    f.box('rail', [-0.15, 0.15, y + 0.08, y + 0.11, 0.32, 0.34], false);
  }
  f.box('pillar', [-0.45, 0.45, 0.75, 1.02, -0.32, 0.32]);
  f.box('dark', [-0.3, 0.2, 0.8, 0.84, 0.32, 0.325], false);
  f.box('glass', [-0.4, 0.28, 1.02, 1.03, -0.28, 0.28], false);
  f.box('wall', [-0.42, 0.3, 1.03, 1.09, -0.3, 0.3]);
  f.box('door', [0.3, 0.45, 1.02, 1.08, 0.02, 0.32]);
  f.box('trainWindow', [0.32, 0.43, 1.08, 1.085, 0.12, 0.26], false);
  f.box('accent', [0.36, 0.4, 1.08, 1.09, 0.05, 0.09], false);
  // Output tray with a fresh copy, and a ream waiting on top.
  f.box('rail', [-0.64, -0.45, 0.85, 0.88, -0.2, 0.2]);
  f.box('light', [-0.62, -0.47, 0.88, 0.9, -0.14, 0.14], false);
  f.box('light', [-0.3, 0.0, 1.09, 1.15, -0.2, 0.0]);
}

function vending(f: Frame, kiosk: boolean): void {
  const body: PaletteKey = kiosk ? 'trainBody' : 'accent';
  f.box(body, [-0.5, 0.5, 0, 1.85, -0.38, 0.37]);
  f.box('rail', [-0.5, 0.5, 0, 0.08, 0.37, 0.38], false);
  f.box('light', [-0.46, 0.46, 1.64, 1.8, 0.37, 0.38], false);
  f.box('glass', [-0.44, 0.2, 0.74, 1.58, 0.37, 0.375], false);
  const cans: readonly PaletteKey[] = ['signal', 'light', 'yellow', 'tile', 'accent', 'signal'];
  for (let r = 0; r < 3; r++) {
    const y = 0.8 + r * 0.27;
    f.box('rail', [-0.44, 0.2, y - 0.02, y, 0.375, 0.39], false);
    for (let i = 0; i < 6; i++) {
      const x = -0.41 + i * 0.1;
      f.box(cans[(i + r) % cans.length], [x, x + 0.06, y, y + 0.17, 0.375, 0.385], false);
      f.box('rail', [x + 0.015, x + 0.045, y + 0.17, y + 0.2, 0.376, 0.384], false);
    }
  }
  f.box('door', [0.24, 0.45, 0.74, 1.58, 0.37, 0.38], false);
  for (let r = 0; r < 6; r++) for (const x of [0.27, 0.36]) f.box('light', [x, x + 0.06, 0.82 + r * 0.12, 0.85 + r * 0.12, 0.38, 0.386], false);
  f.box('rail', [0.3, 0.4, 0.6, 0.68, 0.37, 0.39]);
  f.box('rail', [-0.42, 0.22, 0.1, 0.37, 0.37, 0.39]);
  f.box('dark', [-0.38, 0.18, 0.14, 0.33, 0.39, 0.395], false);
  if (kiosk) {
    // Neon edges and a little antenna: the skyway version.
    for (const x of [-0.53, 0.5]) f.box('signal', [x, x + 0.03, 0.1, 1.82, 0.28, 0.37], false);
    f.box('signal', [-0.5, 0.5, 1.85, 1.88, 0.28, 0.37], false);
    f.line([0.35, 1.85, -0.2], [0.42, 2.35, -0.2]);
    f.box('light', [0.4, 0.44, 2.33, 2.37, -0.22, -0.18], false);
  }
}

function ticket(f: Frame): void {
  f.box('trainBody', [-0.24, 0.24, 0, 0.95, -0.2, 0.2]);
  f.box('signal', [-0.24, 0.24, 0.84, 0.91, 0.2, 0.206], false);
  f.box('wall', [-0.28, 0.28, 0.95, 1.52, -0.22, 0.22]);
  f.box('trainWindow', [-0.2, 0.2, 1.16, 1.42, 0.22, 0.228], false);
  f.box('light', [-0.17, 0.05, 1.3, 1.33, 0.228, 0.232], false);
  f.box('wall', [-0.28, 0.28, 1.44, 1.5, 0.22, 0.32]);
  f.box('wall', [-0.28, 0.28, 1.0, 1.06, 0.22, 0.38]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const x = -0.2 + c * 0.06;
    const z = 0.25 + r * 0.04;
    f.box('light', [x, x + 0.04, 1.06, 1.07, z, z + 0.03], false);
  }
  f.box('dark', [0.1, 0.22, 1.1, 1.13, 0.22, 0.25], false);
  f.box('rail', [-0.15, 0.15, 0.58, 0.7, 0.2, 0.28]);
  f.box('dark', [-0.12, 0.12, 0.6, 0.68, 0.28, 0.284], false);
}

function dish(f: Frame): void {
  f.box('pillar', [-0.32, 0.32, 0, 0.08, -0.32, 0.32]);
  for (const x of [-0.25, 0.25]) f.box('rail', [x - 0.04, x + 0.04, 0, 0.1, -0.4, 0.4], false);
  f.box('rail', [-0.04, 0.04, 0.08, 1.05, -0.04, 0.04]);
  f.box('rail', [-0.08, 0.08, 1.0, 1.16, -0.06, 0.1]);
  // The bowl as rings stepping forward and up, so it reads as tilted toward the sky.
  const rings = [0.16, 0.34, 0.48, 0.58];
  rings.forEach((r, i) => {
    const cy = 1.18 + i * 0.05;
    const z = 0.1 + i * 0.05;
    f.box('wall', [-r, r, cy - r * 0.92, cy + r * 0.92, z, z + 0.05]);
  });
  f.line([0, 1.18 + 0.15 - 0.53, 0.3], [0, 1.25, 0.75]);
  f.line([-0.4, 1.0, 0.25], [0, 1.25, 0.75]);
  f.line([0.4, 1.0, 0.25], [0, 1.25, 0.75]);
  f.box('rail', [-0.04, 0.04, 1.21, 1.3, 0.72, 0.82]);
  f.line([0, 0.08, 0.04], [0, 0.0, 0.6]);
}

function condensers(f: Frame): void {
  for (const x of [-0.5, 0.5]) f.box('rail', [x - 0.42, x + 0.42, 0, 0.12, -0.2, 0.2], false);
  for (const x of [-0.48, 0.48]) {
    const y = 0.12;
    f.box('wall', [x - 0.42, x + 0.42, y, y + 0.62, -0.17, 0.17]);
    f.box('dark', [x - 0.36, x + 0.08, y + 0.08, y + 0.54, 0.17, 0.176], false);
    f.box('rail', [x - 0.17, x - 0.11, y + 0.28, y + 0.34, 0.176, 0.182], false);
    for (const dy of [0.14, 0.22, 0.3, 0.38, 0.46]) f.line([x - 0.36, y + dy, 0.178], [x + 0.08, y + dy, 0.178]);
    for (const dy of [0.12, 0.2, 0.28, 0.36, 0.44, 0.52]) f.line([x + 0.14, y + dy, 0.172], [x + 0.38, y + dy, 0.172]);
    // Copper lines out of the side, down to the deck.
    f.line([x + 0.42, y + 0.2, -0.05], [x + 0.42, 0.02, -0.05]);
    f.line([x + 0.42, y + 0.28, -0.1], [x + 0.42, 0.02, -0.1]);
  }
  f.box('trainBody', [0.2, 0.8, 0.74, 0.8, -0.12, 0.12], false);
}

function teastall(f: Frame): void {
  f.box('wall', [-0.36, 0.36, 0.4, 0.43, -0.26, 0.26]);
  legs(f, 'rail', 0.32, 0.22, 0.4, 0.015);
  // Iced tea in glasses, a plate of sunflower seeds, the big jug.
  for (const [x, z] of [[-0.22, -0.12], [-0.1, 0.14], [0.12, -0.15], [0.22, 0.12]] as const) {
    f.box('glass', [x - 0.035, x + 0.035, 0.43, 0.55, z - 0.035, z + 0.035], false);
    f.box('yellow', [x - 0.03, x + 0.03, 0.44, 0.52, z - 0.03, z + 0.03], false);
  }
  f.box('light', [-0.04, 0.12, 0.43, 0.45, -0.05, 0.08], false);
  f.box('beam', [-0.02, 0.1, 0.45, 0.47, -0.03, 0.06], false);
  f.box('pillar', [0.02, 0.14, 0.43, 0.68, -0.22, -0.1]);
  f.box('rail', [0.04, 0.12, 0.68, 0.72, -0.2, -0.12], false);
  stool(f, 'signal', -0.6, 0);
  stool(f, 'accent', 0.6, 0.05);
  stool(f, 'accent', 0, 0.5);
  stool(f, 'signal', -0.05, -0.52);
  // The ice box, and a kettle on the charcoal stove for the hot tea.
  f.box('accent', [0.85, 1.25, 0, 0.38, -0.5, -0.2]);
  f.box('light', [0.84, 1.26, 0.38, 0.42, -0.51, -0.19]);
  f.box('pillar', [-1.1, -0.86, 0, 0.24, -0.12, 0.12]);
  f.box('signal', [-1.06, -0.9, 0.2, 0.245, -0.08, 0.08], false);
  f.box('rail', [-1.06, -0.9, 0.245, 0.38, -0.08, 0.08]);
  f.line([-0.9, 0.3, 0], [-0.82, 0.4, 0]);
  f.line([-1.04, 0.38, 0], [-0.98, 0.46, 0]);
  f.line([-0.98, 0.46, 0], [-0.92, 0.38, 0]);
}

function horse(f: Frame): void {
  // Two curved rockers as stepped segments.
  for (const z of [-0.18, 0.18]) {
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.13;
      const y = 0.012 * i * i;
      f.box('beam', [x - 0.07, x + 0.07, y, y + 0.05, z - 0.025, z + 0.025], false);
    }
    f.line([-0.59, 0.21, z + 0.026], [0.59, 0.21, z + 0.026]);
  }
  for (const x of [-0.3, 0.3]) f.box('beam', [x - 0.02, x + 0.02, 0.05, 0.21, -0.2, 0.2], false);
  for (const x of [-0.28, 0.22]) for (const z of [-0.1, 0.1]) f.box('wall', [x - 0.04, x + 0.04, 0.2, 0.52, z - 0.035, z + 0.035]);
  f.box('wall', [-0.38, 0.32, 0.5, 0.76, -0.13, 0.13]);
  f.box('wall', [0.22, 0.4, 0.7, 1.0, -0.08, 0.08]);
  f.box('wall', [0.3, 0.6, 0.92, 1.08, -0.08, 0.08]);
  f.box('wall', [0.55, 0.66, 0.9, 1.01, -0.065, 0.065]);
  for (const z of [-0.06, 0.04]) f.box('wall', [0.32, 0.37, 1.08, 1.16, z, z + 0.03]);
  f.box('dark', [0.47, 0.51, 1.0, 1.04, 0.08, 0.085], false);
  f.box('dark', [0.47, 0.51, 1.0, 1.04, -0.085, -0.08], false);
  f.box('signal', [0.18, 0.28, 0.74, 1.12, -0.035, 0.035]);
  f.box('signal', [-0.52, -0.38, 0.42, 0.72, -0.03, 0.03]);
  f.box('signal', [-0.16, 0.12, 0.76, 0.8, -0.14, 0.14]);
  f.box('yellow', [-0.18, 0.14, 0.73, 0.76, -0.142, 0.142], false);
  f.box('yellow', [0.36, 0.4, 0.98, 1.02, -0.15, 0.15], false);
  for (const z of [-0.14, 0.14]) f.line([-0.02, 0.76, z], [-0.02, 0.55, z]);
  // Dapples on the flank.
  for (const [x, y] of [[-0.25, 0.66], [-0.1, 0.58], [0.1, 0.67]] as const) f.box('light', [x - 0.04, x + 0.04, y - 0.03, y + 0.03, 0.13, 0.133], false);
}

const DRAW: Readonly<Record<HeroKind, (f: Frame) => void>> = {
  hydrant,
  newsbox,
  coconuts,
  canecart,
  cooler,
  copier,
  vending: (f) => vending(f, false),
  kiosk: (f) => vending(f, true),
  ticket,
  dish,
  condensers,
  teastall,
  horse,
};

/** Builds every hero prop of a scene into its static set. */
export function placeHeroes(p: PartBuilder, spots: readonly HeroSpot[]): void {
  for (const spot of spots) DRAW[spot.kind](new Frame(p, spot));
}
