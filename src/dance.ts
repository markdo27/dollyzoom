// Beat-locked dance for the vertigo figure: a 32-beat routine of four 8-beat moves.
// Pure numbers only; src/scenes/person.ts turns a DancePose into joint rotations.

export interface ArmPose {
  /** Sideways raise from hanging down, radians; positive swings the hand away from the body. */
  readonly swing: number;
  /** Forward raise, radians; positive brings the hand toward the camera. */
  readonly lift: number;
  /** Elbow bend, radians; positive folds the forearm forward. */
  readonly elbow: number;
}

export interface DancePose {
  /** How far the hips sink by bending the knees, metres. */
  readonly drop: number;
  /** Sideways hip shift with the feet planted, metres; positive is the figure's left (+x). */
  readonly sway: number;
  /** Whole body off the floor, metres. */
  readonly hop: number;
  /** Torso side bend, radians. */
  readonly lean: number;
  /** Torso turn, radians. */
  readonly twist: number;
  /** Head nod forward, radians. */
  readonly nod: number;
  readonly left: ArmPose;
  readonly right: ArmPose;
}

export interface LegAngles {
  /** Hip-to-ankle tilt sideways, radians. */
  readonly side: number;
  /** Thigh forward angle; the knee folds twice this and the ankle undoes it. */
  readonly knee: number;
  /** Hip height above the ankle, metres. */
  readonly hipAboveAnkle: number;
}

export const MOVE_BEATS = 8;
export const ROUTINE_BEATS = MOVE_BEATS * 4;
/** Beats spent blending into the next move. */
const BLEND_BEATS = 0.5;
/** Longest bend the knees allow, as a share of leg length. */
const MAX_DROP_SHARE = 0.35;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** 1 on the beat, 0 half way between beats. */
function hit(phase: number): number {
  const c = (1 + Math.cos(2 * Math.PI * phase)) / 2;
  return c * c;
}

const ARM_REST: ArmPose = { swing: 0.12, lift: 0.1, elbow: 0.25 };

function bounceClap(_beat: number, phase: number): DancePose {
  const g = hit(phase);
  const arm: ArmPose = { swing: lerp(0.3, -0.32, g), lift: 1.0, elbow: 1.05 };
  return { drop: 0.08 * g, sway: 0, hop: 0, lean: 0, twist: 0, nod: 0.18 * g, left: arm, right: arm };
}

function pump(beat: number, phase: number): DancePose {
  const g = hit(phase);
  // 1 on even beats (left arm up), 0 on odd beats (right arm up); continuous in between.
  const l = (1 + Math.cos(Math.PI * (beat + phase))) / 2;
  const arm = (up: number): ArmPose => ({
    swing: lerp(0.35, 0.25, up),
    lift: lerp(0.4, lerp(2.3, 3.0, g), up),
    elbow: lerp(1.5, lerp(0.5, 0.05, g), up),
  });
  const side = 2 * l - 1;
  return {
    drop: 0.06 * g,
    sway: 0.03 * side,
    hop: 0,
    lean: -0.1 * side,
    twist: 0.12 * side,
    nod: 0.12 * g,
    left: arm(l),
    right: arm(1 - l),
  };
}

function sway(beat: number, phase: number): DancePose {
  const b = beat + phase;
  const s = Math.cos(Math.PI * b);
  const g = hit(phase);
  return {
    drop: 0.05 * g,
    sway: 0.11 * s,
    hop: 0,
    lean: -0.12 * s,
    twist: 0.08 * s,
    nod: 0.1 * g,
    left: { swing: 0.55 - 0.35 * s, lift: 0.35, elbow: 0.7 },
    right: { swing: 0.55 + 0.35 * s, lift: 0.35, elbow: 0.7 },
  };
}

function hopUp(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const wave = 0.3 * Math.sin(2 * Math.PI * phase);
  return {
    drop: 0.09 * g,
    sway: 0,
    hop: 0.16 * Math.sin(Math.PI * phase) ** 2,
    lean: 0.05 * Math.sin(Math.PI * (beat + phase)),
    twist: 0,
    nod: -0.1 * g,
    left: { swing: 2.55 + wave, lift: 0.15, elbow: 0.15 },
    right: { swing: 2.55 - wave, lift: 0.15, elbow: 0.15 },
  };
}

const MOVES = [bounceClap, pump, sway, hopUp] as const;

function blendArm(a: ArmPose, b: ArmPose, t: number): ArmPose {
  return { swing: lerp(a.swing, b.swing, t), lift: lerp(a.lift, b.lift, t), elbow: lerp(a.elbow, b.elbow, t) };
}

function blendPose(a: DancePose, b: DancePose, t: number): DancePose {
  return {
    drop: lerp(a.drop, b.drop, t),
    sway: lerp(a.sway, b.sway, t),
    hop: lerp(a.hop, b.hop, t),
    lean: lerp(a.lean, b.lean, t),
    twist: lerp(a.twist, b.twist, t),
    nod: lerp(a.nod, b.nod, t),
    left: blendArm(a.left, b.left, t),
    right: blendArm(a.right, b.right, t),
  };
}

/** Standing still with arms relaxed: used before the music starts. */
export const IDLE_POSE: DancePose = {
  drop: 0,
  sway: 0,
  hop: 0,
  lean: 0,
  twist: 0,
  nod: 0,
  left: ARM_REST,
  right: ARM_REST,
};

/** Dance pose at a beat position (beats may be fractional; negative counts as 0). */
export function danceAt(beats: number): DancePose {
  if (!Number.isFinite(beats)) return IDLE_POSE;
  const b = ((Math.max(0, beats) % ROUTINE_BEATS) + ROUTINE_BEATS) % ROUTINE_BEATS;
  const beat = Math.floor(b);
  const phase = b - beat;
  const move = Math.floor(beat / MOVE_BEATS);
  const pose = MOVES[move](beat, phase);
  const intoNext = b - (move + 1) * MOVE_BEATS + BLEND_BEATS;
  if (intoNext <= 0) return pose;
  const next = MOVES[(move + 1) % MOVES.length](beat, phase);
  return blendPose(pose, next, smooth(Math.min(1, intoNext / BLEND_BEATS)));
}

/**
 * Leg angles that keep the ankle exactly under where it stood: the knees fold to sink the hips by
 * `drop`, and the whole leg tilts sideways so a hip shift of `sway` leaves the feet planted.
 */
export function legAngles(drop: number, sway: number, legLength: number): LegAngles {
  const d = Math.min(Math.max(0, drop), legLength * MAX_DROP_SHARE);
  const knee = Math.acos((legLength - d) / legLength);
  const reach = legLength - d;
  const side = Math.asin(Math.max(-0.9, Math.min(0.9, -sway / reach)));
  return { side, knee, hipAboveAnkle: reach * Math.cos(side) };
}
