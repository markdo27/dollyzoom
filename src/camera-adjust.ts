// The user's own camera placement for a scene, layered on top of the scene's framing and shots.
import type { Shot } from './camera-math';
import type { HighAngle, SceneFraming } from './scenes/types';

export interface CameraAdjust {
  /** Sideways shift of the aim point, metres. */
  readonly x: number;
  /** Vertical shift of the aim point, metres. */
  readonly y: number;
  /** Aim plane depth shift, metres (negative = further down the scene). */
  readonly z: number;
  /** Frame size multiplier: below 1 zooms in, above 1 shows more. */
  readonly frame: number;
  /** Extra tilt of the wide view: moves the vanishing point, screen units (-1..1 is edge to edge). */
  readonly vx: number;
  readonly vy: number;
}

export const NEUTRAL_ADJUST: CameraAdjust = { x: 0, y: 0, z: 0, frame: 1, vx: 0, vy: 0 };

export const ADJUST_LIMITS = {
  x: [-8, 8],
  y: [-5, 8],
  z: [-40, 5],
  frame: [0.4, 2.5],
  vx: [-0.9, 0.9],
  vy: [-0.9, 0.9],
} as const satisfies Record<keyof CameraAdjust, readonly [number, number]>;

const clampTo = (v: unknown, [lo, hi]: readonly [number, number], fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

export function sanitizeAdjust(raw: unknown): CameraAdjust {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = NEUTRAL_ADJUST;
  return {
    x: clampTo(r.x, ADJUST_LIMITS.x, n.x),
    y: clampTo(r.y, ADJUST_LIMITS.y, n.y),
    z: clampTo(r.z, ADJUST_LIMITS.z, n.z),
    frame: clampTo(r.frame, ADJUST_LIMITS.frame, n.frame),
    vx: clampTo(r.vx, ADJUST_LIMITS.vx, n.vx),
    vy: clampTo(r.vy, ADJUST_LIMITS.vy, n.vy),
  };
}

/** Scene framing moved by the user's adjustment. */
export function adjustFraming(f: SceneFraming, a: CameraAdjust): SceneFraming {
  const [cx, cy, cz] = f.centre;
  return { halfHeight: f.halfHeight * a.frame, centre: [cx + a.x, cy + a.y, cz + a.z] };
}

export const isNeutral = (a: CameraAdjust): boolean =>
  (Object.keys(NEUTRAL_ADJUST) as (keyof CameraAdjust)[]).every((k) => a[k] === NEUTRAL_ADJUST[k]);

/** Window for the vertigo shot: centred on a standing person, chest height, user moves applied. */
export function vertigoFraming(subject: readonly [number, number, number], aspect: number, a: CameraAdjust): SceneFraming {
  const halfHeight = aspect >= 1 ? 1.7 : 2.3;
  return adjustFraming({ halfHeight, centre: [subject[0], subject[1] + 1.05, subject[2]] }, a);
}

/** How much of each shot's own height survives in the high view, so the beats still differ a little. */
const HIGH_VY_KEEP = 0.15;

/** The scene's framing and shots moved to its raised camera: window up and wider, every shot looking down. */
export function highAngleView(
  v: { readonly framing: SceneFraming; readonly shots: readonly Shot[] },
  h: HighAngle,
): { framing: SceneFraming; shots: readonly Shot[] } {
  const [cx, cy, cz] = v.framing.centre;
  return {
    framing: { halfHeight: v.framing.halfHeight * h.frame, centre: [cx, cy + h.lift, cz] },
    shots: v.shots.map((s) => ({ vx: s.vx * h.spread, vy: h.vy + s.vy * HIGH_VY_KEEP })),
  };
}
