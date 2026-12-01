// Where a dancing figure is at a beat: place on its route, facing, dance pose and where each foot
// stands, plus the leg solver that reaches those feet. Pure numbers; src/scenes/person.ts applies
// them to the rig and src/scene.ts puts the figure in the set.
import { danceAt, faceAnchorAt, faceAt, stepAt, travelAt, turnAt, type DancePose, type DanceStyle } from './dance';
import { songChoreoAt, type SongChoreoResult, type SongLayout } from './dance-song';
import { isMocapStyle, mocapAt, MOCAP_PELVIS_POS } from './mocap';
import { songMocapAt } from './mocap-song';
import { laneOffset, lerpAngle, routePoint, type Route } from './route';
import { isRaveStyle, raveFootAt } from './dance-techno';

/** Half the distance between the hip joints, metres. */
export const HIP_HALF = 0.115;
/** How high the swinging foot lifts on a full walking step, metres. */
const FOOT_LIFT = 0.1;
/** Stride at which the foot lifts fully; shorter steps shuffle lower. */
const FULL_STRIDE = 0.4;
/** A foot that crosses the other one steps this far in front of it (and the other behind). */
const CROSS_GAP = 0.12;
/** The legs never lock fully straight. */
const MAX_REACH = 0.995;

export interface FootTarget {
  /** Ankle position from the point under its own hip, in the figure's axes, metres. */
  readonly forward: number;
  /** Toward the figure's left. */
  readonly out: number;
  /** Above the ground. */
  readonly lift: number;
  /** Local heel/toe pivot for authored footwork, radians. */
  readonly yaw?: number;
}

export interface Performer {
  readonly x: number;
  readonly z: number;
  /** Facing: 0 looks toward the audience (+z). */
  readonly yaw: number;
  readonly pose: DancePose;
  readonly left: FootTarget;
  readonly right: FootTarget;
  /** A captured pose from src/mocap.ts that replaces the procedural joints, when one is playing. */
  readonly mocap?: Float32Array;
  /** How much of the figure `mocap` drives, 0..1; missing means all of it. */
  readonly mocapMix?: number;
}

/**
 * Which way the figure faces: along its route, spinning in the hop move, and turned to the audience
 * for the sway move. The turn's direction is fixed at one beat per turn, so a corner cannot flip it.
 */
function facing(b: number, route: Route, heading: number, style: DanceStyle): number {
  // Captured medleys dance on the spot to the audience, turning only as the clip turns.
  if (isMocapStyle(style) || isRaveStyle(style)) return lerpAngle(heading, 0, 1);
  const along = heading + turnAt(b, style);
  const face = faceAt(b, style);
  if (face <= 0) return along;
  const anchor = routePoint(route, travelAt(faceAnchorAt(b), true, style)).heading;
  const front = lerpAngle(anchor, 0, 1);
  return lerpAngle(anchor, along, 1) * (1 - face) + front * face;
}

/**
 * The figure at a beat. Its route position follows the dance's travel, so one foot stays planted
 * while the other swings through; `lane` sets it to one side of the route (metres to the left).
 */
export function performerAt(beats: number, route: Route, lane = 0, style: DanceStyle = 'cool'): Performer {
  const b = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  const pose = danceAt(b, style);
  const at = routePoint(route, travelAt(b, true, style));
  const spot = laneOffset(at, lane);
  const yaw = facing(b, route, at.heading, style);
  if (isRaveStyle(style)) {
    return { x: spot.x, z: spot.z, yaw, pose, left: raveFootAt(b, style, 1), right: raveFootAt(b, style, -1) };
  }
  const u = stepAt(b, style);
  const half = pose.stride / 2;
  const leftPlanted = Math.floor(b) % 2 === 0;
  // Along the direction of travel: the planted foot slides back under the body, the other swings past.
  const planted = half * (1 - 2 * u);
  const swinging = -planted;
  const lift = FOOT_LIFT * Math.min(1, pose.stride / FULL_STRIDE) * Math.sin(Math.PI * u);
  const travel = at.heading - yaw;
  const along = { left: leftPlanted ? planted : swinging, right: leftPlanted ? swinging : planted };
  const out = { left: along.left * Math.sin(travel), right: along.right * Math.sin(travel) };
  // Stepping sideways the feet pass each other: one goes in front, the other behind.
  const gap = 2 * HIP_HALF + out.left - out.right;
  const crossed = Math.min(1, Math.max(0, (0.2 - gap) / 0.3));
  const mocap = isMocapStyle(style) ? mocapAt(style, b) : null;
  if (mocap) {
    const still: FootTarget = { forward: 0, out: 0, lift: 0 };
    const sway = mocap[MOCAP_PELVIS_POS];
    return { x: spot.x, z: spot.z, yaw, pose: { ...pose, drop: 0, hop: 0, stride: 0, sway }, left: still, right: still, mocap };
  }
  return {
    x: spot.x,
    z: spot.z,
    yaw,
    pose,
    left: {
      forward: along.left * Math.cos(travel) + CROSS_GAP * crossed,
      out: out.left,
      lift: leftPlanted ? 0 : lift,
    },
    right: {
      forward: along.right * Math.cos(travel) - CROSS_GAP * crossed,
      out: out.right,
      lift: leftPlanted ? lift : 0,
    },
  };
}

export interface SongPerformer extends Performer {
  readonly choreo: SongChoreoResult;
  /** Name of the captured clip on show, or null while an authored move leads. */
  readonly move: string | null;
}

/**
 * Song-structured performer. The intro, builds and outro dance authored moves on the spot facing
 * the audience; the verses, mains and bridges dance captured clips (src/mocap-song.ts) that travel
 * around the spot and drift back home, crossfading with the authored moves at the seams.
 */
export function songPerformerAt(
  beats: number,
  route: Route,
  lane = 0,
  style: DanceStyle = 'techno',
  layout: SongLayout | null = null,
): SongPerformer {
  const b = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  const at = routePoint(route, 0);
  const spot = laneOffset(at, lane);
  const choreo = songChoreoAt(b, layout, style);
  const base = lerpAngle(at.heading, 0, 1);
  const m = songMocapAt(b, layout, style);
  const mix = m ? m.mix : 0;
  // The travel is in the figure's axes: turn it with the figure's base facing.
  const dx = m ? m.x * Math.cos(base) + m.z * Math.sin(base) : 0;
  const dz = m ? -m.x * Math.sin(base) + m.z * Math.cos(base) : 0;
  const yaw = base + choreo.yaw * (1 - mix) + (m ? m.yaw : 0);
  const shared = { x: spot.x + dx, z: spot.z + dz, yaw, left: choreo.left, right: choreo.right, choreo, move: m?.name ?? null };
  if (!m || !m.pose || mix <= 0) return { ...shared, pose: choreo.pose };
  return { ...shared, pose: { ...choreo.pose, hop: choreo.pose.hop * (1 - mix) }, mocap: m.pose, mocapMix: mix };
}

export interface LegSolve {
  /** Whole leg tilted sideways at the hip, radians; positive swings the foot to the figure's left. */
  readonly side: number;
  /** Thigh raised forward, radians. */
  readonly hip: number;
  /** Knee fold, radians; 0 is a straight leg. */
  readonly knee: number;
}

const clampUnit = (v: number): number => Math.min(1, Math.max(-1, v));

/**
 * Two-bone leg: joint angles that put the ankle at (forward, out) and `down` below the hip. A target
 * out of reach gets a straight leg pointing at it.
 */
export function solveLeg(thigh: number, shin: number, forward: number, out: number, down: number): LegSolve {
  const side = Math.atan2(out, down);
  const depth = Math.hypot(out, down);
  const reach = Math.min((thigh + shin) * MAX_REACH, Math.max(Math.abs(thigh - shin) + 1e-6, Math.hypot(forward, depth)));
  const toAnkle = Math.atan2(forward, depth);
  const atHip = Math.acos(clampUnit((thigh * thigh + reach * reach - shin * shin) / (2 * thigh * reach)));
  const inside = Math.acos(clampUnit((thigh * thigh + shin * shin - reach * reach) / (2 * thigh * shin)));
  return { side, hip: toAnkle + atHip, knee: Math.PI - inside };
}

export interface Stance {
  /** Hip joints above the ankles' resting height, metres. */
  readonly hipHeight: number;
  readonly left: LegSolve;
  readonly right: LegSolve;
}

/** Pelvis height and both leg solutions for a figure with the given bone lengths. */
export function stanceOf(p: Performer, thigh: number, shin: number): Stance {
  const leg = thigh + shin;
  const feet = [p.left, p.right].map((f) => ({ forward: f.forward, out: f.out - p.pose.sway, lift: f.lift }));
  // The hips come down as far as the longest reach needs, and at least as far as the dance sinks.
  const hipHeight = feet.reduce((h, f) => {
    const flat = Math.hypot(f.forward, f.out);
    const room = Math.sqrt(Math.max(0.01, (leg * MAX_REACH) ** 2 - flat * flat));
    return Math.min(h, f.lift + room);
  }, leg - Math.max(0, p.pose.drop));
  const [left, right] = feet.map((f) => solveLeg(thigh, shin, f.forward, f.out, hipHeight - f.lift));
  return { hipHeight, left, right };
}
