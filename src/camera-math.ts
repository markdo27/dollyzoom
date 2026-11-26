// Pure camera math for the ortho <-> perspective dolly zoom. No three.js here so it stays testable.
//
// The camera never rotates. It always looks straight down -z through a fixed window on the aim
// plane (the front cut of the set), so that cut stays put on screen at every zoom. Where the
// corridor seems to "look" is set by sliding the eye sideways behind the window (lens shift): the
// vanishing point lands where the eye's straight-ahead line meets the window.

/** Vanishing point of the wide view in screen units: -1..1 left to right, -1..1 bottom to top. */
export interface Shot {
  readonly vx: number;
  readonly vy: number;
}

export interface CameraPose {
  readonly fovDeg: number;
  /** Eye to aim plane. */
  readonly distance: number;
  readonly position: readonly [number, number, number];
  /** Off-axis frustum at the near plane, relative to the eye (left < right, bottom < top). */
  readonly frustum: { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number };
  readonly near: number;
  readonly far: number;
}

export interface PoseInput {
  /** 0 = flat (near orthographic), 1 = wide perspective. */
  readonly mix: number;
  readonly minFovDeg: number;
  readonly maxFovDeg: number;
  /** Half height of the window on the aim plane, metres. Kept constant through the zoom. */
  readonly halfHeight: number;
  /** Width / height of the output. */
  readonly aspect: number;
  /** Centre of the window on the aim plane. */
  readonly centre: readonly [number, number, number];
  /** Vanishing point; it fades in with the mix so the flat view stays square on. */
  readonly shot: Shot;
  /** Axis-aligned extent of everything that can be on screen; the clip range is fitted to it. */
  readonly bounds: Bounds;
}

export type Bounds = readonly [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];

const DEG = Math.PI / 180;
/** The eye never slides past this fraction of the window, or the far wall would fold over. */
const MAX_SHIFT = 1.2;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * Field of view between min and max, interpolated on log(tan(fov/2)).
 * Linear in that space means the camera distance changes geometrically, which is what makes the
 * swing feel even instead of all happening at the wide end.
 */
export function fovAt(mix: number, minFovDeg: number, maxFovDeg: number): number {
  const a = Math.log(Math.tan((minFovDeg * DEG) / 2));
  const b = Math.log(Math.tan((maxFovDeg * DEG) / 2));
  const t = clamp01(mix);
  return (2 * Math.atan(Math.exp(a + (b - a) * t))) / DEG;
}

/** Distance at which a plane shows exactly `halfHeight` above and below centre. */
export function distanceFor(halfHeight: number, fovDeg: number): number {
  return halfHeight / Math.tan((fovDeg * DEG) / 2);
}

/** Symmetric ease in-out with adjustable power. power 1 = linear. */
export function easeInOut(t: number, power: number): number {
  const x = clamp01(t);
  const p = Math.max(1, power);
  return x < 0.5 ? 0.5 * Math.pow(2 * x, p) : 1 - 0.5 * Math.pow(2 - 2 * x, p);
}

export function cameraPose(input: PoseInput): CameraPose {
  const m = clamp01(input.mix);
  const fovDeg = fovAt(m, input.minFovDeg, input.maxFovDeg);
  const distance = distanceFor(input.halfHeight, fovDeg);
  const hh = input.halfHeight;
  const hw = hh * input.aspect;
  const sx = clamp(input.shot.vx, -MAX_SHIFT, MAX_SHIFT) * m;
  const sy = clamp(input.shot.vy, -MAX_SHIFT, MAX_SHIFT) * m;
  const [cx, cy, cz] = input.centre;
  const position: readonly [number, number, number] = [cx + sx * hw, cy + sy * hh, cz + distance];
  const { near, far } = clipRange(position, input.bounds);
  // The window, seen from the shifted eye, scaled back to the near plane.
  const k = near / distance;
  const frustum = {
    left: (-hw - sx * hw) * k,
    right: (hw - sx * hw) * k,
    bottom: (-hh - sy * hh) * k,
    top: (hh - sy * hh) * k,
  };
  return { fovDeg, distance, position, frustum, near, far };
}

/**
 * Near and far planes hugging the scene box along -z. A tight range keeps depth precision when the
 * flat view puts the camera hundreds of metres away.
 */
export function clipRange(position: readonly [number, number, number], b: Bounds): { near: number; far: number } {
  const min = position[2] - Math.max(b[4], b[5]);
  const max = position[2] - Math.min(b[4], b[5]);
  const near = Math.max(0.05, min * 0.9 - 0.5);
  return { near, far: Math.max(near + 1, max * 1.02 + 5) };
}

/** Screen position (-1..1) of a world point, for tests and QA. */
export function project(p: CameraPose, point: readonly [number, number, number]): [number, number] {
  const dz = p.position[2] - point[2];
  const x = ((point[0] - p.position[0]) * p.near) / dz;
  const y = ((point[1] - p.position[1]) * p.near) / dz;
  const f = p.frustum;
  return [(2 * (x - f.left)) / (f.right - f.left) - 1, (2 * (y - f.bottom)) / (f.top - f.bottom) - 1];
}
