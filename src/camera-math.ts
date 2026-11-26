// Pure camera math for the ortho <-> perspective dolly zoom. No three.js here so it stays testable.

export interface Shot {
  /** Sideways shift of the aim point in the wide view, metres (negative = left). */
  readonly x: number;
  /** Vertical shift of the aim point in the wide view, metres. */
  readonly y: number;
  /** Turn of the camera in the wide view, degrees (positive = look left). */
  readonly yaw: number;
  /** Tilt of the camera in the wide view, degrees (positive = look up). */
  readonly pitch: number;
}

export interface CameraPose {
  readonly fovDeg: number;
  readonly distance: number;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly near: number;
  readonly far: number;
}

export interface PoseInput {
  /** 0 = flat (near orthographic), 1 = wide perspective. */
  readonly mix: number;
  readonly minFovDeg: number;
  readonly maxFovDeg: number;
  /** Half height of the frame on the aim plane, metres. Kept constant through the zoom. */
  readonly halfHeight: number;
  /** Aim point of the flat view. */
  readonly centre: readonly [number, number, number];
  readonly shot: Shot;
  /** Axis-aligned extent of everything that can be on screen; the clip range is fitted to it. */
  readonly bounds: Bounds;
  /** Extra turn chosen by the user, degrees, applied at every mix (the shot only adds in the wide view). */
  readonly turn?: { readonly yaw: number; readonly pitch: number };
}

export type Bounds = readonly [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
type Vec3 = readonly [number, number, number];

const DEG = Math.PI / 180;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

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
  const turn = input.turn ?? { yaw: 0, pitch: 0 };
  const yaw = (turn.yaw + input.shot.yaw * m) * DEG;
  const pitch = (turn.pitch + input.shot.pitch * m) * DEG;
  // Looking down -z; yaw turns toward -x, pitch toward +y.
  const dir: Vec3 = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const [cx, cy, cz] = input.centre;
  const target: Vec3 = [cx + input.shot.x * m, cy + input.shot.y * m, cz];
  const position: Vec3 = [target[0] - dir[0] * distance, target[1] - dir[1] * distance, target[2] - dir[2] * distance];
  const { near, far } = clipRange(position, dir, input.bounds);
  return { fovDeg, distance, position, target, near, far };
}

/**
 * Near and far planes hugging the scene box along the view direction. A tight range keeps depth
 * precision when the flat view puts the camera hundreds of metres away.
 */
export function clipRange(position: Vec3, dir: Vec3, b: Bounds): { near: number; far: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const x of [b[0], b[1]]) {
    for (const y of [b[2], b[3]]) {
      for (const z of [b[4], b[5]]) {
        const d = (x - position[0]) * dir[0] + (y - position[1]) * dir[1] + (z - position[2]) * dir[2];
        min = Math.min(min, d);
        max = Math.max(max, d);
      }
    }
  }
  const near = Math.max(0.05, min * 0.9 - 0.5);
  return { near, far: Math.max(near + 1, max * 1.02 + 5) };
}
