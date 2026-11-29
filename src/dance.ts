// Beat-locked dance routines: travelling grooves, four grounded rave styles with independent
// footwork (dance-techno.ts), Rat Shuffle and four captured medleys (mocap.ts).
// Pure numbers only; src/performer.ts places the figure and its feet, and src/scenes/person.ts
// turns the result into joint rotations.
import { STEP, hit, lerp, smooth, snap } from './dance-math';
import { RAT_MOVES, RAT_PACE, RAT_PULSE } from './dance-rat';
import type { MocapStyle } from './mocap';
import { isRaveStyle, ravePoseAt, type RaveStyle } from './dance-techno';

export { STEP } from './dance-math';

export type DanceStyle = 'cool' | 'chill' | 'street' | 'upbeat' | 'rat' | RaveStyle | MocapStyle;

export interface DanceStyleInfo {
  readonly id: DanceStyle;
  readonly name: string;
}

export const DANCE_STYLES: readonly DanceStyleInfo[] = [
  { id: 'cool', name: 'Cool (Noir Groove)' },
  { id: 'chill', name: 'Easy sway (Lo-fi Walk)' },
  { id: 'street', name: 'Hip-hop / Pop-lock' },
  { id: 'upbeat', name: 'Upbeat (Bounce)' },
  { id: 'techno', name: 'Berlin Techno (old school)' },
  { id: 'acid-jack', name: 'Acid Jack (body groove)' },
  { id: 'rave-shuffle', name: 'Rave Shuffle (Running Man / T-step)' },
  { id: 'hakken', name: 'Hakken (gabber footwork)' },
  { id: 'rat', name: 'Rat Shuffle (6 a.m. rave)' },
  { id: 'mocap-hiphop', name: 'Hip-hop Medley (mocap)' },
  { id: 'mocap-club', name: 'Club Night (mocap)' },
  { id: 'mocap-latin', name: 'Latin Social (mocap)' },
  { id: 'mocap-party', name: 'Party Mix (mocap)' },
];

export const DANCE_STYLE_IDS: readonly DanceStyle[] = DANCE_STYLES.map((s) => s.id);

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
  /** Forward chest hinge, radians; independent from the head nod. */
  readonly pitch?: number;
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
const SWAY_MOVE = 2;
const SPIN_MOVE = 3;
/** Beats the figure takes to turn toward the audience and back, either side of move 2. */
const FACE_BEATS = 1;

const ARM_REST: ArmPose = { swing: 0.12, lift: 0.1, elbow: 0.25 };

/** One 8-beat move: the pose at a whole beat inside the routine and the 0..1 phase within it. */
export type MoveFn = (beat: number, phase: number) => DancePose;

interface StyleSpec {
  readonly moves: readonly [MoveFn, MoveFn, MoveFn, MoveFn];
  readonly pace: readonly [number, number, number, number];
  readonly pulse: readonly [number, number, number, number];
  /** Quarter turns spun during move 3 (0 = no spin, 2 = smooth half turn, 4 = full spin). */
  readonly spinQuarters: number;
  /** Whether move 2 turns toward the audience. */
  readonly faceAudience: boolean;
}

// ---- 1. Upbeat (original joyful routine) ----------------------------------------------------

const UPBEAT_PACE = [1, 1, 0.55, 1.1] as const;

function bounceClap(_beat: number, phase: number): DancePose {
  const g = hit(phase);
  const arm: ArmPose = { swing: lerp(0.3, -0.32, g), lift: 1.0, elbow: 1.05 };
  return { drop: 0.08 * g, sway: 0, hop: 0, lean: 0, twist: 0, nod: 0.18 * g, stride: STEP * UPBEAT_PACE[0], left: arm, right: arm };
}

function pump(beat: number, phase: number): DancePose {
  const g = hit(phase);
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
    stride: STEP * UPBEAT_PACE[1],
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
    stride: STEP * UPBEAT_PACE[SWAY_MOVE],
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

// ---- 2. Cool / Noir Groove (confident, moody, beat-locked, zero jumping) --------------------

const COOL_PACE = [0.85, 0.75, 0.55, 0.8] as const;

/** Pocket strut: hands low near coat pockets, crisp shoulder roll & chin-drop on every beat. */
function noirStrut(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const s = Math.cos(Math.PI * (beat + phase));
  return {
    drop: 0.055 * g,
    sway: 0.045 * s,
    hop: 0,
    lean: -0.055 * s,
    twist: 0.11 * s,
    nod: 0.16 * g,
    stride: STEP * COOL_PACE[0],
    left: { swing: 0.1 + 0.06 * s, lift: 0.18 + 0.22 * s, elbow: 0.55 + 0.15 * g },
    right: { swing: 0.1 - 0.06 * s, lift: 0.18 - 0.22 * s, elbow: 0.55 + 0.15 * g },
  };
}

/** Hat-brim / collar poise: right hand poised near hat/collar, left low, controlled groove. */
function hatPoise(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const s = Math.cos(Math.PI * (beat + phase));
  return {
    drop: 0.065 * g,
    sway: 0.05 * s,
    hop: 0,
    lean: -0.08 * s,
    twist: 0.15 * s,
    nod: 0.2 * g,
    stride: STEP * COOL_PACE[1],
    left: { swing: 0.16, lift: 0.12 - 0.16 * s, elbow: 0.45 },
    right: { swing: 0.28, lift: 1.35 + 0.18 * g, elbow: 1.72 - 0.14 * g },
  };
}

/** Sideways noir glide: faces the camera with sleek low-arm counter-sway on the beat. */
function noirGlide(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const s = Math.cos(Math.PI * (beat + phase));
  return {
    drop: 0.06 * g,
    sway: 0.095 * s,
    hop: 0,
    lean: -0.09 * s,
    twist: 0.16 * s,
    nod: 0.15 * g,
    stride: STEP * COOL_PACE[2],
    left: { swing: 0.24 - 0.14 * s, lift: 0.42 + 0.18 * g, elbow: 1.05 + 0.15 * s },
    right: { swing: 0.24 + 0.14 * s, lift: 0.42 + 0.18 * g, elbow: 1.05 - 0.15 * s },
  };
}

/** Grounded midnight spin: smooth step-turn with coat flaring, zero silly hop. */
function noirTurn(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const s = Math.sin(Math.PI * (beat + phase));
  return {
    drop: 0.05 * g,
    sway: 0.03 * s,
    hop: 0,
    lean: -0.05 * s,
    twist: 0.12 * s,
    nod: 0.14 * g,
    stride: STEP * COOL_PACE[3],
    left: { swing: 0.34, lift: 0.25 + 0.12 * g, elbow: 0.65 },
    right: { swing: 0.34, lift: 0.25 - 0.12 * g, elbow: 0.65 },
  };
}

// ---- 3. Chill / Lo-fi Walk (relaxed, introspective late-night groove) -----------------------

const CHILL_PACE = [0.65, 0.6, 0.45, 0.65] as const;

function chillWalk(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const s = Math.cos(Math.PI * (beat + phase));
  return {
    drop: 0.035 * g,
    sway: 0.03 * s,
    hop: 0,
    lean: -0.03 * s,
    twist: 0.06 * s,
    nod: 0.14 * g,
    stride: STEP * CHILL_PACE[0],
    left: { swing: 0.08, lift: 0.12 + 0.15 * s, elbow: 0.38 },
    right: { swing: 0.08, lift: 0.12 - 0.15 * s, elbow: 0.38 },
  };
}

function chillLook(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const slow = Math.sin((Math.PI * (beat + phase)) / 4);
  const s = Math.cos(Math.PI * (beat + phase));
  return {
    drop: 0.04 * g,
    sway: 0.04 * slow,
    hop: 0,
    lean: -0.04 * slow,
    twist: 0.22 * slow,
    nod: 0.12 * g,
    stride: STEP * CHILL_PACE[1],
    left: { swing: 0.1, lift: 0.18 + 0.1 * s, elbow: 0.55 },
    right: { swing: 0.14, lift: 0.18 - 0.1 * s, elbow: 0.55 },
  };
}

function chillSway(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const s = Math.cos((Math.PI * (beat + phase)) / 2); // half-time sway!
  return {
    drop: 0.045 * g,
    sway: 0.075 * s,
    hop: 0,
    lean: -0.07 * s,
    twist: 0.08 * s,
    nod: 0.15 * g,
    stride: STEP * CHILL_PACE[2],
    left: { swing: 0.18 - 0.08 * s, lift: 0.24, elbow: 0.65 },
    right: { swing: 0.18 + 0.08 * s, lift: 0.24, elbow: 0.65 },
  };
}

// ---- 4. Street / Hip-hop Pop-lock (sharp beat locks, angular hits, low center of gravity) ---

const STREET_PACE = [0.9, 0.7, 0.65, 0.85] as const;

/** Deep hip-hop two-step bounce with rhythmic forearm swings. */
function twoStep(beat: number, phase: number): DancePose {
  const p = snap(phase);
  const g = hit(phase);
  const s = Math.cos(Math.PI * (beat + phase));
  return {
    drop: 0.105 * g,
    sway: 0.065 * s,
    hop: 0,
    lean: -0.11 * s,
    twist: 0.18 * s,
    nod: 0.22 * p,
    stride: STEP * STREET_PACE[0],
    left: { swing: 0.35 + 0.2 * p, lift: 0.72 + 0.35 * s, elbow: 1.35 + 0.25 * p },
    right: { swing: 0.35 + 0.2 * p, lift: 0.72 - 0.35 * s, elbow: 1.35 + 0.25 * p },
  };
}

/** Pop-lock hits: crisp 90-degree robotic angles snapping hard on each beat. */
function popLock(beat: number, phase: number): DancePose {
  const p = snap(phase);
  const odd = beat % 2 === 1 ? 1 : -1;
  // Hold pose firmly after the snap, gliding cleanly only in the last 15% of the beat.
  const hold = smooth(Math.min(1, Math.max(0, (phase - 0.82) / 0.18)));
  const side = lerp(odd, -odd, hold);
  return {
    drop: 0.075 * p + 0.03,
    sway: 0.06 * side,
    hop: 0,
    lean: -0.09 * side,
    twist: 0.26 * side,
    nod: 0.18 * p,
    stride: STEP * STREET_PACE[1],
    // The arms swap through the glide instead of flipping in one frame when `side` crosses zero.
    left: { swing: lerp(0.25, 1.25, smooth((1 + side) / 2)), lift: lerp(1.15, 0.2, smooth((1 + side) / 2)), elbow: 1.55 },
    right: { swing: lerp(0.25, 1.25, smooth((1 - side) / 2)), lift: lerp(1.15, 0.2, smooth((1 - side) / 2)), elbow: 1.55 },
  };
}

/** Wide low-stance cross-step swagger facing camera. */
function crossSwagger(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const s = Math.cos(Math.PI * (beat + phase));
  return {
    drop: 0.095 * g + 0.02,
    sway: 0.12 * s,
    hop: 0,
    lean: -0.14 * s,
    twist: 0.2 * s,
    nod: 0.16 * g,
    stride: STEP * STREET_PACE[2],
    left: { swing: 0.7 - 0.45 * s, lift: 0.55 + 0.25 * g, elbow: 1.2 },
    right: { swing: 0.7 + 0.45 * s, lift: 0.55 + 0.25 * g, elbow: 1.2 },
  };
}

/** Sharp beat-locked spin with low drop and sweeping arms. */
function streetSpin(beat: number, phase: number): DancePose {
  const p = snap(phase);
  const s = Math.sin(Math.PI * (beat + phase));
  return {
    drop: 0.11 * p + 0.02,
    sway: 0.04 * s,
    hop: 0,
    lean: -0.08 * s,
    twist: 0.15 * s,
    nod: 0.2 * p,
    stride: STEP * STREET_PACE[3],
    left: { swing: 0.85 + 0.25 * p, lift: 0.45, elbow: 1.1 },
    right: { swing: 0.85 + 0.25 * p, lift: 0.45, elbow: 1.1 },
  };
}

// ---- 5. Techno / Berlin old school (90s warehouse: on the spot, knees locked to the kick) -----

/** Barely travels: a warehouse dancer holds a spot on the floor. */
const TECHNO_PACE = [0.3, 0.2, 0.15, 0.25] as const;
/** Knee bend that never fully straightens: the body stays low the whole track. */
const TECHNO_BASE_DROP = 0.04;

/** Weight shift every beat, 0..1 for each side, continuous across the beat line. */
const sides = (beat: number, phase: number): readonly [number, number] => {
  const l = (1 + Math.cos(Math.PI * (beat + phase))) / 2;
  return [l, 1 - l];
};

/** The stomp: knees sink hard on the kick, fists bent at the chest chopping down, head down. */
function berlinStomp(beat: number, phase: number): DancePose {
  const k = snap(phase);
  const [l, r] = sides(beat, phase);
  const s = l - r;
  const fist = (w: number): ArmPose => ({ swing: 0.3, lift: 0.7 + 0.35 * k * w, elbow: 1.75 - 0.25 * k * w });
  return {
    drop: TECHNO_BASE_DROP + 0.11 * k,
    sway: 0.035 * s,
    hop: 0,
    lean: -0.04 * s,
    twist: 0.1 * s,
    nod: 0.14 + 0.24 * k,
    stride: STEP * TECHNO_PACE[0],
    left: fist(l),
    right: fist(r),
  };
}

/** Alternating punches forward and down on each kick, elbows tight to the body. */
function punchChop(beat: number, phase: number): DancePose {
  const k = snap(phase);
  const [l, r] = sides(beat, phase);
  const s = l - r;
  const punch = (w: number): ArmPose => ({
    swing: 0.22,
    lift: lerp(0.55, 1.25, w * (0.4 + 0.6 * k)),
    elbow: lerp(1.95, 0.45, w * (0.4 + 0.6 * k)),
  });
  return {
    drop: TECHNO_BASE_DROP + 0.1 * k,
    sway: 0.03 * s,
    hop: 0,
    lean: -0.03 * s,
    twist: 0.16 * s,
    nod: 0.12 + 0.2 * k,
    stride: STEP * TECHNO_PACE[1],
    left: punch(l),
    right: punch(r),
  };
}

/** Facing the booth: one fist up pumping on every kick, the other at the chest; hands swap each bar. */
function fistPump(beat: number, phase: number): DancePose {
  const k = snap(phase);
  const up = (1 + Math.cos((Math.PI * (beat + phase)) / 4)) / 2;
  const arm = (w: number): ArmPose => ({
    swing: lerp(0.3, 0.2, w),
    lift: lerp(0.75, 2.55 + 0.35 * k, w),
    elbow: lerp(1.8, 0.55 - 0.35 * k, w),
  });
  const s = 2 * up - 1;
  return {
    drop: TECHNO_BASE_DROP + 0.09 * k,
    sway: 0.04 * s,
    hop: 0,
    lean: -0.06 * s,
    twist: 0.06 * s,
    nod: 0.1 + 0.2 * k,
    stride: STEP * TECHNO_PACE[2],
    left: arm(up),
    right: arm(1 - up),
  };
}

/** Double-time stomp on the kick and the off-beat hat, feet working fast, arms swinging low. */
function doubleStomp(beat: number, phase: number): DancePose {
  const half = (2 * phase) % 1;
  const k = snap(half);
  const s = Math.cos(2 * Math.PI * (beat + phase));
  return {
    drop: TECHNO_BASE_DROP + 0.12 * k,
    sway: 0.03 * s,
    hop: 0.03 * Math.sin(Math.PI * half) ** 2,
    lean: -0.05 * s,
    twist: 0.14 * s,
    nod: 0.12 + 0.22 * k,
    stride: STEP * TECHNO_PACE[3],
    left: { swing: 0.35, lift: 0.6 + 0.35 * s, elbow: 1.5 },
    right: { swing: 0.35, lift: 0.6 - 0.35 * s, elbow: 1.5 },
  };
}

const STYLES: Readonly<Record<Exclude<DanceStyle, MocapStyle | RaveStyle>, StyleSpec>> = {
  cool: {
    moves: [noirStrut, hatPoise, noirGlide, noirTurn],
    pace: COOL_PACE,
    pulse: [0.45, 0.45, 0.55, 0.55],
    spinQuarters: 2,
    faceAudience: true,
  },
  chill: {
    moves: [chillWalk, chillLook, chillSway, chillWalk],
    pace: CHILL_PACE,
    pulse: [0.25, 0.25, 0.35, 0.25],
    spinQuarters: 0,
    faceAudience: true,
  },
  street: {
    moves: [twoStep, popLock, crossSwagger, streetSpin],
    pace: STREET_PACE,
    pulse: [0.75, 0.85, 0.65, 0.8],
    spinQuarters: 4,
    faceAudience: true,
  },
  upbeat: {
    moves: [bounceClap, pump, sway, hopUp],
    pace: UPBEAT_PACE,
    pulse: [0.5, 0.5, 0.5, 1],
    spinQuarters: 4,
    faceAudience: true,
  },
  rat: {
    moves: RAT_MOVES,
    pace: RAT_PACE,
    pulse: RAT_PULSE,
    spinQuarters: 4,
    faceAudience: true,
  },
};

// Mocap medleys (src/mocap.ts) dance on the spot from captured clips. These specs only cover the
// moment before the clips have loaded: a familiar routine, stepping in place.
const IN_PLACE = [0, 0, 0, 0] as const;
const mocapSpec = (moves: StyleSpec['moves']): StyleSpec => ({
  moves,
  pace: IN_PLACE,
  pulse: [0.5, 0.5, 0.5, 0.5],
  spinQuarters: 0,
  faceAudience: false,
});

const MOCAP_STYLES: Readonly<Record<MocapStyle, StyleSpec>> = {
  'mocap-hiphop': mocapSpec([twoStep, popLock, crossSwagger, twoStep]),
  'mocap-club': mocapSpec([berlinStomp, punchChop, fistPump, doubleStomp]),
  'mocap-latin': mocapSpec([chillWalk, chillLook, chillSway, chillWalk]),
  'mocap-party': mocapSpec([bounceClap, pump, sway, bounceClap]),
};

const raveSpec = (style: RaveStyle): StyleSpec => {
  const move: MoveFn = (beat, phase) => ravePoseAt(beat + phase, style);
  return mocapSpec([move, move, move, move]);
};
const ALL_STYLES: Readonly<Record<DanceStyle, StyleSpec>> = {
  ...STYLES, ...MOCAP_STYLES,
  techno: raveSpec('techno'), 'acid-jack': raveSpec('acid-jack'),
  'rave-shuffle': raveSpec('rave-shuffle'), hakken: raveSpec('hakken'),
};

const specOf = (style: DanceStyle): StyleSpec => ALL_STYLES[style] ?? STYLES.cool;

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
export function danceAt(beats: number, style: DanceStyle = 'upbeat'): DancePose {
  if (!Number.isFinite(beats)) return IDLE_POSE;
  if (isRaveStyle(style)) return ravePoseAt(Math.max(0, beats), style);
  const { moves } = specOf(style);
  const b = ((Math.max(0, beats) % ROUTINE_BEATS) + ROUTINE_BEATS) % ROUTINE_BEATS;
  const beat = Math.floor(b);
  const phase = b - beat;
  const move = Math.floor(beat / MOVE_BEATS);
  const pose = moves[move](beat, phase);
  const intoNext = b - (move + 1) * MOVE_BEATS + BLEND_BEATS;
  if (intoNext <= 0) return pose;
  const next = moves[(move + 1) % moves.length](beat, phase);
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
  const move = Math.min(3, Math.floor(inRoutine / MOVE_BEATS));
  const inMove = inRoutine - move * MOVE_BEATS;
  const beat = Math.min(MOVE_BEATS - 1, Math.floor(inMove));
  return { routines, move, beat, phase: inMove - beat };
}

/** Share of a beat's travel done at `phase`: 0 on the beat, 1 on the next, surging in between. */
const surge = (phase: number, pulse: number): number => phase - (pulse * Math.sin(2 * Math.PI * phase)) / (2 * Math.PI);

/** Share of the current step taken, 0..1: where the swinging foot is between lift and landing. */
export function stepAt(beats: number, style: DanceStyle = 'upbeat'): number {
  const c = clockAt(beats);
  return surge(c.phase, specOf(style).pulse[c.move]);
}

/** Metres covered by one full routine of `style`. */
export function routineTravel(style: DanceStyle = 'upbeat'): number {
  const { pace } = specOf(style);
  return STEP * MOVE_BEATS * (pace[0] + pace[1] + pace[2] + pace[3]);
}

/** Metres covered by one full upbeat routine (kept as a named constant for tests). */
export const ROUTINE_TRAVEL = routineTravel('upbeat');

/**
 * Metres travelled along the route since beat 0. Never runs backward and keeps counting past the
 * routine. `pulsed` surges with the beat, as the body does; without it the pace is even inside each
 * beat, which is what the camera follows.
 */
export function travelAt(beats: number, pulsed = true, style: DanceStyle = 'upbeat'): number {
  const c = clockAt(beats);
  const { pace, pulse } = specOf(style);
  let done = 0;
  for (let m = 0; m < c.move; m++) done += pace[m] * MOVE_BEATS;
  const inBeat = pulsed ? surge(c.phase, pulse[c.move]) : c.phase;
  return c.routines * routineTravel(style) + STEP * (done + pace[c.move] * (c.beat + inBeat));
}

/** Spin added to the facing during move 3, radians. */
export function turnAt(beats: number, style: DanceStyle = 'upbeat'): number {
  const c = clockAt(beats);
  const q = specOf(style).spinQuarters;
  if (c.move !== SPIN_MOVE || q <= 0) return 0;
  if (q === 2) {
    // Cool style: one smooth, unhurried half-turn out and back across the 8 beats.
    const u = (c.beat + c.phase) / MOVE_BEATS;
    return Math.PI * Math.sin(Math.PI * u);
  }
  const quarters = Math.floor(c.beat / 2) + (c.beat % 2 === 1 ? surge(c.phase, 1) : 0);
  return (quarters * Math.PI) / 2;
}

/** How far the figure has turned to face the audience, 0..1: fully during move 2. */
export function faceAt(beats: number, style: DanceStyle = 'upbeat'): number {
  if (!specOf(style).faceAudience) return 0;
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
