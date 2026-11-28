// The 360 orbit (an arc shot, "lazy susan" on the dancer). Pure maths, no three.js.
//
// The normal camera never rotates: it looks down -z through a window on the aim plane. The orbit
// keeps that whole rig (eye, window, lens shift) and turns it about a vertical axis through the
// pivot, so a turn of 0 or 1 is exactly the plain pose and the loop has no seam. Before it turns,
// the rig tucks in to a free radius around the subject (a dolly zoom: the window keeps its size, so
// the dancer keeps theirs) so the camera never passes through a wall.
import type { Bounds, CameraPose } from './camera-math';

const DEG = Math.PI / 180;
/** Widest lens the orbit allows; past it a tight set shrinks the window instead (closer framing). */
export const ORBIT_MAX_FOV = 74;
/** Closest near plane, metres. */
const MIN_NEAR = 0.05;
/** Default space kept clear in front of the pivot: nearer than this the set is cut away. */
export const ORBIT_CLEARANCE = 2.5;

export interface OrbitInput {
  readonly pose: CameraPose;
  /** Centre of the window on the aim plane; the rig turns about the vertical line through it. */
  readonly pivot: readonly [number, number, number];
  /** 0..1 of a full turn, counter-clockwise seen from above. */
  readonly turns: number;
  /** 0..1: how far the rig has tucked in to `radius`. */
  readonly weight: number;
  /** Free space around the pivot, metres: the eye stays inside it once tucked in. */
  readonly radius: number;
  /** Half height of the window the pose was built with. */
  readonly halfHeight: number;
  readonly bounds: Bounds;
  /**
   * Metres in front of the pivot kept visible. Anything nearer the eye is clipped by the near
   * plane (a cutaway), so a bus or a wall the arc passes never blacks out the frame.
   */
  readonly clearance?: number;
}

export interface OrbitPose extends CameraPose {
  /** Rotation about +y, radians; the camera looks along orbitForward(yaw). */
  readonly yaw: number;
}

const finite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, finite(v, 0)));

/** Unit view direction for a yaw: -z at 0, turning counter-clockwise seen from above. */
export function orbitForward(yaw: number): readonly [number, number, number] {
  return [-Math.sin(yaw), 0, -Math.cos(yaw)];
}

/** Near/far planes hugging the scene box along an arbitrary horizontal view direction. */
function clipAlong(
  eye: readonly [number, number, number],
  fwd: readonly [number, number, number],
  b: Bounds,
): { near: number; far: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const x of [b[0], b[1]]) {
    for (const z of [b[4], b[5]]) {
      const depth = (x - eye[0]) * fwd[0] + (z - eye[2]) * fwd[2];
      min = Math.min(min, depth);
      max = Math.max(max, depth);
    }
  }
  const near = Math.max(MIN_NEAR, min * 0.9 - 0.5);
  return { near, far: Math.max(near + 1, max * 1.02 + 5) };
}

export function orbitPose(input: OrbitInput): OrbitPose {
  const { pose, pivot, bounds } = input;
  const weight = clamp01(input.weight);
  const turns = finite(input.turns, 0);
  const radius = input.radius > 0 ? input.radius : pose.distance;
  const hh = input.halfHeight > 0 ? input.halfHeight : 1;

  // Tuck in: the eye slides along its own line toward the window, the window stays the same.
  const tucked = Math.min(pose.distance, radius);
  const distance = pose.distance + (tucked - pose.distance) * weight;
  // A very tight set would need a fisheye; frame closer instead.
  const maxHalf = distance * Math.tan((ORBIT_MAX_FOV / 2) * DEG);
  const shrink = 1 + (Math.min(1, maxHalf / hh) - 1) * weight;
  const fovDeg = (2 * Math.atan((hh * shrink) / distance)) / DEG;

  const yaw = turns * 2 * Math.PI;
  const [px, , pz] = pivot;
  // Eye before the turn: same height and sideways shift, `distance` in front of the pivot.
  const dx = pose.position[0] - px;
  const dz = distance;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const position: readonly [number, number, number] = [px + dx * c + dz * s, pose.position[1], pz - dx * s + dz * c];
  const fwd = orbitForward(yaw);
  const box = yaw === 0 && weight === 0 ? { near: pose.near, far: pose.far } : clipAlong(position, fwd, bounds);
  const clear = input.clearance !== undefined && input.clearance > 0 ? input.clearance : ORBIT_CLEARANCE;
  const cut = Math.max(box.near, distance - clear);
  const near = box.near + (cut - box.near) * weight;
  const far = Math.max(box.far, near + 1);

  // The window as seen from the new eye, scaled to the new near plane.
  const k = ((near / pose.near) * (pose.distance / distance)) * shrink;
  const f = pose.frustum;
  const frustum = { left: f.left * k, right: f.right * k, bottom: f.bottom * k, top: f.top * k };
  return { fovDeg, distance, position, frustum, near, far, yaw };
}
