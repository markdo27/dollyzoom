// The user's own camera placement for a scene, layered on top of the scene's framing and shots.
import type { SceneFraming } from './scenes/types';

export interface CameraAdjust {
  /** Sideways shift of the aim point, metres. */
  readonly x: number;
  /** Vertical shift of the aim point, metres. */
  readonly y: number;
  /** Aim plane depth shift, metres (negative = further down the scene). */
  readonly z: number;
  /** Frame size multiplier: below 1 zooms in, above 1 shows more. */
  readonly frame: number;
  /** Extra turn, degrees. */
  readonly yaw: number;
  readonly pitch: number;
}

export const NEUTRAL_ADJUST: CameraAdjust = { x: 0, y: 0, z: 0, frame: 1, yaw: 0, pitch: 0 };

export const ADJUST_LIMITS = {
  x: [-8, 8],
  y: [-5, 8],
  z: [-40, 5],
  frame: [0.4, 2.5],
  yaw: [-35, 35],
  pitch: [-25, 25],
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
    yaw: clampTo(r.yaw, ADJUST_LIMITS.yaw, n.yaw),
    pitch: clampTo(r.pitch, ADJUST_LIMITS.pitch, n.pitch),
  };
}

/** Scene framing moved by the user's adjustment. */
export function adjustFraming(f: SceneFraming, a: CameraAdjust): SceneFraming {
  const [cx, cy, cz] = f.centre;
  return { halfHeight: f.halfHeight * a.frame, centre: [cx + a.x, cy + a.y, cz + a.z] };
}

export const isNeutral = (a: CameraAdjust): boolean =>
  (Object.keys(NEUTRAL_ADJUST) as (keyof CameraAdjust)[]).every((k) => a[k] === NEUTRAL_ADJUST[k]);
