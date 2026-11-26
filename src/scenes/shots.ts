// Vanishing points measured from the reference clip, in screen units (-1..1, y up):
// straight on (a touch right of centre), lower right, upper right, left.
import type { Shot } from '../camera-math';

export const REFERENCE_SHOTS: readonly Shot[] = [
  { vx: 0.04, vy: 0 },
  { vx: 0.84, vy: -0.86 },
  { vx: 0.76, vy: 0.8 },
  { vx: -0.76, vy: 0.1 },
];

/** Same pattern pulled toward the centre, for sets whose opening is small in the frame. */
export const scaleShots = (kx: number, ky = kx): readonly Shot[] =>
  REFERENCE_SHOTS.map((s) => ({ vx: s.vx * kx, vy: s.vy * ky }));
