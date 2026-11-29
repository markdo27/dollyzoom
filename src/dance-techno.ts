// Beat-authored rave vocabulary, not sampled motion capture. The feet have their own contact
// cycles; hips, chest and hands follow at different phases instead of hitting as one rigid block.
import type { ArmPose, DancePose } from './dance';
import { lerp, smooth } from './dance-math';

export const RAVE_STYLE_IDS = ['techno', 'acid-jack', 'rave-shuffle', 'hakken'] as const;
export type RaveStyle = (typeof RAVE_STYLE_IDS)[number];

export function isRaveStyle(style: string): style is RaveStyle {
  return (RAVE_STYLE_IDS as readonly string[]).includes(style);
}

const TAU = Math.PI * 2;
const wrap = (b: number, period: number): number => ((b % period) + period) % period;
// Rounded compression just AFTER the kick; periodic value and slope, with no snap reset.
const pulse = (b: number, delay = 0.1): number => ((1 + Math.cos(TAU * (b - delay))) / 2) ** 2;

/** Four eight-beat gestures, blended over a full beat including the 32-beat loop seam. */
function phrase(b: number): readonly number[] {
  const t = wrap(b, 32);
  const m = Math.floor(t / 8);
  const blend = smooth(Math.max(0, t % 8 - 7));
  const weights = [0, 0, 0, 0];
  weights[m] = 1 - blend;
  weights[(m + 1) % 4] = blend;
  return weights;
}

/** A bent arm that trails the chest, with independent shoulder and elbow follow-through. */
function armAt(b: number, side: number, reach: number, overhead = 0): ArmPose {
  const swing = Math.sin(Math.PI * (b - 0.16) + (side < 0 ? Math.PI : 0));
  const recoil = pulse(b, 0.24);
  return {
    swing: 0.23 + 0.11 * Math.sin(Math.PI * b / 2 + side * 0.6) + overhead * 0.24,
    lift: 0.42 + reach * (0.5 + 0.5 * swing) + overhead * 1.65,
    elbow: 1.15 + 0.28 * recoil - reach * 0.4 * swing - overhead * 0.7,
  };
}

export function ravePoseAt(b: number, style: RaveStyle): DancePose {
  const [, drive, hands, release] = phrase(b);
  const shift = Math.cos(Math.PI * b);
  const shoulder = Math.sin(Math.PI * (b - 0.14));
  const kick = pulse(b);
  const base: DancePose = {
    drop: 0.045 + 0.075 * kick,
    sway: 0.065 * shift,
    hop: 0,
    lean: -0.055 * shoulder,
    twist: 0.14 * shoulder,
    pitch: 0.055 + 0.045 * Math.sin(TAU * (b - 0.18)),
    nod: 0.09 + 0.09 * pulse(b, 0.19),
    stride: 0,
    left: armAt(b, 1, 0.32 + drive * 0.5, hands * (0.5 + 0.5 * Math.sin(Math.PI * b / 4))),
    right: armAt(b, -1, 0.32 + drive * 0.5, hands * (0.5 - 0.5 * Math.sin(Math.PI * b / 4))),
  };
  switch (style) {
    case 'techno':
      return { ...base, twist: base.twist + release * 0.08 * Math.sin(Math.PI * b / 2) };
    case 'acid-jack':
      return {
        ...base,
        drop: 0.045 + 0.095 * kick,
        sway: 0.085 * shift,
        pitch: 0.06 + 0.13 * Math.sin(TAU * (b - 0.15)),
        twist: 0.22 * shoulder,
        left: armAt(b - 0.12, 1, 0.65, hands * 0.65),
        right: armAt(b + 0.12, -1, 0.65, hands * 0.65),
      };
    case 'rave-shuffle':
      return {
        ...base,
        drop: 0.04 + 0.06 * kick,
        sway: 0.045 * shift,
        lean: -0.06 * shift,
        pitch: 0.09 + 0.025 * Math.sin(TAU * b),
        left: armAt(b, 1, 0.65 + drive * 0.2),
        right: armAt(b, -1, 0.65 + drive * 0.2),
      };
    case 'hakken':
      return {
        ...base,
        drop: 0.065 + 0.075 * kick,
        sway: 0.075 * shift,
        twist: 0.18 * shoulder,
        pitch: 0.12 + 0.04 * kick,
        left: armAt(b, 1, 0.85, hands * 0.22),
        right: armAt(b, -1, 0.85, hands * 0.22),
        nod: 0.12 + 0.1 * pulse(b, 0.17),
      };
  }
}

export interface RaveFoot {
  readonly forward: number;
  readonly out: number;
  readonly lift: number;
  readonly yaw: number;
}

/** One foot supports the body for a beat; the other lifts and returns over the following beat.
 * sin^2 gives zero velocity at lift-off/landing. Shuffle alone deliberately slides on the floor.
 */
export function raveFootAt(b: number, style: RaveStyle, side: number): RaveFoot {
  const t = wrap(b + (side < 0 ? 1 : 0), 2);
  const u = Math.max(0, t - 1);
  const lift = Math.sin(Math.PI * u) ** 2;
  const [groove, drive, hands, release] = phrase(b);
  if (style === 'rave-shuffle') {
    // Running Man -> heel/toe T-step -> running variation -> kicks. The return foot rises
    // while the supporting sole slides back; heel/toe pivot is kept small on the big shoes.
    const tStep = drive;
    const run = t <= 1 ? lerp(0.2, -0.2, smooth(t)) : lerp(-0.2, 0.2, smooth(u));
    return {
      forward: run * (1 - 0.6 * tStep) + release * 0.12 * lift,
      out: side * (0.035 + tStep * 0.075 * lift),
      lift: (0.14 - tStep * 0.045 + hands * 0.025) * lift,
      yaw: tStep * side * 0.24 * Math.sin(TAU * b),
    };
  }
  if (style === 'hakken') {
    // Gabber-inspired knee lift, forward kick and backstep; opposite foot stays planted.
    return {
      forward: lift * (0.22 * Math.cos(Math.PI * u) + 0.1 * (groove - release)),
      out: side * (0.045 + 0.025 * lift),
      lift: (0.19 + drive * 0.025) * lift,
      yaw: side * 0.12 * lift,
    };
  }
  // Warehouse step-touch / jack: a grounded support, a lifted side tap and a small backstep.
  return {
    forward: (style === 'acid-jack' ? 0.11 : 0.07) * lift * Math.cos(Math.PI * u),
    out: side * (0.04 + (0.045 + drive * 0.025) * lift),
    lift: (style === 'acid-jack' ? 0.085 : 0.055) * lift,
    yaw: side * 0.1 * lift,
  };
}
