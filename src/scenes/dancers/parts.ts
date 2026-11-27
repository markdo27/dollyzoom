// Shared detail pieces for the detailed dancers: hands, shoes, faces, ring bands. Every helper
// draws in its joint's local frame (limbs hang along -y, the figure faces +z, `side` is +1 for the
// figure's left) using palette keys only, so the flat graphic look and palette swaps keep working.
import type { PartBuilder } from '../../builder';
import type { PaletteKey } from '../../palette';
import { ANKLE_Y } from './rig';

const SOLE = -ANKLE_Y;

export interface HandOpts {
  readonly skin: PaletteKey;
  /** Mechanical hand: narrow palm, three split finger slats. */
  readonly slim?: boolean;
}

/** Palm, thumb and a finger block with knuckle seams, hanging from the wrist joint. */
export function hand(p: PartBuilder, side: number, o: HandOpts): void {
  const inner = -side;
  if (o.slim) {
    p.box(o.skin, [-0.022, 0.022, -0.075, 0.005, -0.034, 0.038]);
    for (const z of [-0.03, -0.006, 0.018]) p.box(o.skin, [-0.017, 0.017, -0.14, -0.075, z, z + 0.018]);
    p.box(o.skin, [inner * 0.008, inner * 0.03, -0.085, -0.03, 0.03, 0.05]);
    return;
  }
  p.box(o.skin, [-0.027, 0.027, -0.082, 0.004, -0.04, 0.046]);
  p.box(o.skin, [-0.023, 0.023, -0.135, -0.08, -0.034, 0.046]);
  p.box(o.skin, [inner * 0.006, inner * 0.035, -0.078, -0.022, 0.032, 0.064]);
  // Knuckle seams on the back of the hand read as separate fingers up close.
  const x = side * 0.0235;
  for (const z of [-0.014, 0.006, 0.026]) p.line([x, -0.134, z], [x, -0.092, z]);
}

/** A ring band around a limb at local height `y` (cuffs, bracelets, glowing joints). */
export function band(p: PartBuilder, key: PaletteKey, halfX: number, z0: number, z1: number, y: number, h: number, outline = true): void {
  p.box(key, [-halfX, halfX, y - h / 2, y + h / 2, z0, z1], outline);
}

export interface ShoeKeys {
  readonly upper: PaletteKey;
  readonly sole: PaletteKey;
  readonly trim: PaletteKey;
}

/** Chunky sneaker: thick sole, toe box, tongue, three lace bars and a side stripe. */
export function sneaker(p: PartBuilder, side: number, k: ShoeKeys): void {
  p.box(k.sole, [-0.105, 0.105, SOLE, SOLE + 0.038, -0.13, 0.175]);
  p.box(k.upper, [-0.094, 0.094, SOLE + 0.038, -0.006, -0.12, 0.155]);
  p.box(k.upper, [-0.085, 0.085, -0.03, 0.035, -0.11, 0.02]);
  p.box(k.trim, [-0.045, 0.045, -0.02, 0.05, 0.02, 0.05]);
  for (let i = 0; i < 3; i++) {
    const z = 0.04 + i * 0.035;
    p.box(k.trim, [-0.05, 0.05, -0.008 - i * 0.004, 0.0, z, z + 0.014], false);
  }
  const x = side * 0.096;
  p.box(k.trim, [x - 0.004, x + 0.004, SOLE + 0.05, SOLE + 0.064, -0.09, 0.1], false);
}

/** Pointed high heel: low toe, raised back, slim stiletto and an ankle strap. */
export function heel(p: PartBuilder, k: ShoeKeys): void {
  p.box(k.upper, [-0.06, 0.06, SOLE, SOLE + 0.03, 0.02, 0.165]);
  p.box(k.upper, [-0.062, 0.062, SOLE + 0.03, -0.012, -0.075, 0.07]);
  p.box(k.sole, [-0.02, 0.02, SOLE, SOLE + 0.04, -0.075, -0.045]);
  p.box(k.trim, [-0.066, 0.066, -0.022, 0.004, -0.07, 0.03], false);
}

/** Polished oxford: welt sole, toe cap seam and a shine strip. */
export function oxford(p: PartBuilder, k: ShoeKeys): void {
  p.box(k.sole, [-0.098, 0.098, SOLE, SOLE + 0.02, -0.11, 0.165]);
  p.box(k.upper, [-0.09, 0.09, SOLE + 0.02, -0.01, -0.105, 0.155]);
  p.box(k.upper, [-0.078, 0.078, -0.01, 0.02, -0.095, 0.03]);
  p.line([-0.09, -0.01, 0.1], [0.09, -0.01, 0.1]);
  p.box(k.trim, [-0.03, 0.03, -0.0095, -0.006, 0.04, 0.13], false);
}

/** Armoured boot: plated toe, heel block and a split sole. */
export function boot(p: PartBuilder, k: ShoeKeys): void {
  p.box(k.sole, [-0.1, 0.1, SOLE, SOLE + 0.026, -0.12, 0.165]);
  p.box(k.upper, [-0.09, 0.09, SOLE + 0.026, 0.02, -0.11, 0.06]);
  p.box(k.upper, [-0.085, 0.085, SOLE + 0.026, -0.022, 0.06, 0.155]);
  p.box(k.trim, [-0.04, 0.04, -0.026, -0.018, 0.07, 0.15], false);
  p.box(k.sole, [-0.1, 0.1, SOLE, SOLE + 0.026, -0.03, -0.01], false);
}

export interface FaceOpts {
  /** z of the front of the head. */
  readonly front: number;
  /** Eye centre height in the neck joint frame. */
  readonly eyeY: number;
  readonly skin: PaletteKey;
  readonly ink: PaletteKey;
  /** Half the distance between the eyes. */
  readonly eyeGap?: number;
}

/** Two eyes, a nose that sticks out a touch, brow and mouth strokes. */
export function face(p: PartBuilder, o: FaceOpts): void {
  const gap = o.eyeGap ?? 0.042;
  const f = o.front;
  for (const s of [1, -1]) {
    p.box(o.ink, [s * gap - 0.014, s * gap + 0.014, o.eyeY - 0.01, o.eyeY + 0.01, f - 0.004, f + 0.004], false);
    p.line([s * (gap - 0.02), o.eyeY + 0.026, f + 0.002], [s * (gap + 0.02), o.eyeY + 0.03, f + 0.002]);
  }
  p.box(o.skin, [-0.013, 0.013, o.eyeY - 0.065, o.eyeY - 0.012, f, f + 0.022]);
  p.line([-0.026, o.eyeY - 0.09, f + 0.002], [0.026, o.eyeY - 0.09, f + 0.002]);
}

/** Ears as small blocks either side of the head. */
export function ears(p: PartBuilder, key: PaletteKey, halfX: number, y: number): void {
  for (const s of [1, -1]) p.box(key, [s * halfX, s * (halfX + 0.016), y - 0.035, y + 0.03, -0.035, 0.02]);
}
