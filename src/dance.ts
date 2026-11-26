// Beat-locked dance for the travelling figure: a 32-beat routine of four 8-beat moves, each with its
// own pace along the route. Pure numbers only; src/performer.ts places the figure and its feet, and
// src/scenes/person.ts turns the result into joint rotations.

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
  /** Sideways hip shift over the feet, metres; positive is the figure's left (+x). */
  readonly sway: number;
  /** Whole body off the floor, metres. */
  readonly hop: number;
  /** Torso side bend, radians. */
  readonly lean: number;
  /** Torso turn, radians. */
  readonly twist: number;
  /** Head nod forward, radians. */
  readonly nod: number;
  /** Length of the step the feet take each beat, metres; 0 keeps both feet together (the hop). */
  readonly stride: number;
  readonly left: ArmPose;
  readonly right: ArmPose;
}

export const MOVE_BEATS = 8;
export const ROUTINE_BEATS = MOVE_BEATS * 4;
/** Beats spent blending into the next move. */
const BLEND_BEATS = 0.5;
/** Ground covered on a plain walking beat, metres. */
export const STEP = 0.7;
/** Pace of each move, as a share of STEP: walk, walk, a slow side step, then hops that cover more. */
const MOVE_PACE = [1, 1, 0.55, 1.1] as const;
/** How strongly the travel surges between beats: 0 = even, 1 = standing still on the beat. */
const MOVE_PULSE = [0.5, 0.5, 0.5, 1] as const;
const SWAY_MOVE = 2;
const HOP_MOVE = 3;
/** Beats the figure takes to turn toward the audience and back, either side of the sway move. */
const FACE_BEATS = 1;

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
  return { drop: 0.08 * g, sway: 0, hop: 0, lean: 0, twist: 0, nod: 0.18 * g, stride: STEP * MOVE_PACE[0], left: arm, right: arm };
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
    stride: STEP * MOVE_PACE[1],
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
    stride: STEP * MOVE_PACE[SWAY_MOVE],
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
    stride: 0,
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
    stride: lerp(a.stride, b.stride, t),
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
  stride: 0,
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

interface RoutineClock {
  /** Whole routines already danced. */
  readonly routines: number;
  readonly move: number;
  /** Beat inside the move, 0..7. */
  readonly beat: number;
  readonly phase: number;
}

function clockAt(beats: number): RoutineClock {
  const b = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  const routines = Math.floor(b / ROUTINE_BEATS);
  const inRoutine = b - routines * ROUTINE_BEATS;
  const move = Math.min(MOVES.length - 1, Math.floor(inRoutine / MOVE_BEATS));
  const inMove = inRoutine - move * MOVE_BEATS;
  const beat = Math.min(MOVE_BEATS - 1, Math.floor(inMove));
  return { routines, move, beat, phase: inMove - beat };
}

/** Share of a beat's travel done at `phase`: 0 on the beat, 1 on the next, surging in between. */
const surge = (phase: number, pulse: number): number => phase - (pulse * Math.sin(2 * Math.PI * phase)) / (2 * Math.PI);

/** Share of the current step taken, 0..1: where the swinging foot is between lift and landing. */
export function stepAt(beats: number): number {
  const c = clockAt(beats);
  return surge(c.phase, MOVE_PULSE[c.move]);
}

/** Metres covered by one full routine. */
export const ROUTINE_TRAVEL = STEP * MOVE_BEATS * MOVE_PACE.reduce((a, b) => a + b, 0);

/**
 * Metres travelled along the route since beat 0. It never runs backward and keeps counting past the
 * routine. `pulsed` surges with the beat, as the body does; without it the pace is even inside each
 * beat, which is what the camera follows.
 */
export function travelAt(beats: number, pulsed = true): number {
  const c = clockAt(beats);
  let done = 0;
  for (let m = 0; m < c.move; m++) done += MOVE_PACE[m] * MOVE_BEATS;
  const inBeat = pulsed ? surge(c.phase, MOVE_PULSE[c.move]) : c.phase;
  return c.routines * ROUTINE_TRAVEL + STEP * (done + MOVE_PACE[c.move] * (c.beat + inBeat));
}

/** Spin added to the facing, radians: a quarter turn in the air on every second hop, a full turn per move. */
export function turnAt(beats: number): number {
  const c = clockAt(beats);
  if (c.move !== HOP_MOVE) return 0;
  const quarters = Math.floor(c.beat / 2) + (c.beat % 2 === 1 ? surge(c.phase, 1) : 0);
  return (quarters * Math.PI) / 2;
}

/** How far the figure has turned to face the audience, 0..1: fully during the sway move. */
export function faceAt(beats: number): number {
  const c = clockAt(beats);
  if (c.move !== SWAY_MOVE) return 0;
  const at = c.beat + c.phase;
  return smooth(Math.min(1, at / FACE_BEATS, (MOVE_BEATS - at) / FACE_BEATS));
}

/** Beat at which the current sway move began, so the facing turn anchors cleanly across corners. */
export function faceAnchorAt(beats: number): number {
  const c = clockAt(beats);
  return c.routines * ROUTINE_BEATS + SWAY_MOVE * MOVE_BEATS;
}
