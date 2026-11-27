// Rat Shuffle: the routine of the last raver in the warehouse at 6 a.m. Low, quick and twitchy,
// built for techno: a double-time scurry with running-man arms, paws up at the chest twitching
// while the head bobs and sniffs, a sniff-and-freeze that locks the upper body on the last beat of
// every bar, and a low crouch that snaps round in quarter turns. Feet stay planted: every move's
// stride matches its pace, so src/performer.ts walks it like the other styles.
import type { ArmPose, DancePose, MoveFn } from './dance';
import { STEP, clamp01, hit, lerp, smooth, snap } from './dance-math';

/** Scurry travels; the paw, freeze and crouch moves hold a small patch of floor. */
export const RAT_PACE = [0.6, 0.3, 0.2, 0.35] as const;
export const RAT_PULSE = [0.9, 0.6, 0.5, 0.8] as const;

/** Knees never straighten: the rat dances hunched and low. */
const BASE_DROP = 0.035;
/** Deepest crouch of the spin move; the routine's drop stays under 0.15 m. */
const CROUCH_DROP = 0.095;
const BAR_BEATS = 4;
/** The freeze lands on this beat of the bar and lets go just before the next bar. */
const FREEZE_BEAT = 3;
/** Beats taken to lock into the freeze and to let go of it. */
const FREEZE_IN = 0.15;
const FREEZE_OUT = 0.15;
/** Paw twitches per beat; a whole number keeps the twitch continuous across the beat line. */
const TWITCH_RATE = 4;
const TWITCH = 0.07;
const SNIFF = 0.05;

const TAU = 2 * Math.PI;

/** Weight shift every beat: +1 on even beats, -1 on odd beats, continuous across the beat line. */
const shift = (beat: number, phase: number): number => Math.cos(Math.PI * (beat + phase));
/** Fast paw flutter, zero on every beat line. */
const twitchAt = (beat: number, phase: number): number => Math.sin(TAU * TWITCH_RATE * (beat + phase));

/** The rat's carriage: upper arm a little forward, forearm up, paws drooping at the chest. */
function paw(twitch: number, raise = 0): ArmPose {
  return { swing: 0.2, lift: 0.55 + 0.35 * raise, elbow: 1.45 + 0.25 * raise + twitch };
}

/** Double-time scurry: knees hit the kick and the off-beat hat, arms pump like a running man. */
function scurry(beat: number, phase: number): DancePose {
  const k = snap((2 * phase) % 1);
  const s = shift(beat, phase);
  const pump = (w: number): ArmPose => ({ swing: 0.22, lift: 0.45 + 0.4 * w, elbow: 1.55 - 0.2 * w });
  return {
    drop: BASE_DROP + 0.07 * k,
    sway: 0.03 * s,
    hop: 0,
    lean: -0.04 * s,
    twist: 0.14 * s,
    nod: 0.12 + 0.14 * k,
    stride: STEP * RAT_PACE[0],
    left: pump((1 + s) / 2),
    right: pump((1 - s) / 2),
  };
}

/** Paws up at the chest twitching, head bobbing on the beat with quick sniffs in between. */
function pawTwitch(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const s = shift(beat, phase);
  const t = twitchAt(beat, phase);
  return {
    drop: BASE_DROP + 0.06 * g,
    sway: 0.04 * s,
    hop: 0,
    lean: -0.05 * s,
    twist: 0.1 * s,
    nod: 0.06 + 0.18 * g + SNIFF * t,
    stride: STEP * RAT_PACE[1],
    left: paw(TWITCH * t),
    right: paw(-TWITCH * t),
  };
}

/** Facing the crowd: bob and sniff for three beats, then freeze dead still on the last beat of the bar. */
function sniffFreeze(beat: number, phase: number): DancePose {
  const g = hit(phase);
  const s = shift(beat, phase);
  const t = twitchAt(beat, phase);
  const inBar = (beat % BAR_BEATS) + phase;
  const lock = smooth(clamp01((inBar - FREEZE_BEAT) / FREEZE_IN));
  const free = 1 - smooth(clamp01((inBar - (BAR_BEATS - FREEZE_OUT)) / FREEZE_OUT));
  const f = lock * free;
  // The freeze: crouched, head cocked and chin up, one paw raised by the face.
  const arm = (a: ArmPose, b: ArmPose): ArmPose => ({
    swing: lerp(a.swing, b.swing, f),
    lift: lerp(a.lift, b.lift, f),
    elbow: lerp(a.elbow, b.elbow, f),
  });
  return {
    drop: lerp(BASE_DROP + 0.05 * g, 0.1, f),
    sway: lerp(0.06 * s, 0.05, f),
    hop: 0,
    lean: lerp(-0.07 * s, -0.14, f),
    twist: lerp(0.08 * s, 0.22, f),
    nod: lerp(0.05 + 0.16 * g + SNIFF * t, -0.12, f),
    stride: STEP * RAT_PACE[2],
    left: arm(paw(TWITCH * t, 0.1 + 0.1 * s), paw(0, 1)),
    right: arm(paw(-TWITCH * t, 0.1 - 0.1 * s), paw(0, 0)),
  };
}

/** Low crouch, paws tucked tight; the arms flick out as the body snaps round on odd beats. */
function crouchSpin(beat: number, phase: number): DancePose {
  const k = snap(phase);
  const s = shift(beat, phase);
  const turning = beat % 2 === 1 ? Math.sin(Math.PI * phase) ** 2 : 0;
  const tuck = (w: number): ArmPose => ({ swing: 0.18 + 0.55 * w, lift: 0.5 + 0.15 * w, elbow: 1.85 - 0.6 * w });
  return {
    drop: CROUCH_DROP + 0.04 * k,
    sway: 0.025 * s,
    hop: 0,
    lean: -0.06 * s,
    twist: 0.12 * s,
    nod: 0.2 + 0.1 * k,
    stride: STEP * RAT_PACE[3],
    left: tuck(turning),
    right: tuck(turning),
  };
}

export const RAT_MOVES: readonly [MoveFn, MoveFn, MoveFn, MoveFn] = [scurry, pawTwitch, sniffFreeze, crouchSpin];
