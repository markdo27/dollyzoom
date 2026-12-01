// Song-structured choreography: maps every section of a track or Strudel song (intro, verse,
// build, main/drop, bridge/break, outro) to an evolving sequence of grounded dance moves with
// smooth multi-beat crossfades so the dancer flows with the whole arrangement instead of looping
// one static gesture.
//
// Every move obeys the shared alternating-support foot cycle (left planted on even beats, right
// planted on odd beats, or both planted during calm/float moments), so blending ANY two moves
// keeps a flat supporting foot on the floor and zero pops across phrase, section, or loop seams.
import type { TrackSection } from './audio/track-types';
import type { ArmPose, DancePose, DanceStyle } from './dance';
import { clamp01, lerp, smooth } from './dance-math';
import type { FootTarget } from './performer';

export type SongRole = 'intro' | 'verse' | 'build' | 'main' | 'bridge' | 'outro';

export type ChoreoFlavor = 'rave' | 'noir' | 'street' | 'acid' | 'shuffle' | 'hakken' | 'rat';

export type SongMoveId =
  | 'pulse-breathe'
  | 'pocket-groove'
  | 'noir-glide'
  | 'warehouse-stomp'
  | 'body-roll'
  | 'two-step-lock'
  | 'tension-climb'
  | 'double-build'
  | 'drop-coil'
  | 'acid-jack'
  | 'running-man'
  | 't-step-pivot'
  | 'hands-release'
  | 'hakken-drive'
  | 'cross-groove'
  | 'break-float'
  | 'break-turn'
  | 'afterglow'
  | 'cool-down';

export interface SongFrame {
  readonly pose: DancePose;
  readonly left: FootTarget;
  readonly right: FootTarget;
  /** Facing offset around +z (audience), radians. */
  readonly yaw: number;
}

export interface ChoreoSegment {
  readonly start: number;
  readonly end: number;
  readonly sectionName: string;
  readonly role: SongRole;
  readonly moveId: SongMoveId;
  readonly moveName: string;
  /** Beats taken to blend INTO this segment from the previous one. */
  readonly blendIn: number;
}

export interface SongChoreoResult extends SongFrame {
  readonly sectionName: string;
  readonly role: SongRole;
  readonly moveId: SongMoveId;
  readonly moveName: string;
}

export interface SongLayout {
  readonly sections: readonly TrackSection[];
  readonly beats: number;
}

/** Fallback 32-bar club arc when the music has no declared sections (user file, room mic, loop). */
export const DEFAULT_SONG_LAYOUT: SongLayout = {
  beats: 128,
  sections: [
    { name: 'Intro', start: 0, end: 16 },
    { name: 'Build', start: 16, end: 32 },
    { name: 'Main', start: 32, end: 64 },
    { name: 'Break', start: 64, end: 80 },
    { name: 'Build 2', start: 80, end: 96 },
    { name: 'Main 2', start: 96, end: 120 },
    { name: 'Outro', start: 120, end: 128 },
  ],
};

const TAU = Math.PI * 2;
const wrap = (x: number, period: number): number => ((x % period) + period) % period;
/** C2-smooth easing (zero first and second derivative at both ends) for invisible move blends. */
export const smoother = (t: number): number => {
  const k = clamp01(t);
  return k * k * k * (k * (6 * k - 15) + 10);
};
/** Rounded kick compression peaking just after the beat; periodic in value and slope. */
const pulse = (b: number, delay = 0.1): number => ((1 + Math.cos(TAU * (b - delay))) / 2) ** 2;

/**
 * Alternating support cycle for a foot (`side`: +1 left, -1 right).
 * Left supports on even beats (`t` in [0, 1]) and swings on odd beats (`t` in [1, 2]); right is
 * opposite. `lift` is 0 while planted and uses sin^2 while swinging so takeoff/landing have 0 slope.
 */
interface StepCycle {
  readonly t: number;
  readonly planted: boolean;
  readonly swingU: number;
  readonly lift: number;
}

function stepCycle(b: number, side: number): StepCycle {
  const t = wrap(b + (side < 0 ? 1 : 0), 2);
  const planted = t <= 1;
  const swingU = planted ? 0 : t - 1;
  const lift = planted ? 0 : Math.sin(Math.PI * swingU) ** 2;
  return { t, planted, swingU, lift };
}

/** Natural bent arm trailing the chest rhythm, with independent shoulder and elbow follow-through. */
function grooveArm(b: number, side: number, swingBase: number, liftBase: number, reach: number, elbowBase: number, overhead = 0): ArmPose {
  const ph = Math.sin(Math.PI * (b - 0.16) + (side < 0 ? Math.PI : 0));
  const recoil = pulse(b, 0.24);
  return {
    swing: swingBase + 0.1 * Math.sin((Math.PI * b) / 2 + side * 0.6) + overhead * 0.24,
    lift: liftBase + reach * (0.5 + 0.5 * ph) + overhead * 1.55,
    elbow: Math.max(0.08, elbowBase + 0.24 * recoil - reach * 0.35 * ph - overhead * 0.68),
  };
}

/** Grounded step-touch foot: planted foot stays still, swinging foot lifts and taps out/forward. */
function stepTouchFoot(b: number, side: number, outBase: number, outStep: number, fwdStep: number, liftH: number, yawAmt = 0): FootTarget {
  const c = stepCycle(b, side);
  return {
    forward: fwdStep * c.lift * Math.cos(Math.PI * c.swingU),
    out: side * (outBase + outStep * c.lift),
    lift: liftH * c.lift,
    yaw: side * yawAmt * c.lift,
  };
}

/** Running-man foot: planted sole glides smoothly back while the swinging foot lifts and drives forward. */
function runningFoot(b: number, side: number, stride: number, outBase: number, liftH: number): FootTarget {
  const c = stepCycle(b, side);
  const forward = c.planted ? lerp(stride, -stride, smooth(c.t)) : lerp(-stride, stride, smooth(c.swingU));
  return {
    forward,
    out: side * outBase,
    lift: liftH * c.lift,
    yaw: 0,
  };
}

// ---- Move vocabulary (19 distinct grounded moves) -------------------------------------------

export const MOVE_LABELS: Readonly<Record<SongMoveId, string>> = {
  'pulse-breathe': 'Pulse & breathe',
  'pocket-groove': 'Pocket step-touch',
  'noir-glide': 'Low glide',
  'warehouse-stomp': 'Berlin stomp',
  'body-roll': 'Chest wave',
  'two-step-lock': 'Two-step lock',
  'tension-climb': 'Rising drive',
  'double-build': 'Double-time climb',
  'drop-coil': 'Drop anticipation',
  'acid-jack': 'Acid jack',
  'running-man': 'Running man',
  't-step-pivot': 'T-step glide',
  'hands-release': 'Hands-up release',
  'hakken-drive': 'Hakken footwork',
  'cross-groove': 'Cross-cut swagger',
  'break-float': 'Break float',
  'break-turn': 'Slow horizon sway',
  'afterglow': 'Afterglow groove',
  'cool-down': 'Fade & settle',
};

type MoveFn = (b: number, u: number) => SongFrame;

const MOVES: Readonly<Record<SongMoveId, MoveFn>> = {
  // ---- INTRO ----
  'pulse-breathe': (b, u) => {
    const wake = lerp(0.55, 1, smoother(u));
    const k = pulse(b);
    const half = Math.cos((Math.PI * b) / 2);
    const sh = Math.sin((Math.PI * (b - 0.18)) / 2);
    return {
      pose: {
        drop: 0.018 + 0.032 * wake * k,
        sway: 0.042 * wake * half,
        hop: 0,
        lean: -0.032 * wake * sh,
        twist: 0.065 * wake * sh,
        pitch: 0.02 + 0.025 * wake * Math.sin(Math.PI * b),
        nod: 0.05 + 0.11 * wake * pulse(b, 0.16),
        stride: 0,
        left: {
          swing: 0.14 + 0.04 * sh,
          lift: 0.16 + 0.12 * wake * (0.5 + 0.5 * half),
          elbow: 0.48 + 0.18 * wake * k,
        },
        right: {
          swing: 0.14 - 0.04 * sh,
          lift: 0.16 + 0.12 * wake * (0.5 - 0.5 * half),
          elbow: 0.48 + 0.18 * wake * k,
        },
      },
      left: stepTouchFoot(b, 1, 0.035, 0.02 * wake, 0.02 * wake, 0.02 * wake),
      right: stepTouchFoot(b, -1, 0.035, 0.02 * wake, 0.02 * wake, 0.02 * wake),
      yaw: 0.14 * Math.sin((Math.PI * b) / 8),
    };
  },

  'pocket-groove': (b, u) => {
    const open = lerp(0.8, 1.05, smoother(u));
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.14));
    return {
      pose: {
        drop: 0.035 + 0.062 * open * k,
        sway: 0.062 * shift,
        hop: 0,
        lean: -0.05 * sh,
        twist: 0.13 * sh,
        pitch: 0.04 + 0.035 * Math.sin(TAU * (b - 0.18)),
        nod: 0.07 + 0.11 * pulse(b, 0.18),
        stride: 0,
        left: grooveArm(b, 1, 0.2, 0.34, 0.36 * open, 1.05),
        right: grooveArm(b, -1, 0.2, 0.34, 0.36 * open, 1.05),
      },
      left: stepTouchFoot(b, 1, 0.04, 0.05 * open, 0.05, 0.05 * open, 0.08),
      right: stepTouchFoot(b, -1, 0.04, 0.05 * open, 0.05, 0.05 * open, 0.08),
      yaw: 0.18 * Math.sin((Math.PI * b) / 8),
    };
  },

  'noir-glide': (b) => {
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.16));
    const slow = Math.sin((Math.PI * b) / 4);
    return {
      pose: {
        drop: 0.03 + 0.055 * k,
        sway: 0.082 * shift,
        hop: 0,
        lean: -0.075 * shift,
        twist: 0.16 * sh,
        pitch: 0.03 + 0.025 * Math.sin(Math.PI * b),
        nod: 0.06 + 0.12 * pulse(b, 0.16),
        stride: 0,
        left: { swing: 0.16 + 0.08 * shift, lift: 0.26 + 0.22 * (0.5 + 0.5 * sh), elbow: 0.72 + 0.2 * k },
        right: { swing: 0.26 - 0.06 * slow, lift: 1.02 + 0.22 * k, elbow: 1.48 - 0.15 * k },
      },
      left: stepTouchFoot(b, 1, 0.05, 0.065, 0.06, 0.045, 0.12),
      right: stepTouchFoot(b, -1, 0.05, 0.065, 0.06, 0.045, 0.12),
      yaw: -0.22 + 0.2 * slow,
    };
  },

  // ---- VERSE / GROOVE ----
  'warehouse-stomp': (b) => {
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.14));
    return {
      pose: {
        drop: 0.048 + 0.082 * k,
        sway: 0.06 * shift,
        hop: 0,
        lean: -0.055 * sh,
        twist: 0.15 * sh,
        pitch: 0.07 + 0.045 * Math.sin(TAU * (b - 0.16)),
        nod: 0.1 + 0.13 * pulse(b, 0.17),
        stride: 0,
        left: grooveArm(b, 1, 0.25, 0.48, 0.58, 1.32),
        right: grooveArm(b, -1, 0.25, 0.48, 0.58, 1.32),
      },
      left: stepTouchFoot(b, 1, 0.045, 0.055, 0.08, 0.075, 0.1),
      right: stepTouchFoot(b, -1, 0.045, 0.055, 0.08, 0.075, 0.1),
      yaw: 0.12 * Math.sin((Math.PI * b) / 4),
    };
  },

  'body-roll': (b) => {
    const k = pulse(b);
    const wave = Math.sin(Math.PI * (b - 0.15));
    const shift = Math.cos((Math.PI * b) / 2);
    const sh = Math.sin(Math.PI * (b - 0.25));
    return {
      pose: {
        drop: 0.038 + 0.065 * pulse(b, 0.15),
        sway: 0.09 * shift,
        hop: 0,
        lean: -0.095 * shift,
        twist: 0.19 * sh,
        pitch: 0.04 + 0.14 * wave,
        nod: 0.05 + 0.12 * Math.sin(Math.PI * (b - 0.32)),
        stride: 0,
        left: {
          swing: 0.36 + 0.22 * shift,
          lift: 0.65 + 0.38 * Math.sin((Math.PI * b) / 2),
          elbow: 1.05 - 0.28 * wave + 0.12 * k,
        },
        right: {
          swing: 0.36 - 0.22 * shift,
          lift: 0.65 - 0.38 * Math.sin((Math.PI * b) / 2),
          elbow: 1.05 + 0.28 * wave + 0.12 * k,
        },
      },
      left: stepTouchFoot(b, 1, 0.055, 0.065, 0.05, 0.055, 0.14),
      right: stepTouchFoot(b, -1, 0.055, 0.065, 0.05, 0.055, 0.14),
      yaw: 0.28 * Math.sin((Math.PI * b) / 8),
    };
  },

  'two-step-lock': (b) => {
    const k = pulse(b, 0.06);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.1));
    const accent = pulse(b / 2, 0.5); // crisp accent on 2 & 4
    return {
      pose: {
        drop: 0.045 + 0.085 * k,
        sway: 0.078 * shift,
        hop: 0,
        lean: -0.1 * shift,
        twist: 0.22 * sh,
        pitch: 0.05 + 0.05 * accent,
        nod: 0.08 + 0.15 * k,
        stride: 0,
        left: {
          swing: 0.32 + 0.35 * accent,
          lift: 0.68 + 0.42 * (0.5 + 0.5 * shift),
          elbow: 1.38 + 0.22 * k,
        },
        right: {
          swing: 0.32 + 0.35 * accent,
          lift: 0.68 + 0.42 * (0.5 - 0.5 * shift),
          elbow: 1.38 + 0.22 * k,
        },
      },
      left: stepTouchFoot(b, 1, 0.05, 0.08, 0.09, 0.08, 0.15),
      right: stepTouchFoot(b, -1, 0.05, 0.08, 0.09, 0.08, 0.15),
      yaw: 0.22 * Math.sin((Math.PI * b) / 4),
    };
  },

  // ---- BUILD / RISER ----
  'tension-climb': (b, u) => {
    const r = smoother(u);
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.12));
    const liftClimb = lerp(0.05, 0.62, r);
    const pumpWave = 0.5 + 0.5 * Math.sin((Math.PI * b) / 2);
    return {
      pose: {
        drop: lerp(0.04, 0.072, r) + lerp(0.065, 0.095, r) * k,
        sway: lerp(0.05, 0.075, r) * shift,
        hop: 0,
        lean: -lerp(0.04, 0.085, r) * sh,
        twist: lerp(0.11, 0.2, r) * sh,
        pitch: lerp(0.04, 0.1, r) + 0.04 * Math.sin(TAU * b),
        nod: 0.08 + lerp(0.1, 0.16, r) * pulse(b, 0.14),
        stride: 0,
        left: grooveArm(b, 1, 0.24, 0.45, lerp(0.4, 0.72, r), 1.25, liftClimb * pumpWave),
        right: grooveArm(b, -1, 0.24, 0.45, lerp(0.4, 0.72, r), 1.25, liftClimb * (1 - pumpWave)),
      },
      left: stepTouchFoot(b, 1, 0.045, lerp(0.04, 0.075, r), lerp(0.06, 0.13, r), lerp(0.055, 0.11, r), 0.12 * r),
      right: stepTouchFoot(b, -1, 0.045, lerp(0.04, 0.075, r), lerp(0.06, 0.13, r), lerp(0.055, 0.11, r), 0.12 * r),
      yaw: 0.15 * r * Math.sin((Math.PI * b) / 2),
    };
  },

  'double-build': (b, u) => {
    const r = smoother(u);
    const dbl = pulse(b * 2, 0.08);
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const fastSh = Math.sin(TAU * b);
    const climb = lerp(0.22, 0.82, r);
    return {
      pose: {
        drop: 0.055 + (0.055 * k + 0.045 * r * dbl),
        sway: 0.068 * shift,
        hop: 0,
        lean: -0.07 * shift,
        twist: 0.15 * shift + 0.08 * r * fastSh,
        pitch: 0.07 + 0.05 * r + 0.035 * dbl,
        nod: 0.09 + 0.13 * dbl,
        stride: 0,
        left: grooveArm(b, 1, 0.28, 0.55, 0.75, 1.2, climb * (0.55 + 0.45 * Math.sin(Math.PI * b))),
        right: grooveArm(b, -1, 0.28, 0.55, 0.75, 1.2, climb * (0.55 - 0.45 * Math.sin(Math.PI * b))),
      },
      left: stepTouchFoot(b, 1, 0.055, 0.075, 0.14 * r + 0.06, lerp(0.08, 0.14, r), 0.15 * r),
      right: stepTouchFoot(b, -1, 0.055, 0.075, 0.14 * r + 0.06, lerp(0.08, 0.14, r), 0.15 * r),
      yaw: 0.18 * Math.sin((Math.PI * b) / 2),
    };
  },

  'drop-coil': (b, u) => {
    // Final bar of a build: knees sink deep into a coiled stance while both arms sweep high and wide,
    // holding kinetic tension on the snare roll right before beat 0 of Main unleashes.
    const r = smoother(u);
    const shiver = 0.018 * r * Math.sin(TAU * b * 2);
    const spread = lerp(0.45, 0.92, r);
    const raise = lerp(1.55, 2.55, r);
    const arm = (s: number): ArmPose => ({
      swing: spread + s * 0.05 * Math.sin(TAU * b),
      lift: raise + shiver * 2,
      elbow: lerp(0.95, 0.25, r),
    });
    return {
      pose: {
        drop: lerp(0.065, 0.125, r),
        sway: 0.025 * Math.sin(Math.PI * b),
        hop: 0,
        lean: 0.03 * Math.sin(Math.PI * b),
        twist: 0.08 * Math.sin(TAU * b) * r,
        pitch: lerp(0.11, -0.05, r), // chest coils low then opens upward toward the drop
        nod: lerp(0.12, -0.14, r),
        stride: 0,
        left: arm(1),
        right: arm(-1),
      },
      // Wide planted power stance ready to explode into Main
      left: { forward: 0.05 * r, out: 0.085 + 0.03 * r, lift: 0, yaw: 0.12 * r },
      right: { forward: -0.05 * r, out: -(0.085 + 0.03 * r), lift: 0, yaw: -0.12 * r },
      yaw: 0.08 * Math.sin(Math.PI * b) * (1 - r),
    };
  },

  // ---- MAIN / DROP / PEAK ----
  'acid-jack': (b) => {
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.14));
    const swayLift = 0.5 + 0.5 * Math.sin((Math.PI * b) / 4);
    return {
      pose: {
        drop: 0.048 + 0.095 * k,
        sway: 0.092 * shift,
        hop: 0,
        lean: -0.075 * sh,
        twist: 0.23 * sh,
        pitch: 0.06 + 0.14 * Math.sin(TAU * (b - 0.15)),
        nod: 0.09 + 0.11 * pulse(b, 0.18),
        stride: 0,
        left: grooveArm(b - 0.12, 1, 0.26, 0.44, 0.68, 1.15, 0.35 * swayLift),
        right: grooveArm(b + 0.12, -1, 0.26, 0.44, 0.68, 1.15, 0.35 * (1 - swayLift)),
      },
      left: stepTouchFoot(b, 1, 0.045, 0.065, 0.12, 0.095, 0.14),
      right: stepTouchFoot(b, -1, 0.045, 0.065, 0.12, 0.095, 0.14),
      yaw: 0.22 * Math.sin((Math.PI * b) / 4),
    };
  },

  'running-man': (b) => {
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.12));
    return {
      pose: {
        drop: 0.042 + 0.068 * k,
        sway: 0.048 * shift,
        hop: 0,
        lean: -0.065 * shift,
        twist: 0.18 * sh,
        pitch: 0.095 + 0.03 * Math.sin(TAU * b),
        nod: 0.09 + 0.09 * pulse(b, 0.18),
        stride: 0,
        left: grooveArm(b, 1, 0.24, 0.46, 0.78, 1.25),
        right: grooveArm(b, -1, 0.24, 0.46, 0.78, 1.25),
      },
      left: runningFoot(b, 1, 0.21, 0.038, 0.145),
      right: runningFoot(b, -1, 0.21, 0.038, 0.145),
      yaw: 0.26 * Math.sin((Math.PI * b) / 8),
    };
  },

  't-step-pivot': (b) => {
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.14));
    const pivot = Math.sin(TAU * b);
    const foot = (side: number): FootTarget => {
      const c = stepCycle(b, side);
      const run = c.planted ? lerp(0.08, -0.08, smooth(c.t)) : lerp(-0.08, 0.08, smooth(c.swingU));
      return {
        forward: run,
        out: side * (0.045 + 0.1 * c.lift),
        lift: 0.105 * c.lift,
        yaw: side * 0.26 * pivot,
      };
    };
    return {
      pose: {
        drop: 0.045 + 0.072 * k,
        sway: 0.088 * shift,
        hop: 0,
        lean: -0.095 * shift,
        twist: 0.24 * sh,
        pitch: 0.075 + 0.035 * Math.sin(TAU * b),
        nod: 0.08 + 0.1 * pulse(b, 0.18),
        stride: 0,
        left: {
          swing: 0.46 - 0.24 * shift,
          lift: 0.56 + 0.34 * (0.5 + 0.5 * sh),
          elbow: 1.02 + 0.25 * k,
        },
        right: {
          swing: 0.46 + 0.24 * shift,
          lift: 0.56 + 0.34 * (0.5 - 0.5 * sh),
          elbow: 1.02 + 0.25 * k,
        },
      },
      left: foot(1),
      right: foot(-1),
      yaw: -0.28 * Math.cos((Math.PI * b) / 4),
    };
  },

  'hands-release': (b) => {
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const alt = 0.5 + 0.5 * Math.sin((Math.PI * b) / 4);
    const wave = Math.sin(Math.PI * b);
    return {
      pose: {
        drop: 0.042 + 0.082 * k,
        sway: 0.072 * shift,
        hop: 0,
        lean: -0.07 * shift,
        twist: 0.14 * wave,
        pitch: 0.02 + 0.04 * Math.sin(TAU * (b - 0.18)),
        nod: 0.04 + 0.12 * pulse(b, 0.18),
        stride: 0,
        left: grooveArm(b, 1, 0.32, 0.52, 0.45, 0.9, 0.65 + 0.35 * alt),
        right: grooveArm(b, -1, 0.32, 0.52, 0.45, 0.9, 0.65 + 0.35 * (1 - alt)),
      },
      left: stepTouchFoot(b, 1, 0.05, 0.07, 0.08, 0.085, 0.12),
      right: stepTouchFoot(b, -1, 0.05, 0.07, 0.08, 0.085, 0.12),
      yaw: 0.3 * Math.sin((Math.PI * b) / 8),
    };
  },

  'hakken-drive': (b) => {
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.12));
    const foot = (side: number): FootTarget => {
      const c = stepCycle(b, side);
      return {
        forward: c.lift * (0.22 * Math.cos(Math.PI * c.swingU) + 0.06),
        out: side * (0.045 + 0.03 * c.lift),
        lift: 0.2 * c.lift,
        yaw: side * 0.14 * c.lift,
      };
    };
    return {
      pose: {
        drop: 0.062 + 0.078 * k,
        sway: 0.075 * shift,
        hop: 0,
        lean: -0.075 * shift,
        twist: 0.2 * sh,
        pitch: 0.12 + 0.045 * k,
        nod: 0.11 + 0.12 * pulse(b, 0.16),
        stride: 0,
        left: grooveArm(b, 1, 0.26, 0.5, 0.88, 1.25, 0.18),
        right: grooveArm(b, -1, 0.26, 0.5, 0.88, 1.25, 0.18),
      },
      left: foot(1),
      right: foot(-1),
      yaw: 0.18 * Math.sin((Math.PI * b) / 4),
    };
  },

  'cross-groove': (b) => {
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const slow = Math.sin((Math.PI * b) / 4);
    const sh = Math.sin(Math.PI * (b - 0.14));
    return {
      pose: {
        drop: 0.05 + 0.085 * k,
        sway: 0.105 * shift,
        hop: 0,
        lean: -0.11 * shift,
        twist: 0.24 * sh,
        pitch: 0.05 + 0.04 * Math.sin(Math.PI * b),
        nod: 0.08 + 0.13 * k,
        stride: 0,
        left: {
          swing: 0.52 - 0.32 * shift,
          lift: 0.58 + 0.55 * (0.5 + 0.5 * slow),
          elbow: 1.05 + 0.22 * k,
        },
        right: {
          swing: 0.52 + 0.32 * shift,
          lift: 0.58 + 0.55 * (0.5 - 0.5 * slow),
          elbow: 1.05 + 0.22 * k,
        },
      },
      left: stepTouchFoot(b, 1, 0.055, 0.095, 0.11, 0.095, 0.18),
      right: stepTouchFoot(b, -1, 0.055, 0.095, 0.11, 0.095, 0.18),
      yaw: 0.42 * slow,
    };
  },

  // ---- BRIDGE / BREAKDOWN (drums drop out: half-time, expansive, lyrical flow) ----
  'break-float': (b, u) => {
    // Slow 4-beat breathing wave, zero kick stomp, wide drifting arms, calm gaze upward.
    const breathe = Math.sin((Math.PI * b) / 2);
    const drift = Math.cos((Math.PI * b) / 4);
    const swayWave = Math.sin((Math.PI * b) / 4);
    const armOpen = 0.5 + 0.5 * Math.sin((Math.PI * b) / 4 - 0.4);
    const wake = smooth(clamp01((u - 0.72) / 0.28));
    return {
      pose: {
        drop: 0.022 + 0.025 * (0.5 + 0.5 * breathe) + 0.02 * wake * pulse(b),
        sway: 0.085 * drift,
        hop: 0,
        lean: -0.08 * drift,
        twist: 0.16 * swayWave,
        pitch: -0.025 + 0.055 * breathe,
        nod: -0.06 + 0.06 * breathe + 0.05 * wake * pulse(b, 0.18),
        stride: 0,
        left: {
          swing: 0.58 + 0.32 * armOpen,
          lift: 0.62 + 0.48 * armOpen,
          elbow: 0.58 - 0.18 * armOpen,
        },
        right: {
          swing: 0.58 + 0.32 * (1 - armOpen),
          lift: 0.62 + 0.48 * (1 - armOpen),
          elbow: 0.58 - 0.18 * (1 - armOpen),
        },
      },
      // Grounded wide glide: barely lifting, keeping feet planted as weight drifts slowly.
      left: stepTouchFoot(b, 1, 0.055, 0.03, 0.02, 0.015 * wake),
      right: stepTouchFoot(b, -1, 0.055, 0.03, 0.02, 0.015 * wake),
      yaw: 0.35 * swayWave,
    };
  },

  'break-turn': (b, u) => {
    // Second half of a long break: slow 3/4 horizon turn, lyrical single-arm arc, subtle pulse waking back up.
    const wake = smoother(clamp01((u - 0.45) / 0.55));
    const slow = Math.sin((Math.PI * b) / 8);
    const mid = Math.cos((Math.PI * b) / 4);
    const k = pulse(b);
    return {
      pose: {
        drop: 0.026 + 0.022 * (0.5 + 0.5 * mid) + 0.042 * wake * k,
        sway: 0.075 * mid,
        hop: 0,
        lean: -0.07 * mid,
        twist: 0.2 * slow,
        pitch: -0.01 + 0.05 * Math.sin((Math.PI * b) / 2),
        nod: -0.03 + 0.08 * wake * k + 0.04 * mid,
        stride: 0,
        left: {
          swing: 0.38 + 0.28 * (0.5 + 0.5 * slow),
          lift: 0.85 + 0.52 * (0.5 + 0.5 * mid) + 0.22 * wake,
          elbow: 0.72 + 0.25 * wake * k,
        },
        right: {
          swing: 0.28 + 0.22 * (0.5 - 0.5 * slow),
          lift: 0.42 + 0.35 * (0.5 - 0.5 * mid) + 0.22 * wake,
          elbow: 0.85 + 0.2 * wake * k,
        },
      },
      left: stepTouchFoot(b, 1, 0.05, 0.04 * wake, 0.03 * wake, 0.035 * wake, 0.08 * wake),
      right: stepTouchFoot(b, -1, 0.05, 0.04 * wake, 0.03 * wake, 0.035 * wake, 0.08 * wake),
      yaw: 0.54 * slow,
    };
  },

  // ---- OUTRO / FADE ----
  afterglow: (b, u) => {
    const ease = lerp(1, 0.65, smoother(u));
    const k = pulse(b);
    const shift = Math.cos(Math.PI * b);
    const sh = Math.sin(Math.PI * (b - 0.16));
    return {
      pose: {
        drop: 0.032 + 0.055 * ease * k,
        sway: 0.065 * ease * shift,
        hop: 0,
        lean: -0.05 * ease * shift,
        twist: 0.12 * ease * sh,
        pitch: 0.03 + 0.03 * ease * Math.sin(Math.PI * b),
        nod: 0.06 + 0.1 * ease * pulse(b, 0.18),
        stride: 0,
        left: grooveArm(b, 1, 0.2, 0.3, 0.38 * ease, 0.92),
        right: grooveArm(b, -1, 0.2, 0.3, 0.38 * ease, 0.92),
      },
      left: stepTouchFoot(b, 1, 0.045, 0.045 * ease, 0.05 * ease, 0.045 * ease, 0.06 * ease),
      right: stepTouchFoot(b, -1, 0.045, 0.045 * ease, 0.05 * ease, 0.045 * ease, 0.06 * ease),
      yaw: 0.18 * ease * Math.sin((Math.PI * b) / 8),
    };
  },

  'cool-down': (b, u) => {
    // Progressive fade-out: energy tapers smoothly down to a calm breathing groove near u = 1.
    const fade = lerp(0.85, 0.22, smoother(u));
    const k = pulse(b);
    const half = Math.cos((Math.PI * b) / 2);
    const sh = Math.sin((Math.PI * (b - 0.18)) / 2);
    return {
      pose: {
        drop: 0.015 + 0.04 * fade * k,
        sway: 0.052 * fade * half,
        hop: 0,
        lean: -0.04 * fade * sh,
        twist: 0.08 * fade * sh,
        pitch: 0.02 * fade,
        nod: 0.03 + 0.1 * fade * pulse(b, 0.18),
        stride: 0,
        left: {
          swing: 0.14 + 0.06 * fade * sh,
          lift: 0.12 + 0.2 * fade * (0.5 + 0.5 * half),
          elbow: 0.34 + 0.35 * fade,
        },
        right: {
          swing: 0.14 - 0.06 * fade * sh,
          lift: 0.12 + 0.2 * fade * (0.5 - 0.5 * half),
          elbow: 0.34 + 0.35 * fade,
        },
      },
      left: stepTouchFoot(b, 1, 0.038, 0.025 * fade, 0.02 * fade, 0.022 * fade),
      right: stepTouchFoot(b, -1, 0.038, 0.025 * fade, 0.02 * fade, 0.022 * fade),
      yaw: 0.12 * fade * Math.sin((Math.PI * b) / 8),
    };
  },
};

// ---- Section classification & choreography planner ------------------------------------------

/** Classifies a section name (from built-in tracks or any Strudel `form`) into its musical role. */
export function classifySection(name: string, index: number, total: number): SongRole {
  const s = name.toLowerCase();
  if (/\b(intro|open|opening|start|prelude)\b/.test(s)) return 'intro';
  if (/\b(outro|fade|end|ending|finale|coda|cooldown|cool)\b/.test(s)) return 'outro';
  if (/\b(break|breakdown|bridge|interlude|calm|float|ambient|rest|mid)\b/.test(s)) return 'bridge';
  if (/\b(build|buildup|rise|riser|swell|pre|prechorus|lift|tension|ramp)\b/.test(s) || /build-up/.test(s)) return 'build';
  if (/\b(main|drop|peak|chorus|hook|climax|rave)\b/.test(s)) return 'main';
  if (/\b(verse|groove|theme|part|body)\b/.test(s)) return 'verse';
  if (total >= 3 && index === 0) return 'intro';
  if (total >= 3 && index === total - 1) return 'outro';
  return 'verse';
}

/** Maps the user's chosen dance style to a choreography flavor that biases the move sequence. */
export function flavorForStyle(style: DanceStyle): ChoreoFlavor {
  switch (style) {
    case 'cool':
    case 'chill':
      return 'noir';
    case 'street':
    case 'upbeat':
      return 'street';
    case 'acid-jack':
      return 'acid';
    case 'rave-shuffle':
      return 'shuffle';
    case 'hakken':
      return 'hakken';
    case 'rat':
      return 'rat';
    default:
      return 'rave';
  }
}

interface FlavorSequences {
  readonly introSecond: SongMoveId;
  readonly verse: readonly SongMoveId[];
  readonly mainFirst: readonly SongMoveId[];
  readonly mainPeak: readonly SongMoveId[];
}

const FLAVORS: Readonly<Record<ChoreoFlavor, FlavorSequences>> = {
  rave: {
    introSecond: 'pocket-groove',
    verse: ['warehouse-stomp', 'body-roll', 'acid-jack', 'pocket-groove'],
    mainFirst: ['warehouse-stomp', 'running-man', 't-step-pivot', 'hands-release'],
    mainPeak: ['acid-jack', 'hakken-drive', 'running-man', 'hands-release'],
  },
  noir: {
    introSecond: 'noir-glide',
    verse: ['noir-glide', 'body-roll', 'pocket-groove', 'two-step-lock'],
    mainFirst: ['noir-glide', 'running-man', 't-step-pivot', 'cross-groove'],
    mainPeak: ['acid-jack', 'cross-groove', 'running-man', 'hands-release'],
  },
  street: {
    introSecond: 'two-step-lock',
    verse: ['two-step-lock', 'body-roll', 'cross-groove', 'pocket-groove'],
    mainFirst: ['two-step-lock', 'running-man', 'cross-groove', 'hands-release'],
    mainPeak: ['cross-groove', 'hakken-drive', 't-step-pivot', 'hands-release'],
  },
  acid: {
    introSecond: 'pocket-groove',
    verse: ['acid-jack', 'body-roll', 'warehouse-stomp', 'pocket-groove'],
    mainFirst: ['acid-jack', 't-step-pivot', 'running-man', 'hands-release'],
    mainPeak: ['acid-jack', 'hakken-drive', 'cross-groove', 'hands-release'],
  },
  shuffle: {
    introSecond: 'pocket-groove',
    verse: ['pocket-groove', 't-step-pivot', 'running-man', 'body-roll'],
    mainFirst: ['running-man', 't-step-pivot', 'running-man', 'hands-release'],
    mainPeak: ['t-step-pivot', 'running-man', 'hakken-drive', 'hands-release'],
  },
  hakken: {
    introSecond: 'warehouse-stomp',
    verse: ['warehouse-stomp', 'acid-jack', 'two-step-lock', 'warehouse-stomp'],
    mainFirst: ['hakken-drive', 'running-man', 'warehouse-stomp', 'hands-release'],
    mainPeak: ['hakken-drive', 't-step-pivot', 'hakken-drive', 'hands-release'],
  },
  rat: {
    introSecond: 'pocket-groove',
    verse: ['warehouse-stomp', 'two-step-lock', 'body-roll', 'acid-jack'],
    mainFirst: ['running-man', 'acid-jack', 'hakken-drive', 'cross-groove'],
    mainPeak: ['hakken-drive', 'running-man', 't-step-pivot', 'hands-release'],
  },
};

const NORMAL_BLEND = 2;
const DROP_BLEND = 0.75;
const COIL_BLEND = 1.5;

function pushSubdivided(
  out: ChoreoSegment[],
  sec: TrackSection,
  role: SongRole,
  seq: readonly SongMoveId[],
  firstBlend: number,
): void {
  const len = sec.end - sec.start;
  // 16-beat (4-bar) phrases for long sections (e.g. 64-beat Strudel Main -> 4 moves),
  // 8-beat (2-bar) phrases for shorter ones (e.g. 24-32 beat built-in Drop -> 3-4 moves).
  const step = len >= 48 ? 16 : len >= 16 ? 8 : len;
  let idx = 0;
  for (let at = sec.start; at < sec.end; at += step, idx++) {
    const end = Math.min(sec.end, at + step);
    const moveId = seq[idx % seq.length];
    out.push({
      start: at,
      end,
      sectionName: sec.name,
      role,
      moveId,
      moveName: MOVE_LABELS[moveId],
      blendIn: idx === 0 ? firstBlend : NORMAL_BLEND,
    });
  }
}

/**
 * Turns a song's sections into a full beat-by-beat choreography plan covering `[0, beats)`.
 * Each section gets role-matched moves that evolve inside the section and flow across seams.
 */
export function buildSongPlan(
  layout: SongLayout | null,
  style: DanceStyle = 'techno',
): { readonly segments: readonly ChoreoSegment[]; readonly beats: number } {
  const valid =
    layout && layout.beats > 0 && layout.sections.length > 0
      ? layout
      : DEFAULT_SONG_LAYOUT;
  const secs = valid.sections.filter((s) => s.end > s.start);
  if (secs.length === 0) return buildSongPlan(DEFAULT_SONG_LAYOUT, style);

  const f = FLAVORS[flavorForStyle(style)];
  const seen: Record<SongRole, number> = { intro: 0, verse: 0, build: 0, main: 0, bridge: 0, outro: 0 };
  const out: ChoreoSegment[] = [];
  let prevRole: SongRole | null = null;

  for (let i = 0; i < secs.length; i++) {
    const sec = secs[i];
    const len = sec.end - sec.start;
    const role = classifySection(sec.name, i, secs.length);
    const pass = seen[role]++;
    const intoDrop = role === 'main' && prevRole === 'build';
    const entryBlend = intoDrop ? DROP_BLEND : NORMAL_BLEND;

    if (role === 'intro') {
      if (len >= 16) {
        const mid = sec.start + Math.floor(len / 2);
        out.push({
          start: sec.start,
          end: mid,
          sectionName: sec.name,
          role,
          moveId: 'pulse-breathe',
          moveName: MOVE_LABELS['pulse-breathe'],
          blendIn: NORMAL_BLEND,
        });
        out.push({
          start: mid,
          end: sec.end,
          sectionName: sec.name,
          role,
          moveId: f.introSecond,
          moveName: MOVE_LABELS[f.introSecond],
          blendIn: NORMAL_BLEND,
        });
      } else {
        out.push({
          start: sec.start,
          end: sec.end,
          sectionName: sec.name,
          role,
          moveId: 'pulse-breathe',
          moveName: MOVE_LABELS['pulse-breathe'],
          blendIn: NORMAL_BLEND,
        });
      }
    } else if (role === 'build') {
      const climbId: SongMoveId = pass === 0 ? 'tension-climb' : 'double-build';
      if (len >= 16) {
        // Leave the final 4 beats (last bar / snare roll) for coiled pre-drop anticipation.
        const coilStart = sec.end - 4;
        out.push({
          start: sec.start,
          end: coilStart,
          sectionName: sec.name,
          role,
          moveId: climbId,
          moveName: MOVE_LABELS[climbId],
          blendIn: NORMAL_BLEND,
        });
        out.push({
          start: coilStart,
          end: sec.end,
          sectionName: sec.name,
          role,
          moveId: 'drop-coil',
          moveName: MOVE_LABELS['drop-coil'],
          blendIn: COIL_BLEND,
        });
      } else {
        out.push({
          start: sec.start,
          end: sec.end,
          sectionName: sec.name,
          role,
          moveId: climbId,
          moveName: MOVE_LABELS[climbId],
          blendIn: NORMAL_BLEND,
        });
      }
    } else if (role === 'bridge') {
      if (len >= 32) {
        const mid = sec.start + Math.floor(len / 2);
        out.push({
          start: sec.start,
          end: mid,
          sectionName: sec.name,
          role,
          moveId: 'break-float',
          moveName: MOVE_LABELS['break-float'],
          blendIn: NORMAL_BLEND,
        });
        out.push({
          start: mid,
          end: sec.end,
          sectionName: sec.name,
          role,
          moveId: 'break-turn',
          moveName: MOVE_LABELS['break-turn'],
          blendIn: NORMAL_BLEND,
        });
      } else {
        out.push({
          start: sec.start,
          end: sec.end,
          sectionName: sec.name,
          role,
          moveId: 'break-float',
          moveName: MOVE_LABELS['break-float'],
          blendIn: NORMAL_BLEND,
        });
      }
    } else if (role === 'outro') {
      if (len >= 32) {
        const mid = sec.start + Math.floor(len / 2);
        out.push({
          start: sec.start,
          end: mid,
          sectionName: sec.name,
          role,
          moveId: 'afterglow',
          moveName: MOVE_LABELS.afterglow,
          blendIn: NORMAL_BLEND,
        });
        out.push({
          start: mid,
          end: sec.end,
          sectionName: sec.name,
          role,
          moveId: 'cool-down',
          moveName: MOVE_LABELS['cool-down'],
          blendIn: NORMAL_BLEND,
        });
      } else {
        out.push({
          start: sec.start,
          end: sec.end,
          sectionName: sec.name,
          role,
          moveId: 'cool-down',
          moveName: MOVE_LABELS['cool-down'],
          blendIn: NORMAL_BLEND,
        });
      }
    } else if (role === 'main') {
      const seq = pass === 0 ? f.mainFirst : f.mainPeak;
      pushSubdivided(out, sec, role, seq, entryBlend);
    } else {
      // verse / groove / theme
      const shifted = pass > 0 ? [...f.verse.slice(1), f.verse[0]] : f.verse;
      pushSubdivided(out, sec, role, shifted, entryBlend);
    }

    prevRole = role;
  }

  return { segments: out, beats: valid.beats };
}

// ---- Blending & evaluation ------------------------------------------------------------------

function blendArm(a: ArmPose, b: ArmPose, t: number): ArmPose {
  return {
    swing: lerp(a.swing, b.swing, t),
    lift: lerp(a.lift, b.lift, t),
    elbow: lerp(a.elbow, b.elbow, t),
  };
}

function blendFoot(a: FootTarget, b: FootTarget, t: number): FootTarget {
  return {
    forward: lerp(a.forward, b.forward, t),
    out: lerp(a.out, b.out, t),
    lift: lerp(a.lift, b.lift, t),
    yaw: lerp(a.yaw ?? 0, b.yaw ?? 0, t),
  };
}

function blendFrame(a: SongFrame, b: SongFrame, t: number): SongFrame {
  return {
    pose: {
      drop: lerp(a.pose.drop, b.pose.drop, t),
      sway: lerp(a.pose.sway, b.pose.sway, t),
      hop: lerp(a.pose.hop, b.pose.hop, t),
      lean: lerp(a.pose.lean, b.pose.lean, t),
      twist: lerp(a.pose.twist, b.pose.twist, t),
      pitch: lerp(a.pose.pitch ?? 0, b.pose.pitch ?? 0, t),
      nod: lerp(a.pose.nod, b.pose.nod, t),
      stride: 0,
      left: blendArm(a.pose.left, b.pose.left, t),
      right: blendArm(a.pose.right, b.pose.right, t),
    },
    left: blendFoot(a.left, b.left, t),
    right: blendFoot(a.right, b.right, t),
    yaw: lerp(a.yaw, b.yaw, t),
  };
}

// Small single-entry memo keyed by the sections array reference so the render loop doesn't rebuild every frame.
let cachedSections: readonly TrackSection[] | null = null;
let cachedBeats = -1;
let cachedStyle: DanceStyle | null = null;
let cachedPlan: { readonly segments: readonly ChoreoSegment[]; readonly beats: number } | null = null;

export function songPlan(layout: SongLayout | null, style: DanceStyle): { readonly segments: readonly ChoreoSegment[]; readonly beats: number } {
  const secs = layout ? layout.sections : null;
  const beats = layout ? layout.beats : -1;
  if (cachedPlan && cachedSections === secs && cachedBeats === beats && cachedStyle === style) return cachedPlan;
  cachedSections = secs;
  cachedBeats = beats;
  cachedStyle = style;
  cachedPlan = buildSongPlan(layout, style);
  return cachedPlan;
}

/**
 * Evaluates the full song choreography at beat `beats`, smoothly crossfading between moves and
 * across section and loop boundaries so there is never a visual pop.
 */
export function songChoreoAt(
  beats: number,
  layout: SongLayout | null,
  style: DanceStyle = 'techno',
): SongChoreoResult {
  const b = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  const { segments, beats: loopBeats } = songPlan(layout, style);
  const local = wrap(b, loopBeats);
  let i = segments.findIndex((s) => local >= s.start && local < s.end);
  if (i < 0) i = 0;
  const seg = segments[i];
  const next = segments[(i + 1) % segments.length];
  const segLen = Math.max(1e-6, seg.end - seg.start);
  const nextLen = Math.max(1e-6, next.end - next.start);
  const segU = clamp01((local - seg.start) / segLen);

  // Continuous `b` drives the beat phase so the loop seam is C1 continuous for any song length.
  const frameA = MOVES[seg.moveId](b, segU);
  const blendBeats = Math.min(next.blendIn, segLen * 0.5, nextLen * 0.5);
  const into = blendBeats > 0 ? (local - (seg.end - blendBeats)) / blendBeats : 0;

  if (into <= 0) {
    return {
      ...frameA,
      sectionName: seg.sectionName,
      role: seg.role,
      moveId: seg.moveId,
      moveName: seg.moveName,
    };
  }

  const frameB = MOVES[next.moveId](b, 0);
  const t = smoother(into);
  const shown = t > 0.5 ? next : seg;
  return {
    ...blendFrame(frameA, frameB, t),
    sectionName: shown.sectionName,
    role: shown.role,
    moveId: shown.moveId,
    moveName: shown.moveName,
  };
}
